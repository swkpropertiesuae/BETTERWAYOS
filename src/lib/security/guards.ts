import crypto from 'node:crypto';

/**
 * Central defensive security, sanitization, validation, and rate-limiting primitives
 * for Betterway Mortgages OS v3.
 */

export const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
export const ISO_DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const ISO_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const SAFE_ID_RE = /^[A-Za-z0-9._-]{1,80}$/;

export const BLOCKED_UPLOAD_EXTENSIONS = new Set([
  'exe',
  'dll',
  'bat',
  'cmd',
  'com',
  'msi',
  'msp',
  'scr',
  'pif',
  'vbs',
  'vbe',
  'js',
  'jse',
  'mjs',
  'cjs',
  'wsf',
  'wsh',
  'ps1',
  'sh',
  'bash',
  'zsh',
  'hta',
  'jar',
  'apk',
  'php',
  'phtml',
  'jsp',
  'asp',
  'aspx',
  'cgi',
  'html',
  'htm',
  'xhtml',
  'shtml',
  'mhtml',
  'mht',
  'svg',
  'svgz',
  'xml',
  'xsl',
  'xslt',
  'xlsm',
  'docm',
  'pptm',
]);

export const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  'pdf',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'heic',
  'heif',
  'avif',
  'bmp',
  'tif',
  'tiff',
  'xlsx',
  'xls',
  'xlsb',
  'csv',
  'tsv',
  'doc',
  'docx',
  'rtf',
  'odt',
  'ods',
  'odp',
  'ppt',
  'pptx',
  'pages',
  'numbers',
  'key',
  'txt',
  'md',
  'json',
  'yaml',
  'yml',
  'zip',
  'rar',
  '7z',
  'tar',
  'gz',
  'eml',
  'msg',
  'mp3',
  'wav',
  'm4a',
  'ogg',
  'aac',
  'flac',
  'weba',
  'mp4',
  'mov',
  'm4v',
  'webm',
  'avi',
  'mkv',
  'dwg',
  'dxf',
  'psd',
  'ai',
  'eps',
  'ics',
  'vcf',
]);

export const ALLOWED_UPLOAD_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'image/avif',
  'image/bmp',
  'image/tiff',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'text/tab-separated-values',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation',
  'application/rtf',
  'text/plain',
  'text/markdown',
  'application/json',
  'application/zip',
  'application/x-rar-compressed',
  'application/x-7z-compressed',
  'application/gzip',
  'message/rfc822',
  'application/vnd.ms-outlook',
  'audio/mpeg',
  'audio/wav',
  'audio/mp4',
  'audio/ogg',
  'audio/aac',
  'audio/flac',
  'audio/webm',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-msvideo',
  'video/x-matroska',
  'text/calendar',
  'text/vcard',
  'application/octet-stream',
]);

export const SAFE_INLINE_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
]);

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sanitizeHexColor(value: unknown, fallback: string): string {
  const raw = String(value ?? '').trim();
  return SAFE_HEX_COLOR_RE.test(raw) ? raw : fallback;
}

export function clampString(value: unknown, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

export function parseFiniteNumber(
  value: unknown,
  opts: { fallback?: number; min?: number; max?: number } = {},
): number {
  const { fallback = 0, min = -1e15, max = 1e15 } = opts;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Prevents CSV / Excel DDE & formula injection (=, +, -, @, tab, CR)
 * while preserving numeric types cleanly.
 */
export function sanitizeSpreadsheetCell(value: unknown): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  const str = String(value);
  if (str.length === 0) return '';
  // Allow purely signed numbers like "-1500" or "+250" if strictly numeric? Neutralize leading formula triggers for strings.
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function sanitizeSpreadsheetRow(row: unknown[]): Array<string | number> {
  return row.map((cell) => sanitizeSpreadsheetCell(cell));
}

export function sanitizeHeaderFileName(name: string, fallback = 'export'): string {
  const clean = String(name ?? '')
    .replace(/[\r\n"\\/;<>:*?|]/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/[^A-Za-z0-9._ -]/g, '_')
    .trim()
    .slice(0, 96);
  return clean || fallback;
}

/**
 * Allows all non-executable business, media, archive, document, and custom file formats
 * while strictly blocking path traversal and executable/active-script extensions.
 */
export function isAllowedUploadFileName(fileName: string): boolean {
  const base = String(fileName || '').trim().toLowerCase();
  if (!base || base.startsWith('.') || base.includes('..') || base.includes('/') || base.includes('\\') || base.includes('\0')) return false;
  const parts = base.split('.');
  if (parts.length < 2 || !parts[0]) return false;
  const ext = parts[parts.length - 1];
  if (!ext || !/^[a-z0-9]{1,16}$/.test(ext)) return false;
  return !BLOCKED_UPLOAD_EXTENSIONS.has(ext);
}

export function sanitizeSafeHref(raw: unknown, fallback = '/'): string {
  const s = String(raw ?? '').trim();
  if (!s) return fallback;
  if (s.startsWith('/') && !s.startsWith('//')) {
    return s.replace(/[\r\n\t]/g, '');
  }
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString();
    }
  } catch {
    /* invalid URL */
  }
  return fallback;
}

export function sanitizeSafeMapsUrl(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    if (host === 'maps.google.com' || host === 'www.google.com' || host === 'google.com' || host === 'maps.app.goo.gl') {
      return u.toString();
    }
  } catch {
    /* invalid URL */
  }
  return null;
}

export function sanitizeSafeImageDataUrl(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (!s || s.length > 750_000) return null;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) {
    return s;
  }
  return null;
}

