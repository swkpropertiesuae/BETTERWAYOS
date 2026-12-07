import { NextResponse } from 'next/server';
import { checkRateLimit, extractTrustedClientIp } from '@/lib/security/guards';
import { checkLoginLockoutShared, clearLoginFailuresShared, recordLoginFailureShared } from '@/lib/security/login-lockout-shared';
import {
  activateClientPortalAccount,
  caseLoginErrorStatus,
  signInClientPortalAccount,
} from '@/lib/case-logins/store';
import {
  attachClientPortalCookie,
  clearClientPortalCookie,
  signClientPortalToken,
} from '@/lib/case-logins/portal-auth';

/** Failed portal sign-ins one network address may make in 15 minutes, across all client references. */
const PORTAL_IP_MAX_FAILURES = 15;

export async function POST(req: Request) {
  const ip = extractTrustedClientIp(req);
  const rl = checkRateLimit(`portal-auth:${ip}`, 25, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many portal attempts. Please retry in ${rl.retryAfterSec}s.` },
      { status: 429 },
    );
  }

  try {
    const body = (await req.json()) as {
      action?: 'signup' | 'login' | 'logout';
      refId?: string;
      tempPassword?: string;
      newPassword?: string;
      password?: string;
    };

    if (body.action === 'logout') {
      return clearClientPortalCookie(NextResponse.json({ ok: true }));
    }

    // One address trying many client references (password spraying) is stopped across all servers.
    const ipKey = `portal-ip:${ip}`;
    const ipLock = await checkLoginLockoutShared(ipKey);
    if (ipLock.locked) {
      return NextResponse.json(
        { error: `Too many failed portal sign-ins from this network. Please retry in ${ipLock.retryAfterSec}s.` },
        { status: 429 },
      );
    }

    const cleanRef = String(body.refId || '').trim().toUpperCase();
    if (!cleanRef) {
      return NextResponse.json({ error: 'BAD_REQUEST: Reference ID is required.' }, { status: 400 });
    }
    const refKey = `portal:${cleanRef}`;
    const lock = await checkLoginLockoutShared(refKey);
    if (lock.locked) {
      return NextResponse.json(
        { error: `Account temporarily locked after failed attempts. Retry in ${lock.retryAfterSec}s.` },
        { status: 429 },
      );
    }

    if (body.action === 'signup') {
      try {
        const { record, clientView } = await activateClientPortalAccount({
          refId: String(body.refId || ''),
          tempPassword: String(body.tempPassword || ''),
          newPassword: String(body.newPassword || ''),
        });
        await clearLoginFailuresShared(refKey);
        const token = signClientPortalToken({ caseLoginId: record.id, refId: record.refId });
        return attachClientPortalCookie(
          NextResponse.json({ ok: true, application: clientView }),
          token,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Signup failed';
        if (msg.startsWith('UNAUTHORIZED')) {
          await recordLoginFailureShared(refKey);
          await recordLoginFailureShared(ipKey, PORTAL_IP_MAX_FAILURES);
        }
        return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg) });
      }
    }

    // Default: returning client sign-in
    try {
      const { record, clientView } = await signInClientPortalAccount({
        refId: String(body.refId || ''),
        password: String(body.password || ''),
      });
      await clearLoginFailuresShared(refKey);
      const token = signClientPortalToken({ caseLoginId: record.id, refId: record.refId });
      return attachClientPortalCookie(
        NextResponse.json({ ok: true, application: clientView }),
        token,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed';
      if (msg.startsWith('UNAUTHORIZED')) {
          await recordLoginFailureShared(refKey);
          await recordLoginFailureShared(ipKey, PORTAL_IP_MAX_FAILURES);
        }
      return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg) });
    }
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
}
