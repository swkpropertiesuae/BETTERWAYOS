import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { isDemoSandboxUser } from '@/lib/demo/demo-sandbox';
import { broadcastLive } from '@/lib/live/broadcast';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  bulkImportVaultLeads,
  createVaultLead,
  deleteVaultLead,
  findVaultLeadByIdOrToken,
  isVaultPrivilegedUser,
  isVaultAssigner,
  listVaultLeadsForUser,
  redactVaultSecretsFromText,
  serializeVaultLeadForUser,
  updateVaultLeadOwner,
  updateVaultLeadStaffProgress,
  type CreateVaultLeadInput,
  type VaultLeadRecord,
  type VaultLeadStage,
} from '@/lib/vault/lead-vault';

async function notifySharedStaffViaMaskedDm(
  record: VaultLeadRecord,
  recipientIds: string[],
  actor: { id: string; name: string; role: string; avatarUrl?: string | null },
): Promise<void> {
  if (recipientIds.length === 0) return;
  try {
    const db = await getSupabaseAdmin();
    const safeCommunity = redactVaultSecretsFromText(record.community || 'UAE', record) || 'UAE';
    const safePropertyType = redactVaultSecretsFromText(record.propertyType || 'Residential', record) || 'Residential';
    const safeLoanRange = redactVaultSecretsFromText(record.loanRangeLabel || 'Confidential Band', record) || 'Confidential Band';
    const safeNotice = `🔒 Confidential Vault Lead Shared: ${record.vaultCode} (${safeCommunity} · ${safePropertyType} · ${safeLoanRange}). Contact number & client details are hard-masked. Open Betterway Inside → Lead Vault to call or message securely.`;
    for (const targetId of recipientIds) {
      if (targetId === actor.id) continue;
      const [a, b] = [actor.id, targetId].sort();
      const dmChannel = `dm:${a}:${b}`;
      await db.from('chat_messages').insert({
        channel: dmChannel,
        sender_id: actor.id,
        sender_name: actor.name,
        sender_role: actor.role,
        sender_avatar: actor.avatarUrl ?? null,
        message_kind: 'ALERT',
        body: safeNotice,
        metadata: {
          cardType: 'CASE_CARD',
          caseCode: record.vaultCode,
          bankName: 'Confidential Vault · Hard-Masked',
          loanAmount: safeLoanRange,
        },
      });
      await broadcastLive([targetId], 'chat', { channel: dmChannel }).catch(() => undefined);
    }
  } catch {
    /* best-effort DM alert — never includes any raw client PII */
  }
}

/**
 * GET /api/v1/inside/lead-vault
 * - Owner / Office Admin: returns all Vault Leads (unmasked) + sharing status.
 * - Other staff: returns ONLY Vault Leads explicitly shared with them, strictly hard-masked via allowlist.
 */
