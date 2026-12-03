import { NextResponse } from 'next/server';
import { getCurrentClientPortalSession } from '@/lib/case-logins/portal-auth';
import { caseLoginErrorStatus, uploadDocumentFromClientPortal } from '@/lib/case-logins/store';

export async function POST(req: Request) {
  const session = await getCurrentClientPortalSession();
  if (!session) {
    return NextResponse.json({ error: 'CLIENT_AUTH_REQUIRED: Please sign in with your Reference ID.' }, { status: 401 });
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
      return NextResponse.json({ error: 'BAD_REQUEST: Document slot and file name are required.' }, { status: 400 });
    }
    const application = await uploadDocumentFromClientPortal(session, {
      targetCaseLoginId: body.targetCaseLoginId,
      docId: String(body.docId),
      fileName: String(body.fileName),
      fileSizeBytes: body.fileSizeBytes,
      mimeType: body.mimeType,
      notes: body.notes,
    });
    return NextResponse.json({ ok: true, application });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Upload failed';
    return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg) });
  }
}
