import { NextResponse } from 'next/server';
import { attachSessionCookie, signSessionToken } from '@/lib/auth/session';
import { DEMO_SANDBOX_USER, isDemoAccountEnabled } from '@/lib/demo/demo-sandbox';
import { checkRateLimit, extractTrustedClientIp } from '@/lib/security/guards';

/**
 * Dedicated 1-click sign-in for the isolated Full-Scenario Demo Showcase Account.
 * Completely separated from production staff accounts and live operational database rows.
 */
export async function POST(req: Request) {
  if (!isDemoAccountEnabled()) {
    return NextResponse.json({ error: 'The demo account is not available on this server.' }, { status: 403 });
  }
  const clientIp = extractTrustedClientIp(req);
  const limit = checkRateLimit(`demo-login:${clientIp}`, 30, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many demo launches. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
    );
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
    redirectTo: '/os/demo-scenarios',
    ...(isNative ? { token } : {}),
  });
  return attachSessionCookie(res, token);
}
