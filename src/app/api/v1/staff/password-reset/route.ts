import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { requireSession } from '@/lib/auth/session';
import { hashPassword } from '@/lib/auth/password';
import { canResetPasswordFor, generateTempPassword, PASSWORD_RESET_ROLES } from '@/lib/auth/password-policy';
import { logAudit } from '@/lib/auth/approvals';
import { checkRateLimit, SAFE_ID_RE } from '@/lib/security/guards';
import {
  appOrigin,
  clearResetRequest,
  issueResetToken,
  listResetRequests,
  resetEmail,
  resetLinkFor,
} from '@/lib/auth/password-reset-links';
import { dispatchPlatformEmailBestEffort } from '@/lib/case-logins/mail-analyzer';

const NO_STORE = { 'Cache-Control': 'no-store' };

async function requireResetter() {
  const auth = await requireSession();
  if ('error' in auth) return auth;
  const { user } = auth;
  if (user.isDemoAccount || !(PASSWORD_RESET_ROLES as readonly string[]).includes(user.role)) {
    return {
      error: NextResponse.json(
        { error: 'Only Owners, the HR Manager and Office Admin can reset staff passwords.' },
        { status: 403, headers: NO_STORE },
      ),
    };
  }
  return auth;
}

/** Staff whose password the signed-in person may reset. */
export async function GET() {
  const auth = await requireResetter();
  if ('error' in auth) return auth.error;
  const db = await getSupabaseAdmin();
  const { data, error } = await db
    .from('users')
    .select('id,name,email,role,designation')
    .eq('active', true)
    .order('id');
  if (error) return NextResponse.json({ error: 'Could not load staff.' }, { status: 500, headers: NO_STORE });
  const staff = (data || [])
    .filter((s) => s.id !== auth.user.id && s.id !== 'USR-DEMO' && canResetPasswordFor(auth.user.role, s.role))
    .map((s) => ({ id: s.id, name: s.name, email: s.email, role: s.role, designation: s.designation }));
  const requests = (await listResetRequests(auth.user.role).catch(() => []))
    .filter((r) => r.userId !== auth.user.id)
    .map((r) => ({ userId: r.userId, name: r.name, email: r.email, requestedAt: r.requestedAt, count: r.count }));
  return NextResponse.json({ staff, requests }, { headers: NO_STORE });
}

/**
 * Resets one staff member's password. `mode: "link"` emails them a single-use reset link (and returns it so the
 * admin can send it by hand if email isn't set up); otherwise they get a temporary password, returned once.
 */
export async function POST(req: Request) {
  const auth = await requireResetter();
  if ('error' in auth) return auth.error;
  const actor = auth.user;

  const limit = checkRateLimit(`password-reset:${actor.id}`, 20, 60 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many resets. Please wait and retry.' },
      { status: 429, headers: { ...NO_STORE, 'Retry-After': String(limit.retryAfterSec) } },
    );
  }

  let body: { userId?: unknown; mode?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: NO_STORE });
  }
  const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
  if (!SAFE_ID_RE.test(userId)) {
    return NextResponse.json({ error: 'Choose a staff member.' }, { status: 400, headers: NO_STORE });
  }
  if (userId === actor.id) {
    return NextResponse.json(
      { error: 'Change your own password with the form above.' },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const db = await getSupabaseAdmin();
    const { data: target } = await db
      .from('users')
      .select('id,name,email,role,password_hash')
      .eq('id', userId)
      .eq('active', true)
      .maybeSingle();
    if (!target || target.id === 'USR-DEMO') {
      return NextResponse.json({ error: 'Staff member not found.' }, { status: 404, headers: NO_STORE });
    }
    if (!canResetPasswordFor(actor.role, target.role)) {
      return NextResponse.json({ error: 'Only an Owner can reset an Owner password.' }, { status: 403, headers: NO_STORE });
    }
    if (body.mode === 'link') {
      const { token, expiresAt } = await issueResetToken(target, actor.id);
      const link = resetLinkFor(appOrigin(req), token);
      const mail = resetEmail(target.name, link, actor.name);
      const delivery = await dispatchPlatformEmailBestEffort({
        fromName: actor.name,
        toEmail: target.email,
        subject: mail.subject,
        body: mail.body,
      });
      await clearResetRequest(target.id).catch(() => {});
      await logAudit(actor, 'users', target.id, 'PASSWORD_RESET_LINK_ISSUED', { targetName: target.name, delivery }).catch(() => {});
      return NextResponse.json(
        {
          ok: true,
          user: { id: target.id, name: target.name, email: target.email },
          link,
          expiresAt,
          emailed: delivery === 'RESEND_LIVE',
          subject: mail.subject,
          emailBody: mail.body,
        },
        { headers: NO_STORE },
      );
    }

    const tempPassword = generateTempPassword();
    const { error } = await db.from('users').update({ password_hash: hashPassword(tempPassword) }).eq('id', target.id);
    if (error) throw error;
    await clearResetRequest(target.id).catch(() => {});
    await logAudit(actor, 'users', target.id, 'PASSWORD_RESET', { targetName: target.name }).catch(() => {});
    return NextResponse.json(
      { ok: true, user: { id: target.id, name: target.name, email: target.email }, tempPassword },
      { headers: NO_STORE },
    );
  } catch {
    return NextResponse.json({ error: 'Could not reset the password right now. Please retry.' }, { status: 500, headers: NO_STORE });
  }
}

/** Dismisses a "forgot password" request without resetting anything. */
export async function DELETE(req: Request) {
  const auth = await requireResetter();
  if ('error' in auth) return auth.error;
  const userId = new URL(req.url).searchParams.get('userId')?.trim() || '';
  if (!SAFE_ID_RE.test(userId)) {
    return NextResponse.json({ error: 'Choose a request.' }, { status: 400, headers: NO_STORE });
  }
  const mine = (await listResetRequests(auth.user.role)).some((r) => r.userId === userId);
  if (!mine) return NextResponse.json({ error: 'Request not found.' }, { status: 404, headers: NO_STORE });
  await clearResetRequest(userId);
  await logAudit(auth.user, 'users', userId, 'PASSWORD_RESET_REQUEST_DISMISSED').catch(() => {});
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
