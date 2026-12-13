import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import { deleteSetting, readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { zadarmaApi, type ZadarmaCredentials } from './client';

/**
 * Persistent Zadarma Cloud PBX configuration, per-staff extension mapping,
 * live active-call screen-pop state, CDR history, and CRM caller matching.
 *
 * Configuration priority (mirroring `src/lib/calls/livekit.ts`):
 *  1. Environment variables: ZADARMA_API_KEY, ZADARMA_API_SECRET (+ optional ZADARMA_PBX_ID, ZADARMA_DEFAULT_DID)
 *  2. Owner/Office Admin configuration in `app_settings` (`zadarma_config`)
 */

const ZADARMA_CONFIG_KEY = 'zadarma_config';
const ZADARMA_ACTIVE_CALLS_KEY = 'zadarma_active_calls';
const ZADARMA_CDR_KEY = 'zadarma_cdr_log';
const CACHE_TTL_MS = 12_000;
const ACTIVE_CALL_TTL_MS = 10 * 60_000;
const MAX_CDR_ENTRIES = 300;

export interface ZadarmaStaffExtensionMapping {
  userId: string;
  ext: string;
  /** Full Zadarma WebRTC/PBX SIP login, e.g. `123456-101` (auto-derived from pbxId + ext if omitted). */
  sipLogin?: string;
  did?: string;
  displayName?: string;
  webrtcEnabled?: boolean;
  recordCalls?: boolean;
}

export interface ZadarmaStoredConfig {
  apiKey: string;
  apiSecret: string;
  pbxId: string;
  defaultDid: string;
  smsCallerId: string;
  defaultFallbackExt: string;
  autoRouteToAdvisor: boolean;
  autoCreateLeadOnUnknownCall: boolean;
  autoRecordDefault: boolean;
  pdplMaskDefault: boolean;
  extensionMap: Record<string, ZadarmaStaffExtensionMapping>;
  blacklist: string[];
  cachedPbxExtensions?: string[];
  cachedDirectNumbers?: string[];
  cachedBalance?: { balance: number; currency: string; checkedAt: string } | null;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ZadarmaPublicConfig {
  configured: boolean;
  source: 'env' | 'settings' | 'none';
  envLocked: boolean;
  apiKeyPreview: string;
  pbxId: string;
  defaultDid: string;
  smsCallerId: string;
  defaultFallbackExt: string;
  autoRouteToAdvisor: boolean;
  autoCreateLeadOnUnknownCall: boolean;
  autoRecordDefault: boolean;
  pdplMaskDefault: boolean;
  extensionMap: Record<string, ZadarmaStaffExtensionMapping>;
  blacklist: string[];
  cachedPbxExtensions: string[];
  cachedDirectNumbers: string[];
  cachedBalance: { balance: number; currency: string; checkedAt: string } | null;
  updatedAt: string | null;
}

export interface ZadarmaActiveCall {
  pbxCallId: string;
  direction: 'INBOUND' | 'OUTBOUND' | 'INTERNAL';
  callerNumber: string;
  destinationNumber: string;
  calledDid?: string;
  extension: string;
  staffUserId?: string;
  staffName?: string;
  state: 'RINGING' | 'ANSWERED';
  matchedContactName?: string;
  matchedLeadId?: string;
  matchedCaseRef?: string;
  vaultId?: string;
  vaultLocked?: boolean;
  startedAt: string;
  answeredAt?: string;
  updatedAtMs: number;
}

export interface ZadarmaCdrRecord {
  id: string;
  pbxCallId: string;
  callIdWithRec?: string;
  direction: 'INBOUND' | 'OUTBOUND' | 'INTERNAL';
  callerNumber: string;
  destinationNumber: string;
  remoteNumber: string;
  remoteName: string;
  calledDid?: string;
  extension: string;
  staffUserId?: string;
  staffName?: string;
  disposition: string;
  status: 'ANSWERED' | 'MISSED' | 'BUSY' | 'FAILED' | 'VOICEMAIL' | 'INITIATED';
  durationSec: number;
  hasRecording: boolean;
  startedAt: string;
  endedAt?: string;
  matchedLeadId?: string;
  matchedCaseRef?: string;
  vaultId?: string;
  vaultLocked?: boolean;
  outcome?: string;
  notes?: string;
  source: 'WEBHOOK' | 'CALLBACK' | 'WEBRTC' | 'PBX_SYNC';
}

export interface CrmPhoneMatch {
  contactName: string;
  leadId?: string;
  caseRef?: string;
  assignedUserId?: string;
  sourceTable: 'leads' | 'mortgage_cases' | 'case_logins' | 'staff';
}

/** Normalizes any phone number into a clean E.164-like string (UAE defaults applied for 05x / 971x). */
export function normalizePhoneE164(raw: string | null | undefined): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  if (/^ext\s*\d{2,5}$/i.test(trimmed)) return trimmed.replace(/\s+/g, '').toUpperCase();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('00') && digits.length >= 10) return `+${digits.slice(2)}`;
  if (digits.startsWith('971') && digits.length >= 11) return `+${digits}`;
  if (digits.startsWith('05') && digits.length === 10) return `+971${digits.slice(1)}`;
  if (digits.startsWith('04') && digits.length === 9) return `+971${digits.slice(1)}`;
  if (digits.startsWith('5') && digits.length === 9) return `+971${digits}`;
  if (hasPlus || digits.length >= 10) return `+${digits}`;
  return digits;
}

