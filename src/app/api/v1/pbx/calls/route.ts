import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { clampString } from '@/lib/security/guards';
import { zadarmaApi } from '@/lib/zadarma/client';
import {
  findStaffByZadarmaExtension,
  listZadarmaActiveCalls,
  listZadarmaCdrs,
  normalizePhoneE164,
  resolveZadarmaCredentials,
  saveZadarmaConfig,
  updateZadarmaCdrMeta,
  upsertZadarmaCdr,
  type ZadarmaActiveCall,
  type ZadarmaCdrRecord,
} from '@/lib/zadarma/store';
import {
  buildHardMaskedVaultName,
  buildVaultPhoneIndex,
  canUserAccessVaultLead,
  isVaultPrivilegedUser,
  matchPhoneInVaultIndex,
  redactVaultSecretsFromText,
  VAULT_HARD_MASK_PHONE,
  type VaultLeadRecord,
  type VaultPhoneIndex,
} from '@/lib/vault/lead-vault';

function formatPbxDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function resolveVaultMatchForCall(
  idx: VaultPhoneIndex,
  fields: { vaultId?: string; callerNumber?: string; destinationNumber?: string; remoteNumber?: string },
): VaultLeadRecord | null {
  if (fields.vaultId) {
    const hit = idx.byId.get(fields.vaultId.toUpperCase());
    if (hit) return hit;
  }
  return (
    matchPhoneInVaultIndex(idx, fields.remoteNumber) ||
    matchPhoneInVaultIndex(idx, fields.callerNumber) ||
    matchPhoneInVaultIndex(idx, fields.destinationNumber)
  );
}

function isInternalShortExt(val: string | undefined): boolean {
  return /^(?:ext\s*)?\d{2,4}$/i.test(String(val || '').trim());
}

/**
 * GET /api/v1/pbx/calls
 * Returns live active Cloud PBX calls (for real-time screen-pop) and persistent CDR history.
 *
 * HARDCODED LEAD VAULT SHIELD:
 *  - For non-Owner / non-Office-Admin users, EVERY active call and EVERY CDR is checked against
 *    the Confidential Lead Vault phone index.
 *  - Unshared Vault Lead calls are completely omitted.
 *  - Shared Vault Lead calls have ALL phone numbers replaced with `••••••••••••`, real client
 *    names replaced with `Vault Client · VLT-XXXX`, and notes scrubbed of any PII.
 */
