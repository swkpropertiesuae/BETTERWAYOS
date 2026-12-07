import crypto from 'node:crypto';
import { deleteSetting, readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import { checkLoginLockout, clearLoginFailures, recordLoginFailure } from './guards';

/*
 * Login lockout shared by every server instance (5 failures in 15 minutes locks the account for 15 minutes).
 * The in-memory counters in guards.ts only see one server, so with several servers an attacker would get
 * 5 tries per server. The count lives in app_settings under a hash of the login name (no emails stored).
 * If the database cannot be reached the in-memory guard still applies.
 */
const MAX_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

interface SharedLockoutEntry {
  failures: number;
  lockedUntilMs: number;
  lastFailMs: number;
}

const keyFor = (login: string) =>
  `login_fail:${crypto.createHash('sha256').update(login.trim().toLowerCase()).digest('hex').slice(0, 32)}`;

export async function checkLoginLockoutShared(login: string): Promise<{ locked: boolean; retryAfterSec: number }> {
  const local = checkLoginLockout(login);
  if (local.locked) return local;
  try {
    const entry = await readSetting<SharedLockoutEntry | null>(keyFor(login), null);
    const now = Date.now();
    if (entry && entry.lockedUntilMs > now) {
      return { locked: true, retryAfterSec: Math.ceil((entry.lockedUntilMs - now) / 1000) };
    }
  } catch {
    /* in-memory guard above still applies */
  }
  return { locked: false, retryAfterSec: 0 };
}

export async function recordLoginFailureShared(
  login: string,
  maxFailures = MAX_FAILURES,
): Promise<{ locked: boolean; attemptsRemaining: number; retryAfterSec: number }> {
  const local = maxFailures === MAX_FAILURES ? recordLoginFailure(login) : { locked: false, attemptsRemaining: maxFailures, retryAfterSec: 0 };
  try {
    return await withSharedLock(keyFor(login), async () => {
      const now = Date.now();
      const prev = await readSetting<SharedLockoutEntry | null>(keyFor(login), null);
      const failures = prev && now - prev.lastFailMs <= LOCKOUT_MS ? prev.failures + 1 : 1;
      const locked = failures >= maxFailures || local.locked;
      await writeSetting(keyFor(login), { failures, lockedUntilMs: locked ? now + LOCKOUT_MS : 0, lastFailMs: now }, 'security');
      return {
        locked,
        attemptsRemaining: Math.max(0, maxFailures - failures),
        retryAfterSec: locked ? Math.ceil(LOCKOUT_MS / 1000) : 0,
      };
    });
  } catch {
    return local;
  }
}

export async function clearLoginFailuresShared(login: string): Promise<void> {
  clearLoginFailures(login);
  await deleteSetting(keyFor(login)).catch(() => undefined);
}