/** Digits-only last 9 comparison key for reliable UAE / international CRM matching. */
export function phoneMatchTail(raw: string | null | undefined): string {
  const digits = String(raw ?? '').replace(/\D+/g, '');
  if (digits.length >= 9) return digits.slice(-9);
  return digits;
}

export function maskZadarmaKey(key: string | null | undefined): string {
  const k = String(key ?? '').trim();
  if (!k) return '';
  if (k.length <= 8) return '••••••••';
  return `${k.slice(0, 4)}••••${k.slice(-4)}`;
}

/** Default Betterway extension map (Ext 100 Reception/Office Admin, 101–108 staff roster). */
export function buildDefaultExtensionMap(): Record<string, ZadarmaStaffExtensionMapping> {
  const map: Record<string, ZadarmaStaffExtensionMapping> = {};
  const admin = OFFICIAL_ROSTER.find((m) => m.id === 'USR-00');
  if (admin) {
    map[admin.id] = {
      userId: admin.id,
      ext: '100',
      displayName: 'Oud Metha Reception / Office Admin',
      webrtcEnabled: true,
      recordCalls: true,
    };
  }
  const rest = OFFICIAL_ROSTER.filter((m) => m.id !== 'USR-00');
  rest.forEach((m, idx) => {
    map[m.id] = {
      userId: m.id,
      ext: String(101 + idx),
      displayName: m.name,
      webrtcEnabled: true,
      recordCalls: true,
    };
  });
  return map;
}

let cfgCache: { loadedAt: number; value: ZadarmaStoredConfig | null } | null = null;

export function invalidateZadarmaConfigCache(): void {
  cfgCache = null;
}

function readEnvCreds(): ZadarmaCredentials | null {
  const apiKey = process.env.CLOUD_PBX_API_KEY?.trim() || process.env.ZADARMA_API_KEY?.trim() || '';
  const apiSecret = process.env.CLOUD_PBX_API_SECRET?.trim() || process.env.ZADARMA_API_SECRET?.trim() || '';
  if (!apiKey || !apiSecret) return null;
  return { apiKey, apiSecret };
}

