import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { maskPhoneForRole } from '@/lib/auth/masking';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { usesSharedDatabase } from '@/lib/supabase/configured';
import { ingestDailyEnquiry, todayDubaiIso } from '@/lib/pipeline/service';
import { ISO_DATE_RE } from '@/lib/security/guards';
import {
  classifyLeadStatus,
  createUnifiedLead,
  findUnifiedLeadByRef,
  listUnifiedLeadsForUser,
  updateUnifiedLead,
  type LeadLifecycleStatus,
  type UnifiedLeadRecord,
} from '@/lib/leads/store';
import { getDemoUnifiedLeads, isDemoSandboxUser } from '@/lib/demo/demo-sandbox';
import {
  buildHardMaskedVaultName,
  buildVaultPhoneIndex,
  canUserAccessVaultLead,
  isVaultPrivilegedUser,
  listVaultLeadsForUser,
  matchPhoneInVaultIndex,
  redactVaultSecretsFromText,
  VAULT_HARD_MASK_EMAIL,
  VAULT_HARD_MASK_PHONE,
  type VaultPhoneIndex,
} from '@/lib/vault/lead-vault';
import type { SessionUser } from '@/lib/domain/types';

function parseFiniteNonNeg(val: unknown): number {
  const n = Number(val ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function sanitizeUnifiedLeadResponse(
  lead: UnifiedLeadRecord,
  user: SessionUser,
  canUnmaskDirect: boolean,
  vaultIdx: VaultPhoneIndex,
  vaultPrivileged: boolean,
): Record<string, unknown> | null {
  const rawPhone = lead.contact_phone;
  const maskedPhone = maskPhoneForRole(rawPhone, user, false);
  const base: Record<string, unknown> = {
    ...lead,
    status_highlight: classifyLeadStatus(lead.status),
    contact_phone_masked: maskedPhone,
    contact_phone: canUnmaskDirect ? rawPhone : maskedPhone,
  };
  if (vaultPrivileged) return base;
  const vHit = matchPhoneInVaultIndex(vaultIdx, rawPhone);
  if (!vHit) return base;
  if (!canUserAccessVaultLead(vHit, user)) return null;
  return {
    ...base,
    contact_name: buildHardMaskedVaultName(vHit),
    contact_phone: VAULT_HARD_MASK_PHONE,
    contact_phone_masked: VAULT_HARD_MASK_PHONE,
    contact_email: VAULT_HARD_MASK_EMAIL,
    notes: redactVaultSecretsFromText(lead.notes || '', vHit),
    status_notice: redactVaultSecretsFromText(lead.status_notice || '', vHit),
    vault_locked: true,
    vault_id: vHit.id,
  };
}

function extractEmbeddedPermanentRef(notes: unknown): string | null {
  const match = /\[Permanent Ref:\s*(BW-[A-Z0-9-]+)\]/i.exec(String(notes || ''));
  return match?.[1] ? match[1].toUpperCase() : null;
}

function mapUnifiedStatusToDbStatus(status: LeadLifecycleStatus): 'New' | 'Contacted' | 'Qualified' | 'Converted' | 'Lost' {
  switch (status) {
    case 'New':
      return 'New';
    case 'Cancelled':
    case 'Lost':
      return 'Lost';
    case 'Logged In':
    case 'Pre-Approved':
    case 'Converted':
      return 'Converted';
    case 'Enquiry':
    case 'Proposal Sent':
      return 'Qualified';
    default:
      return 'Contacted';
  }
}

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const url = new URL(req.url);
  const rawDate = url.searchParams.get('date') || '';
  const dateFilter = rawDate && ISO_DATE_RE.test(rawDate) ? rawDate : '';
  const caps = getCapabilitiesForRole(auth.user.role);
  if (caps.pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Client CRM is restricted from your role.' }, { status: 403 });
  }

  const isDemo = isDemoSandboxUser(auth.user);
  const unifiedLeads = isDemo
    ? getDemoUnifiedLeads().filter((l) => !dateFilter || l.received_date_dubai === dateFilter)
    : await listUnifiedLeadsForUser(auth.user, dateFilter || undefined);
  let dbLeads: Record<string, unknown>[] = [];
  let vaultLeads: Record<string, unknown>[] = [];

  if (!isDemo && usesSharedDatabase()) {
    try {
      const db = await getSupabaseAdmin();
      let q = db.from('leads').select('*').eq('deleted_soft', false).order('created_at', { ascending: false }).limit(250);
      if (caps.pipelineScope === 'OWN') q = q.eq('assigned_to', auth.user.id);
      if (dateFilter) q = q.eq('received_date_dubai', dateFilter);

      const [{ data: lData }, { data: vData }] = await Promise.all([
        q,
        caps.pipelineScope === 'OWN'
          ? db.from('vault_leads').select('*').eq('assigned_to', auth.user.id).order('created_at', { ascending: false })
          : db.from('vault_leads').select('*').order('created_at', { ascending: false }).limit(150),
      ]);
      dbLeads = (lData ?? []) as Record<string, unknown>[];
      vaultLeads = (vData ?? []) as Record<string, unknown>[];
    } catch {
      /* offline-safe fallback */
    }
  }

  const vaultPrivileged = isVaultPrivilegedUser(auth.user);
  let vaultIdx: Awaited<ReturnType<typeof buildVaultPhoneIndex>>;
  try {
    vaultIdx = await buildVaultPhoneIndex();
  } catch {
    if (!vaultPrivileged) {
      return NextResponse.json(
        { error: 'VAULT_SHIELD_UNAVAILABLE: Unable to verify Lead Vault privacy shield.' },
        { status: 503 },
      );
    }
    vaultIdx = { byTail: new Map(), byId: new Map(), byLegacyId: new Map(), all: [] };
  }

  const seenRefs = new Set(unifiedLeads.map((l) => l.reference_code.toUpperCase()));
  const rawMerged = [
    ...unifiedLeads.map((l) => ({
      ...l,
      status_highlight: classifyLeadStatus(l.status),
      contact_phone_masked: maskPhoneForRole(l.contact_phone, auth.user, false),
      contact_phone: caps.canUnmaskPhoneDirect
        ? l.contact_phone
        : maskPhoneForRole(l.contact_phone, auth.user, false),
      _rawPhoneForVaultCheck: l.contact_phone,
    })),
    ...dbLeads
      .filter((l) => {
        const ref = String(l.reference_code || '').toUpperCase();
        if (ref && seenRefs.has(ref)) return false;
        const embeddedRef = extractEmbeddedPermanentRef(l.notes);
        if (embeddedRef && seenRefs.has(embeddedRef)) return false;
        return true;
      })
      .map((l) => ({
        ...l,
        received_date_dubai: String(l.received_date_dubai || ''),
        status_highlight: classifyLeadStatus(String(l.status || 'New')),
        status_notice: String(l.status_notice || ''),
        cancellation_reason: String(l.cancellation_reason || ''),
        follow_up_condition: String(l.follow_up_condition || ''),
        contact_phone_masked: maskPhoneForRole(String(l.contact_phone || ''), auth.user, false),
        contact_phone: caps.canUnmaskPhoneDirect
          ? String(l.contact_phone || '')
          : maskPhoneForRole(String(l.contact_phone || ''), auth.user, false),
        _rawPhoneForVaultCheck: String(l.contact_phone || ''),
      })),
  ];

  // HARDCODED CROSS-TABLE VAULT SHIELD: if any CRM lead phone matches a Confidential Vault Lead,
  // non-Owner/non-Admin users CANNOT see unshared ones and get hard-masked fields on shared ones.
  const merged = rawMerged
    .map((row) => {
      const { _rawPhoneForVaultCheck, ...clean } = row;
      if (vaultPrivileged) return clean;
      const vHit = matchPhoneInVaultIndex(vaultIdx, _rawPhoneForVaultCheck);
      if (!vHit) return clean;
      if (!canUserAccessVaultLead(vHit, auth.user)) return null;
      return {
        ...clean,
        contact_name: buildHardMaskedVaultName(vHit),
        contact_phone: VAULT_HARD_MASK_PHONE,
        contact_phone_masked: VAULT_HARD_MASK_PHONE,
        contact_email: VAULT_HARD_MASK_EMAIL,
        notes: redactVaultSecretsFromText(String((clean as { notes?: unknown }).notes || ''), vHit),
        status_notice: redactVaultSecretsFromText(String((clean as { status_notice?: unknown }).status_notice || ''), vHit),
        vault_locked: true,
        vault_id: vHit.id,
      };
    })
    .filter((r): r is NonNullable<typeof r> => Boolean(r));

  const today = todayDubaiIso();
  const unifiedVaultViews = isDemo ? [] : await listVaultLeadsForUser(auth.user).catch(() => []);
  const safeVault = unifiedVaultViews.map((v) => ({
    id: v.id,
    vault_code: v.vaultCode,
    client_name: v.displayName,
    phone_display: v.phoneDisplay,
    email_display: v.emailDisplay,
    raw_phone: v.unmasked ? v.rawPhone : undefined,
    community: v.community,
    property_type: v.propertyType,
    loan_range: v.loanRangeLabel,
    stage: v.stage,
    assigned_to: v.assignedTo,
    vault_locked: true,
    masked: v.masked,
    created_at: v.createdAt,
  }));

  // Keep fallback for legacy vaultLeads only if unifiedVaultViews is empty (still hard-masked!)
  const finalVault =
    safeVault.length > 0
      ? safeVault
      : vaultLeads
          .filter((v) => vaultPrivileged || String(v.assigned_to || '') === auth.user.id)
          .map((v) => ({
            id: String(v.id),
            vault_code: `VLT-${String(v.id).replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase()}`,
            client_name: vaultPrivileged ? String(v.client_name || 'Vault Client') : `Vault Client · ${String(v.id).slice(0, 6).toUpperCase()}`,
            phone_display: vaultPrivileged ? String(v.raw_phone || '') : VAULT_HARD_MASK_PHONE,
            email_display: vaultPrivileged ? String(v.email || '—') : VAULT_HARD_MASK_EMAIL,
            raw_phone: vaultPrivileged ? v.raw_phone : undefined,
            community: String(v.community || 'UAE'),
            assigned_to: v.assigned_to,
            vault_locked: true,
            masked: !vaultPrivileged,
          }));

  return NextResponse.json({
    todayDubai: today,
    todayCount: merged.filter((l) => String(l.received_date_dubai || '') === today).length,
    ongoingCount: merged.filter((l) => l.status_highlight === 'ONGOING').length,
    cancelledLostCount: merged.filter((l) => l.status_highlight === 'CANCELLED_LOST').length,
    leads: merged,
    vaultLeads: finalVault,
  });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json({ error: 'Demo Showcase is read-only to keep production CRM clean.' }, { status: 403 });
  }
  const caps = getCapabilitiesForRole(auth.user.role);
  if (caps.pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Client CRM writes are restricted from your role.' }, { status: 403 });
  }
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const lead = await createUnifiedLead(
      {
        contactName: String(body.contactName ?? ''),
        contactPhone: String(body.contactPhone ?? ''),
        contactEmail: typeof body.contactEmail === 'string' ? body.contactEmail : '',
        sourceChannel: typeof body.sourceChannel === 'string' ? body.sourceChannel : 'Website',
        sourceColdCallId: typeof body.sourceColdCallId === 'string' ? body.sourceColdCallId : undefined,
        referrerName: typeof body.referrerName === 'string' ? body.referrerName : '',
        community: typeof body.community === 'string' ? body.community : 'Dubai',
        propertyPriceAed: parseFiniteNonNeg(body.propertyPriceAed),
        monthlyIncomeAed: parseFiniteNonNeg(body.monthlyIncomeAed),
        borrowerProfile: typeof body.borrowerProfile === 'string' ? body.borrowerProfile : 'salaried',
        notes: typeof body.notes === 'string' ? body.notes : '',
        status: typeof body.status === 'string' ? (body.status as LeadLifecycleStatus) : 'In Process',
        statusNotice: typeof body.statusNotice === 'string' ? body.statusNotice : undefined,
        cancellationReason: typeof body.cancellationReason === 'string' ? body.cancellationReason : undefined,
        followUpCondition: typeof body.followUpCondition === 'string' ? body.followUpCondition : undefined,
        nextFollowUpDate: typeof body.nextFollowUpDate === 'string' ? body.nextFollowUpDate : undefined,
        assignedTo: caps.pipelineScope === 'OWN' ? auth.user.id : typeof body.assignedTo === 'string' ? body.assignedTo : auth.user.id,
      },
      auth.user,
    );

    // Mirror to Supabase legacy leads table carrying the exact same permanent BW-REF-... code (no duplicate BW-ENQ twin)
    if (usesSharedDatabase()) {
      await ingestDailyEnquiry({
        preferredReferenceCode: lead.reference_code,
        contactName: lead.contact_name,
        contactPhone: lead.contact_phone,
        contactEmail: lead.contact_email,
        sourceChannel: lead.source_channel,
        referrerName: lead.referrer_name,
        community: lead.community,
        propertyPriceAed: lead.property_price_aed,
        monthlyIncomeAed: lead.monthly_income_aed,
        notes: `[Permanent Ref: ${lead.reference_code}] ${lead.notes}`.trim(),
        assignedTo: lead.assigned_to,
      }).catch(() => null);
    }

    const vaultIdx = await buildVaultPhoneIndex().catch(() => ({
      byTail: new Map(),
      byId: new Map(),
      byLegacyId: new Map(),
      all: [],
    }));
    const vaultPrivileged = isVaultPrivilegedUser(auth.user);
    const safeLead = sanitizeUnifiedLeadResponse(lead, auth.user, caps.canUnmaskPhoneDirect, vaultIdx, vaultPrivileged) ?? {
      ...lead,
      status_highlight: classifyLeadStatus(lead.status),
      contact_phone: VAULT_HARD_MASK_PHONE,
      contact_phone_masked: VAULT_HARD_MASK_PHONE,
      contact_email: VAULT_HARD_MASK_EMAIL,
      vault_locked: true,
    };
    return NextResponse.json({ ok: true, lead: safeLead }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Lead log failed' }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json({ error: 'Demo Showcase is read-only to keep production CRM clean.' }, { status: 403 });
  }
  const caps = getCapabilitiesForRole(auth.user.role);
  if (caps.pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Client CRM updates are restricted from your role.' }, { status: 403 });
  }
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const idOrRef = String(body.id ?? body.referenceCode ?? '');
    if (!idOrRef) {
      return NextResponse.json({ error: 'Lead id or referenceCode is required.' }, { status: 400 });
    }

    const vaultPrivileged = isVaultPrivilegedUser(auth.user);
    const vaultIdx = await buildVaultPhoneIndex().catch(() => ({
      byTail: new Map(),
      byId: new Map(),
      byLegacyId: new Map(),
      all: [],
    }));

    // Enforce Vault Shield BEFORE mutating: non-privileged roles cannot edit unshared Vault Leads
    if (!vaultPrivileged) {
      const existingLead = await findUnifiedLeadByRef(idOrRef);
      if (existingLead) {
        const vHit = matchPhoneInVaultIndex(vaultIdx, existingLead.contact_phone);
        if (vHit && !canUserAccessVaultLead(vHit, auth.user)) {
          return NextResponse.json(
            { error: 'FORBIDDEN: Access to this confidential Vault Lead is restricted.' },
            { status: 403 },
          );
        }
      }
    }

    const requestedAssignedTo = typeof body.assignedTo === 'string' ? body.assignedTo.trim() : undefined;
    if (caps.pipelineScope === 'OWN' && requestedAssignedTo && requestedAssignedTo !== auth.user.id) {
      return NextResponse.json(
        { error: 'FORBIDDEN: Advisors cannot reassign leads to another staff member.' },
        { status: 403 },
      );
    }

    const updated = await updateUnifiedLead(
      idOrRef,
      {
        status: typeof body.status === 'string' ? (body.status as LeadLifecycleStatus) : undefined,
        statusNotice: typeof body.statusNotice === 'string' ? body.statusNotice : undefined,
        cancellationReason: typeof body.cancellationReason === 'string' ? body.cancellationReason : undefined,
        followUpCondition: typeof body.followUpCondition === 'string' ? body.followUpCondition : undefined,
        nextFollowUpDate: typeof body.nextFollowUpDate === 'string' ? body.nextFollowUpDate : undefined,
        notes: typeof body.notes === 'string' ? body.notes : undefined,
        assignedTo: caps.pipelineScope === 'OWN' ? undefined : requestedAssignedTo,
        caseLoginRefId: typeof body.caseLoginRefId === 'string' ? body.caseLoginRefId : undefined,
      },
      auth.user,
    );

    if (usesSharedDatabase()) {
      try {
        const db = await getSupabaseAdmin();
        const dbPatch: Record<string, unknown> = {
          status: mapUnifiedStatusToDbStatus(updated.status),
          lost_reason: updated.cancellation_reason,
          assigned_to: updated.assigned_to,
          notes: `[Permanent Ref: ${updated.reference_code}] ${updated.notes}`.trim().slice(0, 2000),
          updated_at: updated.updated_at,
        };
        const { data: exactRows } = await db
          .from('leads')
          .update(dbPatch)
          .eq('reference_code', updated.reference_code)
          .select('id');
        if (!exactRows || exactRows.length === 0) {
          await db
            .from('leads')
            .update(dbPatch)
            .ilike('notes', `%[Permanent Ref: ${updated.reference_code}]%`);
        }
      } catch {
        /* best-effort mirror sync */
      }
    }

    const safeLead = sanitizeUnifiedLeadResponse(updated, auth.user, caps.canUnmaskPhoneDirect, vaultIdx, vaultPrivileged);
    if (!safeLead) {
      return NextResponse.json(
        { error: 'FORBIDDEN: Access to this confidential Vault Lead is restricted.' },
        { status: 403 },
      );
    }

    return NextResponse.json({
      ok: true,
      lead: safeLead,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Lead update failed';
    return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
  }
}
