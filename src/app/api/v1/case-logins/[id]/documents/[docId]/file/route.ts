import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { canUserViewCaseLogin, getCaseLoginForUser } from '@/lib/case-logins/store';
import { signedClientFileUrl } from '@/lib/case-logins/client-files';

/** Staff download of a client-uploaded document: redirects to a 2-minute signed link. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string; docId: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const { id, docId } = await ctx.params;
  const record = await getCaseLoginForUser(auth.user, id).catch(() => null);
  if (!record || !canUserViewCaseLogin(auth.user, record)) {
    return NextResponse.json({ error: 'Case not found.' }, { status: 404 });
  }
  const doc = record.documents.find((d) => d.id === docId);
  if (!doc?.storagePath) return NextResponse.json({ error: 'No stored file for this document.' }, { status: 404 });
  try {
    const url = await signedClientFileUrl(doc.storagePath);
    return NextResponse.redirect(url, { status: 303, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'File storage is unavailable.' }, { status: 502 });
  }
}
