import crypto from 'node:crypto';
import http2 from 'node:http2';
import { listSettings, readSetting, withSharedLock, writeSetting } from '@/lib/office/store';

/**
 * Native call ring: an APNs VoIP push (iOS, CallKit) or an FCM data message (Android, Core-Telecom)
 * that expo-callkit-telecom turns into the system incoming-call screen, even when the app is killed.
 * Env (iOS): APNS_KEY_P8 (contents of the .p8), APNS_KEY_ID, APNS_TEAM_ID, APNS_BUNDLE_ID, APNS_SANDBOX=1 for dev builds.
 * Env (Android): FCM_SERVICE_ACCOUNT_JSON (the Firebase service-account JSON).
 */
export type VoipTokenType = 'APNS_VOIP' | 'FCM';
export interface VoipDevice {
  token: string;
  type: VoipTokenType;
  updatedAt: string;
}

const key = (uid: string) => `voip_devices:${uid}`;
const TOKEN_RE = /^[A-Za-z0-9:_-]{32,512}$/;

export const getVoipDevices = (uid: string) => readSetting<VoipDevice[]>(key(uid), []).catch(() => [] as VoipDevice[]);

export async function saveVoipDevice(uid: string, token: string, type: VoipTokenType): Promise<void> {
  if (!TOKEN_RE.test(token) || !['APNS_VOIP', 'FCM'].includes(type)) throw new Error('Invalid VoIP push token.');
  // The phone now rings only for the person signed in on it: take its token off anyone else's list.
  const all = await listSettings<VoipDevice[]>('voip_devices:').catch(() => ({}) as Record<string, VoipDevice[]>);
  for (const [otherId, list] of Object.entries(all)) {
    if (otherId !== uid && Array.isArray(list) && list.some((d) => d.token === token)) await removeVoipDevice(otherId, token);
  }
  await withSharedLock(key(uid), async () => {
    const rest = (await getVoipDevices(uid)).filter((d) => d.token !== token);
    await writeSetting(key(uid), [{ token, type, updatedAt: new Date().toISOString() }, ...rest].slice(0, 5), uid);
  });
}

export async function removeVoipDevice(uid: string, token: string): Promise<void> {
  await withSharedLock(key(uid), async () => {
    const list = await getVoipDevices(uid);
    if (list.some((d) => d.token === token)) await writeSetting(key(uid), list.filter((d) => d.token !== token), uid);
  });
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');

// ---------- APNs (token auth, ES256) ----------
let apnsJwt: { token: string; at: number } | null = null;
function apnsAuth(): string | null {
  const p8 = process.env.APNS_KEY_P8?.replace(/\\n/g, '\n');
  const kid = process.env.APNS_KEY_ID;
  const iss = process.env.APNS_TEAM_ID;
  if (!p8 || !kid || !iss) return null;
  if (apnsJwt && Date.now() - apnsJwt.at < 50 * 60_000) return apnsJwt.token; // Apple wants 20–60 min reuse
  const head = b64url(JSON.stringify({ alg: 'ES256', kid }));
  const body = b64url(JSON.stringify({ iss, iat: Math.floor(Date.now() / 1000) }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: p8, dsaEncoding: 'ieee-p1363' });
  apnsJwt = { token: `${head}.${body}.${b64url(sig)}`, at: Date.now() };
  return apnsJwt.token;
}

function sendApns(token: string, payload: object): Promise<number> {
  let auth: string | null = null;
  try {
    auth = apnsAuth();
  } catch {
    return Promise.resolve(0);
  }
  const topic = `${process.env.APNS_BUNDLE_ID || 'com.betterwaymortgages.os'}.voip`;
  if (!auth) return Promise.resolve(0);
  const host = process.env.APNS_SANDBOX === '1' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
  return new Promise((resolveRaw) => {
    let settled = false;
    const client = http2.connect(host);
    const resolve = (n: number) => {
      if (settled) return;
      settled = true;
      try {
        client.close();
      } catch {
        /* already closed */
      }
      resolveRaw(n);
    };
    client.on('error', () => resolve(0));
    const req = client.request({
      ':method': 'POST',
      ':path': `/3/device/${token}`,
      authorization: `bearer ${auth}`,
      'apns-topic': topic,
      'apns-push-type': 'voip',
      'apns-priority': '10',
      'apns-expiration': '0', // a ring that arrives late is worse than none
    });
    let status = 0;
    req.on('response', (h) => (status = Number(h[':status']) || 0));
    req.on('end', () => {
      client.close();
      resolve(status);
    });
    req.on('error', () => {
      client.close();
      resolve(0);
    });
    req.setTimeout(8_000, () => {
      req.close();
      resolve(0);
    });
    req.resume();
    req.end(JSON.stringify(payload));
  });
}

// ---------- FCM HTTP v1 (service account, RS256) ----------
let fcmAccess: { token: string; exp: number; project: string } | null = null;
async function fcmAuth(): Promise<{ token: string; project: string } | null> {
  const raw = process.env.FCM_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  if (fcmAccess && Date.now() < fcmAccess.exp) return fcmAccess;
  const sa = JSON.parse(raw) as { client_email: string; private_key: string; project_id: string; token_uri?: string };
  const aud = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud, iat: now, exp: now + 3600 }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${claims}`), sa.private_key.replace(/\\n/g, '\n'));
  const res = await fetch(aud, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${b64url(sig)}` }),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { access_token: string; expires_in: number };
  fcmAccess = { token: json.access_token, exp: Date.now() + (json.expires_in - 120) * 1000, project: sa.project_id };
  return fcmAccess;
}