export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: Confidential Lead Vault is not available in Demo Sandbox.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const url = new URL(req.url);
  const idParam = url.searchParams.get('id');
  const q = url.searchParams.get('q') || '';
  const privileged = isVaultPrivilegedUser(auth.user);

  try {
    if (idParam) {
      const raw = await findVaultLeadByIdOrToken(idParam);
      if (!raw) return NextResponse.json({ error: 'Vault Lead not found.' }, { status: 404 });
      const view = serializeVaultLeadForUser(raw, auth.user);
      if (!view) {
        // Uniform 404 eliminates Vault ID existence oracle for non-privileged staff
        return NextResponse.json({ error: 'Vault Lead not found.' }, { status: 404 });
      }
      return NextResponse.json(
        { lead: view, canManage: privileged, canAssign: isVaultAssigner(auth.user) },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const leads = await listVaultLeadsForUser(auth.user, q);
    return NextResponse.json(
      {
        leads,
        totalCount: leads.length,
        canManage: privileged,
        canAssign: isVaultAssigner(auth.user),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Vault Shield unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

/**
 * POST /api/v1/inside/lead-vault
 * Strictly Owner & Office Admin: creates a single Vault Lead or bulk-imports a batch.
 */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: Confidential Lead Vault is not available in Demo Sandbox.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (!isVaultPrivilegedUser(auth.user)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: Only Owners & Office Admin can create or import Confidential Vault Leads.' },
      { status: 403 },
    );
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    if (body.action === 'bulk_import') {
      const { imported, skipped } = await bulkImportVaultLeads(
        String(body.rawLines ?? ''),
        {
          sharedWithUserIds: Array.isArray(body.sharedWithUserIds) ? body.sharedWithUserIds.map(String) : [],
          assignedTo: typeof body.assignedTo === 'string' ? body.assignedTo : undefined,
          sourceChannel: typeof body.sourceChannel === 'string' ? body.sourceChannel : undefined,
          community: typeof body.community === 'string' ? body.community : undefined,
          loanRangeLabel: typeof body.loanRangeLabel === 'string' ? body.loanRangeLabel : undefined,
        },
        auth.user,
      );
      if (body.notifySharedStaff !== false) {
        for (const rec of imported.slice(0, 10)) {
          await notifySharedStaffViaMaskedDm(rec, rec.sharedWithUserIds, auth.user);
        }
      }
      await logAudit(auth.user, 'lead_vault', `BULK-${Date.now()}`, 'LEAD_VAULT_BULK_IMPORT', {
        importedCount: imported.length,
        skippedCount: skipped,
      }).catch(() => undefined);
      const notifyTargets = Array.from(new Set(imported.flatMap((r) => r.sharedWithUserIds)));
      if (notifyTargets.length > 0) {
        await broadcastLive(notifyTargets, 'data', { areas: 'lead_vault,external_lines' }).catch(() => undefined);
      }
      return NextResponse.json(
        {
          ok: true,
          importedCount: imported.length,
          skipped,
          leads: imported.map((r) => serializeVaultLeadForUser(r, auth.user)).filter(Boolean),
        },
        { status: 201, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const input: CreateVaultLeadInput = {
      clientName: String(body.clientName ?? ''),
      rawPhone: String(body.rawPhone ?? ''),
      altPhone: typeof body.altPhone === 'string' ? body.altPhone : undefined,
      rawEmail: typeof body.rawEmail === 'string' ? body.rawEmail : undefined,
      emiratesId: typeof body.emiratesId === 'string' ? body.emiratesId : undefined,
      employerOrCompany: typeof body.employerOrCompany === 'string' ? body.employerOrCompany : undefined,
      exactAddress: typeof body.exactAddress === 'string' ? body.exactAddress : undefined,
      monthlySalaryAed: body.monthlySalaryAed ? Number(body.monthlySalaryAed) : undefined,
      privateOwnerNotes: typeof body.privateOwnerNotes === 'string' ? body.privateOwnerNotes : undefined,
      safeAlias: typeof body.safeAlias === 'string' ? body.safeAlias : undefined,
      community: typeof body.community === 'string' ? body.community : undefined,
      propertyType: typeof body.propertyType === 'string' ? body.propertyType : undefined,
      borrowerProfile:
        body.borrowerProfile === 'Self-Employed' || body.borrowerProfile === 'Non-Resident'
          ? body.borrowerProfile
          : 'Salaried',
      loanRangeLabel: typeof body.loanRangeLabel === 'string' ? body.loanRangeLabel : undefined,
      sourceChannel: typeof body.sourceChannel === 'string' ? body.sourceChannel : undefined,
      stage: typeof body.stage === 'string' ? (body.stage as VaultLeadStage) : undefined,
      advisorBrief: typeof body.advisorBrief === 'string' ? body.advisorBrief : undefined,
      sharedWithUserIds: Array.isArray(body.sharedWithUserIds) ? body.sharedWithUserIds.map(String) : [],
      unmaskedUserIds: Array.isArray(body.unmaskedUserIds) ? body.unmaskedUserIds.map(String) : [],
      assignedTo: typeof body.assignedTo === 'string' ? body.assignedTo : undefined,
    };

    const record = await createVaultLead(input, auth.user);
    if (body.notifySharedStaff !== false && record.sharedWithUserIds.length > 0) {
      await notifySharedStaffViaMaskedDm(record, record.sharedWithUserIds, auth.user);
    }
    await logAudit(auth.user, 'lead_vault', record.id, 'LEAD_VAULT_CREATED', {
      vaultCode: record.vaultCode,
      sharedCount: record.sharedWithUserIds.length,
    }).catch(() => undefined);
    if (record.sharedWithUserIds.length > 0) {
      await broadcastLive(record.sharedWithUserIds, 'data', { areas: 'lead_vault,external_lines' }).catch(() => undefined);
    }

    return NextResponse.json(
      { ok: true, lead: serializeVaultLeadForUser(record, auth.user) },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to save Vault Lead.' },
      { status: 400 },
    );
  }
}

/**
 * PATCH /api/v1/inside/lead-vault
 * - Owner / Office Admin: full edit + share / revoke staff access.
 * - Shared staff: strictly stage + working note update only (zero access to PII or sharing controls).
 */
export async function PATCH(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: Confidential Lead Vault is not available in Demo Sandbox.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const id = String(body.id ?? body.vaultId ?? '').trim();
    if (!id) return NextResponse.json({ error: 'Vault Lead id is required.' }, { status: 400 });

    const hasSharingKeys = ['sharedWithUserIds', 'assignedTo', 'unmaskedUserIds'].some((k) => body[k] !== undefined);
    if (isVaultPrivilegedUser(auth.user) || (isVaultAssigner(auth.user) && hasSharingKeys)) {
      const { record, newlySharedUserIds } = await updateVaultLeadOwner(
        id,
        {
          clientName: typeof body.clientName === 'string' ? body.clientName : undefined,
          rawPhone: typeof body.rawPhone === 'string' ? body.rawPhone : undefined,
          altPhone: typeof body.altPhone === 'string' ? body.altPhone : undefined,
          rawEmail: typeof body.rawEmail === 'string' ? body.rawEmail : undefined,
          emiratesId: typeof body.emiratesId === 'string' ? body.emiratesId : undefined,
          employerOrCompany: typeof body.employerOrCompany === 'string' ? body.employerOrCompany : undefined,
          exactAddress: typeof body.exactAddress === 'string' ? body.exactAddress : undefined,
          monthlySalaryAed:
            body.monthlySalaryAed === null
              ? null
              : body.monthlySalaryAed !== undefined
                ? Number(body.monthlySalaryAed)
                : undefined,
          privateOwnerNotes: typeof body.privateOwnerNotes === 'string' ? body.privateOwnerNotes : undefined,
          safeAlias: typeof body.safeAlias === 'string' ? body.safeAlias : undefined,
          community: typeof body.community === 'string' ? body.community : undefined,
          propertyType: typeof body.propertyType === 'string' ? body.propertyType : undefined,
          borrowerProfile:
            body.borrowerProfile === 'Salaried' ||
            body.borrowerProfile === 'Self-Employed' ||
            body.borrowerProfile === 'Non-Resident'
              ? body.borrowerProfile
              : undefined,
          loanRangeLabel: typeof body.loanRangeLabel === 'string' ? body.loanRangeLabel : undefined,
          sourceChannel: typeof body.sourceChannel === 'string' ? body.sourceChannel : undefined,
          stage: typeof body.stage === 'string' ? (body.stage as VaultLeadStage) : undefined,
          advisorBrief: typeof body.advisorBrief === 'string' ? body.advisorBrief : undefined,
          sharedWithUserIds: Array.isArray(body.sharedWithUserIds) ? body.sharedWithUserIds.map(String) : undefined,
          unmaskedUserIds: Array.isArray(body.unmaskedUserIds) ? body.unmaskedUserIds.map(String) : undefined,
          assignedTo: typeof body.assignedTo === 'string' ? body.assignedTo : undefined,
          activityNote: typeof body.activityNote === 'string' ? body.activityNote : undefined,
        },
        auth.user,
        { managerShareOnly: !isVaultPrivilegedUser(auth.user) },
      );
      if (body.notifySharedStaff !== false && newlySharedUserIds.length > 0) {
        await notifySharedStaffViaMaskedDm(record, newlySharedUserIds, auth.user);
      }
      await logAudit(auth.user, 'lead_vault', record.id, 'LEAD_VAULT_UPDATED', {
        vaultCode: record.vaultCode,
        sharedCount: record.sharedWithUserIds.length,
        newlySharedCount: newlySharedUserIds.length,
      }).catch(() => undefined);
      if (record.sharedWithUserIds.length > 0) {
        await broadcastLive(record.sharedWithUserIds, 'data', { areas: 'lead_vault,external_lines' }).catch(() => undefined);
      }
      return NextResponse.json(
        { ok: true, lead: serializeVaultLeadForUser(record, auth.user) },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    // Non-privileged staff: ONLY stage and safe activity note permitted
    const updated = await updateVaultLeadStaffProgress(
      id,
      {
        stage: typeof body.stage === 'string' ? (body.stage as VaultLeadStage) : undefined,
        activityNote: typeof body.activityNote === 'string' ? body.activityNote : undefined,
      },
      auth.user,
    );
    return NextResponse.json(
      { ok: true, lead: serializeVaultLeadForUser(updated, auth.user) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unable to update Vault Lead.';
    if (!isVaultPrivilegedUser(auth.user) && (msg.startsWith('FORBIDDEN:') || msg.includes('not found'))) {
      return NextResponse.json({ error: 'Vault Lead not found.' }, { status: 404 });
    }
    if (msg.startsWith('VAULT_SHIELD_UNAVAILABLE:')) {
      return NextResponse.json({ error: msg }, { status: 503 });
    }
    return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN:') ? 403 : 400 });
  }
}

/**
 * DELETE /api/v1/inside/lead-vault?id=...
 * Strictly Owner & Office Admin only.
 */
export async function DELETE(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: Confidential Lead Vault is not available in Demo Sandbox.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (!isVaultPrivilegedUser(auth.user)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: Only Owners & Office Admin can delete Vault Leads.' },
      { status: 403 },
    );
  }
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 });
  try {
    const deleted = await deleteVaultLead(id, auth.user);
    if (!deleted) return NextResponse.json({ error: 'Vault Lead not found.' }, { status: 404 });
    await logAudit(auth.user, 'lead_vault', id, 'LEAD_VAULT_DELETED', {}).catch(() => undefined);
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to delete Vault Lead.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
