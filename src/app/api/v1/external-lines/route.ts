import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { ingestDailyEnquiry } from '@/lib/pipeline/service';
import { clampString } from '@/lib/security/guards';
import { zadarmaApi } from '@/lib/zadarma/client';
import { normalizePhoneE164, resolveZadarmaCredentials } from '@/lib/zadarma/store';
import { sendWhatsAppCloudText } from '@/lib/comms/whatsapp-cloud';
import {
  appendExternalLineMessage,
  getExternalThread,
  listExternalThreads,
  serializeExternalDetailForUser,
  serializeExternalSummaryForUser,
  updateExternalThreadMeta,
  type ExternalThreadDetail,
} from '@/lib/comms/external-lines';
import {
  appendVaultLeadActivity,
  buildHardMaskedVaultName,
  buildVaultPhoneIndex,
  canUserAccessVaultLead,
  findVaultLeadByIdOrToken,
  findVaultLeadByPhone,
  isVaultPrivilegedUser,
  VAULT_HARD_MASK_PHONE,
  type VaultLeadRecord,
} from '@/lib/vault/lead-vault';

/**
 * GET /api/v1/external-lines
 * - Without `?phone=`: lists unified External Line threads visible to the signed-in user.
 * - With `?phone=<phoneOrVaultToken>`: returns that thread's chronological timeline (WhatsApp + PBX Calls + PBX SMS + Notes).
 *
 * HARDCODED LEAD VAULT SHIELD:
 *  - Accepts `vault:VLT-...` or `VLT-...` tokens so the browser NEVER touches a Vault Lead's real number.
 *  - Non-Owner / non-Admin staff NEVER see unshared Vault Lead threads, and shared Vault Lead
 *    threads have `phoneKey: 'vault:<id>'`, `phoneE164: '••••••••••••'`, masked alias, and redacted bodies.
 */
