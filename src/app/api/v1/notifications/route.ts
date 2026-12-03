import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

const isOfflineDevDemo = () =>
  process.env.NODE_ENV !== 'production' &&
  process.env.NEXT_PUBLIC_DEMO_MODE === 'true' &&
  !process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isOfflineDevDemo()) return NextResponse.json({ notifications: [] });
  const db = await getSupabaseAdmin();
  const { data, error } = await db
    .from('notifications')
    .select('*')
    .eq('recipient_user_id', auth.user.id)
    .order('created_at', { ascending: false })
    .limit(40);
  if (error) {
    return NextResponse.json({ error: 'Unable to load notifications.' }, { status: 500 });
  }
  return NextResponse.json({ notifications: data ?? [] });
}

export async function POST() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isOfflineDevDemo()) return NextResponse.json({ ok: true });
  const db = await getSupabaseAdmin();
  const { error } = await db.from('notifications').update({ is_read: true }).eq('recipient_user_id', auth.user.id);
  if (error) {
    return NextResponse.json({ error: 'Unable to update notifications.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