export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const url = new URL(req.url);
  const doSync = url.searchParams.get('sync') === '1';
  let syncedCount = 0;
  let syncError: string | null = null;

  const isSupervisor =
    auth.user.role === 'OWNER' ||
    auth.user.role === 'OFFICE_ADMIN' ||
    auth.user.role === 'TEAM_MANAGER' ||
    auth.user.role === 'OPERATIONS_MANAGER';

  if (doSync) {
    if (!isSupervisor) {
      return NextResponse.json({ error: 'FORBIDDEN: PBX call history sync is restricted to Owners & Managers.' }, { status: 403 });
    }
    const { creds, config } = await resolveZadarmaCredentials();
    if (!creds) {
      syncError = 'Cloud PBX credentials not configured.';
    } else {
      try {
        const end = new Date();
        const start = new Date(Date.now() - 7 * 86_400_000);
        const statsRes = await zadarmaApi.getPbxStatistics(creds, {
          start: formatPbxDate(start),
          end: formatPbxDate(end),
          version: 2,
        });
        const items = Array.isArray(statsRes.stats) ? statsRes.stats : [];
        const vaultIdxForSync = await buildVaultPhoneIndex();
        for (const item of items.slice(0, 80)) {
          const sipRaw = String(item.sip || '');
          const staff = findStaffByZadarmaExtension(config, sipRaw);
          const clid = normalizePhoneE164(item.clid || '') || String(item.clid || '');
          const dest = normalizePhoneE164(item.destination || '') || String(item.destination || '');
          const isInternalDest = /^\d{2,4}$/.test(String(item.destination || ''));
          const isOutbound = Boolean(staff && String(item.clid || '').includes(staff.ext)) || (!isInternalDest && dest.startsWith('+'));
          const dur = Math.max(0, Math.round(Number(item.seconds ?? item.billseconds ?? 0) || 0));
          const disp = String(item.disposition || '').toLowerCase();
          const status: ZadarmaCdrRecord['status'] =
            disp === 'answered' || dur > 0
              ? 'ANSWERED'
              : disp === 'busy'
                ? 'BUSY'
                : disp === 'cancel' || disp === 'no answer'
                  ? 'MISSED'
                  : 'FAILED';
          const pbxCallId = String(item.pbx_call_id || item.call_id || `sync_${Date.now()}_${syncedCount}`);
          const remoteNumber = isOutbound ? dest : clid;
          const vaultHit = resolveVaultMatchForCall(vaultIdxForSync, {
            callerNumber: clid,
            destinationNumber: dest,
            remoteNumber,
          });

          await upsertZadarmaCdr(
            {
              id: `PSYNC-${pbxCallId.replace(/[^A-Za-z0-9]/g, '').slice(-12)}`,
              pbxCallId,
              callIdWithRec: item.is_recorded && item.call_id ? String(item.call_id) : undefined,
              direction: isInternalDest ? 'INTERNAL' : isOutbound ? 'OUTBOUND' : 'INBOUND',
              callerNumber: clid,
              destinationNumber: dest,
              remoteNumber: remoteNumber || dest || clid,
              remoteName: vaultHit?.clientName || remoteNumber || dest || clid,
              extension: staff?.ext || sipRaw.split('-').pop() || config.defaultFallbackExt,
              staffUserId: staff?.userId,
              staffName: staff?.name,
              disposition: disp || status.toLowerCase(),
              status,
              durationSec: dur,
              hasRecording: item.is_recorded === true || item.is_recorded === 'true' || item.is_recorded === '1',
              startedAt: item.callstart || new Date().toISOString(),
              matchedCaseRef: vaultHit?.vaultCode,
              vaultId: vaultHit?.id,
              vaultLocked: Boolean(vaultHit),
              source: 'PBX_SYNC',
            },
            auth.user.id,
          );
          syncedCount += 1;
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to sync Cloud PBX statistics.';
        syncError = msg.replace(/zadarma/gi, 'Cloud PBX');
      }
    }
  }

  const [rawActiveCalls, rawCalls, vaultIndex] = await Promise.all([
    listZadarmaActiveCalls(),
    listZadarmaCdrs(180),
    buildVaultPhoneIndex(),
  ]);

  const privileged = isVaultPrivilegedUser(auth.user);

  const safeActiveCalls: ZadarmaActiveCall[] = [];
  for (const c of rawActiveCalls) {
    const vMatch = resolveVaultMatchForCall(vaultIndex, c);
    if (!vMatch) {
      if (!isSupervisor && c.staffUserId && c.staffUserId !== auth.user.id) continue;
      safeActiveCalls.push(c);
      continue;
    }
    if (privileged) {
      safeActiveCalls.push({ ...c, vaultId: vMatch.id, vaultLocked: true });
      continue;
    }
    if (!canUserAccessVaultLead(vMatch, auth.user)) continue;
    const maskedLabel = buildHardMaskedVaultName(vMatch);
    safeActiveCalls.push({
      ...c,
      callerNumber: isInternalShortExt(c.callerNumber) ? c.callerNumber : VAULT_HARD_MASK_PHONE,
      destinationNumber: isInternalShortExt(c.destinationNumber) ? c.destinationNumber : VAULT_HARD_MASK_PHONE,
      calledDid: undefined,
      matchedContactName: maskedLabel,
      matchedLeadId: undefined,
      matchedCaseRef: vMatch.vaultCode,
      vaultId: vMatch.id,
      vaultLocked: true,
    });
  }

  const safeCalls: ZadarmaCdrRecord[] = [];
  for (const r of rawCalls) {
    const vMatch = resolveVaultMatchForCall(vaultIndex, r);
    if (!vMatch) {
      if (!isSupervisor && r.staffUserId !== auth.user.id) continue;
      safeCalls.push(r);
      continue;
    }
    if (privileged) {
      safeCalls.push({ ...r, vaultId: vMatch.id, vaultLocked: true });
      continue;
    }
    if (!canUserAccessVaultLead(vMatch, auth.user)) continue;
    const maskedLabel = buildHardMaskedVaultName(vMatch);
    safeCalls.push({
      ...r,
      callerNumber: isInternalShortExt(r.callerNumber) ? r.callerNumber : VAULT_HARD_MASK_PHONE,
      destinationNumber: isInternalShortExt(r.destinationNumber) ? r.destinationNumber : VAULT_HARD_MASK_PHONE,
      remoteNumber: VAULT_HARD_MASK_PHONE,
      remoteName: maskedLabel,
      calledDid: undefined,
      matchedLeadId: undefined,
      matchedCaseRef: vMatch.vaultCode,
      vaultId: vMatch.id,
      vaultLocked: true,
      notes: r.notes ? redactVaultSecretsFromText(r.notes, vMatch) : undefined,
    });
  }

  return NextResponse.json(
    {
      activeCalls: safeActiveCalls,
      calls: safeCalls,
      syncedCount,
      syncError,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * PATCH /api/v1/pbx/calls
 * Updates CDR notes / outcome / caseRef, or adds/removes a caller from the Cloud PBX blacklist (Owner/Admin).
 */
export async function PATCH(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  try {
    const body = (await req.json()) as {
      action?: 'update_cdr' | 'blacklist_add' | 'blacklist_remove';
      id?: string;
      pbxCallId?: string;
      notes?: string;
      outcome?: string;
      matchedCaseRef?: string;
      phone?: string;
    };

    if (body.action === 'blacklist_add' || body.action === 'blacklist_remove') {
      if (!isVaultPrivilegedUser(auth.user)) {
        return NextResponse.json(
          { error: 'FORBIDDEN: Cloud PBX blacklist is restricted to Owners & Office Admin.' },
          { status: 403 },
        );
      }
      const phoneE164 = normalizePhoneE164(body.phone || '');
      if (!phoneE164) return NextResponse.json({ error: 'Valid phone number required.' }, { status: 400 });
      const { config } = await resolveZadarmaCredentials();
      const set = new Set(config.blacklist || []);
      if (body.action === 'blacklist_add') set.add(phoneE164);
      else set.delete(phoneE164);
      const saved = await saveZadarmaConfig({ blacklist: [...set] }, auth.user.id);
      return NextResponse.json({ ok: true, blacklist: saved.blacklist });
    }

    const idOrCall = clampString(body.id || body.pbxCallId || '', 100);
    if (!idOrCall) return NextResponse.json({ error: 'Call id is required.' }, { status: 400 });

    const [cdrs, vaultIdx] = await Promise.all([listZadarmaCdrs(300), buildVaultPhoneIndex()]);
    const existing = cdrs.find((c) => c.id === idOrCall || c.pbxCallId === idOrCall);
    if (!existing) return NextResponse.json({ error: 'Call record not found.' }, { status: 404 });

    const vMatch = resolveVaultMatchForCall(vaultIdx, existing);
    const privileged = isVaultPrivilegedUser(auth.user);
    if (vMatch && !privileged && !canUserAccessVaultLead(vMatch, auth.user)) {
      return NextResponse.json({ error: 'FORBIDDEN: Call record is restricted.' }, { status: 403 });
    }

    const updated = await updateZadarmaCdrMeta(
      idOrCall,
      {
        notes: typeof body.notes === 'string' ? body.notes : undefined,
        outcome: typeof body.outcome === 'string' ? body.outcome : undefined,
        matchedCaseRef:
          vMatch && !privileged
            ? undefined
            : typeof body.matchedCaseRef === 'string'
              ? body.matchedCaseRef
              : undefined,
      },
      auth.user.id,
    );
    if (!updated) return NextResponse.json({ error: 'Call record not found.' }, { status: 404 });

    const safeUpdated =
      vMatch && !privileged
        ? {
            ...updated,
            callerNumber: isInternalShortExt(updated.callerNumber) ? updated.callerNumber : VAULT_HARD_MASK_PHONE,
            destinationNumber: isInternalShortExt(updated.destinationNumber)
              ? updated.destinationNumber
              : VAULT_HARD_MASK_PHONE,
            remoteNumber: VAULT_HARD_MASK_PHONE,
            remoteName: buildHardMaskedVaultName(vMatch),
            calledDid: undefined,
            matchedLeadId: undefined,
            matchedCaseRef: vMatch.vaultCode,
            vaultId: vMatch.id,
            vaultLocked: true,
            notes: updated.notes ? redactVaultSecretsFromText(updated.notes, vMatch) : undefined,
          }
        : updated;

    return NextResponse.json({ ok: true, call: safeUpdated });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update call record.' },
      { status: 400 },
    );
  }
}