function defaultStoredConfig(): ZadarmaStoredConfig {
  return {
    apiKey: '',
    apiSecret: '',
    pbxId: process.env.CLOUD_PBX_ID?.trim() || process.env.ZADARMA_PBX_ID?.trim() || '',
    defaultDid: process.env.CLOUD_PBX_DEFAULT_DID?.trim() || process.env.ZADARMA_DEFAULT_DID?.trim() || '',
    smsCallerId: process.env.CLOUD_PBX_SMS_CALLER_ID?.trim() || process.env.ZADARMA_SMS_CALLER_ID?.trim() || '',
    defaultFallbackExt: '100',
    autoRouteToAdvisor: true,
    autoCreateLeadOnUnknownCall: false,
    autoRecordDefault: true,
    pdplMaskDefault: true,
    extensionMap: buildDefaultExtensionMap(),
    blacklist: [],
    cachedPbxExtensions: [],
    cachedDirectNumbers: [],
    cachedBalance: null,
  };
}

export async function readZadarmaStoredConfig(): Promise<ZadarmaStoredConfig> {
  const now = Date.now();
  if (cfgCache && now - cfgCache.loadedAt < CACHE_TTL_MS && cfgCache.value) {
    return cfgCache.value;
  }
  const base = defaultStoredConfig();
  try {
    const raw = await readSetting<Partial<ZadarmaStoredConfig> | null>(ZADARMA_CONFIG_KEY, null);
    if (raw && typeof raw === 'object') {
      const merged: ZadarmaStoredConfig = {
        ...base,
        ...raw,
        extensionMap: {
          ...base.extensionMap,
          ...(raw.extensionMap && typeof raw.extensionMap === 'object' ? raw.extensionMap : {}),
        },
        blacklist: Array.isArray(raw.blacklist) ? raw.blacklist.map(String) : [],
        cachedPbxExtensions: Array.isArray(raw.cachedPbxExtensions) ? raw.cachedPbxExtensions.map(String) : [],
        cachedDirectNumbers: Array.isArray(raw.cachedDirectNumbers) ? raw.cachedDirectNumbers.map(String) : [],
      };
      cfgCache = { loadedAt: now, value: merged };
      return merged;
    }
  } catch {
    /* offline or first run — fall back to defaults */
  }
  cfgCache = { loadedAt: now, value: base };
  return base;
}

export async function resolveZadarmaCredentials(): Promise<{
  creds: ZadarmaCredentials | null;
  source: 'env' | 'settings' | 'none';
  config: ZadarmaStoredConfig;
}> {
  const config = await readZadarmaStoredConfig();
  const envCreds = readEnvCreds();
  if (envCreds) {
    return {
      creds: envCreds,
      source: 'env',
      config: {
        ...config,
        pbxId: process.env.CLOUD_PBX_ID?.trim() || process.env.ZADARMA_PBX_ID?.trim() || config.pbxId,
        defaultDid: process.env.CLOUD_PBX_DEFAULT_DID?.trim() || process.env.ZADARMA_DEFAULT_DID?.trim() || config.defaultDid,
        smsCallerId: process.env.CLOUD_PBX_SMS_CALLER_ID?.trim() || process.env.ZADARMA_SMS_CALLER_ID?.trim() || config.smsCallerId,
      },
    };
  }
  if (config.apiKey.trim() && config.apiSecret.trim()) {
    return {
      creds: { apiKey: config.apiKey.trim(), apiSecret: config.apiSecret.trim() },
      source: 'settings',
      config,
    };
  }
  return { creds: null, source: 'none', config };
}

