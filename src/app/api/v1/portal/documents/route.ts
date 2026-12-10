import { NextResponse } from 'next/server';
import { getCurrentClientPortalSession } from '@/lib/case-logins/portal-auth';
import { caseLoginErrorStatus, uploadDocumentFromClientPortal } from '@/lib/case-logins/store';
import { checkRateLimit } from '@/lib/security/guards';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function POST(req: Request) {
  const session = await getCurrentClientPortalSession();
  if (!session) {
    return NextResponse.json({ error: 'CLIENT_AUTH_REQUIRED: Please sign in with your Reference ID.' }, { status: 401, headers: NO_STORE });
  }
  const rate = checkRateLimit(`portal-doc-meta:${session.caseLoginId}`, 60, 60 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Too many document updates. Please wait a moment.' }, { status: 429, headers: NO_STORE });
  }
  try {
    const body = (await req.json()) as {
      targetCaseLoginId?: string;
      docId?: string;
      fileName?: string;
      fileSizeBytes?: number;
      mimeType?: string;
      notes?: string;
    };
    if (!body.docId || !body.fileName) {
      return NextResponse.json({ error: 'BAD_REQUEST: Document slot and file name are required.' }, { status: 400, headers: NO_STORE });
    }
    const application = await uploadDocumentFromClientPortal(session, {
      targetCaseLoginId: body.targetCaseLoginId,
      docId: String(body.docId),
      fileName: String(body.fileName),
      fileSizeBytes: body.fileSizeBytes,
      mimeType: body.mimeType,
      notes: body.notes,
    });
    return NextResponse.json({ ok: true, application }, { headers: NO_STORE });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Upload failed';
    return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg), headers: NO_STORE });
  }
}
