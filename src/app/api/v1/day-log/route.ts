import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { isDemoSandboxUser } from '@/lib/demo/demo-sandbox';
import { addDayLog, canSeeTeamDayLog, canUseDayLog, deleteDayLog, dubaiDay, listDayLog } from '@/lib/day-log/store';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** GET /api/v1/day-log?date=YYYY-MM-DD&userId=… : an agent's own day; managers and owners can see the team's. */
export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) return NextResponse.json({ entries: [], team: false, today: dubaiDay() }, { headers: NO_STORE });
  if (!canUseDayLog(auth.user)) return NextResponse.json({ error: 'FORBIDDEN: The day log is part of the deals board.' }, { status: 403 });
  const url = new URL(req.url);
  const date = url.searchParams.get('date');
  const entries = await listDayLog(auth.user, {
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
    userId: url.searchParams.get('userId') || undefined,
  });
  return NextResponse.json({ entries, team: canSeeTeamDayLog(auth.user), today: dubaiDay() }, { headers: NO_STORE });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) return NextResponse.json({ error: 'FORBIDDEN: Not available in the demo.' }, { status: 403 });
  if (!canUseDayLog(auth.user)) return NextResponse.json({ error: 'FORBIDDEN: The day log is part of the deals board.' }, { status: 403 });
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const entry = await addDayLog(auth.user, body);
    return NextResponse.json({ ok: true, entry }, { status: 201, headers: NO_STORE });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Could not save.' }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!canUseDayLog(auth.user)) return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!/^DL-[0-9A-F]{10}$/.test(id)) return NextResponse.json({ error: 'id is required.' }, { status: 400 });
  try {
    const ok = await deleteDayLog(auth.user, id);
    return NextResponse.json({ ok }, { status: ok ? 200 : 404, headers: NO_STORE });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Could not remove.' }, { status: 403 });
  }
}
