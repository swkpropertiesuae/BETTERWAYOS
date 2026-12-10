import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { clampString } from '@/lib/security/guards';
import { zadarmaApi } from '@/lib/zadarma/client';
import { normalizePhoneE164, resolveZadarmaCredentials } from '@/lib/zadarma/store';
import {
  appendExternalLineMessage,
  serializeExternalDetailForUser,
} from '@/lib/comms/external-lines';
import {
  appendVaultLeadActivity,
  buildVaultPhoneIndex,
  canUserAccessVaultLead,
  findVaultLeadByIdOrToken,
  findVaultLeadByPhone,
  isVaultPrivilegedUser,
  redactVaultSecretsFromText,
  type VaultLeadRecord,
} from '@/lib/vault/lead-vault';

/**
 * POST /api/v1/pbx/sms
 * Sends a real outbound external SMS via Cloud PBX and logs it into the contact's
 * unified External Lines conversation thread inside Betterway Inside.
 *
 * HARDCODED LEAD VAULT BLIND SMS:
 *  - Accepts `{ vaultId }` (or `number: 'vault:VLT-...'`) so the browser NEVER touches
 *    a Vault Lead's real phone number.
 *  - Returns a hard-masked thread & message payload to non-Owner / non-Admin staff.
 */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  try {
    const body = (await req.json()) as {
      vaultId?: string;
      number?: string;
      message?: string;
      contactName?: string;
      callerId?: string;
      caseRef?: string;
    };

    const privileged = isVaultPrivilegedUser(auth.user);
    const rawNumber = clampString(body.number || '', 48);
    const vaultToken =
      clampString(body.vaultId || '', 60) ||
      (/^(?:vault:|VLT-)/i.test(rawNumber) ? rawNumber : '');

    let vaultLead: VaultLeadRecord | null = null;
    if (vaultToken) {
      vaultLead = await findVaultLeadByIdOrToken(vaultToken);
      if (!vaultLead) {
        return NextResponse.json({ error: 'Confidential Vault Lead not found.' }, { status: 404 });
      }
      if (!canUserAccessVaultLead(vaultLead, auth.user)) {
        return NextResponse.json(
          { error: 'FORBIDDEN: This Confidential Vault Lead has not been shared with you.' },
          { status: 403 },
        );
      }
    }

    const phoneE164 = vaultLead ? vaultLead.rawPhone : normalizePhoneE164(rawNumber);
    const text = clampString(body.message || '', 1200);
    if (!phoneE164 || phoneE164.length < 8) {
      return NextResponse.json({ error: 'Valid destination phone number is required.' }, { status: 400 });
    }
    if (!text) {
      return NextResponse.json({ error: 'SMS message body is required.' }, { status: 400 });
    }

    if (!vaultLead) {
      let matched: Awaited<ReturnType<typeof findVaultLeadByPhone>> = null;
      try {
        matched = await findVaultLeadByPhone(phoneE164);
      } catch {
        if (!isVaultPrivilegedUser(auth.user)) {
          return NextResponse.json(
            { error: 'VAULT_SHIELD_UNAVAILABLE: Unable to verify Lead Vault privacy shield.' },
            { status: 503 },
          );
        }
      }
      if (matched) {
        vaultLead = matched;
        if (!canUserAccessVaultLead(matched, auth.user)) {
          return NextResponse.json(
            { error: 'FORBIDDEN: This number is locked inside the Confidential Lead Vault.' },
            { status: 403 },
          );
        }
      }
    }

    const { creds, config } = await resolveZadarmaCredentials();
    if (!creds) {
      return NextResponse.json(
        {
          ok: false,
          unconfigured: true,
          error: 'Cloud PBX credentials are not configured. Connect Cloud PBX in Inside Setup to send SMS.',
        },
        { status: 503 },
      );
    }

    const callerId = clampString(body.callerId || config.smsCallerId || '', 32) || undefined;
    const smsRes = await zadarmaApi.sendSms(creds, {
      number: phoneE164.replace(/^\+/, ''),
      message: text,
      callerId,
    });

    const { thread, message } = await appendExternalLineMessage({
      phone: phoneE164,
      contactName: vaultLead ? vaultLead.clientName : clampString(body.contactName || '', 120) || undefined,
      channel: 'PBX_SMS',
      direction: 'OUTBOUND',
      body: text,
      senderName: auth.user.name,
      senderUserId: auth.user.id,
      externalId: `pbx_sms_out_${Date.now().toString(36)}`,
      status: 'sent',
      caseRef: vaultLead?.vaultCode || clampString(body.caseRef || '', 60) || undefined,
      vaultId: vaultLead?.id,
      assignedUserId: vaultLead?.assignedTo || auth.user.id,
      actorId: auth.user.id,
    });

    if (vaultLead) {
      await appendVaultLeadActivity(vaultLead.id, {
        actorId: auth.user.id,
        actorName: auth.user.name,
        action: 'BLIND_SMS',
        note: `Sent masked Cloud PBX SMS (${text.slice(0, 80)}).`,
      }).catch(() => undefined);
    }

    await logAudit(auth.user, 'pbx_sms', message.id, 'PBX_SMS_SENT', {
      to: vaultLead ? vaultLead.vaultCode : phoneE164,
      vaultLocked: Boolean(vaultLead),
      segments: smsRes.messages ?? 1,
      cost: smsRes.cost ?? null,
    });

    const vaultIdx = await buildVaultPhoneIndex();
    const safeThread = serializeExternalDetailForUser(thread, auth.user, vaultIdx);
    const safeMessage =
      vaultLead && !privileged
        ? { ...message, body: redactVaultSecretsFromText(message.body, vaultLead) }
        : message;

    return NextResponse.json(
      {
        ok: true,
        thread: safeThread,
        message: safeMessage,
        cost: smsRes.cost ?? null,
        currency: smsRes.currency ?? null,
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : 'Cloud PBX SMS dispatch failed.';
    return NextResponse.json(
      { ok: false, error: rawMsg.replace(/zadarma/gi, 'Cloud PBX') },
      { status: 400 },
    );
  }
}
