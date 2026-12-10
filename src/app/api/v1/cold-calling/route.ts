import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { maskPhoneForRole } from '@/lib/auth/masking';
import {
  addColdCallRow,
  bulkAddColdCallRows,
  convertColdCallToLead,
  deleteColdCallRow,
  isFollowUpColdCall,
  listColdCallsForUser,
  updateColdCallRow,
  type ColdCallRecord,
} from '@/lib/cold-calling/store';
import { dubaiTodayIsoLead, type UnifiedLeadRecord } from '@/lib/leads/store';
import { getDemoColdCalls, isDemoSandboxUser } from '@/lib/demo/demo-sandbox';
import {
  buildHardMaskedVaultName,
  buildVaultPhoneIndex,
  canUserAccessVaultLead,
  isVaultPrivilegedUser,
  matchPhoneInVaultIndex,
  redactVaultSecretsFromText,
  VAULT_HARD_MASK_EMAIL,
  VAULT_HARD_MASK_PHONE,
  type VaultPhoneIndex,
} from '@/lib/vault/lead-vault';
import type { SessionUser } from '@/lib/domain/types';

async function loadVaultIndexForUser(user: SessionUser): Promise<{ vaultPrivileged: boolean; vaultIdx: VaultPhoneIndex | null }> {
  const vaultPrivileged = isVaultPrivilegedUser(user);
  if (vaultPrivileged) return { vaultPrivileged: true, vaultIdx: null };
  // Fail closed: throw when Vault index cannot be built so no unshielded rows ever leak.
  const vaultIdx = await buildVaultPhoneIndex();
  return { vaultPrivileged: false, vaultIdx };
}

function sanitizeColdCallRow(
  r: ColdCallRecord,
  user: SessionUser,
  vaultPrivileged: boolean,
  vaultIdx: VaultPhoneIndex | null,
  maskNonVaultForRole: boolean,
): ColdCallRecord | null {
  if (!vaultPrivileged && vaultIdx) {
    const vHit = matchPhoneInVaultIndex(vaultIdx, r.phoneNumber);
    if (vHit) {
      if (!canUserAccessVaultLead(vHit, user)) return null;
      return {
        ...r,
        phoneNumber: VAULT_HARD_MASK_PHONE,
        contactName: buildHardMaskedVaultName(vHit),
        companyOrSource: 'Protected · Vault Locked',
        remarks: redactVaultSecretsFromText(r.remarks, vHit),
        followUpNotes: redactVaultSecretsFromText(r.followUpNotes, vHit),
      };
    }
  }
  if (maskNonVaultForRole) {
    return {
      ...r,
      phoneNumber: maskPhoneForRole(r.phoneNumber, user, false),
    };
  }
  return r;
}

