import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { buildProposalExcelBuffer } from '@/lib/backup/master-workbook';
import { clampString, parseFiniteNumber, sanitizeHeaderFileName } from '@/lib/security/guards';

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json();
    const rawOptions = Array.isArray(body.options) ? body.options.slice(0, 6) : [];
    const options = rawOptions.map((opt: Record<string, unknown>) => ({
      bankCode: clampString(opt?.bankCode || 'ENBD', 24),
      fixedRatePct: parseFiniteNumber(opt?.fixedRatePct, { fallback: 3.99, min: 0.5, max: 25 }),
      fixedMonths: Math.round(parseFiniteNumber(opt?.fixedMonths, { fallback: 36, min: 0, max: 300 })),
      variableRatePct: parseFiniteNumber(opt?.variableRatePct, { fallback: 5.25, min: 0.5, max: 25 }),
      lifeInsurancePaPct: parseFiniteNumber(opt?.lifeInsurancePaPct, { fallback: 0.25, min: 0, max: 5 }),
      processingFeePct: parseFiniteNumber(opt?.processingFeePct, { fallback: 0.5, min: 0, max: 5 }),
      valuationFeeAed: parseFiniteNumber(opt?.valuationFeeAed, { fallback: 3150, min: 0, max: 50_000 }),
    }));

    const clientName = clampString(body.clientName || 'Betterway Client', 120);
    const buffer = await buildProposalExcelBuffer({
      clientName,
      advisorName: clampString(body.advisorName || auth.user.name, 120),
      emirate: clampString(body.emirate || 'Dubai', 40),
      profile: clampString(body.profile || 'Salaried', 40),
      txType: clampString(body.txType || 'Ready Purchase', 60),
      mortgageType: clampString(body.mortgageType || 'Conventional', 40),
      propertyValueAed: parseFiniteNumber(body.propertyValueAed, { fallback: 3_000_000, min: 100_000, max: 500_000_000 }),
      loanAmountAed: parseFiniteNumber(body.loanAmountAed, { fallback: 2_400_000, min: 50_000, max: 400_000_000 }),
      ltvPct: parseFiniteNumber(body.ltvPct, { fallback: 80, min: 10, max: 90 }),
      tenorMonths: Math.round(parseFiniteNumber(body.tenorMonths, { fallback: 300, min: 12, max: 360 })),
      personalLoanAed: parseFiniteNumber(body.personalLoanAed, { fallback: 0, min: 0, max: 5_000_000 }),
      lumpSumMonth12Aed: parseFiniteNumber(body.lumpSumMonth12Aed, { fallback: 0, min: 0, max: 200_000_000 }),
      options,
    });

    const safeName = sanitizeHeaderFileName(clientName.replace(/[^A-Za-z0-9]+/g, '_'), 'Client');
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="Betterway_3Bank_Proposal_${safeName}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Proposal Excel export failed' }, { status: 400 });
  }
}
