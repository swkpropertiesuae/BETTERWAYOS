import { NextResponse } from 'next/server';
import { getCurrentClientPortalSession } from '@/lib/case-logins/portal-auth';
import { addNoteFromClientPortal, caseLoginErrorStatus } from '@/lib/case-logins/store';

export async function POST(req: Request) {
  const session = await getCurrentClientPortalSession();
  if (!session) {
    return NextResponse.json({ error: 'CLIENT_AUTH_REQUIRED: Please sign in with your Reference ID.' }, { status: 401 });
  }
  try {
    const body = (await req.json()) as { targetCaseLoginId?: string; message?: string };
    const application = await addNoteFromClientPortal(session, {
      targetCaseLoginId: body.targetCaseLoginId,
      message: String(body.message || ''),
    });
    return NextResponse.json({ ok: true, application });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not send message';
    return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg) });
  }
}
