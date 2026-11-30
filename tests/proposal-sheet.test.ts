import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildProposalWorkbook } from '@/lib/backup/proposal-workbook';
import {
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

  it('matches the workbook cost block for a resale', () => {
    // Workbook: processing 1.05% of loan, DLD 4%, agency 2% + VAT, mortgage reg 0.2625%, trustee 21,000, title deed 2,900.
    const r = calculateProposal(base([opt({ processingFeePct: 1, valuationFeeAed: 0 })]));
    const res = r.outcomes[0]!.ok ? (r.outcomes[0] as any).result : null;
    const byKey = Object.fromEntries(res.costLines.map((l: any) => [l.key, l.amountAed]));
    expect(byKey.down).toBe(1_410_000);
    expect(byKey.dld).toBe(188_000);
    expect(byKey.agency).toBe(98_700);
    expect(byKey.mreg).toBeCloseTo(8636.25, 2);
    expect(byKey.processing).toBeCloseTo(34545, 2);
    expect(res.customerPaysAed).toBeCloseTo(1_763_781.25, 2);
    expect(res.totalCostAed).toBeCloseTo(5_053_781.25, 2);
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
