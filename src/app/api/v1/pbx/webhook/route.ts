import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { broadcastLive } from '@/lib/live/broadcast';
import { ingestDailyEnquiry } from '@/lib/pipeline/service';
import { verifyZadarmaWebhookSignature } from '@/lib/zadarma/client';
import {
  attachRecordingToZadarmaCdr,
  findStaffByZadarmaExtension,
  matchPhoneInBetterwayCrm,
  normalizePhoneE164,
  phoneMatchTail,
  removeZadarmaActiveCall,
  resolveStaffZadarmaExtension,
  resolveZadarmaCredentials,
  upsertZadarmaActiveCall,
  upsertZadarmaCdr,
  type ZadarmaCdrRecord,
} from '@/lib/zadarma/store';
import {
  appendExternalLineMessage,
  attachRecordingToExternalThread,
} from '@/lib/comms/external-lines';
import {
  buildHardMaskedVaultName,
  findVaultLeadByPhone,
  type VaultLeadRecord,
} from '@/lib/vault/lead-vault';

/**
 * Cloud PBX Real-Time Webhook Endpoint (`/api/v1/pbx/webhook`)
 *
 *  - GET  ?zd_echo=<token> -> Echoes `<token>` as plain text for webhook ownership verification.
 *  - POST (application/x-www-form-urlencoded) -> Verifies HMAC-SHA1 `Signature` header,
 *    matches incoming/outgoing calls against the Confidential Lead Vault FIRST (then Betterway CRM),
 *    auto-routes returning borrowers to their assigned advisor extension, returns Vault Alias as
 *    `caller_name` for Vault Leads, pushes live screen-pops (without ever broadcasting raw phone
 *    digits!), persists CDRs, attaches cloud recordings, and logs inbound SMS.
 */

