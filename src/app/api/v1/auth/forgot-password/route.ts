import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { recordResetRequest } from '@/lib/auth/password-reset-links';
import { checkRateLimit, extractTrustedClientIp } from '@/lib/security/guards';

const NO_STORE = { 'Cache-Control': 'no-store' };
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,120}\.[^\s@]{2,}$/;
// Same answer whether or not the email belongs to someone, so the form can't be used to find staff emails.
const DONE = 'If that email belongs to a staff account, an admin has been told. They will email you a link to reset your password.';

/** Public: a signed-out staff member asks an admin for a password reset link. */
export async function POST(req: Request) {
  const ip = extractTrustedClientIp(req);
  const limit = checkRateLimit(`forgot-password-ip:${ip}`, 10, 60 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait and retry.' },
      { status: 429, headers: { ...NO_STORE, 'Retry-After': String(limit.retryAfterSec) } },
    );
  }

  let body: { email?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: NO_STORE });
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'Enter your work email.' }, { status: 400, headers: NO_STORE });
  }
  if (!checkRateLimit(`forgot-password-email:${email}`, 5, 60 * 60 * 1000).allowed) {
    return NextResponse.json({ ok: true, message: DONE }, { headers: NO_STORE });
  }

  try {
    const db = await getSupabaseAdmin();
    const { data: user } = await db
      .from('users')
      .select('id,name,email,role')
      .eq('email', email)
      .eq('active', true)
      .maybeSingle();
    if (user && user.id !== 'USR-DEMO') await recordResetRequest(user);
  } catch {
    return NextResponse.json({ error: 'Could not send the request right now. Please retry.' }, { status: 500, headers: NO_STORE });
  }
  return NextResponse.json({ ok: true, message: DONE }, { headers: NO_STORE });
}
