import crypto from 'node:crypto';
import { readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import { OFFICIAL_OFFICE_WIFI } from './office-network';

export const KIOSK_COOKIE_NAME = 'bw_kiosk_session';
export const KIOSK_CONFIG_KEY = 'attendance_kiosk_config';
const KIOSK_SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days for dedicated wall-mounted reception tablets

export interface AttendanceKioskConfig {
  kioskEnabled: boolean;
  kioskLabel: string;
  kioskPinHash: string | null;
  kioskPinSetAt: string | null;
  kioskPinSetBy: string | null;
  kioskSessionVersion: number;
  fixedWallQrEnabled: boolean;
  fixedWallQrVersion: number;
  fixedWallQrRotatedAt: string | null;
  fixedWallQrRotatedBy: string | null;
}

export interface KioskSessionPayload {
  kind: 'kiosk';
  branchId: string;
  v: number;
  label: string;
  iat: number;
  exp: number;
}

export const DEFAULT_ATTENDANCE_KIOSK_CONFIG: AttendanceKioskConfig = {
  kioskEnabled: true,
  kioskLabel: 'Oud Metha HQ · Reception Tablet',
  kioskPinHash: null,
  kioskPinSetAt: null,
  kioskPinSetBy: null,
  kioskSessionVersion: 1,
  fixedWallQrEnabled: true,
  fixedWallQrVersion: 1,
  fixedWallQrRotatedAt: null,
  fixedWallQrRotatedBy: null,
};

function getKioskSecret(): string {
  const s = process.env.BW_SESSION_SECRET?.trim();
  if (s) return s;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CRITICAL_CONFIG: BW_SESSION_SECRET must be set in production.');
  }
  return 'dev-betterway-qr-secret';
}

function normalizeConfig(raw: Partial<AttendanceKioskConfig> | null | undefined): AttendanceKioskConfig {
  const base = DEFAULT_ATTENDANCE_KIOSK_CONFIG;
  if (!raw || typeof raw !== 'object') return { ...base };
  return {
    kioskEnabled: typeof raw.kioskEnabled === 'boolean' ? raw.kioskEnabled : base.kioskEnabled,
    kioskLabel:
      typeof raw.kioskLabel === 'string' && raw.kioskLabel.trim()
        ? raw.kioskLabel.trim().slice(0, 80)
        : base.kioskLabel,
    kioskPinHash: typeof raw.kioskPinHash === 'string' && raw.kioskPinHash.startsWith('scrypt:') ? raw.kioskPinHash : null,
    kioskPinSetAt: typeof raw.kioskPinSetAt === 'string' ? raw.kioskPinSetAt : null,
    kioskPinSetBy: typeof raw.kioskPinSetBy === 'string' ? raw.kioskPinSetBy : null,
    kioskSessionVersion:
      typeof raw.kioskSessionVersion === 'number' && Number.isInteger(raw.kioskSessionVersion) && raw.kioskSessionVersion >= 1
        ? raw.kioskSessionVersion
        : 1,
    fixedWallQrEnabled: typeof raw.fixedWallQrEnabled === 'boolean' ? raw.fixedWallQrEnabled : base.fixedWallQrEnabled,
    fixedWallQrVersion:
      typeof raw.fixedWallQrVersion === 'number' && Number.isInteger(raw.fixedWallQrVersion) && raw.fixedWallQrVersion >= 1
        ? raw.fixedWallQrVersion
        : 1,
    fixedWallQrRotatedAt: typeof raw.fixedWallQrRotatedAt === 'string' ? raw.fixedWallQrRotatedAt : null,
    fixedWallQrRotatedBy: typeof raw.fixedWallQrRotatedBy === 'string' ? raw.fixedWallQrRotatedBy : null,
  };
}

export async function loadAttendanceKioskConfig(): Promise<AttendanceKioskConfig> {
  try {
    const raw = await readSetting<Partial<AttendanceKioskConfig> | null>(KIOSK_CONFIG_KEY, null);
    return normalizeConfig(raw);
  } catch {
    return { ...DEFAULT_ATTENDANCE_KIOSK_CONFIG };
  }
}

export async function mutateAttendanceKioskConfig(
  actorId: string,
  mutator: (prev: AttendanceKioskConfig) => AttendanceKioskConfig,
): Promise<AttendanceKioskConfig> {
  return withSharedLock(KIOSK_CONFIG_KEY, async () => {
    const prev = await loadAttendanceKioskConfig();
    const next = normalizeConfig(mutator(prev));
    await writeSetting(KIOSK_CONFIG_KEY, next, actorId);
    return next;
  });
}

