import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, max-age=0' };

export async function GET(req: Request) {
  // Fast container liveness check for AWS App Runner / ECS / ALB health checks (`GET /api/health?mode=live`)
  try {
    const mode = new URL(req.url).searchParams.get('mode');
    if (mode === 'live') {
      return NextResponse.json(
        {
          ok: true,
          mode: 'live',
          service: 'Betterway Mortgages OS v3',
          status: 'alive',
          timestamp: new Date().toISOString(),
        },
        { headers: NO_STORE_HEADERS },
      );
    }
  } catch {
    /* ignore malformed url and continue readiness check */
  }

  try {
    const db = await getSupabaseAdmin();
    const { error } = await db.from('users').select('id', { count: 'exact', head: true });
    if (error) {
      return NextResponse.json({ ok: false, status: 'degraded' }, { status: 503, headers: NO_STORE_HEADERS });
    }
    return NextResponse.json(
      {
        ok: true,
        service: 'Betterway Mortgages OS v3',
        status: 'operational',
        timestamp: new Date().toISOString(),
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return NextResponse.json({ ok: false, status: 'unavailable' }, { status: 503, headers: NO_STORE_HEADERS });
  }
}
