import { NextResponse } from 'next/server';
import { clearSessionCookie, getCurrentSessionUser } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';

export async function POST() {
  const user = await getCurrentSessionUser().catch(() => null);
  if (user) {
    await logAudit(user, 'users', user.id, 'LOGOUT', {}).catch(() => {});
  }
  return clearSessionCookie(NextResponse.json({ ok: true }));
}
