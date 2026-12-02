import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import {
  getScreenTimeOverview,
  recordScreenTimeEvent,
  type ScreenTimeEventKind,
  type ScreenTimeMethod,
} from '@/lib/attendance/screen-time';

const VALID_KINDS = new Set<ScreenTimeEventKind>(['checkin', 'unlock', 'lock', 'heartbeat', 'signout']);
const VALID_METHODS = new Set<ScreenTimeMethod>(['qr', 'password', 'idle', 'manual', 'auto']);

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const overview = await getScreenTimeOverview(auth.user);
  return NextResponse.json(overview);
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as {
      kind?: string;
      method?: string;
      page?: string;
      deviceLabel?: string;
      deltaSec?: number;
    };
    const kind = String(body.kind ?? 'heartbeat') as ScreenTimeEventKind;
    if (!VALID_KINDS.has(kind)) {
      return NextResponse.json({ error: 'Invalid screen-time event kind.' }, { status: 400 });
    }
    const method = VALID_METHODS.has(String(body.method ?? '') as ScreenTimeMethod)
      ? (body.method as ScreenTimeMethod)
      : 'auto';

    const record = await recordScreenTimeEvent(auth.user, {
      kind,
      method,
      page: typeof body.page === 'string' ? body.page : '/os',
      deviceLabel: typeof body.deviceLabel === 'string' ? body.deviceLabel : undefined,
      deltaSec: typeof body.deltaSec === 'number' ? body.deltaSec : undefined,
    });
    return NextResponse.json({ ok: true, record });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Screen-time error' }, { status: 400 });
  }
}
