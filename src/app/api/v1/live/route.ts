import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { liveClientConfig } from '@/lib/live/broadcast';

/** Where this user's app listens for instant "chat/call changed" pings (Supabase Realtime broadcast). */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  return NextResponse.json(liveClientConfig(auth.user.id), { headers: { 'Cache-Control': 'no-store' } });
}