export async function getZadarmaPublicConfig(): Promise<ZadarmaPublicConfig> {
  const { creds, source, config } = await resolveZadarmaCredentials();
  return {
    configured: Boolean(creds),
    source,
    envLocked: source === 'env',
    apiKeyPreview: creds ? maskZadarmaKey(creds.apiKey) : '',
    pbxId: config.pbxId || '',
    defaultDid: config.defaultDid || '',
    smsCallerId: config.smsCallerId || '',
    defaultFallbackExt: config.defaultFallbackExt || '100',
    autoRouteToAdvisor: Boolean(config.autoRouteToAdvisor),
    autoCreateLeadOnUnknownCall: Boolean(config.autoCreateLeadOnUnknownCall),
    autoRecordDefault: Boolean(config.autoRecordDefault),
    pdplMaskDefault: Boolean(config.pdplMaskDefault),
    extensionMap: config.extensionMap,
    blacklist: config.blacklist,
    cachedPbxExtensions: config.cachedPbxExtensions ?? [],
    cachedDirectNumbers: config.cachedDirectNumbers ?? [],
    cachedBalance: null, // balance is never exposed to clients
    updatedAt: config.updatedAt ?? null,
  };
}

export async function saveZadarmaConfig(
  patch: Partial<{
    apiKey: string;
    apiSecret: string;
    pbxId: string;
    defaultDid: string;
    smsCallerId: string;
    defaultFallbackExt: string;
    autoRouteToAdvisor: boolean;
    autoCreateLeadOnUnknownCall: boolean;
    autoRecordDefault: boolean;
    pdplMaskDefault: boolean;
    extensionMap: Record<string, ZadarmaStaffExtensionMapping>;
    blacklist: string[];
    cachedPbxExtensions: string[];
    cachedDirectNumbers: string[];
    cachedBalance: { balance: number; currency: string; checkedAt: string } | null;
  }>,
  actorId: string,
): Promise<ZadarmaPublicConfig> {
  const current = await readZadarmaStoredConfig();
  const nextExtMap = patch.extensionMap
    ? sanitizeExtensionMap(patch.extensionMap, current.extensionMap)
    : current.extensionMap;

  const next: ZadarmaStoredConfig = {
    ...current,
    apiKey: patch.apiKey !== undefined && patch.apiKey.trim() ? patch.apiKey.trim().slice(0, 128) : current.apiKey,
    apiSecret: patch.apiSecret !== undefined && patch.apiSecret.trim() ? patch.apiSecret.trim().slice(0, 128) : current.apiSecret,
    pbxId: patch.pbxId !== undefined ? patch.pbxId.trim().replace(/[^0-9A-Za-z_-]/g, '').slice(0, 32) : current.pbxId,
    defaultDid: patch.defaultDid !== undefined ? patch.defaultDid.trim().slice(0, 32) : current.defaultDid,
    smsCallerId: patch.smsCallerId !== undefined ? patch.smsCallerId.trim().slice(0, 32) : current.smsCallerId,
    defaultFallbackExt: patch.defaultFallbackExt !== undefined ? patch.defaultFallbackExt.trim().replace(/[^0-9]/g, '').slice(0, 6) || '100' : current.defaultFallbackExt,
    autoRouteToAdvisor: patch.autoRouteToAdvisor ?? current.autoRouteToAdvisor,
    autoCreateLeadOnUnknownCall: patch.autoCreateLeadOnUnknownCall ?? current.autoCreateLeadOnUnknownCall,
    autoRecordDefault: patch.autoRecordDefault ?? current.autoRecordDefault,
    pdplMaskDefault: patch.pdplMaskDefault ?? current.pdplMaskDefault,
    extensionMap: nextExtMap,
    blacklist: patch.blacklist !== undefined
      ? [...new Set(patch.blacklist.map((n) => normalizePhoneE164(n)).filter(Boolean))].slice(0, 200)
      : current.blacklist,
    cachedPbxExtensions: patch.cachedPbxExtensions ?? current.cachedPbxExtensions ?? [],
    cachedDirectNumbers: patch.cachedDirectNumbers ?? current.cachedDirectNumbers ?? [],
    cachedBalance: patch.cachedBalance !== undefined ? patch.cachedBalance : current.cachedBalance ?? null,
    updatedAt: new Date().toISOString(),
    updatedBy: actorId,
  };

  await writeSetting(ZADARMA_CONFIG_KEY, next, actorId);
  invalidateZadarmaConfigCache();
  return getZadarmaPublicConfig();
}

