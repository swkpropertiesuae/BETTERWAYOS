import { NextResponse } from 'next/server';
import { signPortalUploadUrl } from '@/lib/cms/service';
import { checkRateLimit, extractTrustedClientIp, isAllowedUploadFileName } from '@/lib/security/guards';

export async function POST(req: Request) {
  const clientIp = extractTrustedClientIp(req);
  const rate = checkRateLimit(`public-vault-upload:${clientIp}`, 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many upload requests. Please retry shortly.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
    );
  }
  try {
    const body = (await req.json()) as { portalToken?: string; docType?: string; fileName?: string };
    const fileName = String(body.fileName || 'document.pdf').trim();
    if (!isAllowedUploadFileName(fileName)) {
      return NextResponse.json({ error: 'Unsupported file type. Allowed: PDF, JPG, PNG, WEBP, XLSX, CSV, DOC, DOCX.' }, { status: 400 });
    }
    const res = await signPortalUploadUrl({
      portalToken: String(body.portalToken || '').trim(),
      docType: String(body.docType || 'Passport').trim().slice(0, 60),
      fileName,
    });
    const { storagePath: _hiddenPath, ...publicRes } = res as Record<string, unknown>;
    void _hiddenPath;
    return NextResponse.json({ ok: true, ...publicRes }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Upload URL error';
    const isInvalidToken = msg.includes('INVALID_PORTAL_TOKEN');
    const isConflict = msg.startsWith('CONFLICT:');
    return NextResponse.json(
      {
        error: isInvalidToken
          ? 'INVALID_PORTAL_TOKEN: Check your secure borrower portal link.'
          : isConflict
            ? msg
            : 'Unable to generate upload URL.',
      },
      { status: isInvalidToken ? 401 : isConflict ? 409 : 400 },
    );
  }
}
