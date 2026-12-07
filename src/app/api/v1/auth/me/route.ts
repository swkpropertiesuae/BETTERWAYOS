import { NextResponse } from 'next/server';
import {
  attachSessionCookie,
  getCurrentSessionUser,
  readCurrentSessionToken,
  SESSION_REFRESH_AFTER_SECONDS,
  signSessionForSessionUser,
} from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import { recordAppBuild } from '@/lib/mobile/app-builds';

export async function GET(req: Request) {
  const user = await getCurrentSessionUser();
  // The phone app says which build it runs; the dashboard update alert compares it with the latest release.
  if (user) await recordAppBuild(user.id, req.headers).catch(() => undefined);
  const demoMode = process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

  // Sliding session: once a token is 6 hours old, hand out a fresh one (cookie for the web, `token` for the app),
  // so people who use the OS every day are not signed out mid-shift. A password change still ends it.
  let refreshed: { token: string; bearer: boolean } | null = null;
  if (user) {
    const current = await readCurrentSessionToken();
    const iat = current?.payload.iat ?? 0;
    if (current && Math.floor(Date.now() / 1000) - iat > SESSION_REFRESH_AFTER_SECONDS) {
      refreshed = { token: await signSessionForSessionUser(user).catch(() => ''), bearer: current.bearer };
      if (!refreshed.token) refreshed = null;
    }
  }

  const res = NextResponse.json(
    {
      authenticated: Boolean(user),
      user,
      capabilities: user ? getCapabilitiesForRole(user.role) : null,
      demoMode,
      ...(refreshed?.bearer ? { token: refreshed.token } : {}),
      demoAccounts: demoMode
        ? OFFICIAL_ROSTER.map((s) => ({
            id: s.id,
            name: s.name,
            email: s.email,
            role: s.role,
            designation: s.designation,
            department: s.department,
            avatarUrl: s.avatarUrl,
            portraitUrl: s.portraitUrl,
            initials: s.initials,
          }))
        : [],
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
  return refreshed && !refreshed.bearer ? attachSessionCookie(res, refreshed.token) : res;
}
