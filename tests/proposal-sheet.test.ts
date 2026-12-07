import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildProposalWorkbook } from '@/lib/backup/proposal-workbook';
import {
  bankOptionDefaults,
  calculateProposal,
  DEFAULT_FEES,
  maxLtvPct,
  PROPOSAL_BANKS,
  PROPOSAL_DOCUMENTS,
  type BankOptionInput,
  type ProposalInput,
} from '@/lib/domain/proposal-sheet';

// Figures below are the values Excel computed in Proposal_Sheet_Auto_Eco_Mode.xlsm (sheets Bank A/B/C, Proposal).
const opt = (o: Partial<BankOptionInput>): BankOptionInput => ({
  bankCode: 'ADIB',
  loanProfile: 'STL',
  financePct: 70,
  tenureMonths: 300,
  fixedRatePct: 4.14,
  fixedMonths: 36,
  followOnRatePct: 3.6,
  lifeInsurancePaPct: 0.3,
  propertyInsurancePaPct: 0,
  processingFeePct: 0,
  processingFeeMinAed: 0,
  valuationFeeAed: 3125,
  ...o,
});

const base = (options: BankOptionInput[]): ProposalInput => ({
  propertyValueAed: 4_700_000,
  residency: 'UAE Resident (Expat)',
  employment: 'Salaried',
  transactionType: 'Resale',
  firstProperty: true,
  fees: DEFAULT_FEES,
  partPaymentAed: 0,
  partPaymentMonth: 12,
  otherLoanEmiAed: 0,
  options,
});

describe('proposal sheet', () => {
  it('matches the workbook month-1 EMI for Bank A, B and C', () => {
    const r = calculateProposal(
      base([
        opt({}),
        opt({ bankCode: 'SIB', fixedRatePct: 3.99, followOnRatePct: 3.5, lifeInsurancePaPct: 0.2496 }),
        opt({ bankCode: 'MASHREQ', loanProfile: 'NSTL', fixedRatePct: 4, followOnRatePct: 4, lifeInsurancePaPct: 0.17 }),
      ]),
    );
    expect(r.problems).toEqual([]);
    const firsts = r.outcomes.map((o) => (o?.ok ? o.result : null)!);
    expect(firsts[0].loanAmountAed).toBe(3_290_000);
    expect(firsts[0].first.emi + firsts[0].first.lifeInsurance).toBeCloseTo(18443.661164208057, 6);
    expect(firsts[1].first.emi + firsts[1].first.lifeInsurance).toBeCloseTo(18031.991317423166, 6);
    expect(firsts[2].first.emi + firsts[2].first.lifeInsurance).toBeCloseTo(17831.915379130205, 6);
    // Month 2 of Bank A, also from the workbook.
    expect(firsts[0].schedule[1].emi + firsts[0].schedule[1].lifeInsurance).toBeCloseTo(18442.093498917005, 6);
    // Loan is fully repaid at the end of the tenure.
    expect(firsts[0].schedule.at(-1)!.closingBalance).toBeLessThan(0.01);
    expect(firsts[0].schedule).toHaveLength(300);
    expect(r.lowestIndex).toBe(2);
  });

  it('cost block uses DLD fees checked 30 Nov 2026 (not the workbook trustee 21,000 / title deed 2,900 / VAT on registration)', () => {
    const r = calculateProposal(base([opt({ processingFeePct: 1, valuationFeeAed: 0 })]));
    const res = r.outcomes[0]!.ok ? (r.outcomes[0] as any).result : null;
    const byKey = Object.fromEntries(res.costLines.map((l: any) => [l.key, l.amountAed]));
    expect(byKey.down).toBe(1_410_000);
    expect(byKey.dld).toBe(188_580); // 4% + AED 580
    expect(byKey.agency).toBe(98_700); // 2% + VAT
    expect(byKey.mreg).toBe(8_515); // 0.25% of 3,290,000 + AED 290, no VAT
    expect(byKey.processing).toBeCloseTo(34_545, 2); // 1% + VAT
    expect(byKey.trustee).toBe(4_200); // DLD scale, property >= AED 500,000
    expect(res.customerPaysAed).toBeCloseTo(1_744_540, 2);
    const small = calculateProposal({ ...base([opt({})]), propertyValueAed: 450_000 });
    expect(((small.outcomes[0] as any).result.costLines as any[]).find((l) => l.key === 'trustee').amountAed).toBe(2_100);
  });

  it('adds property insurance on property value and honours free months', () => {
    const r = calculateProposal(base([opt({ bankCode: 'DIB', propertyInsurancePaPct: 0.033 })]));
    const res = (r.outcomes[0] as any).result;
    expect(res.schedule[0].propertyInsurance).toBe(0); // DIB: first year free
    expect(res.schedule[12].propertyInsurance).toBeCloseTo((4_700_000 * 0.033) / 100 / 12, 6);
  });

  it('blocks finance above the CBUAE cap, unknown rates and duplicate banks', () => {
    expect(maxLtvPct({ residency: 'UAE Resident (Expat)', employment: 'Salaried', propertyValueAed: 6_000_000, firstProperty: true })).toBe(70);
    const r = calculateProposal(base([opt({ financePct: 85 }), opt({ fixedRatePct: null }), opt({ bankCode: '' })]));
    expect(r.ready).toBe(false);
    expect(r.problems.join(' ')).toMatch(/above the 80% maximum/);
    expect(r.problems.join(' ')).toMatch(/fixed rate/);
    expect(r.problems.join(' ')).toMatch(/same bank/);
  });

  it('allows the same bank twice with different loan types (RAKBANK STL and NSTL)', () => {
    const stl = bankOptionDefaults('RAK', 'STL', 80, 300);
    const nstl = bankOptionDefaults('RAK', 'NSTL', 80, 300);
    const ok = calculateProposal(base([stl, nstl]));
    expect(ok.problems.join(' ')).not.toMatch(/same bank/);
    expect(ok.outcomes.every((o) => o && o.ok)).toBe(true);
    const dup = calculateProposal(base([stl, { ...stl }]));
    expect(dup.problems.join(' ')).toMatch(/Options 1 and 2 are the same bank and loan type/);
  });

  it('drops down payment, DLD and agency for refinances', () => {
    const r = calculateProposal({ ...base([opt({})]), transactionType: 'Buyout' });
    const keys = (r.outcomes[0] as any).result.costLines.map((l: any) => l.key);
    expect(keys).not.toContain('down');
    expect(keys).not.toContain('dld');
    expect(keys).not.toContain('agency');
  });

  it('part payment lowers later EMIs', () => {
    const r = calculateProposal({ ...base([opt({})]), partPaymentAed: 500_000, partPaymentMonth: 12 });
    const s = (r.outcomes[0] as any).result.schedule;
    expect(s[12].emi).toBeLessThan(s[11].emi);
  });

  it('has the 12 banks and 5 document lists from the workbook', () => {
    expect(PROPOSAL_BANKS).toHaveLength(12);
    expect(Object.keys(PROPOSAL_DOCUMENTS)).toHaveLength(5);
  });

  it('exports a workbook with comparison, one schedule per bank and documents, and refuses invalid input', async () => {
    const meta = { clientName: 'Test', advisorName: 'Advisor', emirate: 'Dubai', mortgageType: 'Conventional' };
    const buf = await buildProposalWorkbook(meta, base([opt({}), opt({ bankCode: 'DIB' })]));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as any);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Proposal', 'Option 1 - ADIB', 'Option 2 - DIB', 'Documents']);
    expect(wb.getWorksheet('Option 1 - ADIB')!.rowCount).toBe(301);
    await expect(buildProposalWorkbook(meta, base([opt({ financePct: 95 })]))).rejects.toThrow(/maximum/);
  });
});

