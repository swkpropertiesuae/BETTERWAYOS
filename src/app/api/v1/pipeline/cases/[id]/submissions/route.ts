import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { UAE_BANKS } from '@/lib/domain/banks';
import { assertCaseAccess } from '@/lib/pipeline/service';
import { logAudit } from '@/lib/auth/approvals';
import { clampString, parseFiniteNumber } from '@/lib/security/guards';

const VALID_SUBMISSION_STATUSES = new Set([
  'Shortlisted',
  'Submitted',
  'Underwriting',
  'Pre-Approved',
  'FOL Issued',
  'Declined',
  'Withdrawn',
]);

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const { id } = await ctx.params;
  try {
    await assertCaseAccess(id, auth.user);
    const body = (await req.json()) as {
      bankKey: string;
      productType?: string;
      ratePct?: number;
      loanAmountAed: number;
      lenderRef?: string;
      status?: string;
    };
    const bankKey = clampString(body.bankKey, 40);
    if (!bankKey) return NextResponse.json({ error: 'bankKey is required.' }, { status: 400 });
    const bank = UAE_BANKS.find((b) => b.key === bankKey);
    const status = body.status && VALID_SUBMISSION_STATUSES.has(body.status) ? body.status : 'Submitted';
    const ratePct = parseFiniteNumber(body.ratePct, {
      fallback: bank?.indicativeFixed3Y ?? 3.99,
      min: 0.1,
      max: 25,
    });
    const loanAmountAed = parseFiniteNumber(body.loanAmountAed, { fallback: 0, min: 50_000, max: 400_000_000 });

    const db = await getSupabaseAdmin();
    const { data, error } = await db
      .from('bank_submissions')
      .insert({
        case_id: id,
        bank_key: bankKey,
        bank_name: bank?.name || bankKey,
        lender_ref: clampString(body.lenderRef || `REF-${Date.now().toString().slice(-6)}`, 64),
        product_type: clampString(body.productType || '3Y Fixed', 60),
        rate_pct: ratePct,
        loan_amount_aed: loanAmountAed,
        status,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    await logAudit(auth.user, 'bank_submissions', data.id, 'BANK_SUBMISSION_LOGGED', {
      caseId: id,
      bankKey,
      status,
      loanAmountAed,
    });

    return NextResponse.json({ ok: true, submission: data }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Submission failed';
    return NextResponse.json(
      { error: msg },
      { status: msg.startsWith('FORBIDDEN') ? 403 : msg.startsWith('NOT_FOUND') ? 404 : 400 },
    );
  }
}