export async function clearZadarmaCredentials(actorId: string): Promise<ZadarmaPublicConfig> {
  const current = await readZadarmaStoredConfig();
  if (!current.apiKey && !current.apiSecret) {
    await deleteSetting(ZADARMA_CONFIG_KEY).catch(() => undefined);
  } else {
    await writeSetting(
      ZADARMA_CONFIG_KEY,
      {
        ...current,
        apiKey: '',
        apiSecret: '',
        cachedBalance: null,
        updatedAt: new Date().toISOString(),
        updatedBy: actorId,
      },
      actorId,
    );
  }
  invalidateZadarmaConfigCache();
  return getZadarmaPublicConfig();
}

function sanitizeExtensionMap(
  incoming: Record<string, ZadarmaStaffExtensionMapping>,
  fallback: Record<string, ZadarmaStaffExtensionMapping>,
): Record<string, ZadarmaStaffExtensionMapping> {
  const out: Record<string, ZadarmaStaffExtensionMapping> = { ...fallback };
  for (const [uid, raw] of Object.entries(incoming)) {
    if (!uid || !raw || typeof raw !== 'object') continue;
    const ext = String(raw.ext ?? '').replace(/[^0-9]/g, '').slice(0, 6);
    if (!ext) continue;
    out[uid] = {
      userId: uid,
      ext,
      sipLogin: raw.sipLogin ? String(raw.sipLogin).trim().replace(/[^0-9A-Za-z_-]/g, '').slice(0, 48) : undefined,
      did: raw.did ? String(raw.did).trim().slice(0, 32) : undefined,
      displayName: raw.displayName ? String(raw.displayName).trim().slice(0, 80) : undefined,
      webrtcEnabled: raw.webrtcEnabled !== false,
      recordCalls: raw.recordCalls !== false,
    };
  }
  return out;
}

/** Resolves a staff member's Zadarma extension & full WebRTC SIP login (`<pbxId>-<ext>` or custom `sipLogin`). */
export function resolveStaffZadarmaExtension(
  config: Pick<ZadarmaStoredConfig, 'pbxId' | 'defaultDid' | 'extensionMap'>,
  userId: string,
): {
  ext: string;
  sipLogin: string;
  did: string;
  displayName: string;
  webrtcEnabled: boolean;
  /** false when this person has no extension in the map. They must not borrow another line. */
  assigned: boolean;
} {
  const mapped = config.extensionMap[userId];
  const roster = OFFICIAL_ROSTER.find((m) => m.id === userId);
  const ext = (mapped?.ext || '').trim();
  if (!mapped || !ext) {
    // Never fall back to a shared line (such as reception 100): an unmapped person would
    // otherwise take inbound client calls and log outbound calls against someone else.
    return {
      ext: '',
      sipLogin: '',
      did: config.defaultDid || '',
      displayName: roster?.name || 'No extension assigned',
      webrtcEnabled: false,
      assigned: false,
    };
  }
  const sipLogin = mapped.sipLogin?.trim() || (config.pbxId ? `${config.pbxId}-${ext}` : ext);
  return {
    ext,
    sipLogin,
    did: mapped.did || config.defaultDid || '',
    displayName: mapped.displayName || roster?.name || `Ext ${ext}`,
    webrtcEnabled: mapped.webrtcEnabled !== false,
    assigned: true,
  };
}

