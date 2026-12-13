import crypto from 'node:crypto';

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_NEW_PASSWORD_LENGTH = 128;

/** Roles that may give another staff member a new temporary password. */
export const PASSWORD_RESET_ROLES = ['OWNER', 'HR_MANAGER', 'OFFICE_ADMIN'] as const;

/** Returns a plain-English problem with a new password, or null when it is acceptable. */
export function passwordProblem(password: string, email = ''): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password.length > MAX_NEW_PASSWORD_LENGTH) {
    return `Use at most ${MAX_NEW_PASSWORD_LENGTH} characters.`;
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Use both letters and numbers.';
  }
  const lower = password.toLowerCase();
  const local = email.split('@')[0]?.toLowerCase() || '';
  if (local.length >= 3 && lower.includes(local)) {
    return 'Do not use your email name in the password.';
  }
  if (/^(.)\1+$/.test(password) || /(password|betterway|12345678|qwerty)/i.test(password)) {
    return 'That password is too easy to guess.';
  }
  return null;
}

const COMMON_CLIENT_PASSWORDS = /^(password\d*|passw0rd|12345678\d*|123456789\d*|87654321|qwerty\w{0,6}|11111111|abc12345|abcd1234|iloveyou|letmein\w*|welcome\d*|admin\d*|dubai\d*|uae\d*|mortgage\d*|betterway\d*)$/i;

/**
 * Client portal passwords (clients set them here or on the website's application form, which asks for at least
 * 8 characters). Keeps that minimum so website applications still go through, and refuses the guessable ones.
 */
export function clientPortalPasswordProblem(password: string, refId = ''): string | null {
  if (typeof password !== 'string' || password.length < 8) return 'Use at least 8 characters.';
  if (password.length > MAX_NEW_PASSWORD_LENGTH) return `Use at most ${MAX_NEW_PASSWORD_LENGTH} characters.`;
  if (/^(.)\1+$/.test(password) || COMMON_CLIENT_PASSWORDS.test(password)) return 'That password is too easy to guess.';
  if (refId && password.toUpperCase().includes(refId.toUpperCase())) return 'Do not use your reference number as the password.';
  return null;
}

/** Roles whose accounts reach client data or staff records broadly; only an Owner resets them. */
const ADMIN_TIER_ROLES = new Set(['OWNER', 'TEAM_MANAGER', 'OPERATIONS_MANAGER', 'HR_MANAGER', 'OFFICE_ADMIN']);

/**
 * Whether `actorRole` may reset the password of someone with `targetRole`.
 * Owners reset anyone. HR and the Office Admin reset everyone else, but never an admin-tier account
 * (each other, managers or Owners), because the reset hands them the new password or link and so
 * would let them sign in as someone with wider access.
 */
export function canResetPasswordFor(actorRole: string, targetRole: string): boolean {
  if (!(PASSWORD_RESET_ROLES as readonly string[]).includes(actorRole)) return false;
  if (actorRole === 'OWNER') return true;
  return !ADMIN_TIER_ROLES.has(targetRole);
}

const TEMP_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

/** A random temporary password such as `Bw-7kPq-Xm4t-9RzA` (letters and digits, no look-alike characters). */
export function generateTempPassword(): string {
  const group = () =>
    Array.from({ length: 4 }, () => TEMP_ALPHABET[crypto.randomInt(TEMP_ALPHABET.length)]).join('');
  let pw = '';
  do {
    pw = `Bw-${group()}-${group()}-${group()}`;
  } while (!/[0-9]/.test(pw));
  return pw;
}
