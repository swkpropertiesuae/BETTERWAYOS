import crypto from 'node:crypto';
import type { MasterRegistryKey, SessionUser } from '@/lib/domain/types';
import { getMasterRegistry, MASTER_REGISTRIES } from '@/lib/domain/masters';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { createOwnerApproval, decideOwnerApproval, logAudit } from '@/lib/auth/approvals';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { maskPhoneForRole } from '@/lib/auth/masking';

const PROTECTED_EMPLOYEE_FIELDS = new Set([
  'id',
  'email',
  'role',
  'tier',
  'active',
  'basic_salary_aed',
  'monthly_target_aed',
  'password_hash',
  'totp_secret',
]);

const SAFE_USER_COLS_OWNER =
  'id,emp_code,slug,name,name_ar,email,phone,role,tier,designation,department,avatar_url,portrait_url,initials,monthly_target_aed,basic_salary_aed,active';
const SAFE_USER_COLS_STAFF =
  'id,emp_code,slug,name,name_ar,email,phone,role,tier,designation,department,avatar_url,portrait_url,initials,active';

const ADMIN_READ_ONLY_REGISTRIES = new Set<MasterRegistryKey>([
  'office_branches',
  'roles_permissions',
  'lead_routing_rules',
  'rera_brokers',
  'chart_of_accounts',
]);

// Additional non-form metadata columns safely allowed for catalog / record updates
const EXTRA_ALLOWED_FIELDS: Partial<Record<MasterRegistryKey, readonly string[]>> = {
  communities: ['status', 'brochure_theme_json', 'materials_spec_json', 'marketing_details_json'],
  developers: ['status', 'brochure_theme_json', 'materials_spec_json', 'marketing_details_json'],
  master_properties: ['status', 'bank_apl_approved', 'community_id', 'developer_id', 'brochure_theme_json', 'materials_spec_json', 'marketing_details_json'],
  property_units: ['status', 'property_id', 'asking_price_aed', 'brochure_theme_json', 'materials_spec_json', 'marketing_details_json'],
  contacts: ['status', 'residency_status', 'pdpl_consent', 'assigned_to'],
  employees: ['name_ar', 'avatar_url', 'portrait_url', 'initials', 'active', 'tier'],
  rera_brokers: ['status', 'corporate_bank_verified'],
  banks: ['status'],
  departments: ['status'],
  currencies: ['status', 'is_base'],
  vat_codes: ['status'],
  chart_of_accounts: ['status'],
  payment_terms: ['status'],
  document_checklists: ['mandatory', 'stage_required'],
  lead_routing_rules: ['active'],
  custom_fields: ['required', 'status'],
  document_templates: ['requires_owner_seal', 'status'],
  master_vault_index: ['verified', 'uploaded_by', 'storage_path', 'entity_id'],
  case_study_scenarios: ['verified'],
  office_branches: ['wifi_lock_enabled', 'geofence_lock_enabled', 'grace_minutes', 'hikvision_device_serial', 'hikvision_local_ip', 'hikvision_reader_mode'],
};

export interface MasterWriteResult {
  mode: 'COMMITTED' | 'QUEUED_FOR_OWNER_APPROVAL';
  record?: Record<string, unknown>;
  changeRequestId?: string;
}

function stripSensitiveUserFields(row: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!row) return null;
  const copy = { ...row };
  delete copy.password_hash;
  delete copy.totp_secret;
  return copy;
}

export async function getMasterRegistryCounts(viewer?: SessionUser): Promise<Record<string, number>> {
  const db = await getSupabaseAdmin();
  const caps = viewer ? getCapabilitiesForRole(viewer.role) : null;
  const entries = await Promise.all(
    MASTER_REGISTRIES.map(async (reg) => {
      if (viewer) {
        if (ADMIN_READ_ONLY_REGISTRIES.has(reg.key) && viewer.role !== 'OWNER' && viewer.role !== 'OFFICE_ADMIN') {
          return [reg.key, 0] as const;
        }
        if ((reg.key === 'contacts' || reg.key === 'master_vault_index') && caps?.pipelineScope === 'NONE') {
          return [reg.key, 0] as const;
        }
      }
      const { count } = await db.from(reg.table).select('*', { count: 'exact', head: true });
      return [reg.key, count ?? 0] as const;
    }),
  );
  return Object.fromEntries(entries);
}

