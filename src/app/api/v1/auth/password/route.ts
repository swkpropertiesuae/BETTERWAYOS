import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { attachSessionCookie, requireSession, signSessionForSessionUser } from '@/lib/auth/session';
import { hashPassword, verifyPassword } from '@/lib/auth/password';
import { passwordProblem } from '@/lib/auth/password-policy';
import { logAudit } from '@/lib/auth/approvals';
import { checkRateLimit } from '@/lib/security/guards';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** Signed-in staff change their own password: current password, then the new one. */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const user = auth.user;
  if (user.isDemoAccount) {
    return NextResponse.json({ error: 'The demo account password cannot be changed.' }, { status: 403, headers: NO_STORE });
  }

  const limit = checkRateLimit(`password-change:${user.id}`, 5, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many attempts. Please wait and retry.' },
      { status: 429, headers: { ...NO_STORE, 'Retry-After': String(limit.retryAfterSec) } },
    );
  }

  let body: { currentPassword?: unknown; newPassword?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: NO_STORE });
  }
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  if (!currentPassword || !newPassword) {
    return NextResponse.json({ error: 'Enter your current and new password.' }, { status: 400, headers: NO_STORE });
  }
  const problem = passwordProblem(newPassword, user.email);
  if (problem) return NextResponse.json({ error: problem }, { status: 400, headers: NO_STORE });
  if (newPassword === currentPassword) {
    return NextResponse.json({ error: 'The new password must be different.' }, { status: 400, headers: NO_STORE });
  }

  try {
    const db = await getSupabaseAdmin();
    const { data: row } = await db
      .from('users')
      .select('id,password_hash')
      .eq('id', user.id)
      .eq('active', true)
      .maybeSingle();
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      await logAudit(user, 'users', user.id, 'PASSWORD_CHANGE_FAILED', {}).catch(() => {});
      return NextResponse.json({ error: 'Your current password is not correct.' }, { status: 400, headers: NO_STORE });
    }
    const { error } = await db.from('users').update({ password_hash: hashPassword(newPassword) }).eq('id', user.id);
    if (error) throw error;
    await logAudit(user, 'users', user.id, 'PASSWORD_CHANGED', {}).catch(() => {});
    // Every other signed-in device is signed out by the new password; this one gets a fresh session.
    const token = await signSessionForSessionUser(user);
    const isNative = req.headers.get('x-bw-client') === 'native';
    return attachSessionCookie(NextResponse.json({ ok: true, ...(isNative ? { token } : {}) }, { headers: NO_STORE }), token);
  } catch {
    return NextResponse.json({ error: 'Could not change the password right now. Please retry.' }, { status: 500, headers: NO_STORE });
  }
}
