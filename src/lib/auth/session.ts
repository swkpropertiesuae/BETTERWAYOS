import crypto from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { NextResponse } from 'next/server';
import type { SessionUser, UserRole } from '@/lib/domain/types';
import { OFFICIAL_ROSTER, toSessionUser } from '@/lib/domain/staff';
import { DEMO_SANDBOX_CREDENTIALS, DEMO_SANDBOX_USER, isDemoAccountEnabled } from '@/lib/demo/demo-sandbox';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { usesSharedDatabase } from '@/lib/supabase/configured';

export const SESSION_COOKIE_NAME = 'bw_os_session';
// 24h sessions: limits the replay window of a stolen cookie (tokens are stateless and cannot be revoked server-side).
const SESSION_TTL_SECONDS = 60 * 60 * 24;

export interface SessionTokenPayload {
  userId: string;
  role: UserRole;
  email: string;
  exp?: number;
  iat?: number;
  /** Fingerprint of the password the session was opened with: a password change or reset ends the session. */
  pv?: string;
}

/** Bearer tokens older than this get a fresh one from /auth/me, so a phone in daily use stays signed in. */
export const SESSION_REFRESH_AFTER_SECONDS = 60 * 60 * 6;

/** Short keyed fingerprint of a stored password hash; reveals nothing about the password. */
export function passwordFingerprint(passwordHash: string | null | undefined): string {
  return crypto.createHmac('sha256', getSecret()).update(`pv:${passwordHash ?? ''}`).digest('base64url').slice(0, 16);
}

function getSecret(): string {
  const s = process.env.BW_SESSION_SECRET?.trim();
  if (s) return s;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CRITICAL_CONFIG: BW_SESSION_SECRET must be set in production.');
  }
  return 'dev-betterway-session-secret-change-in-prod';
}

export function signSessionToken(payload: SessionTokenPayload): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const body = {
    userId: payload.userId,
    role: payload.role,
    email: payload.email,
    iat: nowSec,
    exp: payload.exp ?? nowSec + SESSION_TTL_SECONDS,
    ...(payload.pv ? { pv: payload.pv } : {}),
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | null | undefined): SessionTokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', getSecret()).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (!parsed.userId || !parsed.role || !parsed.email || typeof parsed.exp !== 'number' || !Number.isFinite(parsed.exp)) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function readBearerToken(header: string | null | undefined): string | undefined {
  const m = /^Bearer\s+(\S+)$/i.exec(header?.trim() || '');
  return m?.[1];
}

export async function getCurrentSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  // Native mobile app sends the same signed token as a Bearer header (no cookie jar).
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value || readBearerToken((await headers()).get('authorization'));
  const payload = verifySessionToken(raw);
  if (!payload) return null;

  // Dedicated isolated Demo Showcase account — never reads or writes production staff DB rows
  if (
    payload.userId === DEMO_SANDBOX_CREDENTIALS.id ||
    payload.email.toLowerCase() === DEMO_SANDBOX_CREDENTIALS.email
  ) {
    // Demo tokens signed before the account was switched off are refused too.
    return isDemoAccountEnabled() ? DEMO_SANDBOX_USER : null;
  }

  // Strictly non-production local offline preview when Supabase env vars are unprovisioned
  if (
    process.env.NODE_ENV !== 'production' &&
    process.env.NEXT_PUBLIC_DEMO_MODE === 'true' &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  ) {
    const seed = OFFICIAL_ROSTER.find(
      (s) => s.id === payload.userId || s.email.toLowerCase() === payload.email.toLowerCase(),
    );
    if (!seed) return null;
    return toSessionUser({
      id: seed.id,
      emp_code: seed.empCode,
      slug: seed.slug,
      name: seed.name,
      name_ar: seed.nameAr,
      email: seed.email,
      phone: seed.phone,
      role: seed.role,
      tier: seed.tier,
      designation: seed.designation,
      department: seed.department,
      avatar_url: seed.avatarUrl,
      portrait_url: seed.portraitUrl,
      initials: seed.initials,
    });
  }

  const db = await getSupabaseAdmin();
  const { data } = await db
    .from('users')
    .select('id,emp_code,slug,name,name_ar,email,phone,role,tier,designation,department,avatar_url,portrait_url,initials,active,password_hash')
    .eq('id', payload.userId)
    .eq('active', true)
    .maybeSingle();

  if (!data) return null;
  // Sessions opened before the latest password change or reset (or missing a password fingerprint) are rejected.
  if (data.password_hash && (!payload.pv || payload.pv !== passwordFingerprint(data.password_hash))) return null;
  const { password_hash: _ignored, ...profile } = data;
  void _ignored;
  return toSessionUser(profile);
}

/** The verified token of the current request (cookie or Bearer), if any. */
export async function readCurrentSessionToken(): Promise<{ raw: string; payload: SessionTokenPayload; bearer: boolean } | null> {
  const cookieStore = await cookies();
  const cookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const bearer = readBearerToken((await headers()).get('authorization'));
  const raw = cookie || bearer;
  const payload = verifySessionToken(raw);
  return raw && payload ? { raw, payload, bearer: !cookie } : null;
}

/** Same as signSessionForUser, looking up the password fingerprint itself (QR sign-in, password change). */
export async function signSessionForSessionUser(
  user: SessionUser,
  existingPv?: string,
): Promise<string> {
  let passwordHash: string | null = null;
  const sharedDb = usesSharedDatabase();
  try {
    const db = await getSupabaseAdmin();
    const { data, error } = await db.from('users').select('password_hash').eq('id', user.id).maybeSingle();
    if (error) throw new Error(error.message);
    passwordHash = (data?.password_hash as string | undefined) ?? null;
  } catch (err) {
    if (sharedDb) {
      if (existingPv) {
        return signSessionToken({
          userId: user.id,
          role: user.role,
          email: user.email,
          pv: existingPv,
        });
      }
      throw err;
    }
    /* offline dev: no fingerprint */
  }
  if (!passwordHash && existingPv) {
    return signSessionToken({
      userId: user.id,
      role: user.role,
      email: user.email,
      pv: existingPv,
    });
  }
  return signSessionForUser({ id: user.id, role: user.role, email: user.email, password_hash: passwordHash });
}

/** Signs a session for a user straight from the users row (keeps the password fingerprint in it). */
export function signSessionForUser(user: { id: string; role: UserRole; email: string; password_hash?: string | null }): string {
  return signSessionToken({
    userId: user.id,
    role: user.role,
    email: user.email,
    ...(user.password_hash ? { pv: passwordFingerprint(user.password_hash) } : {}),
  });
}

export async function requireSession(): Promise<{ user: SessionUser } | { error: NextResponse }> {
  const user = await getCurrentSessionUser();
  if (!user) {
    return { error: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) };
  }
  return { user };
}

export async function requireOwner(): Promise<{ user: SessionUser } | { error: NextResponse }> {
  const res = await requireSession();
  if ('error' in res) return res;
  if (res.user.role !== 'OWNER') {
    return {
      error: NextResponse.json(
        { error: 'OWNER_ONLY: Restricted strictly to Warda Kapadia & Shabib Siraj' },
        { status: 403 },
      ),
    };
  }
  return res;
}

export function attachSessionCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return res;
}