export async function listMasterRecords(registryKey: MasterRegistryKey, user: SessionUser) {
  const def = getMasterRegistry(registryKey);
  if (!def) throw new Error(`Unknown master registry: ${registryKey}`);
  const caps = getCapabilitiesForRole(user.role);

  if (ADMIN_READ_ONLY_REGISTRIES.has(registryKey) && user.role !== 'OWNER' && user.role !== 'OFFICE_ADMIN') {
    throw new Error(`FORBIDDEN: Master registry ${def.label} is restricted to Owners & Office Admin.`);
  }
  if ((registryKey === 'contacts' || registryKey === 'master_vault_index') && caps.pipelineScope === 'NONE') {
    throw new Error(`FORBIDDEN: ${def.label} is restricted to client advisory, operations & leadership.`);
  }

  const db = await getSupabaseAdmin();
  const selectCols =
    registryKey === 'employees'
      ? user.role === 'OWNER'
        ? SAFE_USER_COLS_OWNER
        : SAFE_USER_COLS_STAFF
      : '*';

  let q = db.from(def.table).select(selectCols);
  if (registryKey === 'contacts' && caps.pipelineScope === 'OWN') {
    q = q.eq('assigned_to', user.id);
  } else if (registryKey === 'master_vault_index' && caps.pipelineScope === 'OWN') {
    q = q.eq('uploaded_by', user.id);
  }

  const { data, error } = await q.limit(500);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;

  if (registryKey === 'contacts' && !user.isOwner) {
    return rows.map((r) => ({
      ...r,
      phone: maskPhoneForRole(String(r.phone || ''), user, false),
    }));
  }
  return rows;
}

function sanitizePayloadForTable(
  registryKey: MasterRegistryKey,
  rawPayload: Record<string, unknown>,
  actor: SessionUser,
): Record<string, unknown> {
  const def = getMasterRegistry(registryKey);
  if (!def) return {};
  const allowed = new Set<string>([
    ...def.fields.map((f) => f.key),
    ...(EXTRA_ALLOWED_FIELDS[registryKey] ?? []),
  ]);
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawPayload)) {
    if (k === 'password_hash' || k === 'totp_secret' || k === 'reason' || k === '__proto__' || k === 'constructor') {
      continue;
    }
    if (!allowed.has(k)) continue;
    clean[k] = v;
  }

  const caps = getCapabilitiesForRole(actor.role);
  if (registryKey === 'contacts' && caps.pipelineScope === 'OWN') {
    clean.assigned_to = actor.id;
  }
  if (registryKey === 'master_vault_index' && actor.role !== 'OWNER') {
    clean.verified = false;
    clean.uploaded_by = actor.id;
  }
  return clean;
}

