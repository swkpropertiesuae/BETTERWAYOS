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

/** Whether `actorRole` may reset the password of someone with `targetRole`. Only Owners reset Owners. */
export function canResetPasswordFor(actorRole: string, targetRole: string): boolean {
  if (!(PASSWORD_RESET_ROLES as readonly string[]).includes(actorRole)) return false;
  if (targetRole === 'OWNER') return actorRole === 'OWNER';
  return true;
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
