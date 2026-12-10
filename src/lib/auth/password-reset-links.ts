import crypto from 'node:crypto';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { deleteSetting, listSettings, readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import { passwordFingerprint } from '@/lib/auth/session';
import { canResetPasswordFor, PASSWORD_RESET_ROLES } from '@/lib/auth/password-policy';
import { dispatchExpoPushToUsers } from '@/lib/notifications/push-dispatch';

/** How long an emailed reset link works. */
export const RESET_LINK_TTL_MS = 24 * 60 * 60 * 1000;
/** One admin alert per person in this window, however often they press "Forgot password". */
const REQUEST_ALERT_COOLDOWN_MS = 15 * 60 * 1000;

const REQUEST_PREFIX = 'auth:pw_reset_request:';
const TOKEN_PREFIX = 'auth:pw_reset_token:';
const USER_TOKEN_PREFIX = 'auth:pw_reset_user:';

export interface ResetRequest {
  userId: string;
  name: string;
  email: string;
  role: string;
  requestedAt: string;
  lastAlertAt: string;
  count: number;
}

interface StoredToken {
  userId: string;
  email: string;
  expiresAt: string;
  /** Fingerprint of the password hash when the link was made: the link dies if the password changes first. */
  pv: string;
  issuedBy: string;
}

export const hashResetToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
export const TOKEN_RE = /^[A-Za-z0-9_-]{40,64}$/;

export function isValidResetTokenFormat(token: unknown): token is string {
  return typeof token === 'string' && TOKEN_RE.test(token);
}

/** Records a "forgot password" request and alerts the staff who may reset this person's password. */
export async function recordResetRequest(user: { id: string; name: string; email: string; role: string }): Promise<void> {
  const key = `${REQUEST_PREFIX}${user.id}`;
  const now = new Date();
  const prev = await readSetting<ResetRequest | null>(key, null);
  const alertDue = !prev || now.getTime() - Date.parse(prev.lastAlertAt) >= REQUEST_ALERT_COOLDOWN_MS;
  const next: ResetRequest = {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    requestedAt: now.toISOString(),
    lastAlertAt: alertDue ? now.toISOString() : prev!.lastAlertAt,
    count: (prev?.count ?? 0) + 1,
  };
  await writeSetting(key, next, user.id);
  if (!alertDue) return;

  const db = await getSupabaseAdmin();
  const { data } = await db
    .from('users')
    .select('id,role')
    .in('role', [...PASSWORD_RESET_ROLES])
    .eq('active', true);
  const admins = ((data ?? []) as Array<{ id: string; role: string }>).filter(
    (a) => a.id !== user.id && a.id !== 'USR-DEMO' && canResetPasswordFor(a.role, user.role),
  );
  if (admins.length === 0) return;
  const title = 'Password reset requested';
  const body = `${user.name} (${user.email}) forgot their password. Open My password to email them a reset link.`;
  await db.from('notifications').insert(
    admins.map((a) => ({ recipient_user_id: a.id, title, body, severity: 'warning', href: '/os/account' })),
  );
  await dispatchExpoPushToUsers(
    admins.map((a) => a.id),
    { title, body, channelId: 'approvals', url: '/os/account', severity: 'warning' },
  ).catch(() => undefined);
}

/** Open requests the given admin may act on, newest first. */
export async function listResetRequests(actorRole: string): Promise<ResetRequest[]> {
  const all = await listSettings<ResetRequest>(REQUEST_PREFIX, 500);
  return Object.values(all)
    .filter((r) => r && canResetPasswordFor(actorRole, r.role))
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
}

export async function clearResetRequest(userId: string): Promise<void> {
  await deleteSetting(`${REQUEST_PREFIX}${userId}`);
}

/** Makes a single-use reset link for one person; any earlier link for them stops working. */
export async function issueResetToken(
  target: { id: string; email: string; password_hash: string | null },
  issuedBy: string,
): Promise<{ token: string; expiresAt: string }> {
  return withSharedLock(`pw_reset_user_${target.id}`, async () => {
    const userKey = `${USER_TOKEN_PREFIX}${target.id}`;
    const previous = await readSetting<{ tokenHash: string } | null>(userKey, null);
    if (previous?.tokenHash) await deleteSetting(`${TOKEN_PREFIX}${previous.tokenHash}`);

    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashResetToken(token);
    const expiresAt = new Date(Date.now() + RESET_LINK_TTL_MS).toISOString();
    const stored: StoredToken = {
      userId: target.id,
      email: target.email,
      expiresAt,
      pv: passwordFingerprint(target.password_hash),
      issuedBy,
    };
    await writeSetting(`${TOKEN_PREFIX}${tokenHash}`, stored, issuedBy);
    await writeSetting(userKey, { tokenHash }, issuedBy);
    return { token, expiresAt };
  });
}

/** The live token record for a link, or null when it is unknown, expired or already used. */
export async function readResetToken(token: string): Promise<(StoredToken & { tokenHash: string }) | null> {
  if (!isValidResetTokenFormat(token)) return null;
  const tokenHash = hashResetToken(token);
  const stored = await readSetting<StoredToken | null>(`${TOKEN_PREFIX}${tokenHash}`, null);
  if (!stored || !(Date.parse(stored.expiresAt) > Date.now())) return null; // NaN expiry fails closed
  return { ...stored, tokenHash };
}

/** Removes a link once used, so it can't be used twice. */
export async function consumeResetToken(userId: string, tokenHash: string): Promise<void> {
  await deleteSetting(`${TOKEN_PREFIX}${tokenHash}`);
  await deleteSetting(`${USER_TOKEN_PREFIX}${userId}`);
}

export function resetLinkFor(origin: string, token: string): string {
  return `${origin.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(token)}`;
}

/** The address links should point at: the configured app URL, else the request's own origin (never 0.0.0.0/loopback in prod). */
export function appOrigin(req: Request): string {
  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (envUrl && /^https?:\/\//.test(envUrl)) return envUrl.replace(/\/$/, '');
  try {
    const u = new URL(req.url);
    const host = u.hostname.toLowerCase();
    if (
      process.env.NODE_ENV === 'production' &&
      (host === '0.0.0.0' || host === '127.0.0.1' || host === 'localhost' || host === '::1')
    ) {
      return 'https://os.betterwaymortgages.ae';
    }
    return u.origin;
  } catch {
    return 'https://os.betterwaymortgages.ae';
  }
}

export function resetEmail(name: string, link: string, adminName: string): { subject: string; body: string } {
  return {
    subject: 'Reset your Betterway OS password',
    body: [
      `Hi ${name},`,
      '',
      'You asked to reset your Betterway OS password. Open this link to choose a new one:',
      '',
      link,
      '',
      'The link works once and expires in 24 hours. If you did not ask for this, ignore this email and tell your manager.',
      '',
      `${adminName}`,
      'Betterway Mortgages',
    ].join('\n'),
  };
}