/** Reverse-lookup: finds which Betterway staff member owns a Zadarma PBX extension number (e.g. "103" or "123456-103"). */
export function findStaffByZadarmaExtension(
  config: Pick<ZadarmaStoredConfig, 'extensionMap'>,
  rawExt: string | null | undefined,
): { userId: string; name: string; ext: string } | null {
  const cleaned = String(rawExt ?? '').trim();
  if (!cleaned) return null;
  const shortExt = cleaned.includes('-') ? cleaned.split('-').pop()!.trim() : cleaned.replace(/^ext\s*/i, '');
  for (const [uid, entry] of Object.entries(config.extensionMap)) {
    if (entry.ext === shortExt || entry.sipLogin === cleaned) {
      const roster = OFFICIAL_ROSTER.find((m) => m.id === uid);
      return { userId: uid, name: roster?.name || entry.displayName || `Ext ${entry.ext}`, ext: entry.ext };
    }
  }
  return null;
}

/** Tests live Zadarma API credentials and pulls live balance, PBX ID, internal extensions, online statuses, and DIDs. */
export async function testAndSyncZadarma(override?: { apiKey?: string; apiSecret?: string }) {
  const started = Date.now();
  const resolved = await resolveZadarmaCredentials();
  const apiKey = override?.apiKey?.trim() || resolved.creds?.apiKey || '';
  const apiSecret = override?.apiSecret?.trim() || resolved.creds?.apiSecret || '';

  if (!apiKey || !apiSecret) {
    return {
      ok: false as const,
      latencyMs: Date.now() - started,
      error: 'Cloud PBX API Key and API Secret are required before testing.',
    };
  }

  const creds: ZadarmaCredentials = { apiKey, apiSecret };
  try {
    const balanceRes = await zadarmaApi.getBalance(creds);
    const [pbxRes, didRes, sipRes] = await Promise.all([
      zadarmaApi.getPbxInternalNumbers(creds).catch(() => null),
      zadarmaApi.getDirectNumbers(creds).catch(() => null),
      zadarmaApi.getSipAccounts(creds).catch(() => null),
    ]);

    const pbxId = pbxRes?.pbx_id ? String(pbxRes.pbx_id) : resolved.config.pbxId;
    const pbxExtensions = (pbxRes?.numbers ?? []).map((n) => String(n));
    const directNumbers = (didRes?.info ?? []).map((d) => ({
      number: String(d.number || ''),
      status: String(d.status || 'active'),
      description: String(d.description || d.country || ''),
    })).filter((d) => d.number);

    // Fetch live online status for up to 15 PBX extensions in parallel
    const extensionStatuses: Record<string, boolean> = {};
    if (pbxId && pbxExtensions.length > 0) {
      await Promise.all(
        pbxExtensions.slice(0, 15).map(async (ext) => {
          const st = await zadarmaApi.getPbxInternalStatus(creds, pbxId, ext).catch(() => null);
          if (st) {
            extensionStatuses[ext] = st.is_online === true || st.is_online === 'true';
          }
        }),
      );
    }

    return {
      ok: true as const,
      latencyMs: Date.now() - started,
      balance: balanceRes.balance,
      currency: balanceRes.currency,
      pbxId,
      pbxExtensions,
      extensionStatuses,
      directNumbers,
      sipAccounts: sipRes?.sips ?? [],
    };
  } catch (err: unknown) {
    return {
      ok: false as const,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message.replace(/zadarma/gi, 'Cloud PBX') : 'Unable to reach Cloud PBX API.',
    };
  }
}

