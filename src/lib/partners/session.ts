import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';

export const PARTNER_COOKIE = 'bw_partner_session';
const TTL_SECONDS = 60 * 60 * 12;

export interface PartnerSession {
  kind: 'PARTNER';
  partnerId: string;
  code: string;
  exp: number;
}

function secret(): string {
  const s = process.env.BW_PARTNER_PORTAL_SECRET?.trim() || process.env.BW_SESSION_SECRET?.trim();
  if (s) return `partner-portal:${s}`;
  if (process.env.NODE_ENV === 'production') throw new Error('CRITICAL_CONFIG: BW_SESSION_SECRET must be set in production.');
  return 'partner-portal:dev-betterway-session-secret-change-in-prod';
}

export function signPartnerToken(partnerId: string, code: string): string {
  const body: PartnerSession = { kind: 'PARTNER', partnerId, code, exp: Math.floor(Date.now() / 1000) + TTL_SECONDS };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  return `${encoded}.${crypto.createHmac('sha256', secret()).update(encoded).digest('base64url')}`;
}

export function verifyPartnerToken(token: string | null | undefined): PartnerSession | null {
  if (!token) return null;
  const [encoded, sig, extra] = token.split('.');
  if (!encoded || !sig || extra !== undefined) return null;
  const expected = crypto.createHmac('sha256', secret()).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const s = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as PartnerSession;
    if (s.kind !== 'PARTNER' || !s.partnerId || !s.code || typeof s.exp !== 'number') return null;
    if (s.exp < Math.floor(Date.now() / 1000)) return null;
    return s;
  } catch {
    return null;
  }
}

export async function getPartnerSession(): Promise<PartnerSession | null> {
  const store = await cookies();
  return verifyPartnerToken(store.get(PARTNER_COOKIE)?.value);
}

export function attachPartnerCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set(PARTNER_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: TTL_SECONDS,
  });
  return res;
}

export function clearPartnerCookie(res: NextResponse): NextResponse {
  res.cookies.set(PARTNER_COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 });
  return res;
}

export function partnerErrorStatus(msg: string): number {
  if (msg.startsWith('UNAUTHORIZED') || msg.startsWith('PARTNER_AUTH_REQUIRED')) return 401;
  if (msg.startsWith('FORBIDDEN') || msg.startsWith('PENDING_APPROVAL')) return 403;
  if (msg.startsWith('NOT_FOUND')) return 404;
  if (msg.startsWith('CONFLICT')) return 409;
  if (msg.startsWith('BAD_REQUEST')) return 400;
  return 500;
}

/** Strips the internal code prefix from an error for display. */
export function partnerErrorText(msg: string): string {
  return msg.replace(/^[A-Z_]+:\s*/, '');
}