function sanitizeConvertedLead(
  lead: UnifiedLeadRecord,
  user: SessionUser,
  vaultPrivileged: boolean,
  vaultIdx: VaultPhoneIndex | null,
): UnifiedLeadRecord {
  const maskedPhone = maskPhoneForRole(lead.contact_phone, user, false);
  const vHit = !vaultPrivileged && vaultIdx ? matchPhoneInVaultIndex(vaultIdx, lead.contact_phone) : null;
  if (vHit) {
    return {
      ...lead,
      contact_name: buildHardMaskedVaultName(vHit),
      contact_phone: VAULT_HARD_MASK_PHONE,
      contact_email: VAULT_HARD_MASK_EMAIL,
      notes: redactVaultSecretsFromText(lead.notes || '', vHit),
      status_notice: redactVaultSecretsFromText(lead.status_notice || '', vHit),
    };
  }
  const caps = getCapabilitiesForRole(user.role);
  if (!caps.canUnmaskPhoneDirect) {
    const scrubbedNotice = (lead.status_notice || '').replace(lead.contact_phone, maskedPhone);
    return {
      ...lead,
      contact_phone: maskedPhone,
      status_notice: scrubbedNotice,
    };
  }
  return lead;
}

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (getCapabilitiesForRole(auth.user.role).pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Cold calling sheet is restricted to mortgage sales & operations.' }, { status: 403 });
  }

  const url = new URL(req.url);
  const onlyFollowUps = url.searchParams.get('followups') === '1';
  const rawRows = isDemoSandboxUser(auth.user)
    ? getDemoColdCalls()
    : await listColdCallsForUser(auth.user);
  let vaultState: Awaited<ReturnType<typeof loadVaultIndexForUser>>;
  try {
    vaultState = await loadVaultIndexForUser(auth.user);
  } catch {
    return NextResponse.json({ error: 'Vault check unavailable. Please retry.' }, { status: 503 });
  }
  const { vaultPrivileged, vaultIdx } = vaultState;

  const rows = rawRows
    .map((r) => sanitizeColdCallRow(r, auth.user, vaultPrivileged, vaultIdx, false))
    .filter((r): r is ColdCallRecord => Boolean(r));

  const today = dubaiTodayIsoLead();
  const followUps = rows.filter(isFollowUpColdCall);

  const summary = {
    total: rows.length,
    newCount: rows.filter((r) => r.status === 'New').length,
    leadGeneratedCount: rows.filter((r) => r.status === 'Interested - Lead Generated').length,
    followUpCount: followUps.length,
    overdueFollowUpCount: followUps.filter((r) => r.followUpDate && r.followUpDate < today).length,
    dueTodayFollowUpCount: followUps.filter((r) => r.followUpDate === today).length,
    dncCancelledCount: rows.filter((r) => r.status === 'Not Interested / DNC' || r.status === 'Cancelled').length,
  };

  return NextResponse.json({
    todayDubai: today,
    summary,
    rows: onlyFollowUps ? followUps : rows,
    followUps,
  });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (getCapabilitiesForRole(auth.user.role).pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Cold calling sheet is restricted to mortgage sales & operations.' }, { status: 403 });
  }
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json({ error: 'Demo Showcase is isolated & read-only.' }, { status: 403 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || 'add_single');

    if (action === 'bulk_add') {
      const created = await bulkAddColdCallRows(
        String(body.rawLines ?? ''),
        String(body.listName ?? 'Cold Calling Batch'),
        auth.user,
      );
      const { vaultPrivileged, vaultIdx } = await loadVaultIndexForUser(auth.user);
      const safeRows = created
        .map((r) => sanitizeColdCallRow(r, auth.user, vaultPrivileged, vaultIdx, true))
        .filter((r): r is ColdCallRecord => Boolean(r));
      return NextResponse.json({ ok: true, createdCount: created.length, rows: safeRows }, { status: 201 });
    }

    if (action === 'convert_to_lead') {
      const id = String(body.id ?? '');
      if (!id) return NextResponse.json({ error: 'Cold call id is required.' }, { status: 400 });
      const res = await convertColdCallToLead(
        id,
        {
          contactName: typeof body.contactName === 'string' ? body.contactName : undefined,
          contactEmail: typeof body.contactEmail === 'string' ? body.contactEmail : undefined,
          community: typeof body.community === 'string' ? body.community : undefined,
          propertyPriceAed: Number.isFinite(Number(body.propertyPriceAed)) && Number(body.propertyPriceAed) > 0 ? Number(body.propertyPriceAed) : undefined,
          monthlyIncomeAed: Number.isFinite(Number(body.monthlyIncomeAed)) && Number(body.monthlyIncomeAed) > 0 ? Number(body.monthlyIncomeAed) : undefined,
          borrowerProfile: typeof body.borrowerProfile === 'string' ? body.borrowerProfile : undefined,
          notes: typeof body.notes === 'string' ? body.notes : undefined,
        },
        auth.user,
      );
      const { vaultPrivileged, vaultIdx } = await loadVaultIndexForUser(auth.user);
      const safeColdCall =
        sanitizeColdCallRow(res.coldCall, auth.user, vaultPrivileged, vaultIdx, true) ?? {
          ...res.coldCall,
          phoneNumber: VAULT_HARD_MASK_PHONE,
        };
      const safeLead = sanitizeConvertedLead(res.lead, auth.user, vaultPrivileged, vaultIdx);
      return NextResponse.json({ ok: true, coldCall: safeColdCall, lead: safeLead }, { status: 201 });
    }

    if (action === 'update') {
      const id = String(body.id ?? '');
      if (!id) return NextResponse.json({ error: 'Cold call id is required.' }, { status: 400 });
      const row = await updateColdCallRow(id, body as Parameters<typeof updateColdCallRow>[1], auth.user);
      const { vaultPrivileged, vaultIdx } = await loadVaultIndexForUser(auth.user);
      const safeRow = sanitizeColdCallRow(row, auth.user, vaultPrivileged, vaultIdx, true);
      if (!safeRow) {
        return NextResponse.json({ error: 'FORBIDDEN: Access to this confidential record is restricted.' }, { status: 403 });
      }
      return NextResponse.json({ ok: true, row: safeRow });
    }

    const row = await addColdCallRow(
      {
        phoneNumber: String(body.phoneNumber ?? ''),
        contactName: typeof body.contactName === 'string' ? body.contactName : undefined,
        companyOrSource: typeof body.companyOrSource === 'string' ? body.companyOrSource : undefined,
        listName: typeof body.listName === 'string' ? body.listName : undefined,
        status: typeof body.status === 'string' ? (body.status as Parameters<typeof addColdCallRow>[0]['status']) : undefined,
        remarks: typeof body.remarks === 'string' ? body.remarks : undefined,
        followUpDate: typeof body.followUpDate === 'string' ? body.followUpDate : undefined,
        followUpTime: typeof body.followUpTime === 'string' ? body.followUpTime : undefined,
        followUpCondition: typeof body.followUpCondition === 'string' ? body.followUpCondition : undefined,
        followUpNotes: typeof body.followUpNotes === 'string' ? body.followUpNotes : undefined,
      },
      auth.user,
    );
    const { vaultPrivileged, vaultIdx } = await loadVaultIndexForUser(auth.user);
    const safeRow = sanitizeColdCallRow(row, auth.user, vaultPrivileged, vaultIdx, true) ?? {
      ...row,
      phoneNumber: VAULT_HARD_MASK_PHONE,
    };
    return NextResponse.json({ ok: true, row: safeRow }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Cold calling operation failed';
    return NextResponse.json(
      { error: msg },
      { status: msg.startsWith('FORBIDDEN') ? 403 : msg.startsWith('CONFLICT') ? 409 : 400 },
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (getCapabilitiesForRole(auth.user.role).pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Cold calling sheet is restricted to mortgage sales & operations.' }, { status: 403 });
  }
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json({ error: 'Demo Showcase is isolated & read-only.' }, { status: 403 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const id = String(body.id ?? '');
    if (!id) return NextResponse.json({ error: 'Cold call id is required.' }, { status: 400 });
    const row = await updateColdCallRow(id, body as Parameters<typeof updateColdCallRow>[1], auth.user);
    const { vaultPrivileged, vaultIdx } = await loadVaultIndexForUser(auth.user);
    const safeRow = sanitizeColdCallRow(row, auth.user, vaultPrivileged, vaultIdx, true);
    if (!safeRow) {
      return NextResponse.json({ error: 'FORBIDDEN: Access to this confidential record is restricted.' }, { status: 403 });
    }
    return NextResponse.json({ ok: true, row: safeRow });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Update failed';
    return NextResponse.json(
      { error: msg },
      { status: msg.startsWith('FORBIDDEN') ? 403 : msg.startsWith('CONFLICT') ? 409 : 400 },
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (getCapabilitiesForRole(auth.user.role).pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Cold calling sheet is restricted to mortgage sales & operations.' }, { status: 403 });
  }
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json({ error: 'Demo Showcase is isolated & read-only.' }, { status: 403 });
  }

  const url = new URL(req.url);
  const id = url.searchParams.get('id') ?? '';
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  try {
    await deleteColdCallRow(id, auth.user);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Delete failed';
    return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
  }
}