/** Matches an external phone number against Betterway CRM Leads, Mortgage Cases, Case Logins, and Staff Roster. */
export async function matchPhoneInBetterwayCrm(rawPhone: string): Promise<CrmPhoneMatch | null> {
  const tail = phoneMatchTail(rawPhone);
  if (!tail || tail.length < 7) return null;

  // Check staff roster first
  const staffHit = OFFICIAL_ROSTER.find((m) => phoneMatchTail(m.phone) === tail);
  if (staffHit && staffHit.phone !== '+971551554680') {
    return {
      contactName: `${staffHit.name} (${staffHit.designation})`,
      assignedUserId: staffHit.id,
      sourceTable: 'staff',
    };
  }

  try {
    const db = await getSupabaseAdmin();
    // 1. Check mortgage_cases (active pipeline clients)
    const { data: cases } = await db
      .from('mortgage_cases')
      .select('id,case_code,borrower_name,borrower_phone,advisor_id')
      .order('updated_at', { ascending: false })
      .limit(250);
    const caseHit = (cases ?? []).find((c) => phoneMatchTail(String(c.borrower_phone ?? '')) === tail);
    if (caseHit) {
      return {
        contactName: String(caseHit.borrower_name || 'Mortgage Client'),
        caseRef: String(caseHit.case_code || ''),
        assignedUserId: caseHit.advisor_id ? String(caseHit.advisor_id) : undefined,
        sourceTable: 'mortgage_cases',
      };
    }

    // 2. Check leads
    const { data: leads } = await db
      .from('leads')
      .select('id,reference_code,contact_name,contact_phone,assigned_to')
      .eq('deleted_soft', false)
      .order('created_at', { ascending: false })
      .limit(300);
    const leadHit = (leads ?? []).find((l) => phoneMatchTail(String(l.contact_phone ?? '')) === tail);
    if (leadHit) {
      return {
        contactName: String(leadHit.contact_name || 'CRM Lead'),
        leadId: String(leadHit.id),
        caseRef: String(leadHit.reference_code || ''),
        assignedUserId: leadHit.assigned_to ? String(leadHit.assigned_to) : undefined,
        sourceTable: 'leads',
      };
    }

    // 3. Check case_logins
    const { data: logins } = await db
      .from('case_logins')
      .select('id,ref_id,main_applicant,created_by_user_id')
      .order('created_at', { ascending: false })
      .limit(200);
    const loginHit = (logins ?? []).find((cl) => phoneMatchTail(String((cl.main_applicant as { phone?: string } | null)?.phone ?? '')) === tail);
    if (loginHit) {
      return {
        contactName: String((loginHit.main_applicant as { fullName?: string } | null)?.fullName || 'Case Login Client'),
        caseRef: String(loginHit.ref_id || ''),
        assignedUserId: loginHit.created_by_user_id ? String(loginHit.created_by_user_id) : undefined,
        sourceTable: 'case_logins',
      };
    }
  } catch {
    /* DB unavailable in offline/test mode */
  }
  return null;
}

/** Active Call Screen-Pop state helpers (in `app_settings`). */
export async function listZadarmaActiveCalls(): Promise<ZadarmaActiveCall[]> {
  const raw = await readSetting<ZadarmaActiveCall[]>(ZADARMA_ACTIVE_CALLS_KEY, []).catch(() => []);
  const cutoff = Date.now() - ACTIVE_CALL_TTL_MS;
  return (Array.isArray(raw) ? raw : []).filter((c) => c && c.updatedAtMs >= cutoff);
}

export async function upsertZadarmaActiveCall(call: ZadarmaActiveCall, actorId = 'SYSTEM_PBX'): Promise<ZadarmaActiveCall[]> {
  return withSharedLock('zadarma_active_calls', async () => {
    const current = await listZadarmaActiveCalls();
    const next = [call, ...current.filter((c) => c.pbxCallId !== call.pbxCallId)].slice(0, 30);
    await writeSetting(ZADARMA_ACTIVE_CALLS_KEY, next, actorId).catch(() => undefined);
    return next;
  });
}

export async function removeZadarmaActiveCall(pbxCallId: string, actorId = 'SYSTEM_PBX'): Promise<void> {
  return withSharedLock('zadarma_active_calls', async () => {
    const current = await listZadarmaActiveCalls();
    const next = current.filter((c) => c.pbxCallId !== pbxCallId);
    if (next.length !== current.length) {
      await writeSetting(ZADARMA_ACTIVE_CALLS_KEY, next, actorId).catch(() => undefined);
    }
  });
}

