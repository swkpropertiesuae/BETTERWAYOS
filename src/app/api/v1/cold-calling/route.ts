import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import {
  addColdCallRow,
  bulkAddColdCallRows,
  convertColdCallToLead,
  deleteColdCallRow,
  isFollowUpColdCall,
  listColdCallsForUser,
  updateColdCallRow,
} from '@/lib/cold-calling/store';
import { dubaiTodayIsoLead } from '@/lib/leads/store';
import { getDemoColdCalls, isDemoSandboxUser } from '@/lib/demo/demo-sandbox';
import {
  buildHardMaskedVaultName,
  buildVaultPhoneIndex,
  canUserAccessVaultLead,
  isVaultPrivilegedUser,
  matchPhoneInVaultIndex,
  redactVaultSecretsFromText,
  VAULT_HARD_MASK_PHONE,
} from '@/lib/vault/lead-vault';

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
  const vaultPrivileged = isVaultPrivilegedUser(auth.user);
  const vaultIdx = vaultPrivileged
    ? null
    : await buildVaultPhoneIndex().catch(() => ({ byTail: new Map(), byId: new Map(), byLegacyId: new Map(), all: [] }));

  const rows = vaultPrivileged || !vaultIdx
    ? rawRows
    : rawRows
        .map((r) => {
          const vHit = matchPhoneInVaultIndex(vaultIdx, r.phoneNumber);
          if (!vHit) return r;
          if (!canUserAccessVaultLead(vHit, auth.user)) return null;
          return {
            ...r,
            phoneNumber: VAULT_HARD_MASK_PHONE,
            contactName: buildHardMaskedVaultName(vHit),
            companyOrSource: 'Protected · Vault Locked',
            remarks: redactVaultSecretsFromText(r.remarks, vHit),
            followUpNotes: redactVaultSecretsFromText(r.followUpNotes, vHit),
          };
        })
        .filter((r): r is NonNullable<typeof r> => Boolean(r));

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
      return NextResponse.json({ ok: true, createdCount: created.length, rows: created }, { status: 201 });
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
          propertyPriceAed: Number(body.propertyPriceAed || 0) || undefined,
          monthlyIncomeAed: Number(body.monthlyIncomeAed || 0) || undefined,
          borrowerProfile: typeof body.borrowerProfile === 'string' ? body.borrowerProfile : undefined,
          notes: typeof body.notes === 'string' ? body.notes : undefined,
        },
        auth.user,
      );
      return NextResponse.json({ ok: true, ...res }, { status: 201 });
    }

    if (action === 'update') {
      const id = String(body.id ?? '');
      if (!id) return NextResponse.json({ error: 'Cold call id is required.' }, { status: 400 });
      const row = await updateColdCallRow(id, body as Parameters<typeof updateColdCallRow>[1], auth.user);
      return NextResponse.json({ ok: true, row });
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
    return NextResponse.json({ ok: true, row }, { status: 201 });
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
    return NextResponse.json({ ok: true, row });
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
