import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { canWorkCases, listCases, removeCase, saveCase, statusFor } from '@/lib/workflow/server';

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : 'Case request failed';
  return NextResponse.json({ error: msg.replace(/^[A-Z_]+: /, '') }, { status: statusFor(msg) });
}

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!canWorkCases(auth.user)) return NextResponse.json({ error: 'No access to cases' }, { status: 403 });
  try {
    return NextResponse.json({ cases: await listCases(auth.user) });
  } catch (err) {
    return fail(err);
  }
}

/** Create or replace one case: `{ case }`. */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!canWorkCases(auth.user)) return NextResponse.json({ error: 'No access to cases' }, { status: 403 });
  try {
    const body = (await req.json()) as { case?: unknown };
    const saved = await saveCase(body.case, auth.user);
    await logAudit(auth.user, 'workflow_case', saved.id, 'CASE_SAVED', { stage: saved.stageId, status: saved.status }).catch(() => {});
    return NextResponse.json({ ok: true, case: saved });
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const id = new URL(req.url).searchParams.get('id') ?? '';
  try {
    await removeCase(id, auth.user);
    await logAudit(auth.user, 'workflow_case', id, 'CASE_DELETED', {}).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}