const EXTERNAL_LINE_ROLES = new Set(['OWNER', 'OFFICE_ADMIN', 'TEAM_MANAGER', 'OPERATIONS_MANAGER', 'ADVISOR']);
const EXTERNAL_LINE_FULL_ROLES = new Set(['OWNER', 'OFFICE_ADMIN', 'TEAM_MANAGER', 'OPERATIONS_MANAGER']);

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!EXTERNAL_LINE_ROLES.has(auth.user.role)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: External client messaging lines are restricted to mortgage sales & operations.' },
      { status: 403 },
    );
  }

  const url = new URL(req.url);
  const phoneParam = (url.searchParams.get('phone') || '').trim();
  let vaultIdx: Awaited<ReturnType<typeof buildVaultPhoneIndex>>;
  try {
    vaultIdx = await buildVaultPhoneIndex();
  } catch {
    return NextResponse.json({ error: 'Vault shield unavailable. Please retry.' }, { status: 503 });
  }
  const privileged = isVaultPrivilegedUser(auth.user);
  const canSeeAllNonVault = EXTERNAL_LINE_FULL_ROLES.has(auth.user.role);

  if (phoneParam) {
    let vaultLead: VaultLeadRecord | null = null;
    if (/^(?:vault:|VLT-)/i.test(phoneParam)) {
      vaultLead = await findVaultLeadByIdOrToken(phoneParam);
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

    const lookupPhone = vaultLead ? vaultLead.rawPhone : phoneParam;
    const rawThread = await getExternalThread(lookupPhone);

    if (!rawThread) {
      // If opening a brand-new shared Vault Lead thread with zero messages yet, return a ready-to-chat masked skeleton!
      if (vaultLead) {
        const emptyDetail: ExternalThreadDetail = {
          phoneKey: privileged ? vaultLead.rawPhone.replace(/[^0-9A-Za-z]/g, '') : `vault:${vaultLead.id}`,
          phoneE164: privileged ? vaultLead.rawPhone : VAULT_HARD_MASK_PHONE,
          displayName: privileged ? vaultLead.clientName : buildHardMaskedVaultName(vaultLead),
          channelsUsed: [],
          lastChannel: 'WHATSAPP',
          lastMessageAt: vaultLead.updatedAt,
          lastMessagePreview: 'Ready for private masked outreach',
          unreadCount: 0,
          assignedUserId: vaultLead.assignedTo,
          caseRef: vaultLead.vaultCode,
          vaultId: vaultLead.id,
          vaultLocked: true,
          status: 'OPEN',
          createdAt: vaultLead.createdAt,
          messages: [],
        };
        return NextResponse.json({ thread: emptyDetail }, { headers: { 'Cache-Control': 'no-store' } });
      }
      return NextResponse.json({ thread: null }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const safeThread = serializeExternalDetailForUser(rawThread, auth.user, vaultIdx);
    if (!safeThread) {
      return NextResponse.json(
        { error: 'FORBIDDEN: This conversation belongs to a Confidential Vault Lead.' },
        { status: 403 },
      );
    }
    if (!canSeeAllNonVault && !safeThread.vaultLocked && safeThread.assignedUserId && safeThread.assignedUserId !== auth.user.id) {
      return NextResponse.json(
        { error: 'FORBIDDEN: This conversation is assigned to another advisor.' },
        { status: 403 },
      );
    }
    return NextResponse.json({ thread: safeThread }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const allThreads = await listExternalThreads();
  const visibleThreads = allThreads
    .map((t) => serializeExternalSummaryForUser(t, auth.user, vaultIdx))
    .filter((t): t is NonNullable<typeof t> => Boolean(t))
    .filter((t) => canSeeAllNonVault || t.vaultLocked || !t.assignedUserId || t.assignedUserId === auth.user.id);

  const totalUnread = visibleThreads.reduce((sum, t) => sum + (t.unreadCount || 0), 0);
  return NextResponse.json(
    { threads: visibleThreads, totalUnread },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * POST /api/v1/external-lines
 * Unified outbound composer & CRM lead creator for External Lines:
 *  - mode: 'WHATSAPP' -> sends via WhatsApp Business Cloud API v21.0 (NEVER exposes wa.me/<digits> for Vault Leads!)
 *  - mode: 'PBX_SMS' (or legacy 'ZADARMA_SMS') -> sends real SMS via Cloud PBX
 *  - mode: 'INTERNAL_NOTE' -> saves private internal advisor whisper note (never sent externally)
 *  - mode: 'CREATE_LEAD' -> creates a Betterway CRM Lead (HARDCODED BLOCKED for non-Owner/Admin on Vault Leads!)
 */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!EXTERNAL_LINE_ROLES.has(auth.user.role)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: External client messaging lines are restricted to mortgage sales & operations.' },
      { status: 403 },
    );
  }

  try {
    const body = (await req.json()) as {
      mode?: 'WHATSAPP' | 'PBX_SMS' | 'ZADARMA_SMS' | 'INTERNAL_NOTE' | 'CREATE_LEAD';
      vaultId?: string;
      phone?: string;
      contactName?: string;
      text?: string;
      caseRef?: string;
      allowFallbackLog?: boolean;
    };

    const rawMode = body.mode || 'WHATSAPP';
    const mode = rawMode === 'ZADARMA_SMS' ? 'PBX_SMS' : rawMode;
    const privileged = isVaultPrivilegedUser(auth.user);

    const rawPhoneInput = clampString(body.phone || '', 48);
    const vaultToken =
      clampString(body.vaultId || '', 60) ||
      (/^(?:vault:|VLT-)/i.test(rawPhoneInput) ? rawPhoneInput : '');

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

    const phoneE164 = vaultLead ? vaultLead.rawPhone : normalizePhoneE164(rawPhoneInput);
    if (!phoneE164 || phoneE164.length < 7) {
      return NextResponse.json(
        { error: 'Enter a valid external phone number (e.g. +971 50 123 4567).' },
        { status: 400 },
      );
    }

    if (!vaultLead) {
      let matched: VaultLeadRecord | null = null;
      try {
        matched = await findVaultLeadByPhone(phoneE164);
      } catch {
        if (!privileged) {
          return NextResponse.json({ error: 'Vault shield unavailable. Please retry.' }, { status: 503 });
        }
      }
      if (matched) {
        vaultLead = matched;
        if (!canUserAccessVaultLead(matched, auth.user)) {
          return NextResponse.json(
            { error: 'FORBIDDEN: This contact is locked inside the Confidential Lead Vault.' },
            { status: 403 },
          );
        }
      }
    }

    if (mode === 'CREATE_LEAD') {
      if (vaultLead && !privileged) {
        return NextResponse.json(
          {
            error:
              'VAULT_LOCKED: Confidential Vault Leads cannot be copied into public CRM Leads. Update their stage directly inside Lead Vault.',
          },
          { status: 403 },
        );
      }
      const existing = await getExternalThread(phoneE164);
      const name = clampString(
        body.contactName || existing?.displayName || `External Contact ${phoneE164.slice(-4)}`,
        120,
      );
      const lead = await ingestDailyEnquiry({
        contactName: name,
        contactPhone: phoneE164,
        sourceChannel: existing?.lastChannel === 'PBX_CALL' ? 'Cloud PBX Call' : 'WhatsApp',
        notes: clampString(body.text || `Created from Betterway Inside External Line by ${auth.user.name}`, 1400),
        dedupeWindowMinutes: 60,
      });
      const updated = existing
        ? await updateExternalThreadMeta(
            existing.phoneKey,
            {
              displayName: name,
              leadId: lead.id,
              caseRef: lead.reference_code,
              assignedUserId: existing.assignedUserId || auth.user.id,
            },
            auth.user.id,
          )
        : (
            await appendExternalLineMessage({
              phone: phoneE164,
              contactName: name,
              channel: 'INTERNAL_NOTE',
              direction: 'INTERNAL',
              body: `Created CRM Lead ${lead.reference_code} for ${name}.`,
              senderName: auth.user.name,
              senderUserId: auth.user.id,
              leadId: lead.id,
              caseRef: lead.reference_code,
              assignedUserId: auth.user.id,
              actorId: auth.user.id,
            })
          ).thread;

      await logAudit(auth.user, 'leads', lead.id, 'LEAD_CREATED_FROM_INSIDE', {
        phoneE164,
        referenceCode: lead.reference_code,
      });
      const vaultIdx = await buildVaultPhoneIndex();
      return NextResponse.json(
        { ok: true, lead, thread: updated ? serializeExternalDetailForUser(updated, auth.user, vaultIdx) : null },
        { status: 201 },
      );
    }

    const text = clampString(body.text || '', 3800);
    if (!text) {
      return NextResponse.json({ error: 'Message text is required.' }, { status: 400 });
    }

    const vaultIdx = await buildVaultPhoneIndex();

    if (mode === 'INTERNAL_NOTE') {
      const { thread, message } = await appendExternalLineMessage({
        phone: phoneE164,
        contactName: vaultLead ? vaultLead.clientName : clampString(body.contactName || '', 120) || undefined,
        channel: 'INTERNAL_NOTE',
        direction: 'INTERNAL',
        body: text,
        senderName: auth.user.name,
        senderUserId: auth.user.id,
        status: 'read',
        caseRef: vaultLead?.vaultCode || clampString(body.caseRef || '', 60) || undefined,
        vaultId: vaultLead?.id,
        assignedUserId: vaultLead?.assignedTo || auth.user.id,
        actorId: auth.user.id,
      });
      if (vaultLead) {
        await appendVaultLeadActivity(vaultLead.id, {
          actorId: auth.user.id,
          actorName: auth.user.name,
          action: 'NOTE',
          note: text.slice(0, 300),
        }).catch(() => undefined);
      }
      return NextResponse.json(
        { ok: true, thread: serializeExternalDetailForUser(thread, auth.user, vaultIdx), message },
        { status: 201, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    if (mode === 'PBX_SMS') {
      const { creds, config } = await resolveZadarmaCredentials();
      if (!creds) {
        return NextResponse.json(
          {
            ok: false,
            unconfigured: true,
            error: 'Cloud PBX API credentials are not configured yet. Connect Cloud PBX in Inside Setup to send SMS.',
          },
          { status: 503 },
        );
      }
      await zadarmaApi.sendSms(creds, {
        number: phoneE164.replace(/^\+/, ''),
        message: text,
        callerId: config.smsCallerId || undefined,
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
          note: `Sent masked SMS (${text.slice(0, 80)}).`,
        }).catch(() => undefined);
      }
      await logAudit(auth.user, 'external_lines', message.id, 'EXTERNAL_SMS_SENT', {
        to: vaultLead ? vaultLead.vaultCode : phoneE164,
        vaultLocked: Boolean(vaultLead),
      });
      return NextResponse.json(
        { ok: true, thread: serializeExternalDetailForUser(thread, auth.user, vaultIdx), message },
        { status: 201, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    // Default: WHATSAPP via Meta WhatsApp Business Cloud API
    const waSend = await sendWhatsAppCloudText({
      toPhoneE164: phoneE164,
      body: text,
    });

    if (!waSend.ok) {
      // HARDCODED VAULT SHIELD: NEVER return `wa.me/<digits>` handoff URL for a Vault Lead!
      if (vaultLead && !privileged) {
        return NextResponse.json(
          {
            ok: false,
            unconfigured: waSend.unconfigured,
            vaultLocked: true,
            error: waSend.unconfigured
              ? 'WhatsApp Business Cloud API must be connected in Setup for masked Vault Lead messaging. Direct wa.me handoff is permanently disabled to protect client numbers. Use Blind Cloud PBX Call or SMS instead.'
              : waSend.error,
          },
          { status: waSend.unconfigured ? 503 : 400 },
        );
      }

      if (waSend.unconfigured && body.allowFallbackLog) {
        const digits = phoneE164.replace(/\D+/g, '');
        const { thread, message } = await appendExternalLineMessage({
          phone: phoneE164,
          contactName: vaultLead ? vaultLead.clientName : clampString(body.contactName || '', 120) || undefined,
          channel: 'WHATSAPP',
          direction: 'OUTBOUND',
          body: text,
          senderName: auth.user.name,
          senderUserId: auth.user.id,
          status: 'queued',
          caseRef: vaultLead?.vaultCode || clampString(body.caseRef || '', 60) || undefined,
          vaultId: vaultLead?.id,
          assignedUserId: vaultLead?.assignedTo || auth.user.id,
          actorId: auth.user.id,
        });
        return NextResponse.json(
          {
            ok: true,
            unconfigured: true,
            waMeUrl: digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null,
            thread: serializeExternalDetailForUser(thread, auth.user, vaultIdx),
            message,
            note: 'WhatsApp Business Cloud API is not linked yet — message logged in Inside. Open WhatsApp handoff link to deliver or connect Cloud API in Setup.',
          },
          { status: 201, headers: { 'Cache-Control': 'no-store' } },
        );
      }
      return NextResponse.json(
        { ok: false, unconfigured: waSend.unconfigured, error: waSend.error },
        { status: waSend.unconfigured ? 503 : 400 },
      );
    }

    const { thread, message } = await appendExternalLineMessage({
      phone: phoneE164,
      contactName: vaultLead ? vaultLead.clientName : clampString(body.contactName || '', 120) || undefined,
      channel: 'WHATSAPP',
      direction: 'OUTBOUND',
      body: text,
      senderName: auth.user.name,
      senderUserId: auth.user.id,
      externalId: waSend.wamid,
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
        action: 'BLIND_WHATSAPP',
        note: `Sent masked WhatsApp Business reply (${text.slice(0, 80)}).`,
      }).catch(() => undefined);
    }

    await logAudit(auth.user, 'external_lines', message.id, 'EXTERNAL_WHATSAPP_SENT', {
      to: vaultLead ? vaultLead.vaultCode : phoneE164,
      vaultLocked: Boolean(vaultLead),
      wamid: waSend.wamid,
    });

    return NextResponse.json(
      {
        ok: true,
        wamid: waSend.wamid,
        thread: serializeExternalDetailForUser(thread, auth.user, vaultIdx),
        message,
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : 'External line action failed.';
    return NextResponse.json(
      { ok: false, error: rawMsg.replace(/zadarma/gi, 'Cloud PBX') },
      { status: 400 },
    );
  }
}

/**
 * PATCH /api/v1/external-lines
 * Updates thread metadata (mark read, assign advisor, rename contact, link caseRef, status, pin).
 * For Vault Leads, non-Owner / non-Admin users may only mark read.
 */
export async function PATCH(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!EXTERNAL_LINE_ROLES.has(auth.user.role)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: External client messaging lines are restricted to mortgage sales & operations.' },
      { status: 403 },
    );
  }

  try {
    const body = (await req.json()) as {
      phone?: string;
      vaultId?: string;
      displayName?: string;
      assignedUserId?: string;
      caseRef?: string;
      status?: 'OPEN' | 'FOLLOW_UP' | 'CLOSED';
      pinned?: boolean;
      markRead?: boolean;
    };

    const privileged = isVaultPrivilegedUser(auth.user);
    const canSeeAllNonVault = EXTERNAL_LINE_FULL_ROLES.has(auth.user.role);
    const rawPhone = String(body.phone || '').trim();
    const vaultToken =
      clampString(body.vaultId || '', 60) ||
      (/^(?:vault:|VLT-)/i.test(rawPhone) ? rawPhone : '');

    let vaultLead: VaultLeadRecord | null = null;
    if (vaultToken) {
      vaultLead = await findVaultLeadByIdOrToken(vaultToken);
      if (!vaultLead) return NextResponse.json({ error: 'Confidential Vault Lead not found.' }, { status: 404 });
      if (!canUserAccessVaultLead(vaultLead, auth.user)) {
        return NextResponse.json({ error: 'FORBIDDEN: Vault Lead not shared with you.' }, { status: 403 });
      }
    }

    const targetPhone = vaultLead ? vaultLead.rawPhone : rawPhone;
    if (!targetPhone) return NextResponse.json({ error: 'phone is required.' }, { status: 400 });

    if (!vaultLead) {
      let matched: VaultLeadRecord | null = null;
      try {
        matched = await findVaultLeadByPhone(targetPhone);
      } catch {
        if (!privileged) {
          return NextResponse.json({ error: 'Vault shield unavailable. Please retry.' }, { status: 503 });
        }
      }
      if (matched) {
        vaultLead = matched;
        if (!canUserAccessVaultLead(matched, auth.user)) {
          return NextResponse.json({ error: 'FORBIDDEN: Vault Lead not shared with you.' }, { status: 403 });
        }
      }
    }

    if (!canSeeAllNonVault && !vaultLead) {
      const existing = await getExternalThread(targetPhone);
      if (existing?.assignedUserId && existing.assignedUserId !== auth.user.id) {
        return NextResponse.json({ error: 'FORBIDDEN: This thread is assigned to another advisor.' }, { status: 403 });
      }
    }

    const restrictMeta = Boolean(vaultLead && !privileged);
    const updated = await updateExternalThreadMeta(
      targetPhone,
      {
        displayName: restrictMeta ? undefined : typeof body.displayName === 'string' ? body.displayName : undefined,
        assignedUserId: restrictMeta ? undefined : typeof body.assignedUserId === 'string' ? body.assignedUserId : undefined,
        caseRef: restrictMeta ? undefined : typeof body.caseRef === 'string' ? body.caseRef : undefined,
        status:
          body.status === 'OPEN' || body.status === 'FOLLOW_UP' || body.status === 'CLOSED'
            ? body.status
            : undefined,
        pinned: typeof body.pinned === 'boolean' ? body.pinned : undefined,
        unreadCount: body.markRead ? 0 : undefined,
      },
      auth.user.id,
    );
    if (!updated) return NextResponse.json({ error: 'External thread not found.' }, { status: 404 });
    const vaultIdx = await buildVaultPhoneIndex();
    return NextResponse.json({
      ok: true,
      thread: serializeExternalDetailForUser(updated, auth.user, vaultIdx),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update thread.' },
      { status: 400 },
    );
  }
}