/** Validate a reception kiosk PIN (4 to 12 numeric digits). */
export function isValidKioskPinFormat(pin: string): boolean {
  return /^\d{4,12}$/.test(pin.trim());
}

/** Salted scrypt hash for storing the standalone tablet kiosk PIN. */
export function hashKioskPin(pin: string): string {
  const clean = pin.trim();
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(clean, salt, 32).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyKioskPin(pin: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex || !/^[0-9a-f]+$/i.test(expectedHex)) return false;
  try {
    const actual = crypto.scryptSync(pin.trim(), salt, expectedHex.length / 2);
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/** Signed HMAC cookie token for a standalone reception tablet kiosk (zero OS privileges). */
export function signKioskSessionToken(params: { branchId?: string; sessionVersion: number; label: string }): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: KioskSessionPayload = {
    kind: 'kiosk',
    branchId: params.branchId || OFFICIAL_OFFICE_WIFI.branchId,
    v: params.sessionVersion,
    label: params.label.slice(0, 80),
    iat: now,
    exp: now + KIOSK_SESSION_TTL_SEC,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getKioskSecret()).update(`BW-KIOSK:${encoded}`).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyKioskSessionToken(token: string | null | undefined): KioskSessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  try {
    const expected = crypto.createHmac('sha256', getKioskSecret()).update(`BW-KIOSK:${encoded}`).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<KioskSessionPayload>;
    if (parsed.kind !== 'kiosk' || !parsed.branchId || typeof parsed.v !== 'number' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed as KioskSessionPayload;
  } catch {
    return null;
  }
}

export function extractKioskCookieFromRequest(req: Request): string | null {
  const raw = req.headers.get('cookie') || '';
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    if (name === KIOSK_COOKIE_NAME) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return null; // malformed percent-encoding must not throw (URIError → 500)
      }
    }
  }
  return null;
}

/**
 * Cryptographically signed, revocable static Fixed Wall QR token for printed office posters.
 * Format: BWFIXED:<BRANCH_ID>:V<VERSION>:<16-hex-hmac>
 * Always requires GPS geofence + office Wi-Fi checks on check-in so screenshots cannot be abused remotely.
 */
export function generateFixedWallQrToken(version: number, branchId: string = OFFICIAL_OFFICE_WIFI.branchId): string {
  const cleanBranch = branchId.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') || OFFICIAL_OFFICE_WIFI.branchId;
  const v = Math.max(1, Math.floor(version));
  const sig = crypto
    .createHmac('sha256', getKioskSecret())
    .update(`BW-FIXED-WALL-QR:${cleanBranch}:V${v}`)
    .digest('hex')
    .slice(0, 16);
  return `BWFIXED:${cleanBranch}:V${v}:${sig}`;
}

export function verifyFixedWallQrToken(
  token: string,
  activeVersion: number,
  branchId: string = OFFICIAL_OFFICE_WIFI.branchId,
): { ok: true; branchId: string; version: number } | { ok: false; reason: string } {
  const trimmed = String(token || '').trim();
  if (!trimmed.startsWith('BWFIXED:')) {
    return { ok: false, reason: 'Not a Fixed Wall QR token.' };
  }
  const parts = trimmed.split(':');
  if (parts.length !== 4) {
    return { ok: false, reason: 'Malformed Fixed Wall QR code.' };
  }
  const [, rawBranch, rawVer, sig] = parts;
  const expectedBranch = branchId.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') || OFFICIAL_OFFICE_WIFI.branchId;
  if (rawBranch !== expectedBranch) {
    return { ok: false, reason: 'Fixed Wall QR belongs to a different office branch.' };
  }
  const verMatch = /^V(\d{1,6})$/.exec(rawVer || '');
  if (!verMatch || !/^[0-9a-f]{16}$/i.test(sig || '')) {
    return { ok: false, reason: 'Invalid Fixed Wall QR signature.' };
  }
  const version = Number(verMatch[1]);
  const expectedSig = crypto
    .createHmac('sha256', getKioskSecret())
    .update(`BW-FIXED-WALL-QR:${expectedBranch}:V${version}`)
    .digest('hex')
    .slice(0, 16);
  const a = Buffer.from(sig.toLowerCase());
  const b = Buffer.from(expectedSig.toLowerCase());
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'Tampered Fixed Wall QR code.' };
  }
  if (version !== Math.max(1, Math.floor(activeVersion))) {
    return {
      ok: false,
      reason: `Printed Wall QR V${version} was revoked by Admin. Please scan the latest printed wall poster (V${activeVersion}) or the live reception screen.`,
    };
  }
  return { ok: true, branchId: expectedBranch, version };
}
