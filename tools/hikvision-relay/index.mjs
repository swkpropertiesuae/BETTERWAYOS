/**
 * Betterway Mortgages LLC — Oud Metha Office Hikvision Door Fingerprint LAN Relay
 * Polls the Office 603 (Umm Hurair 2 / Oud Metha) Hikvision Access Control Terminal via standard ISAPI AcsEvent
 * and forwards HMAC-SHA256 signed check-in events to Betterway OS (os.betterwaymortgages.ae).
 *
 * Run on any always-on PC on the Oud Metha office LAN:
 *   node tools/hikvision-relay/index.mjs
 */
import crypto from 'node:crypto';

const HIK_HOST = (process.env.HIKVISION_HOST || 'http://10.255.254.64').replace(/\/+$/, '');
const HIK_USER = process.env.HIKVISION_USER || 'admin';
const HIK_PASS = process.env.HIKVISION_PASS || '';
const DEVICE_SERIAL = process.env.HIKVISION_SERIAL || 'DS-K1T342MFX-OUDMETHA';
const OS_WEBHOOK_URL = process.env.BW_OS_HIKVISION_URL || 'https://os.betterwaymortgages.ae/api/v1/attendance/hikvision';
const HMAC_SECRET = process.env.BW_HIKVISION_HMAC_SECRET || '';
const rawPollMs = Number(process.env.HIKVISION_POLL_MS);
const POLL_MS = Number.isFinite(rawPollMs) && rawPollMs >= 2_000 ? Math.min(rawPollMs, 300_000) : 15_000;
const PAGE_SIZE = 30;
const MAX_PAGES = 20;

if (!HIK_PASS || !HMAC_SECRET) {
  console.error('[Hikvision Relay] Missing required env vars: set HIKVISION_PASS and BW_HIKVISION_HMAC_SECRET before starting.');
  process.exit(1);
}

const seenEventIds = new Set();
let lastSyncIso = new Date(Date.now() - 5 * 60_000).toISOString();
let pollInFlight = false;

function assertSafeWebhookUrl(urlStr) {
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new Error(`Invalid BW_OS_HIKVISION_URL: ${urlStr}`);
  }
  const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !isLocal) {
    throw new Error(`Refusing non-HTTPS webhook target: ${urlStr}`);
  }
}

/** Supports Hikvision ISAPI Digest Auth (MD5) with automatic fallback from Basic Auth. */
function buildDigestHeader(method, uriPath, wwwAuth, username, password) {
  const params = {};
  const re = /([a-zA-Z0-9_-]+)=("([^"]*)"|([^,\s]+))/g;
  let m;
  while ((m = re.exec(wwwAuth)) !== null) {
    params[m[1]] = m[3] ?? m[4] ?? '';
  }
  const realm = params.realm || '';
  const nonce = params.nonce || '';
  const qop = (params.qop || '').split(',').map((s) => s.trim()).includes('auth') ? 'auth' : '';
  const cnonce = crypto.randomBytes(8).toString('hex');
  const nc = '00000001';
  const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
  const ha1 = md5(`${username}:${realm}:${password}`);
  const ha2 = md5(`${method}:${uriPath}`);
  const response = qop
    ? md5(`${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}`)
    : md5(`${ha1}:${nonce}:${ha2}`);
  const parts = [
    `username="${username}"`,
    `realm="${realm}"`,
    `nonce="${nonce}"`,
    `uri="${uriPath}"`,
    `response="${response}"`,
  ];
  if (params.opaque) parts.push(`opaque="${params.opaque}"`);
  if (qop) parts.push(`qop=${qop}`, `nc=${nc}`, `cnonce="${cnonce}"`);
  return `Digest ${parts.join(', ')}`;
}

async function fetchHikvisionPage(searchID, position, startTime, endTime) {
  const uriPath = '/ISAPI/AccessControl/AcsEvent?format=json';
  const body = JSON.stringify({
    AcsEventCond: {
      searchID,
      searchResultPosition: position,
      maxResults: PAGE_SIZE,
      major: 5, // Access control event
      minor: 38, // Fingerprint authentication passed
      startTime,
      endTime,
    },
  });

  const basicAuth = Buffer.from(`${HIK_USER}:${HIK_PASS}`).toString('base64');
  let res = await fetch(`${HIK_HOST}${uriPath}`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/json',
    },
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });

  if (res.status === 401) {
    const challenge = res.headers.get('www-authenticate') || '';
    if (/^Digest\s/i.test(challenge)) {
      const digestHeader = buildDigestHeader('POST', uriPath, challenge, HIK_USER, HIK_PASS);
      res = await fetch(`${HIK_HOST}${uriPath}`, {
        method: 'POST',
        headers: {
          Authorization: digestHeader,
          'Content-Type': 'application/json',
        },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
    }
  }
  return res;
}

async function pushToBetterwayOs(events) {
  const raw = JSON.stringify({ events });
  const sig = `sha256=${crypto.createHmac('sha256', HMAC_SECRET).update(raw).digest('hex')}`;
  const res = await fetch(OS_WEBHOOK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-betterway-hikvision-sig': sig,
    },
    body: raw,
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  const text = await res.text();
  console.log(`[${new Date().toISOString()}] Forwarded ${events.length} door event(s) -> HTTP ${res.status}: ${text.slice(0, 200)}`);
  return res.ok;
}

async function pollHikvision() {
  if (pollInFlight) return;
  pollInFlight = true;
  const nowIso = new Date().toISOString();
  const searchID = String(Date.now());

  try {
    const fresh = [];
    const freshUids = [];
    let position = 0;

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const res = await fetchHikvisionPage(searchID, position, lastSyncIso, nowIso);
      if (!res.ok) {
        console.error(`[Hikvision Relay] ISAPI HTTP ${res.status}`);
        return;
      }
      const json = await res.json();
      const acs = json?.AcsEvent ?? {};
      const list = Array.isArray(acs.InfoList) ? acs.InfoList : [];
      for (const item of list) {
        const uid = `${item.serialNo || item.time}-${item.employeeNoString}`;
        if (!item.employeeNoString || seenEventIds.has(uid)) continue;
        freshUids.push(uid);
        fresh.push({
          employeeNoString: item.employeeNoString,
          eventTime: item.time || nowIso,
          deviceSerial: DEVICE_SERIAL,
          verifyMode: item.currentVerifyMode || 'fingerprint',
        });
      }
      position += list.length;
      const hasMore = acs.responseStatusStrg === 'MORE' && list.length > 0;
      if (!hasMore || list.length < PAGE_SIZE) break;
    }

    if (fresh.length === 0) {
      lastSyncIso = nowIso;
    } else {
      const delivered = await pushToBetterwayOs(fresh);
      if (delivered) {
        for (const uid of freshUids) {
          if (seenEventIds.size >= 2000) {
            const oldest = seenEventIds.values().next().value;
            if (oldest !== undefined) seenEventIds.delete(oldest);
          }
          seenEventIds.add(uid);
        }
        lastSyncIso = nowIso;
      }
    }
  } catch (err) {
    console.error('[Hikvision Relay] Poll error:', err instanceof Error ? err.message : String(err));
  } finally {
    pollInFlight = false;
  }
}

assertSafeWebhookUrl(OS_WEBHOOK_URL);
console.log(`Betterway Oud Metha Hikvision Relay active -> ${OS_WEBHOOK_URL} (poll ${POLL_MS}ms)`);
setInterval(() => {
  void pollHikvision();
}, POLL_MS);
void pollHikvision();
