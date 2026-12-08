import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import {
  createStaffHrRecord,
  exportStaffHrMasterCsv,
  hrMasterErrorStatus,
  listStaffHrRecords,
  type CreateStaffHrInput,
} from '@/lib/hr/staff-master-store';

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const url = new URL(req.url);
    if (url.searchParams.get('format') === 'csv') {
      const csv = await exportStaffHrMasterCsv(auth.user);
      const stamp = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
      return new NextResponse(csv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="Betterway-Staff-HR-Master-${stamp}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }
    const data = await listStaffHrRecords(auth.user);
    return NextResponse.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to load Staff HR Master list';
    return NextResponse.json({ error: msg }, { status: hrMasterErrorStatus(msg) });
  }
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as CreateStaffHrInput;
    const record = await createStaffHrRecord(auth.user, body);
    return NextResponse.json({ ok: true, staff: record }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to create Staff HR record';
    return NextResponse.json({ error: msg }, { status: hrMasterErrorStatus(msg) });
  }
}
