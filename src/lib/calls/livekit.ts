import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { deleteSetting, readSetting, writeSetting } from '@/lib/office/store';

/**
 * LiveKit SFU integration for real voice & video calling (1:1, desk & group calls across Web OS + Mobile).
 * Supports LiveKit Cloud (`wss://<project>.livekit.cloud`) OR self-hosted LiveKit (`deploy/livekit`).
 * Configuration priority:
 *   1. Environment variables: LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET
 *   2. Owner-saved configuration in `app_settings` (`livekit_config`) via `/os/settings`
 */

const LIVEKIT_SETTINGS_KEY = 'livekit_config';
const CACHE_TTL_MS = 15_000;

export interface LiveKitStoredConfig {
  url: string;
  apiKey: string;
  apiSecret: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface LiveKitResolvedConfig {
  url: string;
  apiKey: string;
  apiSecret: string;
  source: 'env' | 'settings';
}

export interface LiveKitPublicStatus {
  configured: boolean;
  source: 'env' | 'settings' | 'none';
  url: string;
  apiKeyPreview: string;
  envLocked: boolean;
  updatedAt: string | null;
}

export interface LiveKitTestResult {
  ok: boolean;
  latencyMs: number;
  normalizedUrl: string;
  activeRoomsCount?: number;
  error?: string;
}

let dbCache: { loadedAt: number; value: LiveKitStoredConfig | null } | null = null;

/** Normalizes a LiveKit server URL (`https://`, `wss://`, or bare host) into a clean `wss://` (or `ws://`) URL. */
export function normalizeLiveKitWsUrl(raw: string | null | undefined): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (/^https:\/\//i.test(candidate)) candidate = `wss://${candidate.slice(8)}`;
  else if (/^http:\/\//i.test(candidate)) candidate = `ws://${candidate.slice(7)}`;
  else if (!/^wss?:\/\//i.test(candidate)) {
    if (candidate.includes('://')) return null;
    candidate = `wss://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'wss:' && parsed.protocol !== 'ws:') return null;
    if (parsed.username || parsed.password) return null;
    if (!parsed.hostname || parsed.hostname.length > 253) return null;
    // Block cloud metadata SSRF targets and loopback in production
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      host === '169.254.169.254' ||
      host.startsWith('169.254.') ||
      host === '100.100.100.200' ||
      host === 'metadata.google.internal' ||
      host === 'metadata.goog' ||
      host === 'fd00:ec2::254' ||
      host === '0.0.0.0' ||
      (process.env.NODE_ENV === 'production' &&
        (host === 'localhost' || host.endsWith('.localhost') || host.startsWith('127.') || host === '::1'))
    ) {
      return null;
    }
    const pathname = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return `${parsed.protocol}//${parsed.host}${pathname}`;
  } catch {
    return null;
  }
}

/** Converts a normalized `wss://` or `ws://` LiveKit URL into its HTTP(S) RoomService endpoint. */
export function livekitHttpUrl(wsUrl: string): string {
  return wsUrl.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:');
}

/** Masks an API key for safe display in admin settings UI. */
export function maskLiveKitKey(key: string | null | undefined): string {
  const k = String(key ?? '').trim();
  if (!k) return '';
  if (k.length <= 8) return '••••••••';
  return `${k.slice(0, 4)}••••${k.slice(-4)}`;
}

export function invalidateLiveKitConfigCache(): void {
  dbCache = null;
}

function readEnvConfig(): LiveKitResolvedConfig | null {
  const rawUrl = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!rawUrl || !apiKey || !apiSecret) return null;
  const url = normalizeLiveKitWsUrl(rawUrl);
  if (!url) return null;
  return { url, apiKey, apiSecret, source: 'env' };
}

async function readDbConfig(): Promise<LiveKitStoredConfig | null> {
  const now = Date.now();
  if (dbCache && now - dbCache.loadedAt < CACHE_TTL_MS) {
    return dbCache.value;
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return null;
  }
  try {
    const raw = await readSetting<Partial<LiveKitStoredConfig> | null>(LIVEKIT_SETTINGS_KEY, null);
    const url = normalizeLiveKitWsUrl(raw?.url);
    const apiKey = String(raw?.apiKey ?? '').trim();
    const apiSecret = String(raw?.apiSecret ?? '').trim();
    const value = url && apiKey && apiSecret
      ? { url, apiKey, apiSecret, updatedAt: raw?.updatedAt, updatedBy: raw?.updatedBy }
      : null;
    dbCache = { loadedAt: now, value };
    return value;
  } catch {
    return null;
  }
}

/** Resolves active LiveKit credentials (env vars take priority, else Owner-saved DB settings). */
export async function resolveLiveKitConfig(): Promise<LiveKitResolvedConfig | null> {
  const envCfg = readEnvConfig();
  if (envCfg) return envCfg;
  const dbCfg = await readDbConfig();
  if (!dbCfg) return null;
  return { url: dbCfg.url, apiKey: dbCfg.apiKey, apiSecret: dbCfg.apiSecret, source: 'settings' };
}

/** Synchronous check for env-configured LiveKit (kept for legacy callers). */
export const livekitConfigured = () => !!readEnvConfig();

/** Full async check (env vars OR Owner-saved LiveKit settings). */
export async function isLiveKitConfigured(): Promise<boolean> {
  return Boolean(await resolveLiveKitConfig());
}

/** Safe, secret-free status payload for `/os/settings`. */
export async function getLiveKitStatus(): Promise<LiveKitPublicStatus> {
  const envCfg = readEnvConfig();
  if (envCfg) {
    return {
      configured: true,
      source: 'env',
      url: envCfg.url,
      apiKeyPreview: maskLiveKitKey(envCfg.apiKey),
      envLocked: true,
      updatedAt: null,
    };
  }
  const dbCfg = await readDbConfig();
  if (dbCfg) {
    return {
      configured: true,
      source: 'settings',
      url: dbCfg.url,
      apiKeyPreview: maskLiveKitKey(dbCfg.apiKey),
      envLocked: false,
      updatedAt: dbCfg.updatedAt ?? null,
    };
  }
  return {
    configured: false,
    source: 'none',
    url: '',
    apiKeyPreview: '',
    envLocked: false,
    updatedAt: null,
  };
}

/** Persists Owner-configured LiveKit credentials to `app_settings`. Preserves existing secret if omitted on update. */
export async function saveLiveKitConfig(
  input: { url: string; apiKey: string; apiSecret?: string },
  actorId: string,
): Promise<LiveKitPublicStatus> {
  const url = normalizeLiveKitWsUrl(input.url);
  if (!url) {
    throw new Error('Enter a valid LiveKit WebSocket URL (e.g. wss://your-project.livekit.cloud).');
  }
  const apiKey = String(input.apiKey ?? '').trim();
  if (apiKey.length < 4 || apiKey.length > 256) {
    throw new Error('Enter a valid LiveKit API Key.');
  }
  const existing = await readDbConfig();
  const apiSecret = String(input.apiSecret ?? '').trim() || existing?.apiSecret || '';
  if (apiSecret.length < 16 || apiSecret.length > 512) {
    throw new Error('Enter a valid LiveKit API Secret (at least 16 characters).');
  }
  const record: LiveKitStoredConfig = {
    url,
    apiKey,
    apiSecret,
    updatedAt: new Date().toISOString(),
    updatedBy: actorId,
  };
  await writeSetting(LIVEKIT_SETTINGS_KEY, record, actorId);
  invalidateLiveKitConfigCache();
  return getLiveKitStatus();
}

export async function clearLiveKitConfig(): Promise<LiveKitPublicStatus> {
  await deleteSetting(LIVEKIT_SETTINGS_KEY);
  invalidateLiveKitConfigCache();
  return getLiveKitStatus();
}

/** Verifies real reachability and API key/secret validity against the LiveKit server via RoomService.listRooms(). */
export async function testLiveKitConnection(override?: {
  url?: string;
  apiKey?: string;
  apiSecret?: string;
}): Promise<LiveKitTestResult> {
  const started = Date.now();
  let url: string | null = null;
  let apiKey = '';
  let apiSecret = '';

  const hasDraft = Boolean(override?.url?.trim() || override?.apiKey?.trim() || override?.apiSecret?.trim());
  if (hasDraft) {
    const existing = await resolveLiveKitConfig();
    const overrideUrl = override?.url?.trim() ? normalizeLiveKitWsUrl(override.url) : null;
    const isDifferentHost = Boolean(overrideUrl && existing?.url && overrideUrl !== existing.url);
    url = overrideUrl || existing?.url || null;
    apiKey = String(override?.apiKey ?? '').trim() || (isDifferentHost ? '' : existing?.apiKey || '');
    // Never send stored credentials to a different host override (prevents JWT/secret exfiltration).
    apiSecret = String(override?.apiSecret ?? '').trim() || (isDifferentHost ? '' : existing?.apiSecret || '');
  } else {
    const resolved = await resolveLiveKitConfig();
    if (resolved) {
      url = resolved.url;
      apiKey = resolved.apiKey;
      apiSecret = resolved.apiSecret;
    }
  }

  if (!url || !apiKey || !apiSecret) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      normalizedUrl: url ?? '',
      error: 'LiveKit URL, API Key, and API Secret are required before testing.',
    };
  }

  try {
    // 1. Confirm JWT minting works with the provided key + secret
    const probe = new AccessToken(apiKey, apiSecret, { identity: 'bw-healthcheck', name: 'Betterway Probe', ttl: '60s' });
    probe.addGrant({ room: 'bw-healthcheck', roomJoin: true });
    await probe.toJwt();

    // 2. Confirm live RoomService API authentication & TLS connectivity with an 8-second timeout
    const client = new RoomServiceClient(livekitHttpUrl(url), apiKey, apiSecret);
    const rooms = await Promise.race([
      client.listRooms(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('LiveKit server timed out after 8 seconds. Check URL and firewall/TLS.')), 8_000),
      ),
    ]);
    return {
      ok: true,
      latencyMs: Date.now() - started,
      normalizedUrl: url,
      activeRoomsCount: Array.isArray(rooms) ? rooms.length : 0,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to reach LiveKit server.';
    return {
      ok: false,
      latencyMs: Date.now() - started,
      normalizedUrl: url,
      error: message,
    };
  }
}

