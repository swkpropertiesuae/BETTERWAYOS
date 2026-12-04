import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import {
  caseLoginErrorStatus,
  getCaseLoginForUser,
  sanitizeCaseLoginForStaff,
  updateCaseLoginByStaff,
} from '@/lib/case-logins/store';
import type { UpdateCaseLoginStaffPatch } from '@/lib/case-logins/types';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const { id } = await ctx.params;
    const rec = await getCaseLoginForUser(auth.user, id);
    if (!rec) return NextResponse.json({ error: 'Case Login not found' }, { status: 404 });
    return NextResponse.json({ caseLogin: sanitizeCaseLoginForStaff(rec) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to fetch Case Login';
    return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg) });
  }
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const { id } = await ctx.params;
    const body = (await req.json()) as UpdateCaseLoginStaffPatch;
    const updated = await updateCaseLoginByStaff(auth.user, id, body);
    return NextResponse.json({ ok: true, caseLogin: sanitizeCaseLoginForStaff(updated) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to update Case Login';
    return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg) });
  }
}
