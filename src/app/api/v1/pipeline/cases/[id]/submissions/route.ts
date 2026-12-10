import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { UAE_BANKS } from '@/lib/domain/banks';
import { assertCaseAccess } from '@/lib/pipeline/service';
import { logAudit } from '@/lib/auth/approvals';
import { clampString, parseFiniteNumber } from '@/lib/security/guards';
import { isDemoSandboxUser } from '@/lib/demo/demo-sandbox';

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
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json({ error: 'Demo Showcase is read-only.' }, { status: 403 });
  }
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
    const { data: activeSub } = await db
      .from('bank_submissions')
      .select('id,status,lender_ref')
      .eq('case_id', id)
      .eq('bank_key', bankKey)
      .not('status', 'in', '("Declined","Withdrawn")')
      .maybeSingle();
    if (activeSub) {
      return NextResponse.json(
        {
          error: `CONFLICT: Active bank submission already exists for ${bankKey} on this case (${activeSub.status}). Update its status via PATCH instead.`,
        },
        { status: 409 },
      );
    }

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
      { status: msg.startsWith('FORBIDDEN') ? 403 : msg.startsWith('NOT_FOUND') ? 404 : msg.startsWith('CONFLICT') ? 409 : 400 },
    );
  }
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json({ error: 'Demo Showcase is read-only.' }, { status: 403 });
  }
  const { id } = await ctx.params;
  try {
    await assertCaseAccess(id, auth.user);
    const body = (await req.json()) as {
      submissionId?: string;
      status?: string;
      ratePct?: number;
      loanAmountAed?: number;
      lenderRef?: string;
      productType?: string;
    };
    const submissionId = clampString(body.submissionId, 80);
    if (!submissionId) {
      return NextResponse.json({ error: 'submissionId is required.' }, { status: 400 });
    }
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.status !== undefined) {
      if (!VALID_SUBMISSION_STATUSES.has(body.status)) {
        return NextResponse.json({ error: 'Invalid bank submission status.' }, { status: 400 });
      }
      patch.status = body.status;
    }
    if (body.ratePct !== undefined) {
      patch.rate_pct = parseFiniteNumber(body.ratePct, { fallback: 3.99, min: 0.1, max: 25 });
    }
    if (body.loanAmountAed !== undefined) {
      patch.loan_amount_aed = parseFiniteNumber(body.loanAmountAed, { fallback: 0, min: 50_000, max: 400_000_000 });
    }
    if (body.lenderRef !== undefined) {
      patch.lender_ref = clampString(body.lenderRef, 64);
    }
    if (body.productType !== undefined) {
      patch.product_type = clampString(body.productType, 60);
    }

    const db = await getSupabaseAdmin();
    const { data, error } = await db
      .from('bank_submissions')
      .update(patch)
      .eq('id', submissionId)
      .eq('case_id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) {
      return NextResponse.json({ error: 'NOT_FOUND: Bank submission not found for this case.' }, { status: 404 });
    }

    await logAudit(auth.user, 'bank_submissions', submissionId, 'BANK_SUBMISSION_UPDATED', {
      caseId: id,
      ...patch,
    });
    return NextResponse.json({ ok: true, submission: data });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Submission update failed';
    return NextResponse.json(
      { error: msg },
      { status: msg.startsWith('FORBIDDEN') ? 403 : msg.startsWith('NOT_FOUND') ? 404 : 400 },
    );
  }
}
