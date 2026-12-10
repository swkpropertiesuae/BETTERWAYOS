import { deleteSetting, readSetting, writeSetting } from '@/lib/office/store';

/**
 * Official Meta WhatsApp Business Cloud API v21.0 client + dual-format webhook parser
 * (handles both Meta Cloud API nested `entry[].changes[].value` webhooks AND legacy flat payloads).
 *
 * Configuration priority:
 *  1. Environment variables: WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN, WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET
 *  2. Owner / Office Admin saved configuration in `app_settings` (`whatsapp_cloud_config`)
 */

const WA_CONFIG_KEY = 'whatsapp_cloud_config';
const WA_GRAPH_VERSION = 'v21.0';
const WA_TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 12_000;

export interface WhatsAppCloudStoredConfig {
  phoneNumberId: string;
  wabaId: string;
  accessToken: string;
  verifyToken: string;
  appSecret: string;
  displayPhoneNumber: string;
  businessName: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface WhatsAppCloudPublicConfig {
  configured: boolean;
  source: 'env' | 'settings' | 'none';
  envLocked: boolean;
  phoneNumberId: string;
  wabaId: string;
  accessTokenPreview: string;
  verifyTokenConfigured: boolean;
  appSecretConfigured: boolean;
  displayPhoneNumber: string;
  businessName: string;
  updatedAt: string | null;
}

export interface ParsedWhatsAppInboundMessage {
  wamid: string;
  from: string;
  contactName: string;
  text: string;
  messageType: 'text' | 'image' | 'document' | 'audio' | 'video' | 'location' | 'interactive' | 'other';
  timestampIso: string;
  mediaCaption?: string;
}

export interface ParsedWhatsAppStatusUpdate {
  wamid: string;
  recipientId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  timestampIso: string;
  errorTitle?: string;
}

let waCache: { loadedAt: number; value: WhatsAppCloudStoredConfig | null } | null = null;

export function invalidateWhatsAppConfigCache(): void {
  waCache = null;
}

function maskToken(val: string): string {
  const s = val.trim();
  if (!s) return '';
  if (s.length <= 10) return '••••••••';
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

function defaultStored(): WhatsAppCloudStoredConfig {
  return {
    phoneNumberId: '',
    wabaId: '',
    accessToken: '',
    verifyToken: '',
    appSecret: '',
    displayPhoneNumber: '+971 55 155 4680',
    businessName: 'Betterway Mortgages LLC',
  };
}

export async function readWhatsAppStoredConfig(): Promise<WhatsAppCloudStoredConfig> {
  const now = Date.now();
  if (waCache && now - waCache.loadedAt < CACHE_TTL_MS && waCache.value) {
    return waCache.value;
  }
  const base = defaultStored();
  try {
    const raw = await readSetting<Partial<WhatsAppCloudStoredConfig> | null>(WA_CONFIG_KEY, null);
    if (raw && typeof raw === 'object') {
      const merged: WhatsAppCloudStoredConfig = { ...base, ...raw };
      waCache = { loadedAt: now, value: merged };
      return merged;
    }
  } catch {
    /* fallback to defaults */
  }
  waCache = { loadedAt: now, value: base };
  return base;
}

export async function resolveWhatsAppCloudConfig(): Promise<{
  configured: boolean;
  source: 'env' | 'settings' | 'none';
  config: WhatsAppCloudStoredConfig;
}> {
  const stored = await readWhatsAppStoredConfig();
  const envPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
  const envToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '';
  const envVerify = process.env.WHATSAPP_VERIFY_TOKEN?.trim() || '';
  const envSecret = process.env.WHATSAPP_APP_SECRET?.trim() || '';
  const envWaba = process.env.WHATSAPP_WABA_ID?.trim() || '';
  const envDisplay = process.env.WHATSAPP_DISPLAY_PHONE?.trim() || '';

  if (envPhoneId && envToken) {
    return {
      configured: true,
      source: 'env',
      config: {
        ...stored,
        phoneNumberId: envPhoneId,
        accessToken: envToken,
        wabaId: envWaba || stored.wabaId,
        verifyToken: envVerify || stored.verifyToken,
        appSecret: envSecret || stored.appSecret,
        displayPhoneNumber: envDisplay || stored.displayPhoneNumber,
      },
    };
  }

  const merged: WhatsAppCloudStoredConfig = {
    ...stored,
    verifyToken: envVerify || stored.verifyToken,
    appSecret: envSecret || stored.appSecret,
  };
  if (merged.phoneNumberId.trim() && merged.accessToken.trim()) {
    return { configured: true, source: 'settings', config: merged };
  }
  return { configured: false, source: 'none', config: merged };
}

export async function getWhatsAppCloudPublicConfig(): Promise<WhatsAppCloudPublicConfig> {
  const { configured, source, config } = await resolveWhatsAppCloudConfig();
  return {
    configured,
    source,
    envLocked: source === 'env',
    phoneNumberId: config.phoneNumberId,
    wabaId: config.wabaId,
    accessTokenPreview: maskToken(config.accessToken),
    verifyTokenConfigured: Boolean(config.verifyToken?.trim()),
    appSecretConfigured: Boolean(config.appSecret?.trim()),
    displayPhoneNumber: config.displayPhoneNumber || '+971 55 155 4680',
    businessName: config.businessName || 'Betterway Mortgages LLC',
    updatedAt: config.updatedAt ?? null,
  };
}

export async function saveWhatsAppCloudConfig(
  patch: Partial<WhatsAppCloudStoredConfig>,
  actorId: string,
): Promise<WhatsAppCloudPublicConfig> {
  const current = await readWhatsAppStoredConfig();
  const next: WhatsAppCloudStoredConfig = {
    ...current,
    phoneNumberId: patch.phoneNumberId !== undefined ? patch.phoneNumberId.trim().replace(/[^0-9]/g, '').slice(0, 40) : current.phoneNumberId,
    wabaId: patch.wabaId !== undefined ? patch.wabaId.trim().replace(/[^0-9]/g, '').slice(0, 40) : current.wabaId,
    accessToken: patch.accessToken !== undefined && patch.accessToken.trim() ? patch.accessToken.trim().slice(0, 512) : current.accessToken,
    verifyToken: patch.verifyToken !== undefined && patch.verifyToken.trim() ? patch.verifyToken.trim().slice(0, 128) : current.verifyToken,
    appSecret: patch.appSecret !== undefined && patch.appSecret.trim() ? patch.appSecret.trim().slice(0, 128) : current.appSecret,
    displayPhoneNumber: patch.displayPhoneNumber !== undefined ? patch.displayPhoneNumber.trim().slice(0, 32) : current.displayPhoneNumber,
    businessName: patch.businessName !== undefined ? patch.businessName.trim().slice(0, 80) : current.businessName,
    updatedAt: new Date().toISOString(),
    updatedBy: actorId,
  };
  await writeSetting(WA_CONFIG_KEY, next, actorId);
  invalidateWhatsAppConfigCache();
  return getWhatsAppCloudPublicConfig();
}

export async function clearWhatsAppCloudConfig(): Promise<WhatsAppCloudPublicConfig> {
  await deleteSetting(WA_CONFIG_KEY).catch(() => undefined);
  invalidateWhatsAppConfigCache();
  return getWhatsAppCloudPublicConfig();
}

/** Sends a real outbound WhatsApp Business text message via Meta Graph Cloud API v21.0. */
export async function sendWhatsAppCloudText(args: {
  toPhoneE164: string;
  body: string;
  replyToWamid?: string;
}): Promise<{ ok: true; wamid: string } | { ok: false; error: string; unconfigured?: boolean }> {
  const { configured, config } = await resolveWhatsAppCloudConfig();
  if (!configured || !config.phoneNumberId || !config.accessToken) {
    return {
      ok: false,
      unconfigured: true,
      error: 'WhatsApp Business Cloud API is not configured yet. Add Phone Number ID & Access Token in Inside Settings.',
    };
  }
  const cleanPhoneNumberId = config.phoneNumberId.trim();
  if (!/^\d{5,32}$/.test(cleanPhoneNumberId)) {
    return { ok: false, error: 'Invalid Meta WhatsApp Phone Number ID format.' };
  }
  const toDigits = args.toPhoneE164.replace(/\D+/g, '');
  if (toDigits.length < 8) {
    return { ok: false, error: 'Invalid destination WhatsApp phone number.' };
  }
  try {
    const payload: Record<string, unknown> = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toDigits,
      type: 'text',
      text: {
        preview_url: true,
        body: args.body.slice(0, 4096),
      },
    };
    if (args.replyToWamid?.trim()) {
      payload.context = { message_id: args.replyToWamid.trim() };
    }

    const res = await fetch(`https://graph.facebook.com/${WA_GRAPH_VERSION}/${cleanPhoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      cache: 'no-store',
      signal: AbortSignal.timeout(WA_TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      return { ok: false, error: json.error?.message || `Meta Graph API returned HTTP ${res.status}` };
    }
    const wamid = json.messages?.[0]?.id || `wa_out_${Date.now().toString(36)}`;
    return { ok: true, wamid };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'WhatsApp send failed.' };
  }
}

/** Tests live Meta WhatsApp Cloud API reachability & fetches verified display phone & quality rating. */
export async function testWhatsAppCloudConnection(override?: {
  phoneNumberId?: string;
  accessToken?: string;
}): Promise<{
  ok: boolean;
  latencyMs: number;
  displayPhoneNumber?: string;
  verifiedName?: string;
  qualityRating?: string;
  error?: string;
}> {
  const started = Date.now();
  const resolved = await resolveWhatsAppCloudConfig();
  const phoneNumberId = override?.phoneNumberId?.trim() || resolved.config.phoneNumberId;
  const accessToken = override?.accessToken?.trim() || resolved.config.accessToken;

  if (!phoneNumberId || !accessToken) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: 'Phone Number ID and Permanent Access Token are required to test WhatsApp Cloud API.',
    };
  }
  if (!/^\d{5,32}$/.test(phoneNumberId)) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: 'Phone Number ID must be a numeric Meta WhatsApp identifier (5–32 digits).',
    };
  }
  try {
    const res = await fetch(
      `https://graph.facebook.com/${WA_GRAPH_VERSION}/${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(WA_TIMEOUT_MS),
      },
    );
    const json = (await res.json().catch(() => ({}))) as {
      display_phone_number?: string;
      verified_name?: string;
      quality_rating?: string;
      error?: { message?: string };
    };
    if (!res.ok) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        error: json.error?.message || `Meta API error (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      latencyMs: Date.now() - started,
      displayPhoneNumber: json.display_phone_number,
      verifiedName: json.verified_name,
      qualityRating: json.quality_rating,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : 'Unable to reach Meta Graph API.',
    };
  }
}

/**
 * Parses BOTH official Meta WhatsApp Business Cloud API webhook payloads (`entry[].changes[].value`)
 * AND Betterway's legacy flat `{ from, name, text, wamid }` payload format.
 */
export function parseWhatsAppWebhookPayload(raw: unknown): {
  messages: ParsedWhatsAppInboundMessage[];
  statuses: ParsedWhatsAppStatusUpdate[];
} {
  const messages: ParsedWhatsAppInboundMessage[] = [];
  const statuses: ParsedWhatsAppStatusUpdate[] = [];
  if (!raw || typeof raw !== 'object') return { messages, statuses };

  const obj = raw as Record<string, unknown>;

  // 1. Official Meta WhatsApp Business Cloud API nested format
  if (Array.isArray(obj.entry)) {
    for (const entry of obj.entry as Array<Record<string, unknown>>) {
      const changes = Array.isArray(entry?.changes) ? (entry.changes as Array<Record<string, unknown>>) : [];
      for (const change of changes) {
        const val = (change?.value && typeof change.value === 'object' ? change.value : null) as Record<string, unknown> | null;
        if (!val) continue;

        const contactNames = new Map<string, string>();
        if (Array.isArray(val.contacts)) {
          for (const c of val.contacts as Array<Record<string, unknown>>) {
            const waId = String(c?.wa_id ?? '');
            const prof = c?.profile as Record<string, unknown> | undefined;
            const name = String(prof?.name ?? '').trim();
            if (waId && name) contactNames.set(waId, name);
          }
        }

        if (Array.isArray(val.messages)) {
          for (const m of val.messages as Array<Record<string, unknown>>) {
            const from = String(m?.from ?? '').trim();
            if (!from) continue;
            const wamid = String(m?.id ?? `wa_${Date.now().toString(36)}`);
            const tsSec = Number(m?.timestamp ?? 0);
            const timestampIso = Number.isFinite(tsSec) && tsSec > 1_000_000_000
              ? new Date(tsSec * 1000).toISOString()
              : new Date().toISOString();
            const typeRaw = String(m?.type ?? 'text').toLowerCase();
            let text = '';
            let messageType: ParsedWhatsAppInboundMessage['messageType'] = 'other';

            if (typeRaw === 'text') {
              messageType = 'text';
              text = String((m.text as Record<string, unknown> | undefined)?.body ?? '').trim();
            } else if (typeRaw === 'image') {
              messageType = 'image';
              text = String((m.image as Record<string, unknown> | undefined)?.caption ?? '').trim() || '[WhatsApp Photo]';
            } else if (typeRaw === 'document') {
              messageType = 'document';
              const doc = m.document as Record<string, unknown> | undefined;
              text = String(doc?.caption || doc?.filename || '[WhatsApp Document]').trim();
            } else if (typeRaw === 'audio') {
              messageType = 'audio';
              text = '[WhatsApp Voice Message]';
            } else if (typeRaw === 'video') {
              messageType = 'video';
              text = String((m.video as Record<string, unknown> | undefined)?.caption ?? '').trim() || '[WhatsApp Video]';
            } else if (typeRaw === 'location') {
              messageType = 'location';
              const loc = m.location as Record<string, unknown> | undefined;
              text = `Shared location: ${loc?.name || loc?.address || `${loc?.latitude ?? ''}, ${loc?.longitude ?? ''}`}`.trim();
            } else if (typeRaw === 'interactive' || typeRaw === 'button') {
              messageType = 'interactive';
              const inter = m.interactive as Record<string, unknown> | undefined;
              const btn = (inter?.button_reply || inter?.list_reply || m.button) as Record<string, unknown> | undefined;
              text = String(btn?.title || btn?.text || '[Interactive Reply]').trim();
            } else {
              text = `[WhatsApp ${typeRaw}]`;
            }

            messages.push({
              wamid,
              from,
              contactName: contactNames.get(from) || 'WhatsApp Client',
              text: text || 'Inbound WhatsApp message',
              messageType,
              timestampIso,
            });
          }
        }

        if (Array.isArray(val.statuses)) {
          for (const st of val.statuses as Array<Record<string, unknown>>) {
            const wamid = String(st?.id ?? '').trim();
            const status = String(st?.status ?? '').toLowerCase();
            if (!wamid || !['sent', 'delivered', 'read', 'failed'].includes(status)) continue;
            const tsSec = Number(st?.timestamp ?? 0);
            const timestampIso = Number.isFinite(tsSec) && tsSec > 1_000_000_000
              ? new Date(tsSec * 1000).toISOString()
              : new Date().toISOString();
            const errs = Array.isArray(st?.errors) ? (st.errors as Array<Record<string, unknown>>) : [];
            statuses.push({
              wamid,
              recipientId: String(st?.recipient_id ?? ''),
              status: status as ParsedWhatsAppStatusUpdate['status'],
              timestampIso,
              errorTitle: errs[0]?.title ? String(errs[0].title) : undefined,
            });
          }
        }
      }
    }
    return { messages, statuses };
  }

  // 2. Legacy flat Betterway webhook JSON format
  if (obj.from || obj.text || obj.name) {
    messages.push({
      wamid: String(obj.wamid ?? obj.messageId ?? `wa_${Date.now().toString(36)}`).slice(0, 120),
      from: String(obj.from ?? '+971500000000'),
      contactName: String(obj.name ?? 'WhatsApp Enquiry').trim() || 'WhatsApp Enquiry',
      text: String(obj.text ?? 'Inbound WhatsApp message').trim() || 'Inbound WhatsApp message',
      messageType: 'text',
      timestampIso: new Date().toISOString(),
    });
  }

  return { messages, statuses };
}
