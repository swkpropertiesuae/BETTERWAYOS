import { NextResponse } from 'next/server';
import { checkRateLimit, extractTrustedClientIp } from '@/lib/security/guards';
import { checkLoginLockoutShared, clearLoginFailuresShared, recordLoginFailureShared } from '@/lib/security/login-lockout-shared';
import { partnerDashboard, signInPartner } from '@/lib/partners/store';
import { attachPartnerCookie, clearPartnerCookie, partnerErrorStatus, partnerErrorText, signPartnerToken } from '@/lib/partners/session';

export async function POST(req: Request) {
  const rate = checkRateLimit(`partner-auth:${extractTrustedClientIp(req)}`, 20, 15 * 60_000);
  if (!rate.allowed) return NextResponse.json({ error: `Too many attempts. Retry in ${rate.retryAfterSec}s.` }, { status: 429 });
  let body: { action?: string; email?: string; password?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  if (body.action === 'logout') return clearPartnerCookie(NextResponse.json({ ok: true }));

  const key = `partner:${String(body.email || '').trim().toLowerCase()}`;
  const lock = await checkLoginLockoutShared(key);
  if (lock.locked) return NextResponse.json({ error: `Account locked after failed attempts. Retry in ${lock.retryAfterSec}s.` }, { status: 429 });
  try {
    const partner = await signInPartner(body.email, body.password);
    await clearLoginFailuresShared(key);
    const data = await partnerDashboard(partner);
    return attachPartnerCookie(NextResponse.json({ ok: true, ...data }), signPartnerToken(partner.id, partner.code));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Sign-in failed';
    if (msg.startsWith('UNAUTHORIZED')) await recordLoginFailureShared(key);
    const status = partnerErrorStatus(msg);
    return NextResponse.json({ error: status === 500 ? 'Sign-in failed. Please try again.' : partnerErrorText(msg) }, { status: status === 500 ? 502 : status });
  }
}
