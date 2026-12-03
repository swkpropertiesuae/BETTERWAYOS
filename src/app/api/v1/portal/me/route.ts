import { NextResponse } from 'next/server';
import { assertSingleClientAccess, getCurrentClientPortalSession } from '@/lib/case-logins/portal-auth';
import { caseLoginErrorStatus, getClientOwnApplication } from '@/lib/case-logins/store';

export async function GET(req: Request) {
  const session = await getCurrentClientPortalSession();
  if (!session) {
    return NextResponse.json({ authenticated: false, application: null }, { status: 401 });
  }
  // Hardcoded guard: if any query parameter tries to request another refId or id, reject with 403!
  const url = new URL(req.url);
  const requestedId = url.searchParams.get('id');
  const requestedRef = url.searchParams.get('refId');
  try {
    if (requestedId) assertSingleClientAccess(session, requestedId);
    if (requestedRef) assertSingleClientAccess(session, session.caseLoginId, requestedRef);
    const application = await getClientOwnApplication(session);
    return NextResponse.json({ authenticated: true, application });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to load application';
    return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg) });
  }
}
