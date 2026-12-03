import { NextRequest, NextResponse } from 'next/server';

// Exact public routes (no prefix matching, so `/loginx` or `/api/healthz` are never accidentally public).
const PUBLIC_EXACT = new Set([
  '/login',
  '/portal',
  '/api/health',
  '/api/v1/auth/login',
  '/api/v1/auth/me',
  '/api/v1/auth/demo-switch',
  '/api/v1/auth/qr-session',
  '/api/v1/attendance/hikvision',
  '/api/v1/utilities/daily-backup',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/favicon.svg',
  '/apple-touch-icon.png',
]);

// Public directory prefixes (static assets + signed webhooks + isolated client portal APIs). Each ends with '/'.
const PUBLIC_PREFIXES = [
  '/api/v1/portal/',
  '/api/v1/intake/',
  '/api/v1/live-chat/',
  '/api/v1/public/',
  '/brand/',
  '/banks/',
  '/fonts/',
  '/staff/',
  '/images/',
  '/projects/',
  '/_next/',
];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_EXACT.has(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}

const OWNER_ONLY_PREFIXES = [
  '/os/executive',
  '/os/place',
  '/os/corner',
  '/api/v1/executive',
  '/api/v1/approvals',
  '/api/v1/workspace/closings',
  '/api/v1/workspace/commissions-expenses',
  '/api/v1/workspace/catalog-studio',
  '/api/v1/workspace/team-daily',
];

function base64UrlToUint8Array(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function verifyEdgeSessionCookie(token: string): Promise<{ userId: string; role: string; exp: number } | null> {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const secret =
    process.env.BW_SESSION_SECRET?.trim() ||
    (process.env.NODE_ENV === 'production' ? '' : 'dev-betterway-session-secret-change-in-prod');
  if (!secret) return null;

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const sigBytes = base64UrlToUint8Array(sig);
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes.buffer as ArrayBuffer,
      new TextEncoder().encode(encoded),
    );
    if (!ok) return null;

    const payloadBytes = base64UrlToUint8Array(encoded);
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      userId?: string;
      role?: string;
      exp?: number;
    };
    if (!parsed.userId || !parsed.role || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { userId: parsed.userId, role: parsed.role, exp: parsed.exp };
  } catch {
    return null;
  }
}

function isAllowedCsrfOrigin(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  const origin = req.headers.get('origin');
  if (!origin) return true; // Non-browser / same-origin clients without Origin header
  try {
    const reqOrigin = new URL(req.url).origin;
    if (origin === reqOrigin) return true;
    const configuredApp = process.env.NEXT_PUBLIC_APP_URL?.trim();
    if (configuredApp && origin === new URL(configuredApp).origin) return true;
    const host = req.headers.get('host');
    if (host && (origin === `https://${host}` || origin === `http://${host}`)) return true;
  } catch {
    return false;
  }
  return false;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname === '/') {
    const raw = req.cookies.get('bw_os_session')?.value;
    const valid = raw ? await verifyEdgeSessionCookie(raw) : null;
    return NextResponse.redirect(new URL(valid ? '/os' : '/login', req.url));
  }

  // CSRF origin check runs for every API mutation, including public ones (login CSRF, backup trigger).
  // Server-to-server webhooks send no Origin header and remain unaffected.
  if (pathname.startsWith('/api/') && !isAllowedCsrfOrigin(req)) {
    return NextResponse.json({ error: 'CSRF_BLOCKED: Untrusted request origin' }, { status: 403 });
  }

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization')?.trim() || '')?.[1];
  const raw = req.cookies.get('bw_os_session')?.value || bearer;
  const session = raw ? await verifyEdgeSessionCookie(raw) : null;
  if (!session) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    return NextResponse.redirect(new URL('/login', req.url));
  }

  if (OWNER_ONLY_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'))) {
    if (session.role !== 'OWNER') {
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'OWNER_ONLY: Restricted to Warda Kapadia & Shabib Siraj' }, { status: 403 });
      }
      return NextResponse.redirect(new URL('/os', req.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
