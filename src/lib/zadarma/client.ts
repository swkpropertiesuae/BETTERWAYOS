import crypto from 'node:crypto';
import { timingSafeStringEqual } from '@/lib/security/guards';

/**
 * Official Zadarma REST API v1 client, RFC-1738 HMAC-SHA1/MD5 request signer,
 * and Webhook `Signature` verifier.
 *
 * Official auth algorithm (https://zadarma.com/en/support/api/):
 *   1. Sort params alphabetically by key.
 *   2. Encode query string per RFC 1738 (space as `+`, matching PHP http_build_query).
 *   3. signStr = method + paramsStr + md5(paramsStr)
 *   4. hmacHex = HMAC-SHA1(signStr, apiSecret).digest('hex')   // PHP hash_hmac returns lowercase hex by default
 *   5. signature = base64(utf8(hmacHex))
 *   6. Header: `Authorization: ${apiKey}:${signature}`
 */

export const ZADARMA_API_BASE = 'https://api.zadarma.com';
const REQUEST_TIMEOUT_MS = 10_000;

export interface ZadarmaCredentials {
  apiKey: string;
  apiSecret: string;
}

export interface ZadarmaApiErrorShape {
  status: 'error';
  message: string;
}

/** Encodes parameters in RFC-1738 format sorted alphabetically by key (matching PHP ksort + http_build_query RFC1738). */
export function buildZadarmaQueryString(params: Record<string, string | number | boolean | undefined | null> = {}): string {
  const entries = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && String(v) !== '')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  if (entries.length === 0) return '';

  const encodeRfc1738 = (str: string) =>
    encodeURIComponent(str)
      .replace(/%20/g, '+')
      .replace(/[!'()*~]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);

  return entries.map(([k, v]) => `${encodeRfc1738(k)}=${encodeRfc1738(String(v))}`).join('&');
}

/** Computes the exact Zadarma API v1 Authorization header signature. */
export function signZadarmaApiRequest(
  methodPath: string,
  params: Record<string, string | number | boolean | undefined | null>,
  apiSecret: string,
): { paramsStr: string; signature: string } {
  const normalizedMethod = methodPath.startsWith('/') ? methodPath : `/${methodPath}`;
  const paramsStr = buildZadarmaQueryString(params);
  const md5Hex = crypto.createHash('md5').update(paramsStr, 'utf8').digest('hex');
  const signBase = `${normalizedMethod}${paramsStr}${md5Hex}`;
  const hmacHex = crypto.createHmac('sha1', apiSecret).update(signBase, 'utf8').digest('hex');
  const signature = Buffer.from(hmacHex, 'utf8').toString('base64');
  return { paramsStr, signature };
}

/**
 * Computes the expected Zadarma webhook `Signature` header value for a given webhook event.
 * Per Zadarma official API docs:
 *  - NOTIFY_START / NOTIFY_INTERNAL / NOTIFY_END / NOTIFY_IVR: caller_id + called_did + call_start
 *  - NOTIFY_OUT_START / NOTIFY_OUT_END: internal + destination + call_start
 *  - NOTIFY_ANSWER: caller_id + destination + call_start
 *  - NOTIFY_RECORD: pbx_call_id + call_id_with_rec
 *  - SMS: result (raw JSON string of SMS result field)
 */
export function computeZadarmaWebhookSignature(
  event: string,
  fields: Record<string, string>,
  apiSecret: string,
): string | null {
  const ev = event.trim().toUpperCase();
  let payload = '';
  switch (ev) {
    case 'NOTIFY_START':
    case 'NOTIFY_INTERNAL':
    case 'NOTIFY_END':
    case 'NOTIFY_IVR':
      payload = `${fields.caller_id ?? ''}${fields.called_did ?? ''}${fields.call_start ?? ''}`;
      break;
    case 'NOTIFY_OUT_START':
    case 'NOTIFY_OUT_END':
      payload = `${fields.internal ?? ''}${fields.destination ?? ''}${fields.call_start ?? ''}`;
      break;
    case 'NOTIFY_ANSWER':
      payload = `${fields.caller_id ?? ''}${fields.destination ?? ''}${fields.call_start ?? ''}`;
      break;
    case 'NOTIFY_RECORD':
      payload = `${fields.pbx_call_id ?? ''}${fields.call_id_with_rec ?? ''}`;
      break;
    case 'SMS':
      payload = fields.result ?? '';
      break;
    default:
      return null;
  }
  const hmacHex = crypto.createHmac('sha1', apiSecret).update(payload, 'utf8').digest('hex');
  return Buffer.from(hmacHex, 'utf8').toString('base64');
}

export function verifyZadarmaWebhookSignature(
  event: string,
  fields: Record<string, string>,
  signatureHeader: string | null | undefined,
  apiSecret: string,
): boolean {
  const sig = String(signatureHeader ?? '').trim();
  if (!sig || !apiSecret) return false;
  const expected = computeZadarmaWebhookSignature(event, fields, apiSecret);
  if (!expected) return false;
  return timingSafeStringEqual(sig, expected);
}

export async function zadarmaRequest<T = Record<string, unknown>>(
  creds: ZadarmaCredentials,
  methodPath: string,
  options: {
    httpMethod?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    params?: Record<string, string | number | boolean | undefined | null>;
  } = {},
): Promise<T> {
  const httpMethod = options.httpMethod ?? 'GET';
  const params = options.params ?? {};
  const normalizedMethod = methodPath.startsWith('/') ? methodPath : `/${methodPath}`;
  const { paramsStr, signature } = signZadarmaApiRequest(normalizedMethod, params, creds.apiSecret);

  const isQueryMethod = httpMethod === 'GET' || httpMethod === 'DELETE';
  const url = `${ZADARMA_API_BASE}${normalizedMethod}${isQueryMethod && paramsStr ? `?${paramsStr}` : ''}`;

  const headers: Record<string, string> = {
    Authorization: `${creds.apiKey}:${signature}`,
    Accept: 'application/json',
  };
  let body: string | undefined;
  if (!isQueryMethod) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = paramsStr;
  }

  const res = await fetch(url, {
    method: httpMethod,
    headers,
    body,
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const rawText = await res.text();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText || '{}') as Record<string, unknown>;
  } catch {
    throw new Error(`Cloud PBX API returned non-JSON response (HTTP ${res.status}).`);
  }

  if (!res.ok || parsed.status === 'error') {
    const msg = typeof parsed.message === 'string' && parsed.message.trim()
      ? parsed.message.trim().replace(/zadarma/gi, 'Cloud PBX')
      : `Cloud PBX API error (HTTP ${res.status})`;
    throw new Error(msg);
  }

  return parsed as T;
}

