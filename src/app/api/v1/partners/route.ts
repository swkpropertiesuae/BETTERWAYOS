import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { canManagePartners, canManagePayouts, listPartners, toPublic } from '@/lib/partners/store';

/** Staff list of partner (agent) accounts. */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!canManagePartners(auth.user)) return NextResponse.json({ error: 'You do not have access to partners.' }, { status: 403 });
  const partners = await listPartners();
  return NextResponse.json({ partners: partners.map(toPublic), canManagePayouts: canManagePayouts(auth.user) });
}