export async function writeMasterRecord(
  registryKey: MasterRegistryKey,
  action: 'CREATE' | 'UPDATE' | 'ARCHIVE',
  rawPayload: Record<string, unknown>,
  actor: SessionUser,
  recordId?: string,
  reason = '',
): Promise<MasterWriteResult> {
  const def = getMasterRegistry(registryKey);
  if (!def) throw new Error(`Unknown master registry: ${registryKey}`);

  if (action === 'ARCHIVE' && (registryKey === 'roles_permissions' || registryKey === 'office_branches')) {
    throw new Error(`FORBIDDEN: ${def.label} records are immutable security masters and cannot be archived.`);
  }

  // Check rawPayload before allowlist stripping too so Admin cannot smuggle protected employee fields
  if (actor.role !== 'OWNER' && def.writePolicy === 'OWNER_ONLY_SALARY_ROLE') {
    const rawKeys = Object.keys(rawPayload || {});
    if (rawKeys.some((k) => PROTECTED_EMPLOYEE_FIELDS.has(k))) {
      throw new Error(
        'OWNER_ONLY_SECURITY_MASTER: Office Admin cannot edit employee roles, email, active state, targets, or salaries. Strictly restricted to Owners.',
      );
    }
  }

  const payload = action === 'ARCHIVE' ? {} : sanitizePayloadForTable(registryKey, rawPayload, actor);

  // Enforce strict RBAC + Security-Critical Master Protection
  if (actor.role !== 'OWNER') {
    if (def.writePolicy === 'OPERATIONAL_FREE_CREATE' && action === 'CREATE') {
      const caps = getCapabilitiesForRole(actor.role);
      if (caps.pipelineScope === 'NONE') {
        throw new Error(`FORBIDDEN: Your role cannot create ${def.label} records.`);
      }
      if (registryKey === 'master_vault_index') {
        payload.verified = false;
        payload.uploaded_by = actor.id;
      }
    } else if (actor.role !== 'OFFICE_ADMIN') {
      throw new Error(`FORBIDDEN: Only Owners (Warda & Shabib) or approval-gated Office Admin can modify Master Log (${registryKey}).`);
    } else {
      // Office Admin rules
      if (def.writePolicy === 'OWNER_ONLY') {
        throw new Error(
          `OWNER_ONLY_SECURITY_MASTER: Office Admin cannot alter ${def.label}. Strictly restricted to Warda Kapadia & Shabib Siraj.`,
        );
      }
      if (def.writePolicy === 'OWNER_ONLY_SALARY_ROLE') {
        const touchesProtected = Object.keys(payload).some((k) => PROTECTED_EMPLOYEE_FIELDS.has(k));
        if (touchesProtected || action === 'CREATE' || action === 'ARCHIVE') {
          throw new Error(
            'OWNER_ONLY_SECURITY_MASTER: Office Admin cannot create, deactivate, or edit employee roles, targets, or salaries. Strictly restricted to Owners.',
          );
        }
      }

      // Queue Admin proposal in master_change_requests (NEVER mutate live table until Owner approves!)
      const db = await getSupabaseAdmin();
      let beforePayload: Record<string, unknown> | null = null;
      if (recordId) {
        const selectCols = def.table === 'users' ? SAFE_USER_COLS_STAFF : '*';
        const { data: before } = await db.from(def.table).select(selectCols).eq('id', recordId).maybeSingle();
        beforePayload = stripSensitiveUserFields((before as unknown as Record<string, unknown>) ?? null);
      }

      const { data: reqRow, error: reqErr } = await db
        .from('master_change_requests')
        .insert({
          registry_key: registryKey,
          action,
          record_id: recordId ?? null,
          before_payload: beforePayload,
          after_payload: payload,
          reason: reason || `Admin ${action} proposal on ${def.label}`,
          requested_by: actor.id,
          status: 'PENDING',
        })
        .select('*')
        .single();

      if (reqErr || !reqRow) throw new Error(`Failed to queue Master Log change: ${reqErr?.message}`);

      await createOwnerApproval({
        approvalKind: 'MASTER_CHANGE',
        referenceTable: 'master_change_requests',
        referenceId: reqRow.id,
        title: `Master Log ${action}: ${def.label}`,
        summary: `${actor.name} requested ${action} on ${def.label} (${String(payload.name || payload.code || recordId || '')}). Reason: ${reason || 'Master data update'}`,
        requestedBy: actor.id,
      });

      await logAudit(actor, 'master_change_requests', reqRow.id, 'ADMIN_MASTER_PROPOSAL', {
        registryKey,
        action,
        recordId,
      });

      return { mode: 'QUEUED_FOR_OWNER_APPROVAL', changeRequestId: reqRow.id };
    }
  }

  // Direct commit (OWNER, or OPERATIONAL_FREE_CREATE)
  const record = await commitMasterMutation(def.table, registryKey, action, payload, recordId);
  await logAudit(actor, def.table, String(record?.id ?? recordId ?? 'unknown'), `MASTER_${action}`, {
    registryKey,
  });
  return { mode: 'COMMITTED', record };
}