export interface ZadarmaBalanceResponse {
  status: 'success';
  balance: number;
  currency: string;
}

export interface ZadarmaPbxInternalResponse {
  status: 'success';
  pbx_id: number | string;
  numbers: Array<number | string>;
}

export interface ZadarmaPbxInternalStatusResponse {
  status: 'success';
  pbx_id: number | string;
  number: number | string;
  is_online: boolean | string;
}

export interface ZadarmaDirectNumbersResponse {
  status: 'success';
  info: Array<{
    number: string;
    sip?: string;
    status?: string;
    description?: string;
    country?: string;
    caller_name?: string;
  }>;
}

export interface ZadarmaSipListResponse {
  status: 'success';
  sips: Array<{
    id: string;
    display_name: string;
    lines: number;
  }>;
  left?: number;
}

export interface ZadarmaWebRtcKeyResponse {
  status: 'success';
  key: string;
}

export interface ZadarmaCallbackResponse {
  status: 'success';
  from: string | number;
  to: string | number;
  time: number;
}

export interface ZadarmaRecordRequestResponse {
  status: 'success';
  link?: string;
  links?: string[];
  lifetime_till?: string;
}

export interface ZadarmaPbxStatsItem {
  call_id?: string;
  pbx_call_id?: string;
  sip?: string;
  callstart?: string;
  clid?: string;
  destination?: string;
  disposition?: string;
  seconds?: number;
  is_recorded?: string | boolean;
  billseconds?: number;
  cost?: number;
  currency?: string;
}

