import crypto from 'node:crypto';

const MAX_PASSWORD_LENGTH = 256;
const HEX_64_RE = /^[0-9a-f]{64}$/i;
const DUMMY_HASH = '0123456789abcdef0123456789abcdef:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

export function hashPassword(password: string, salt?: string): string {
  if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error('Password must be between 1 and 256 characters.');
  }
  const s = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, s, 32).toString('hex');
  return `${s}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    return false;
  }
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, orig] = parts;
  if (!salt || !orig || !HEX_64_RE.test(orig)) return false;
  const check = crypto.scryptSync(password, salt, 32).toString('hex');
  const a = Buffer.from(orig, 'hex');
  const b = Buffer.from(check, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Runs constant-time scrypt work when an email is not found to prevent timing-based user enumeration. */
export function dummyVerifyPassword(password: string): void {
  if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    return;
  }
  verifyPassword(password, DUMMY_HASH);
}
