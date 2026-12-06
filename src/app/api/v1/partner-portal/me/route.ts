import { NextResponse } from 'next/server';
import { getPartner, partnerDashboard } from '@/lib/partners/store';
import { clearPartnerCookie, getPartnerSession } from '@/lib/partners/session';

export async function GET() {
  const session = await getPartnerSession();
  if (!session) return NextResponse.json({ authenticated: false }, { status: 401 });
  const partner = await getPartner(session.partnerId).catch(() => null);
  // A suspended or rejected partner loses access at once, even with a valid cookie.
  if (!partner || partner.status !== 'approved' || partner.code !== session.code) {
    return clearPartnerCookie(NextResponse.json({ authenticated: false, error: 'This partner account is not active.' }, { status: 401 }));
  }
  const data = await partnerDashboard(partner);
  return NextResponse.json({ authenticated: true, ...data }, { headers: { 'Cache-Control': 'no-store' } });
}