function normalizeUriValueForCheck(rawVal: string): string {
  return rawVal
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);?/g, (_, dec: string) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '')
    .replace(/&newline;/gi, '')
    .replace(/[\u0000-\u0020]+/g, '')
    .toLowerCase();
}

const DANGEROUS_HTML_TAGS =
  'script|iframe|object|embed|applet|form|svg|math|style|link|meta|base|template|noscript';

/**
 * Iteratively strips dangerous active HTML constructs (nested tags, comments, slash/newline-delimited
 * event handlers, srcdoc, and entity/control-char obfuscated javascript:/vbscript:/data:text/* URIs)
 * before storing or rendering server-side rich text.
 */
export function sanitizeSafeHtml(raw: unknown, maxLen = 60_000): string {
  let html = String(raw ?? '').slice(0, maxLen).replace(/\0/g, '');
  const pairedTagRe = new RegExp(
    `<\\s*(${DANGEROUS_HTML_TAGS})(?:[\\s/][^>]*)?>[\\s\\S]*?<\\s*\\/\\s*\\1\\s*>`,
    'gi',
  );
  const singleTagRe = new RegExp(`<\\s*\\/?\\s*(?:${DANGEROUS_HTML_TAGS})(?:[\\s/][^>]*)?\\/?>`, 'gi');

  for (let pass = 0; pass < 8; pass++) {
    const prev = html;
    html = html.replace(/<!--[\s\S]*?-->/g, '');
    html = html.replace(pairedTagRe, '');
    html = html.replace(singleTagRe, '');
    // Strip slash-, whitespace-, or newline-delimited event handlers (`on*`) and `srcdoc` attributes
    html = html.replace(/(?:[\s/]+)on[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    html = html.replace(/(?:[\s/]+)srcdoc(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '');
    // Neutralize entity-encoded or control-char-obfuscated dangerous URI schemes in link/media attributes
    html = html.replace(
      /([\s/]+)(href|src|xlink:href|action|formaction|poster|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
      (full, _sep: string, attr: string, dq?: string, sq?: string, bare?: string) => {
        const val = dq ?? sq ?? bare ?? '';
        const norm = normalizeUriValueForCheck(val);
        if (
          norm.startsWith('javascript:') ||
          norm.startsWith('vbscript:') ||
          norm.startsWith('data:text/') ||
          norm.startsWith('data:image/svg') ||
          norm.startsWith('data:application/')
        ) {
          return ` ${attr}="#blocked"`;
        }
        return full;
      },
    );
    if (html === prev) break;
  }
  return html.trim();
}

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validates UAE IBAN format + ISO 7064 Mod-97-10 checksum.
 */
export function isValidUaeIban(iban: string): boolean {
  const clean = String(iban || '').replace(/\s+/g, '').toUpperCase();
  if (!/^AE\d{21}$/.test(clean)) return false;
  const rearranged = clean.slice(4) + clean.slice(0, 4);
  let numeric = '';
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    numeric += code >= 65 && code <= 90 ? String(code - 55) : ch;
  }
  let remainder = 0;
  for (let i = 0; i < numeric.length; i++) {
    remainder = (remainder * 10 + Number(numeric[i])) % 97;
  }
  return remainder === 1;
}

/**
 * Extracts the client IP from headers that a trusted edge actually controls.
 * - `cf-connecting-ip` is honoured only when `BW_TRUST_CLOUDFLARE=true` (otherwise any client could forge it).
 * - AWS (Amplify / ECS behind one proxy): the right-most `x-forwarded-for` hop is the one the proxy appended.
 * - `x-real-ip` is honoured only when `BW_TRUST_PROXY=true`.
 * This value feeds rate limits and the office Wi-Fi IP lock, so it must never come from a client-forgeable header.
 */
/**
 * The visitor IP forwarded by the public website when it relays a portal request to the OS. Trusted only when the
 * website signed it (HMAC of "ip|timestamp" with BW_INTAKE_HMAC_SECRET) in the last 5 minutes; otherwise ignored.
 */
export function websiteRelayedClientIp(req: Request): string | null {
  const secret = process.env.BW_INTAKE_HMAC_SECRET?.trim();
  const ip = req.headers.get('x-betterway-client-ip')?.trim();
  const ts = req.headers.get('x-betterway-relay-ts')?.trim();
  const sig = req.headers.get('x-betterway-relay-sig')?.trim();
  if (!secret || !ip || !ts || !sig || ip.length > 64 || !/^[0-9a-fA-F:.]+$/.test(ip)) return null;
  const age = Math.abs(Date.now() - Number(ts));
  if (!Number.isFinite(age) || age > 5 * 60_000) return null;
  const expected = crypto.createHmac('sha256', secret).update(`${ip}|${ts}`).digest('hex');
  return timingSafeStringEqual(sig, expected) ? ip : null;
}

export function extractTrustedClientIp(req: Request): string {
  const relayed = websiteRelayedClientIp(req);
  if (relayed) return relayed;
  if (process.env.BW_TRUST_CLOUDFLARE === 'true') {
    const cfIp = req.headers.get('cf-connecting-ip')?.trim();
    if (cfIp) return cfIp;
  }
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const parts = xff.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  if (process.env.BW_TRUST_PROXY === 'true') {
    const realIp = req.headers.get('x-real-ip')?.trim();
    if (realIp) return realIp;
  }
  return '127.0.0.1';
}

// In-memory sliding window rate limiter & login lockout store (per-instance defense-in-depth)
interface RateBucket {
  hits: number[];
}
interface LockoutEntry {
  failures: number;
  lockedUntilMs: number;
  lastFailMs: number;
}

const rateBuckets = new Map<string, RateBucket>();
const loginLockouts = new Map<string, LockoutEntry>();

export function checkRateLimit(
  key: string,
  maxHits: number,
  windowMs: number,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets.entries()) {
      if (v.hits.length === 0 || now - v.hits[v.hits.length - 1] > windowMs) {
        rateBuckets.delete(k);
      }
    }
  }
  const bucket = rateBuckets.get(key) ?? { hits: [] };
  bucket.hits = bucket.hits.filter((ts) => now - ts < windowMs);
  if (bucket.hits.length >= maxHits) {
    const oldest = bucket.hits[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    rateBuckets.set(key, bucket);
    return { allowed: false, retryAfterSec };
  }
  bucket.hits.push(now);
  rateBuckets.set(key, bucket);
  return { allowed: true, retryAfterSec: 0 };
}

const MAX_LOGIN_FAILURES = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

export function checkLoginLockout(email: string): { locked: boolean; retryAfterSec: number } {
  const key = email.trim().toLowerCase();
  const entry = loginLockouts.get(key);
  if (!entry) return { locked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (entry.lockedUntilMs > now) {
    return { locked: true, retryAfterSec: Math.ceil((entry.lockedUntilMs - now) / 1000) };
  }
  if (now - entry.lastFailMs > LOGIN_LOCKOUT_MS) {
    loginLockouts.delete(key);
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordLoginFailure(email: string): { locked: boolean; attemptsRemaining: number; retryAfterSec: number } {
  const key = email.trim().toLowerCase();
  const now = Date.now();
  const prev = loginLockouts.get(key);
  const failures = prev && now - prev.lastFailMs <= LOGIN_LOCKOUT_MS ? prev.failures + 1 : 1;
  const locked = failures >= MAX_LOGIN_FAILURES;
  const lockedUntilMs = locked ? now + LOGIN_LOCKOUT_MS : 0;
  loginLockouts.set(key, { failures, lockedUntilMs, lastFailMs: now });
  return {
    locked,
    attemptsRemaining: Math.max(0, MAX_LOGIN_FAILURES - failures),
    retryAfterSec: locked ? Math.ceil(LOGIN_LOCKOUT_MS / 1000) : 0,
  };
}

export function clearLoginFailures(email: string): void {
  loginLockouts.delete(email.trim().toLowerCase());
}

export function resetSecurityRateLimitersForTest(): void {
  rateBuckets.clear();
  loginLockouts.clear();
}