export async function GET(req: Request) {
  const url = new URL(req.url);
  const echo = url.searchParams.get('zd_echo');
  if (echo !== null) {
    // Zadarma's check sends a short token; echo only safe characters so the endpoint cannot be
    // used to serve arbitrary text from this domain.
    return new NextResponse(echo.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 128), {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  return NextResponse.json(
    { ok: true, service: 'betterway-inside-pbx-webhook', ready: true },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

async function broadcastPbxCallPing(
  targetUserIds: string[],
  pbxCallId: string,
  vaultLead: VaultLeadRecord | null,
): Promise<void> {
  try {
    const db = await getSupabaseAdmin();
    const { data: users } = await db.from('users').select('id,role').eq('active', true);
    const active = (users ?? []) as Array<{ id: string; role: string }>;
    const adminIds = active
      .filter((u) => u.role === 'OWNER' || u.role === 'OFFICE_ADMIN')
      .map((u) => u.id);

    let recipients: string[];
    if (vaultLead) {
      // HARDCODED VAULT ISOLATION: ONLY Owners, Office Admin & explicitly shared staff receive the ping
      recipients = Array.from(
        new Set([
          ...adminIds,
          ...(vaultLead.sharedWithUserIds || []),
          ...(vaultLead.assignedTo ? [vaultLead.assignedTo] : []),
        ]),
      );
    } else {
      recipients = Array.from(new Set([...targetUserIds, ...adminIds]));
    }
    if (recipients.length === 0) return;
    await broadcastLive(recipients, 'call', { callId: pbxCallId });
    await broadcastLive(recipients, 'data', { areas: 'pbx,external_lines,lead_vault' });
  } catch {
    /* best-effort live ping */
  }
}

function mapDispositionToStatus(disposition: string, durationSec: number): ZadarmaCdrRecord['status'] {
  const d = disposition.toLowerCase().trim();
  if (d === 'answered' || durationSec > 0) return 'ANSWERED';
  if (d === 'busy') return 'BUSY';
  if (d === 'cancel' || d === 'no answer' || d === 'unallocated number') return 'MISSED';
  if (d === 'voicemail' || d === 'answered_voicemail') return 'VOICEMAIL';
  return 'FAILED';
}

export async function POST(req: Request) {
  const { creds, config } = await resolveZadarmaCredentials();
  if (!creds?.apiSecret) {
    return NextResponse.json(
      { error: 'Cloud PBX credentials not configured on server.' },
      { status: 503 },
    );
  }

  const rawText = await req.text();
  const params = new URLSearchParams(rawText);
  const fields: Record<string, string> = {};
  params.forEach((value, key) => {
    fields[key] = value;
  });

  if (fields.zd_echo !== undefined) {
    return new NextResponse(fields.zd_echo, {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  const event = (fields.event || '').trim().toUpperCase();
  const sigHeader = req.headers.get('signature') || req.headers.get('Signature');

  if (!event || !verifyZadarmaWebhookSignature(event, fields, sigHeader, creds.apiSecret)) {
    return NextResponse.json({ error: 'Invalid Cloud PBX webhook signature.' }, { status: 401 });
  }

  const pbxCallId = fields.pbx_call_id || `pbx_${Date.now().toString(36)}`;
  const callerRaw = fields.caller_id || '';
  const calledDid = fields.called_did || '';
  const destinationRaw = fields.destination || '';
  const internalRaw = fields.internal || '';
  const callStart = fields.call_start || new Date().toISOString();
  const durationSec = Math.max(0, Math.round(Number(fields.duration || 0) || 0));
  const disposition = fields.disposition || '';
  const isRecorded = fields.is_recorded === '1' || fields.is_recorded === 'true';
  const callIdWithRec = fields.call_id_with_rec || '';

  // 1. NOTIFY_START: Inbound call arrives at PBX
  if (event === 'NOTIFY_START') {
    const callerE164 = normalizePhoneE164(callerRaw) || callerRaw;
    const callerTail = phoneMatchTail(callerE164);

    if (callerTail && (config.blacklist || []).some((b) => phoneMatchTail(b) === callerTail)) {
      return NextResponse.json({ redirect: 'blacklist' });
    }

    // Check Confidential Lead Vault FIRST so Vault Leads are NEVER leaked or duplicated into public CRM
    const vaultMatch = await findVaultLeadByPhone(callerE164).catch(() => null);
    const crmMatch = vaultMatch ? null : await matchPhoneInBetterwayCrm(callerE164).catch(() => null);

    let redirectExt: string | undefined;
    let targetUserId: string | undefined;
    let targetStaffName: string | undefined;

    const assignedOwnerId = vaultMatch?.assignedTo || crmMatch?.assignedUserId;
    if (config.autoRouteToAdvisor && assignedOwnerId) {
      const resolvedExt = resolveStaffZadarmaExtension(config, assignedOwnerId);
      if (resolvedExt.assigned) {
        redirectExt = resolvedExt.ext;
        targetUserId = assignedOwnerId;
        targetStaffName = resolvedExt.displayName;
      }
    }

    await upsertZadarmaActiveCall({
      pbxCallId,
      direction: 'INBOUND',
      callerNumber: callerE164,
      destinationNumber: calledDid || config.defaultDid || '',
      calledDid,
      extension: redirectExt || config.defaultFallbackExt || '100',
      staffUserId: targetUserId,
      staffName: targetStaffName,
      state: 'RINGING',
      matchedContactName: vaultMatch?.clientName || crmMatch?.contactName,
      matchedLeadId: crmMatch?.leadId,
      matchedCaseRef: vaultMatch?.vaultCode || crmMatch?.caseRef,
      vaultId: vaultMatch?.id,
      vaultLocked: Boolean(vaultMatch),
      startedAt: callStart,
      updatedAtMs: Date.now(),
    });

    await broadcastPbxCallPing(targetUserId ? [targetUserId] : [], pbxCallId, vaultMatch);

    const routingPayload: Record<string, string | number> = {};
    if (vaultMatch) {
      // HARDCODED VAULT SHIELD: even PBX IP phone Caller ID shows opaque Vault Alias, NEVER real name!
      routingPayload.caller_name = buildHardMaskedVaultName(vaultMatch).slice(0, 60);
    } else if (crmMatch?.contactName) {
      routingPayload.caller_name = crmMatch.contactName.slice(0, 60);
    }
    if (redirectExt) {
      routingPayload.redirect = redirectExt;
      routingPayload.return_timeout = 20;
    }

    return NextResponse.json(routingPayload);
  }

  // 2. NOTIFY_INTERNAL: Ringing a specific internal PBX extension
  if (event === 'NOTIFY_INTERNAL') {
    const callerE164 = normalizePhoneE164(callerRaw) || callerRaw;
    const staff = findStaffByZadarmaExtension(config, internalRaw);
    const vaultMatch = await findVaultLeadByPhone(callerE164).catch(() => null);
    const crmMatch = vaultMatch ? null : await matchPhoneInBetterwayCrm(callerE164).catch(() => null);

    await upsertZadarmaActiveCall({
      pbxCallId,
      direction: 'INBOUND',
      callerNumber: callerE164,
      destinationNumber: calledDid || '',
      calledDid,
      extension: staff?.ext || internalRaw || config.defaultFallbackExt || '100',
      staffUserId: staff?.userId,
      staffName: staff?.name,
      state: 'RINGING',
      matchedContactName: vaultMatch?.clientName || crmMatch?.contactName,
      matchedLeadId: crmMatch?.leadId,
      matchedCaseRef: vaultMatch?.vaultCode || crmMatch?.caseRef,
      vaultId: vaultMatch?.id,
      vaultLocked: Boolean(vaultMatch),
      startedAt: callStart,
      updatedAtMs: Date.now(),
    });

    await broadcastPbxCallPing(staff?.userId ? [staff.userId] : [], pbxCallId, vaultMatch);
    return NextResponse.json({ ok: true });
  }

  // 3. NOTIFY_OUT_START: Outbound call initiated from a staff extension
  if (event === 'NOTIFY_OUT_START') {
    const destE164 = normalizePhoneE164(destinationRaw) || destinationRaw;
    const staff = findStaffByZadarmaExtension(config, internalRaw);
    const isInternalCall = /^\d{2,4}$/.test(destinationRaw);
    const vaultMatch = isInternalCall ? null : await findVaultLeadByPhone(destE164).catch(() => null);
    const crmMatch = isInternalCall || vaultMatch ? null : await matchPhoneInBetterwayCrm(destE164).catch(() => null);

    await upsertZadarmaActiveCall({
      pbxCallId,
      direction: isInternalCall ? 'INTERNAL' : 'OUTBOUND',
      callerNumber: staff?.ext || internalRaw,
      destinationNumber: destE164,
      extension: staff?.ext || internalRaw,
      staffUserId: staff?.userId,
      staffName: staff?.name,
      state: 'RINGING',
      matchedContactName: vaultMatch?.clientName || crmMatch?.contactName,
      matchedLeadId: crmMatch?.leadId,
      matchedCaseRef: vaultMatch?.vaultCode || crmMatch?.caseRef,
      vaultId: vaultMatch?.id,
      vaultLocked: Boolean(vaultMatch),
      startedAt: callStart,
      updatedAtMs: Date.now(),
    });

    await broadcastPbxCallPing(staff?.userId ? [staff.userId] : [], pbxCallId, vaultMatch);
    return NextResponse.json({ ok: true });
  }

  // 4. NOTIFY_ANSWER: Call answered
  if (event === 'NOTIFY_ANSWER') {
    const callerE164 = normalizePhoneE164(callerRaw) || callerRaw;
    const destE164 = normalizePhoneE164(destinationRaw) || destinationRaw;
    const staff = findStaffByZadarmaExtension(config, internalRaw || destinationRaw || callerRaw);
    const remoteNum = /^\d{2,4}$/.test(callerRaw) ? destE164 : callerE164;
    const vaultMatch = await findVaultLeadByPhone(remoteNum).catch(() => null);
    const crmMatch = vaultMatch ? null : await matchPhoneInBetterwayCrm(remoteNum).catch(() => null);

    await upsertZadarmaActiveCall({
      pbxCallId,
      direction: /^\d{2,4}$/.test(callerRaw) ? 'OUTBOUND' : 'INBOUND',
      callerNumber: callerE164,
      destinationNumber: destE164,
      calledDid,
      extension: staff?.ext || internalRaw || config.defaultFallbackExt || '100',
      staffUserId: staff?.userId,
      staffName: staff?.name,
      state: 'ANSWERED',
      matchedContactName: vaultMatch?.clientName || crmMatch?.contactName,
      matchedLeadId: crmMatch?.leadId,
      matchedCaseRef: vaultMatch?.vaultCode || crmMatch?.caseRef,
      vaultId: vaultMatch?.id,
      vaultLocked: Boolean(vaultMatch),
      startedAt: callStart,
      answeredAt: new Date().toISOString(),
      updatedAtMs: Date.now(),
    });

    await broadcastPbxCallPing(staff?.userId ? [staff.userId] : [], pbxCallId, vaultMatch);
    return NextResponse.json({ ok: true });
  }

  // 5. NOTIFY_END & NOTIFY_OUT_END: Call finished -> log CDR & Unified External Line card
  if (event === 'NOTIFY_END' || event === 'NOTIFY_OUT_END') {
    await removeZadarmaActiveCall(pbxCallId);

    const isOutbound = event === 'NOTIFY_OUT_END';
    const isInternalCall = isOutbound && /^\d{2,4}$/.test(destinationRaw);
    const remoteRaw = isOutbound ? destinationRaw : callerRaw;
    const remoteE164 = isInternalCall ? `Ext ${remoteRaw}` : normalizePhoneE164(remoteRaw) || remoteRaw;
    const staff = findStaffByZadarmaExtension(config, internalRaw);
    const status = mapDispositionToStatus(disposition, durationSec);

    const vaultMatch = isInternalCall ? null : await findVaultLeadByPhone(remoteE164).catch(() => null);
    let crmMatch = isInternalCall || vaultMatch ? null : await matchPhoneInBetterwayCrm(remoteE164).catch(() => null);

    // NEVER auto-create a public CRM lead if the caller is ALREADY in the Confidential Lead Vault!
    if (!isInternalCall && !vaultMatch && !crmMatch && config.autoCreateLeadOnUnknownCall && !isOutbound && remoteE164.startsWith('+')) {
      const created = await ingestDailyEnquiry({
        contactName: `Inbound Caller ${remoteE164.slice(-4)}`,
        contactPhone: remoteE164,
        sourceChannel: 'Cloud PBX Call',
        notes: `Auto-logged from Cloud PBX inbound call (DID ${calledDid || config.defaultDid || 'Main Line'}, Ext ${staff?.ext || internalRaw || '100'}, status: ${status}).`,
        dedupeWindowMinutes: 120,
      }).catch(() => null);
      if (created) {
        crmMatch = {
          contactName: created.contact_name,
          leadId: created.id,
          caseRef: created.reference_code,
          assignedUserId: created.assigned_to ?? undefined,
          sourceTable: 'leads',
        };
      }
    }

    const cdr: ZadarmaCdrRecord = {
      id: `PBX-${pbxCallId.replace(/[^A-Za-z0-9]/g, '').slice(-12) || Date.now().toString(36).toUpperCase()}`,
      pbxCallId,
      callIdWithRec: callIdWithRec || undefined,
      direction: isInternalCall ? 'INTERNAL' : isOutbound ? 'OUTBOUND' : 'INBOUND',
      callerNumber: isOutbound ? staff?.ext || internalRaw : remoteE164,
      destinationNumber: isOutbound ? remoteE164 : calledDid || staff?.ext || internalRaw,
      remoteNumber: remoteE164,
      remoteName: vaultMatch?.clientName || crmMatch?.contactName || remoteE164,
      calledDid: calledDid || undefined,
      extension: staff?.ext || internalRaw || config.defaultFallbackExt || '100',
      staffUserId: staff?.userId,
      staffName: staff?.name,
      disposition: disposition || status.toLowerCase(),
      status,
      durationSec,
      hasRecording: Boolean(isRecorded || callIdWithRec),
      startedAt: callStart,
      endedAt: new Date().toISOString(),
      matchedLeadId: crmMatch?.leadId,
      matchedCaseRef: vaultMatch?.vaultCode || crmMatch?.caseRef,
      vaultId: vaultMatch?.id,
      vaultLocked: Boolean(vaultMatch),
      source: 'WEBHOOK',
    };
    await upsertZadarmaCdr(cdr);

    if (!isInternalCall && remoteE164) {
      const mins = Math.floor(durationSec / 60);
      const secs = durationSec % 60;
      const durText = durationSec > 0 ? `${mins}:${String(secs).padStart(2, '0')}` : '0:00';
      const label =
        status === 'MISSED'
          ? `Missed ${isOutbound ? 'outbound' : 'inbound'} call (Ext ${cdr.extension})`
          : `${isOutbound ? 'Outbound' : 'Inbound'} call · ${status} · ${durText} (Ext ${cdr.extension})`;

      await appendExternalLineMessage({
        phone: remoteE164,
        contactName: vaultMatch?.clientName || crmMatch?.contactName,
        channel: 'PBX_CALL',
        direction: isOutbound ? 'OUTBOUND' : 'INBOUND',
        body: label,
        senderName: isOutbound
          ? staff?.name || `Ext ${cdr.extension}`
          : vaultMatch?.clientName || crmMatch?.contactName || remoteE164,
        senderUserId: isOutbound ? staff?.userId : undefined,
        externalId: `pbx_end:${pbxCallId}`,
        status: status === 'ANSWERED' ? 'answered' : 'missed',
        leadId: crmMatch?.leadId,
        caseRef: vaultMatch?.vaultCode || crmMatch?.caseRef,
        vaultId: vaultMatch?.id,
        assignedUserId: vaultMatch?.assignedTo || staff?.userId || crmMatch?.assignedUserId,
        callMeta: {
          pbxCallId,
          callIdWithRec: callIdWithRec || undefined,
          extension: cdr.extension,
          durationSec,
          disposition: cdr.disposition,
          calledDid: calledDid || undefined,
          hasRecording: cdr.hasRecording,
        },
      }).catch(() => undefined);
    }

    await broadcastPbxCallPing(staff?.userId ? [staff.userId] : [], pbxCallId, vaultMatch);
    return NextResponse.json({ ok: true });
  }

  // 6. NOTIFY_RECORD: Cloud call recording ready
  if (event === 'NOTIFY_RECORD' && pbxCallId && callIdWithRec) {
    const updatedCdr = await attachRecordingToZadarmaCdr(pbxCallId, callIdWithRec);
    const vaultMatch = updatedCdr?.remoteNumber
      ? await findVaultLeadByPhone(updatedCdr.remoteNumber).catch(() => null)
      : null;
    if (updatedCdr && updatedCdr.direction !== 'INTERNAL' && updatedCdr.remoteNumber) {
      await attachRecordingToExternalThread(updatedCdr.remoteNumber, pbxCallId, callIdWithRec).catch(() => undefined);
    }
    await broadcastPbxCallPing(updatedCdr?.staffUserId ? [updatedCdr.staffUserId] : [], pbxCallId, vaultMatch);
    return NextResponse.json({ ok: true });
  }

  // 7. SMS: Inbound SMS on Cloud PBX direct number
  if (event === 'SMS' && fields.result) {
    try {
      const sms = JSON.parse(fields.result) as {
        caller_id?: string;
        caller_did?: string;
        text?: string;
      };
      const senderPhone = normalizePhoneE164(sms.caller_id || '') || sms.caller_id || '';
      const smsText = String(sms.text || '').trim();
      if (senderPhone && smsText) {
        const vaultMatch = await findVaultLeadByPhone(senderPhone).catch(() => null);
        await appendExternalLineMessage({
          phone: senderPhone,
          contactName: vaultMatch?.clientName,
          channel: 'PBX_SMS',
          direction: 'INBOUND',
          body: smsText,
          senderName: vaultMatch?.clientName || senderPhone,
          externalId: `pbx_sms_${Date.now().toString(36)}_${senderPhone.slice(-4)}`,
          status: 'delivered',
          caseRef: vaultMatch?.vaultCode,
          vaultId: vaultMatch?.id,
          assignedUserId: vaultMatch?.assignedTo,
        });
      }
    } catch {
      /* ignore malformed SMS payload */
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: true, event });
}
