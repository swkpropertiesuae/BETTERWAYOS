import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import {
  getStaffHrRecord,
  hrMasterErrorStatus,
  sanitizeStaffForViewer,
  updateStaffHrRecord,
  type UpdateStaffHrPatch,
} from '@/lib/hr/staff-master-store';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const { id } = await ctx.params;
    const rec = await getStaffHrRecord(auth.user, id);
    if (!rec) return NextResponse.json({ error: 'Staff HR record not found.' }, { status: 404 });
    return NextResponse.json({ staff: rec });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to fetch Staff HR record';
    return NextResponse.json({ error: msg }, { status: hrMasterErrorStatus(msg) });
  }
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const { id } = await ctx.params;
    const body = (await req.json()) as UpdateStaffHrPatch;
    const updated = await updateStaffHrRecord(auth.user, id, body);
    return NextResponse.json({ ok: true, staff: sanitizeStaffForViewer(updated, auth.user) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to update Staff HR record';
    return NextResponse.json({ error: msg }, { status: hrMasterErrorStatus(msg) });
  }
}