/** Persistent CDR Call Log helpers (in `app_settings`). */
export async function listZadarmaCdrs(limit = 150): Promise<ZadarmaCdrRecord[]> {
  const raw = await readSetting<ZadarmaCdrRecord[]>(ZADARMA_CDR_KEY, []).catch(() => []);
  return (Array.isArray(raw) ? raw : []).slice(0, limit);
}

export async function upsertZadarmaCdr(rec: ZadarmaCdrRecord, actorId = 'SYSTEM_PBX'): Promise<ZadarmaCdrRecord[]> {
  return withSharedLock('zadarma_cdr_log', async () => {
    const current = await listZadarmaCdrs(MAX_CDR_ENTRIES);
    const existingIdx = current.findIndex((c) => c.pbxCallId === rec.pbxCallId || c.id === rec.id);
    let next: ZadarmaCdrRecord[];
    if (existingIdx >= 0) {
      const prev = current[existingIdx];
      const merged: ZadarmaCdrRecord = {
        ...prev,
        ...rec,
        callIdWithRec: rec.callIdWithRec || prev.callIdWithRec,
        hasRecording: Boolean(rec.hasRecording || prev.hasRecording || rec.callIdWithRec || prev.callIdWithRec),
        matchedLeadId: rec.matchedLeadId || prev.matchedLeadId,
        matchedCaseRef: rec.matchedCaseRef || prev.matchedCaseRef,
        vaultId: rec.vaultId || prev.vaultId,
        vaultLocked: Boolean(rec.vaultLocked || prev.vaultLocked || rec.vaultId || prev.vaultId),
        notes: rec.notes ?? prev.notes,
        outcome: rec.outcome ?? prev.outcome,
      };
      next = [...current];
      next[existingIdx] = merged;
    } else {
      next = [rec, ...current].slice(0, MAX_CDR_ENTRIES);
    }
    await writeSetting(ZADARMA_CDR_KEY, next, actorId).catch(() => undefined);
    return next;
  });
}

export async function attachRecordingToZadarmaCdr(
  pbxCallId: string,
  callIdWithRec: string,
  actorId = 'SYSTEM_PBX',
): Promise<ZadarmaCdrRecord | null> {
  return withSharedLock('zadarma_cdr_log', async () => {
    const current = await listZadarmaCdrs(MAX_CDR_ENTRIES);
    const idx = current.findIndex((c) => c.pbxCallId === pbxCallId);
    if (idx < 0) return null;
    const updated: ZadarmaCdrRecord = {
      ...current[idx],
      callIdWithRec,
      hasRecording: true,
    };
    const next = [...current];
    next[idx] = updated;
    await writeSetting(ZADARMA_CDR_KEY, next, actorId).catch(() => undefined);
    return updated;
  });
}

export async function updateZadarmaCdrMeta(
  idOrPbxCallId: string,
  patch: { notes?: string; outcome?: string; matchedCaseRef?: string },
  actorId: string,
): Promise<ZadarmaCdrRecord | null> {
  return withSharedLock('zadarma_cdr_log', async () => {
    const current = await listZadarmaCdrs(MAX_CDR_ENTRIES);
    const idx = current.findIndex((c) => c.id === idOrPbxCallId || c.pbxCallId === idOrPbxCallId);
    if (idx < 0) return null;
    const updated: ZadarmaCdrRecord = {
      ...current[idx],
      ...(patch.notes !== undefined ? { notes: patch.notes.slice(0, 1000) } : {}),
      ...(patch.outcome !== undefined ? { outcome: patch.outcome.slice(0, 80) } : {}),
      ...(patch.matchedCaseRef !== undefined ? { matchedCaseRef: patch.matchedCaseRef.slice(0, 60) } : {}),
    };
    const next = [...current];
    next[idx] = updated;
    await writeSetting(ZADARMA_CDR_KEY, next, actorId);
    return updated;
  });
}