export interface ZadarmaPbxStatsResponse {
  status: 'success';
  start?: string;
  end?: string;
  stats?: ZadarmaPbxStatsItem[];
}

export interface ZadarmaSmsSendResponse {
  status: 'success';
  messages?: number;
  cost?: number;
  currency?: string;
}

export const zadarmaApi = {
  getBalance(creds: ZadarmaCredentials) {
    return zadarmaRequest<ZadarmaBalanceResponse>(creds, '/v1/info/balance/');
  },

  getPbxInternalNumbers(creds: ZadarmaCredentials) {
    return zadarmaRequest<ZadarmaPbxInternalResponse>(creds, '/v1/pbx/internal/');
  },

  getPbxInternalStatus(creds: ZadarmaCredentials, pbxId: string | number, extNumber: string | number) {
    const cleanPbx = String(pbxId).replace(/[^0-9]/g, '');
    const cleanExt = String(extNumber).replace(/[^0-9]/g, '');
    return zadarmaRequest<ZadarmaPbxInternalStatusResponse>(creds, `/v1/pbx/internal/${cleanPbx}-${cleanExt}/status/`);
  },

  getDirectNumbers(creds: ZadarmaCredentials) {
    return zadarmaRequest<ZadarmaDirectNumbersResponse>(creds, '/v1/direct_numbers/');
  },

  getSipAccounts(creds: ZadarmaCredentials) {
    return zadarmaRequest<ZadarmaSipListResponse>(creds, '/v1/sip/');
  },

  getWebRtcKey(creds: ZadarmaCredentials, sipLogin: string) {
    return zadarmaRequest<ZadarmaWebRtcKeyResponse>(creds, '/v1/webrtc/get_key/', {
      params: { sip: sipLogin.trim() },
    });
  },

  requestCallback(
    creds: ZadarmaCredentials,
    args: { from: string; to: string; sip?: string; predicted?: boolean },
  ) {
    return zadarmaRequest<ZadarmaCallbackResponse>(creds, '/v1/request/callback/', {
      params: {
        from: args.from.trim(),
        to: args.to.trim(),
        ...(args.sip ? { sip: args.sip.trim() } : {}),
        ...(args.predicted ? { predicted: '1' } : {}),
      },
    });
  },

  requestCallRecording(
    creds: ZadarmaCredentials,
    args: { callId?: string; pbxCallId?: string; lifetime?: number },
  ) {
    return zadarmaRequest<ZadarmaRecordRequestResponse>(creds, '/v1/pbx/record/request/', {
      params: {
        ...(args.callId ? { call_id: args.callId } : {}),
        ...(args.pbxCallId ? { pbx_call_id: args.pbxCallId } : {}),
        lifetime: args.lifetime ?? 1800,
      },
    });
  },

  getPbxStatistics(creds: ZadarmaCredentials, args: { start?: string; end?: string; version?: number } = {}) {
    return zadarmaRequest<ZadarmaPbxStatsResponse>(creds, '/v1/statistics/pbx/', {
      params: {
        ...(args.start ? { start: args.start } : {}),
        ...(args.end ? { end: args.end } : {}),
        version: args.version ?? 2,
      },
    });
  },

  sendSms(creds: ZadarmaCredentials, args: { number: string; message: string; callerId?: string }) {
    return zadarmaRequest<ZadarmaSmsSendResponse>(creds, '/v1/sms/send/', {
      httpMethod: 'POST',
      params: {
        number: args.number.trim(),
        message: args.message,
        ...(args.callerId?.trim() ? { caller_id: args.callerId.trim() } : {}),
      },
    });
  },

  setExtensionRecording(creds: ZadarmaCredentials, extId: string, status: 'on' | 'off') {
    return zadarmaRequest<{ status: 'success' }>(creds, '/v1/pbx/internal/recording/', {
      httpMethod: 'PUT',
      params: {
        id: extId.trim(),
        status,
      },
    });
  },
};
