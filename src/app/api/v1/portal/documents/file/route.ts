import { NextResponse } from 'next/server';
import { getCurrentClientPortalSession } from '@/lib/case-logins/portal-auth';
import { caseLoginErrorStatus, getClientOwnApplication, uploadDocumentFromClientPortal } from '@/lib/case-logins/store';
import {
  MAX_CLIENT_FILE_BYTES,
  clientFileStoragePath,
  isDocumentStorageConfigured,
  removeClientFile,
  storeClientFile,
  validateClientFile,
} from '@/lib/case-logins/client-files';
import { checkRateLimit } from '@/lib/security/guards';

/** Client portal upload of the document file itself (multipart: docId, file). Stores it privately, then marks the slot uploaded. */
export async function POST(req: Request) {
  const session = await getCurrentClientPortalSession();
  if (!session) {
    return NextResponse.json({ error: 'Please sign in with your Reference ID.' }, { status: 401 });
  }
  const rate = checkRateLimit(`portal-file:${session.caseLoginId}`, 40, 60 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Too many uploads. Please wait a little.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } });
  }
  if (Number(req.headers.get('content-length') || 0) > MAX_CLIENT_FILE_BYTES + 64 * 1024) {
    return NextResponse.json({ error: 'Files must be 10 MB or smaller.' }, { status: 413 });
  }
  if (!isDocumentStorageConfigured()) {
    return NextResponse.json({ error: 'Secure upload is temporarily unavailable. Please send the document to your advisor.' }, { status: 503 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Upload could not be read.' }, { status: 400 });
  }
  const docId = String(form.get('docId') || '').slice(0, 120);
  const file = form.get('file');
  if (!docId || !(file instanceof Blob)) {
    return NextResponse.json({ error: 'Choose a file for this document.' }, { status: 400 });
  }
  const fileName = (file as File).name ? String((file as File).name).slice(0, 180) : 'document.pdf';
  const bytes = new Uint8Array(await file.arrayBuffer());
  const problem = validateClientFile(fileName, file.type, bytes);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  let storedPath: string | null = null;
  try {
    // Check the slot belongs to this client before storing anything.
    const path = clientFileStoragePath(session.caseLoginId, docId, fileName);
    const own = await getClientOwnApplication(session);
    const slot = own.documents.find((d) => d.id === docId);
    if (!slot) return NextResponse.json({ error: 'This document slot is not part of your application.' }, { status: 404 });
    if (slot.status === 'verified') return NextResponse.json({ error: 'This document is already verified.' }, { status: 409 });

    await storeClientFile(path, bytes, file.type);
    storedPath = path;
    const application = await uploadDocumentFromClientPortal(session, {
      docId,
      fileName,
      fileSizeBytes: bytes.byteLength,
      mimeType: file.type || undefined,
      storagePath: path,
    });
    return NextResponse.json({ ok: true, application });
  } catch (err) {
    if (storedPath) {
      await removeClientFile(storedPath);
    }
    const msg = err instanceof Error ? err.message : 'Upload failed';
    const status = caseLoginErrorStatus(msg);
    return NextResponse.json({ error: status === 500 ? 'Upload failed. Please try again.' : msg.replace(/^[A-Z_]+:\s*/, '') }, { status: status === 500 ? 502 : status });
  }
}
