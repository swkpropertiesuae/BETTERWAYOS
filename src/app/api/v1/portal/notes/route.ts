import { NextResponse } from 'next/server';
import { getCurrentClientPortalSession } from '@/lib/case-logins/portal-auth';
import { addNoteFromClientPortal, caseLoginErrorStatus } from '@/lib/case-logins/store';
import { checkRateLimit } from '@/lib/security/guards';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function POST(req: Request) {
  const session = await getCurrentClientPortalSession();
  if (!session) {
    return NextResponse.json({ error: 'CLIENT_AUTH_REQUIRED: Please sign in with your Reference ID.' }, { status: 401, headers: NO_STORE });
  }
  const rate = checkRateLimit(`portal-notes:${session.caseLoginId}`, 30, 15 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Too many messages sent. Please wait a moment.' }, { status: 429, headers: NO_STORE });
  }
  try {
    const body = (await req.json()) as { targetCaseLoginId?: string; message?: string };
    const application = await addNoteFromClientPortal(session, {
      targetCaseLoginId: body.targetCaseLoginId,
      message: String(body.message || ''),
    });
    return NextResponse.json({ ok: true, application }, { headers: NO_STORE });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not send message';
    return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg), headers: NO_STORE });
  }
}