async function commitMasterMutation(
  table: string,
  registryKey: MasterRegistryKey,
  action: 'CREATE' | 'UPDATE' | 'ARCHIVE',
  payload: Record<string, unknown>,
  recordId?: string,
) {
  const db = await getSupabaseAdmin();
  const returnCols = table === 'users' ? SAFE_USER_COLS_OWNER : '*';

  if (action === 'CREATE') {
    const needsTextId = table !== 'case_study_scenarios';
    const row = {
      ...(needsTextId && !payload.id
        ? { id: `${registryKey.slice(0, 3).toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}` }
        : {}),
      ...payload,
    };
    const { data, error } = await db.from(table).insert(row).select(returnCols).single();
    if (error) throw new Error(`Master CREATE failed on ${table}: ${error.message}`);
    return stripSensitiveUserFields(data as unknown as Record<string, unknown>) ?? {};
  }

  if (!recordId) throw new Error('recordId is required for UPDATE or ARCHIVE');

  let patch: Record<string, unknown>;
  if (action === 'ARCHIVE') {
    if (table === 'users' || table === 'lead_routing_rules') {
      patch = { active: false };
    } else if (table === 'roles_permissions' || table === 'office_branches') {
      throw new Error(`FORBIDDEN: ${table} cannot be archived.`);
    } else {
      patch = { status: 'Archived' };
    }
  } else {
    patch = payload;
  }

  const { data, error } = await db.from(table).update(patch).eq('id', recordId).select(returnCols).single();
  if (error) throw new Error(`Master ${action} failed on ${table}: ${error.message}`);
  return stripSensitiveUserFields(data as unknown as Record<string, unknown>) ?? {};
}

export async function decideMasterChangeRequest(
  changeRequestId: string,
  owner: SessionUser,
  decision: 'APPROVED' | 'REJECTED',
  note = '',
) {
  if (owner.role !== 'OWNER') {
    throw new Error('FORBIDDEN: Only Owners (Warda Kapadia or Shabib Siraj) can approve Master Log changes.');
  }
  const db = await getSupabaseAdmin();
  const { data: reqRow, error: fetchErr } = await db
    .from('master_change_requests')
    .select('*')
    .eq('id', changeRequestId)
    .single();
  if (fetchErr || !reqRow) throw new Error('Master change request not found.');
  if (reqRow.status !== 'PENDING') throw new Error(`Change request already ${reqRow.status}.`);

  const def = getMasterRegistry(reqRow.registry_key);
  if (!def) throw new Error(`Invalid registry key: ${reqRow.registry_key}`);

  // Atomically claim the PENDING row first to eliminate TOCTOU double-commit races
  const now = new Date().toISOString();
  const { data: updated, error: updErr } = await db
    .from('master_change_requests')
    .update({
      status: decision,
      decided_by: owner.id,
      decision_note: note,
      decided_at: now,
    })
    .eq('id', changeRequestId)
    .eq('status', 'PENDING')
    .select('*')
    .single();
  if (updErr || !updated) {
    throw new Error('Master change request was already decided concurrently; refresh and verify.');
  }

  let committedRecord: Record<string, unknown> | null = null;
  if (decision === 'APPROVED') {
    const safeAfterPayload = sanitizePayloadForTable(
      def.key,
      (reqRow.after_payload as Record<string, unknown>) || {},
      owner,
    );
    try {
      committedRecord = await commitMasterMutation(
        def.table,
        def.key,
        reqRow.action,
        safeAfterPayload,
        reqRow.record_id ?? undefined,
      );
    } catch (commitErr) {
      // Roll back decision state to PENDING if underlying table write failed
      await db
        .from('master_change_requests')
        .update({ status: 'PENDING', decided_by: null, decision_note: '', decided_at: null })
        .eq('id', changeRequestId);
      throw commitErr;
    }
  }

  // Sync linked owner_approvals row if present
  const { data: linkedApproval } = await db
    .from('owner_approvals')
    .select('id,status')
    .eq('reference_table', 'master_change_requests')
    .eq('reference_id', changeRequestId)
    .eq('status', 'PENDING')
    .maybeSingle();

  if (linkedApproval) {
    await decideOwnerApproval(linkedApproval.id, owner, decision, note);
  }

  await logAudit(owner, 'master_change_requests', changeRequestId, `MASTER_PROPOSAL_${decision}`, {
    registryKey: reqRow.registry_key,
    note,
  });

  return { ...updated, committedRecord };
}
