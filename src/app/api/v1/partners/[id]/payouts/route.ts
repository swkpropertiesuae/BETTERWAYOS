import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { recordPartnerPayout, toPublic, type PayoutStatus } from '@/lib/partners/store';
import { partnerErrorStatus, partnerErrorText } from '@/lib/partners/session';

/** Record a partner payout for one of their referred cases, or move an existing payout to approved / paid. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const { id } = await ctx.params;
  try {
    const body = (await req.json()) as { payoutId?: string; caseRefId?: string; amountAed?: number; status?: PayoutStatus; note?: string };
    const partner = await recordPartnerPayout(auth.user, id, body);
    return NextResponse.json({ ok: true, partner: toPublic(partner) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Update failed';
    return NextResponse.json({ error: partnerErrorText(msg) }, { status: partnerErrorStatus(msg) });
  }
}