describe('bank dropdown with loan type', () => {
  it('lists STL and NSTL under each bank for salaried clients', async () => {
    const m = await import('@/lib/domain/proposal-sheet');
    expect(m.bankDropdownProfiles('Salaried')).toEqual(['STL', 'NSTL']);
    expect(m.bankDropdownProfiles('Self Employed (Low Doc)')).toEqual(['SE_FULL', 'SE_LOW']);
    expect(m.bankDropdownProfiles('Non-Resident (Salaried)')).toEqual(['NR', 'STL', 'NSTL']);
    // a profile already chosen stays visible even if it is not usual for the client
    expect(m.bankDropdownProfiles('Salaried', 'SE_FULL')).toEqual(['STL', 'NSTL', 'SE_FULL']);
    for (const b of m.PROPOSAL_BANKS) {
      expect(b.profiles.STL, `${b.code} STL`).toBeTruthy();
      expect(b.profiles.NSTL, `${b.code} NSTL`).toBeTruthy();
    }
  });

  it('round-trips the bank and loan type in one dropdown value', async () => {
    const m = await import('@/lib/domain/proposal-sheet');
    expect(m.parseBankProfileValue(m.bankProfileValue('ENBD', 'NSTL'))).toEqual({ bankCode: 'ENBD', profile: 'NSTL' });
    expect(m.parseBankProfileValue('CUSTOM_2')).toEqual({ bankCode: 'CUSTOM_2', profile: null });
    expect(m.parseBankProfileValue('')).toEqual({ bankCode: '', profile: null });
    expect(m.parseBankProfileValue('ENBD|BOGUS')).toEqual({ bankCode: 'ENBD', profile: null });
  });

  it('gives the same bank different terms for STL and NSTL', async () => {
    const m = await import('@/lib/domain/proposal-sheet');
    const stl = m.bankOptionDefaults('ENBD', 'STL', 80, 300);
    const nstl = m.bankOptionDefaults('ENBD', 'NSTL', 80, 300);
    expect(stl.bankCode).toBe('ENBD');
    expect(nstl.loanProfile).toBe('NSTL');
    expect([stl.fixedRatePct, stl.followOnRatePct]).not.toEqual([nstl.fixedRatePct, nstl.followOnRatePct]);
  });
});
