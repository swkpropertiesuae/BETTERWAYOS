import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { canEditPlaybook, loadPlaybook, resetPlaybook, savePlaybook, statusFor } from '@/lib/workflow/server';

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : 'Playbook request failed';
  return NextResponse.json({ error: msg.replace(/^[A-Z_]+: /, '') }, { status: statusFor(msg) });
}

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    return NextResponse.json({ playbook: await loadPlaybook(), canEdit: canEditPlaybook(auth.user) });
  } catch (err) {
    return fail(err);
  }
}

/** Replace the whole playbook: `{ playbook }`, or `{ reset: true }` to go back to the defaults. */
export async function PUT(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!canEditPlaybook(auth.user)) return NextResponse.json({ error: 'Only the Owner and managers can change the playbook' }, { status: 403 });
  try {
    const body = (await req.json()) as { playbook?: unknown; reset?: boolean };
    if (body.reset) {
      await resetPlaybook();
      await logAudit(auth.user, 'app_settings', 'workflow:playbook', 'PLAYBOOK_RESET', {}).catch(() => {});
      return NextResponse.json({ ok: true, playbook: await loadPlaybook() });
    }
    const playbook = await savePlaybook(body.playbook, auth.user);
    await logAudit(auth.user, 'app_settings', 'workflow:playbook', 'PLAYBOOK_SAVED', {
      stages: playbook.stages.length,
      profiles: playbook.profiles.length,
      templates: playbook.templates.length,
    }).catch(() => {});
    return NextResponse.json({ ok: true, playbook });
  } catch (err) {
    return fail(err);
  }
}
