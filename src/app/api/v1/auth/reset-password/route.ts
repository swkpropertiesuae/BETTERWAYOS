import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { hashPassword } from '@/lib/auth/password';
import { passwordProblem } from '@/lib/auth/password-policy';
import { passwordFingerprint } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import {
  clearResetRequest,
  consumeResetToken,
  hashResetToken,
  isValidResetTokenFormat,
  readResetToken,
} from '@/lib/auth/password-reset-links';
import { withSharedLock } from '@/lib/office/store';
import { checkRateLimit, extractTrustedClientIp } from '@/lib/security/guards';
import { clearLoginFailuresShared } from '@/lib/security/login-lockout-shared';

const NO_STORE = { 'Cache-Control': 'no-store' };
const DEAD_LINK = 'This reset link has expired or was already used. Use "Forgot password?" on the sign-in page to ask for a new one.';

function limited(req: Request) {
  const ip = extractTrustedClientIp(req);
  return checkRateLimit(`reset-password-ip:${ip}`, 30, 15 * 60 * 1000);
}

async function liveTarget(token: string) {
  const stored = await readResetToken(token);
  if (!stored) return null;
  const db = await getSupabaseAdmin();
  const { data: user } = await db
    .from('users')
    .select('id,name,email,role,password_hash')
    .eq('id', stored.userId)
    .eq('active', true)
    .maybeSingle();
  // A password change after the link was made (by the person or an admin) retires the link.
  if (!user || passwordFingerprint(user.password_hash) !== stored.pv) return null;
  return { stored, user };
}

/** Public: checks a reset link before showing the form. */
export async function GET(req: Request) {
  const limit = limited(req);
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many attempts. Please wait and retry.' }, { status: 429, headers: NO_STORE });
  }
  const token = new URL(req.url).searchParams.get('token') || '';
  try {
    const found = await liveTarget(token);
    if (!found) return NextResponse.json({ valid: false, error: DEAD_LINK }, { status: 410, headers: NO_STORE });
    return NextResponse.json({ valid: true, email: found.user.email }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: 'Could not check the link right now. Please retry.' }, { status: 500, headers: NO_STORE });
  }
}

/** Public: sets a new password with a single-use reset link. */
export async function POST(req: Request) {
  const limit = limited(req);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many attempts. Please wait and retry.' },
      { status: 429, headers: { ...NO_STORE, 'Retry-After': String(limit.retryAfterSec) } },
    );
  }
  let body: { token?: unknown; newPassword?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: NO_STORE });
  }
  const token = typeof body.token === 'string' ? body.token : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  if (!isValidResetTokenFormat(token)) {
    return NextResponse.json({ error: DEAD_LINK }, { status: 410, headers: NO_STORE });
  }

  try {
    const lockKey = `pw-reset-link:${hashResetToken(token).slice(0, 16)}`;
    return await withSharedLock(lockKey, async () => {
      const found = await liveTarget(token);
      if (!found) return NextResponse.json({ error: DEAD_LINK }, { status: 410, headers: NO_STORE });
      const { stored, user } = found;
      const problem = passwordProblem(newPassword, user.email);
      if (problem) return NextResponse.json({ error: problem }, { status: 400, headers: NO_STORE });

      const db = await getSupabaseAdmin();
      const { error } = await db.from('users').update({ password_hash: hashPassword(newPassword) }).eq('id', user.id);
      if (error) throw error;
      // The new password already retires the link (its fingerprint no longer matches); this tidies it away.
      await consumeResetToken(user.id, stored.tokenHash).catch(() => {});
      await clearResetRequest(user.id).catch(() => {});
      await clearLoginFailuresShared(user.email).catch(() => {});
      await logAudit(user, 'users', user.id, 'PASSWORD_RESET_BY_LINK', { issuedBy: stored.issuedBy }).catch(() => {});
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    });
  } catch {
    return NextResponse.json({ error: 'Could not reset the password right now. Please retry.' }, { status: 500, headers: NO_STORE });
  }
}
