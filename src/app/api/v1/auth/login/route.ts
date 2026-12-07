import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { dummyVerifyPassword, verifyPassword } from '@/lib/auth/password';
import { attachSessionCookie, signSessionForUser, signSessionToken } from '@/lib/auth/session';
import { toSessionUser } from '@/lib/domain/staff';
import { DEMO_SANDBOX_CREDENTIALS, DEMO_SANDBOX_USER, isDemoAccountEnabled } from '@/lib/demo/demo-sandbox';
import { logAudit } from '@/lib/auth/approvals';
import { recordScreenTimeEvent } from '@/lib/attendance/screen-time';
import { checkRateLimit, extractTrustedClientIp } from '@/lib/security/guards';
import { checkLoginLockoutShared, clearLoginFailuresShared, recordLoginFailureShared } from '@/lib/security/login-lockout-shared';

export async function POST(req: Request) {
  try {
    const clientIp = extractTrustedClientIp(req);
    const ipLimit = checkRateLimit(`login-ip:${clientIp}`, 25, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many sign-in attempts. Please wait and retry.' },
        { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSec) } },
      );
    }

    const body = (await req.json()) as { email?: string; password?: string };
    const email = String(body.email || '').trim().toLowerCase().slice(0, 160);
    const password = String(body.password || '');
    if (!email || !password || password.length > 256) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }

    // Dedicated isolated Demo Account (full UAE mortgage scenarios without touching live production DB)
    if (email === DEMO_SANDBOX_CREDENTIALS.email) {
      if (!isDemoAccountEnabled()) {
        return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
      }
      if (password !== DEMO_SANDBOX_CREDENTIALS.password) {
        return NextResponse.json({ error: 'Invalid demo password.' }, { status: 401 });
      }
      const token = signSessionToken({
        userId: DEMO_SANDBOX_USER.id,
        role: DEMO_SANDBOX_USER.role,
        email: DEMO_SANDBOX_USER.email,
      });
      const isNative = req.headers.get('x-bw-client') === 'native';
      const res = NextResponse.json({
        ok: true,
        user: DEMO_SANDBOX_USER,
        isDemoAccount: true,
        ...(isNative ? { token } : {}),
      });
      return attachSessionCookie(res, token);
    }

    const lockout = await checkLoginLockoutShared(email);
    if (lockout.locked) {
      return NextResponse.json(
        { error: 'Account temporarily locked after 5 failed attempts. Retry in 15 minutes.' },
        { status: 423, headers: { 'Retry-After': String(lockout.retryAfterSec) } },
      );
    }

    const db = await getSupabaseAdmin();
    const { data: user } = await db
      .from('users')
      .select('id,emp_code,slug,name,name_ar,email,phone,role,tier,designation,department,avatar_url,portrait_url,initials,active,password_hash')
      .eq('email', email)
      .eq('active', true)
      .maybeSingle();

    const valid = user ? verifyPassword(password, user.password_hash) : (dummyVerifyPassword(password), false);
    if (!user || !valid) {
      const failState = await recordLoginFailureShared(email);
      await logAudit(
        { id: user?.id || 'ANON', name: email, role: (user?.role as any) || 'ADVISOR' },
        'users',
        user?.id || email,
        failState.locked ? 'LOGIN_LOCKED' : 'LOGIN_FAILED',
        { email, clientIp, locked: failState.locked },
      ).catch(() => {});
      if (failState.locked) {
        return NextResponse.json(
          { error: 'Account temporarily locked after 5 failed attempts. Retry in 15 minutes.' },
          { status: 423, headers: { 'Retry-After': String(failState.retryAfterSec) } },
        );
      }
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    await clearLoginFailuresShared(email);
    const sessionUser = toSessionUser(user);
    const token = signSessionForUser({ ...sessionUser, password_hash: user.password_hash });
    await logAudit(sessionUser, 'users', sessionUser.id, 'LOGIN_SUCCESS', { email, clientIp });
    await recordScreenTimeEvent(sessionUser, { kind: 'checkin', method: 'password', page: '/os' }).catch(() => {});

    // Native app (no cookie jar) opts in to receive the signed token for its Authorization header.
    const isNative = req.headers.get('x-bw-client') === 'native';
    const res = NextResponse.json({ ok: true, user: sessionUser, ...(isNative ? { token } : {}) });
    return attachSessionCookie(res, token);
  } catch {
    return NextResponse.json({ error: 'Unable to sign in right now. Please retry.' }, { status: 500 });
  }
}
