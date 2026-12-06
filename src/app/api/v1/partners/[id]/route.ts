import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { decidePartner, toPublic } from '@/lib/partners/store';
import { partnerErrorStatus, partnerErrorText } from '@/lib/partners/session';

/** Approve, reject, suspend or reactivate a partner account. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const { id } = await ctx.params;
  try {
    const body = (await req.json()) as { action?: string; note?: string };
    const action = body.action;
    if (action !== 'approve' && action !== 'reject' && action !== 'suspend' && action !== 'reactivate') {
      return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    }
    const partner = await decidePartner(auth.user, id, action, body.note);
    return NextResponse.json({ ok: true, partner: toPublic(partner) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Update failed';
    return NextResponse.json({ error: partnerErrorText(msg) }, { status: partnerErrorStatus(msg) });
  }
}
