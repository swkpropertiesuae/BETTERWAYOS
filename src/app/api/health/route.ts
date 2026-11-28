import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

export async function GET() {
  try {
    const db = await getSupabaseAdmin();
    const { error } = await db.from('users').select('id', { count: 'exact', head: true });
    if (error) {
      return NextResponse.json({ ok: false, status: 'degraded' }, { status: 503 });
    }
    return NextResponse.json({
      ok: true,
      service: 'Betterway Mortgages OS v3',
      status: 'operational',
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json({ ok: false, status: 'unavailable' }, { status: 503 });
  }
}
