import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/auth/session';
import { getOwnerConsolidatedVatSummary } from '@/lib/executive/service';

export async function GET(req: Request) {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;
  try {
    const url = new URL(req.url);
    const summary = await getOwnerConsolidatedVatSummary(auth.user, {
      from: url.searchParams.get('from'),
      to: url.searchParams.get('to'),
    });
    return NextResponse.json(summary, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to compute consolidated VAT summary.' },
      { status: err instanceof Error && err.message.startsWith('BAD_REQUEST') ? 400 : 503 },
    );
  }
}
