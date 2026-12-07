import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { buildProposalWorkbook } from '@/lib/backup/proposal-workbook';
import {
  DEFAULT_FEES,
  EMPLOYMENT_STATUSES,
  LOAN_PROFILE_LABELS,
  RESIDENCY_OPTIONS,
  TRANSACTION_TYPES,
  type BankOptionInput,
  type LoanProfile,
  type ProposalFees,
  type ProposalInput,
} from '@/lib/domain/proposal-sheet';
import { clampString, sanitizeHeaderFileName } from '@/lib/security/guards';

// Invalid numbers stay NaN so calculateProposal rejects them instead of silently using a fallback.
const n = (v: unknown) => (v === null || v === undefined || v === '' ? NaN : Number(v));
const nullable = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json();
    const rawFees = (body.fees ?? {}) as Record<string, unknown>;
    const fees = Object.fromEntries(
      Object.keys(DEFAULT_FEES).map((k) => [k, k === 'trusteeFeeAed' && nullable(rawFees[k]) === null ? null : Math.max(0, n(rawFees[k]) || 0)]),
    ) as unknown as ProposalFees;
    if (Array.isArray(rawFees.customFees)) {
      fees.customFees = (rawFees.customFees as Record<string, unknown>[]).slice(0, 15).map((cf, idx) => ({
        id: clampString(cf?.id || `cf_${idx}`, 40),
        label: clampString(cf?.label || `Custom Fee ${idx + 1}`, 80),
        mode: oneOf(cf?.mode, ['fixed', 'pct_property', 'pct_loan'] as const, 'fixed'),
        value: Math.max(0, n(cf?.value) || 0),
        addVat: Boolean(cf?.addVat),
      }));
    }
    const options: BankOptionInput[] = (Array.isArray(body.options) ? body.options.slice(0, 3) : []).map((o: Record<string, unknown>) => ({
      bankCode: clampString(o?.bankCode, 24),
      customBankName: o?.customBankName ? clampString(o.customBankName, 80) : undefined,
      loanProfile: oneOf(o?.loanProfile, Object.keys(LOAN_PROFILE_LABELS) as LoanProfile[], 'STL'),
      financePct: n(o?.financePct),
      tenureMonths: n(o?.tenureMonths),
      fixedRatePct: nullable(o?.fixedRatePct),
      fixedMonths: n(o?.fixedMonths),
      followOnRatePct: nullable(o?.followOnRatePct),
      lifeInsurancePaPct: n(o?.lifeInsurancePaPct),
      propertyInsurancePaPct: n(o?.propertyInsurancePaPct),
      processingFeePct: n(o?.processingFeePct),
      processingFeeMinAed: n(o?.processingFeeMinAed),
      processingFeeMode: o?.processingFeeMode ? oneOf(o.processingFeeMode, ['percent', 'custom_flat', 'waived'] as const, 'percent') : undefined,
      processingFeeCustomAed: o?.processingFeeCustomAed != null ? Math.max(0, n(o.processingFeeCustomAed) || 0) : undefined,
      processingFeeVatMode: o?.processingFeeVatMode ? oneOf(o.processingFeeVatMode, ['add_vat', 'vat_inclusive', 'no_vat'] as const, 'add_vat') : undefined,
      valuationFeeAed: n(o?.valuationFeeAed),
    }));
    const input: ProposalInput = {
      propertyValueAed: n(body.propertyValueAed),
      residency: oneOf(body.residency, RESIDENCY_OPTIONS, 'UAE Resident (Expat)'),
      employment: oneOf(body.employment, EMPLOYMENT_STATUSES, 'Salaried'),
      transactionType: oneOf(body.transactionType, TRANSACTION_TYPES, 'Resale'),
      firstProperty: body.firstProperty !== false,
      fees,
      partPaymentAed: Math.max(0, n(body.partPaymentAed) || 0),
      partPaymentMonth: n(body.partPaymentMonth),
      otherLoanEmiAed: Math.max(0, n(body.otherLoanEmiAed) || 0),
      options,
    };

    const clientName = clampString(body.clientName || 'Client', 120);
    const leadRef = body.leadRef ? clampString(body.leadRef, 48) : undefined;
    const hideBankNames = Boolean(body.hideBankNames);
    const rawAliases = body.bankAliases && typeof body.bankAliases === 'object' ? (body.bankAliases as Record<string, unknown>) : {};
    const bankAliases: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawAliases).slice(0, 12)) {
      const ck = clampString(k, 80);
      const cv = clampString(v, 80);
      if (ck && cv) bankAliases[ck] = cv;
    }
    const buffer = await buildProposalWorkbook(
      {
        clientName,
        leadRef,
        advisorName: clampString(auth.user.name, 120),
        emirate: clampString(body.emirate || 'Dubai', 40),
        mortgageType: body.mortgageType === 'Islamic' ? 'Islamic' : 'Conventional',
        hideBankNames,
        bankAliases,
        includeLongTermSummary: body.includeLongTermSummary === undefined ? true : Boolean(body.includeLongTermSummary),
        showHeaderAddress: body.showHeaderAddress !== false,
        showHeaderContact: body.showHeaderContact !== false,
      },
      input,
    );

    const safeName = sanitizeHeaderFileName(clientName.replace(/[^A-Za-z0-9]+/g, '_'), 'Client');
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="Betterway_Proposal_${safeName}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Proposal Excel export failed' }, { status: 400 });
  }
}