async function sendFcm(token: string, data: Record<string, string>): Promise<number> {
  const auth = await fcmAuth().catch(() => null);
  if (!auth) return 0;
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${auth.project}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token, data, android: { priority: 'HIGH', ttl: '45s' } } }),
  }).catch(() => null);
  return res?.status ?? 0;
}

export interface IncomingCallPush {
  serverCallId: string;
  hasVideo: boolean;
  startedAt: string;
  caller: { id: string; displayName: string };
  metadata?: Record<string, string>;
}

/**
 * Rings these users' phones natively. Returns the users with no VoIP device (or whose sends all failed),
 * so the caller can fall back to the normal high-priority notification for them.
 */
export async function sendIncomingCallPush(userIds: string[], call: IncomingCallPush): Promise<string[]> {
  const fallback: string[] = [];
  await Promise.all(
    userIds.map(async (uid) => {
      const devices = await getVoipDevices(uid);
      const sent = await Promise.all(devices.map((d) => sendTo(uid, d, 'incomingCall', { eventId: crypto.randomUUID(), ...call })));
      if (!sent.some(Boolean)) fallback.push(uid);
    }),
  );
  return fallback;
}

/** Stops a ringing phone whose app is killed (Android; on iOS the woken app ends the call itself). */
export async function sendCallEndedPush(userIds: string[], serverCallId: string, reason: 'remoteEnded' | 'unanswered' | 'answeredElsewhere' | 'declinedElsewhere'): Promise<void> {
  await Promise.all(
    userIds.map(async (uid) => {
      const devices = (await getVoipDevices(uid)).filter((d) => d.type === 'FCM'); // a VoIP push on iOS must report a new call
      await Promise.all(devices.map((d) => sendTo(uid, d, 'callEnded', { eventId: crypto.randomUUID(), serverCallId, reason })));
    }),
  );
}

async function sendTo(uid: string, d: VoipDevice, messageType: 'incomingCall' | 'callEnded', event: object): Promise<boolean> {
  const status = d.type === 'APNS_VOIP' ? await sendApns(d.token, { [messageType]: event }) : await sendFcm(d.token, { messageType, [messageType]: JSON.stringify(event) });
  if (status === 410 || (d.type === 'FCM' && status === 404)) await removeVoipDevice(uid, d.token); // app uninstalled / token rotated
  return status === 200;
}