/** A short-lived token that lets this member into this call's room only. */
export async function livekitJoin(roomId: string, user: { id: string; name: string }): Promise<{ url: string; token: string } | null> {
  const e = await resolveLiveKitConfig();
  if (!e) return null;
  const at = new AccessToken(e.apiKey, e.apiSecret, { identity: user.id, name: user.name, ttl: '6h' });
  at.addGrant({ room: roomId, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
  return { url: e.url, token: await at.toJwt() };
}

/** How many people are connected to the room right now, or null when that cannot be checked. */
export async function livekitParticipantCount(roomId: string): Promise<number | null> {
  const e = await resolveLiveKitConfig();
  if (!e) return null;
  try {
    const rooms = new RoomServiceClient(livekitHttpUrl(e.url), e.apiKey, e.apiSecret);
    return (await rooms.listParticipants(roomId)).length;
  } catch {
    return null; // room not created yet / server unreachable: never end a call on a failed check
  }
}

/** Ends the room for everyone (the call record already says it is over). */
export async function livekitCloseRoom(roomId: string): Promise<void> {
  const e = await resolveLiveKitConfig();
  if (!e) return;
  await new RoomServiceClient(livekitHttpUrl(e.url), e.apiKey, e.apiSecret).deleteRoom(roomId).catch(() => undefined);
}
