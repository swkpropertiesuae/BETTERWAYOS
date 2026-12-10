import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { isDemoSandboxUser } from '@/lib/demo/demo-sandbox';
import {
  caseLoginErrorStatus,
  getCaseLoginForUser,
  sanitizeCaseLoginForStaff,
  updateCaseLoginByStaff,
} from '@/lib/case-logins/store';
import type { UpdateCaseLoginStaffPatch } from '@/lib/case-logins/types';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (getCapabilitiesForRole(auth.user.role).pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Pipeline Case Logins are restricted to mortgage roles.' }, { status: 403, headers: NO_STORE });
  }
  try {
    const { id } = await ctx.params;
    const rec = await getCaseLoginForUser(auth.user, id);
    if (!rec) return NextResponse.json({ error: 'Case Login not found' }, { status: 404, headers: NO_STORE });
    return NextResponse.json({ caseLogin: sanitizeCaseLoginForStaff(rec) }, { headers: NO_STORE });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to fetch Case Login';
    return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg), headers: NO_STORE });
  }
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (getCapabilitiesForRole(auth.user.role).pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Pipeline Case Logins are restricted to mortgage roles.' }, { status: 403, headers: NO_STORE });
  }
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json({ error: 'FORBIDDEN: Demo Showcase is isolated and read-only.' }, { status: 403, headers: NO_STORE });
  }
  try {
    const { id } = await ctx.params;
    const body = (await req.json()) as UpdateCaseLoginStaffPatch;
    const updated = await updateCaseLoginByStaff(auth.user, id, body);
    await logAudit(auth.user, 'case_logins', updated.id, 'CASE_LOGIN_UPDATED', {
      refId: updated.refId,
      stage: updated.pipelineStage,
    }).catch(() => {});
    return NextResponse.json({ ok: true, caseLogin: sanitizeCaseLoginForStaff(updated) }, { headers: NO_STORE });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to update Case Login';
    return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg), headers: NO_STORE });
  }
}
