import ExcelJS from 'exceljs';
import {
  calculateProposal,
  LOAN_PROFILE_LABELS,
  PROPOSAL_DOCUMENTS,
  type BankOptionResult,
  type ProposalInput,
} from '@/lib/domain/proposal-sheet';
import { sanitizeSpreadsheetRow } from '@/lib/security/guards';
import { createBankNameMasker } from '@/lib/domain/banks';

const MONEY = '#,##0.00';
const BOLD = { bold: true };

function addRow(ws: ExcelJS.Worksheet, cells: unknown[], opts: { bold?: boolean; money?: boolean } = {}) {
  const row = ws.addRow(sanitizeSpreadsheetRow(cells));
  if (opts.bold) row.font = BOLD;
  if (opts.money) row.eachCell((c, i) => i > 1 && typeof c.value === 'number' && (c.numFmt = MONEY));
  row.alignment = { vertical: 'top', wrapText: true };
  return row;
}

/**
 * Plain proposal workbook: a comparison sheet laid out like the original Proposal sheet, one full
 * monthly schedule per bank, and the document list. Figures are recalculated here from the inputs.
 */
export async function buildProposalWorkbook(
  meta: { clientName: string; advisorName: string; emirate: string; mortgageType: string },
  input: ProposalInput,
  opts: { hideBankNames?: boolean } = {},
) {
  const result = calculateProposal(input);
  if (!result.ready) throw new Error(result.problems.join(' '));
  const options = result.outcomes.map((o) => (o?.ok ? o.result : null)).filter((r): r is BankOptionResult => Boolean(r));

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Betterway Mortgages';
  wb.created = new Date();

  const ws = wb.addWorksheet('Proposal');
  ws.columns = [{ width: 34 }, ...options.map(() => ({ width: 40 }))];
  addRow(ws, ['Betterway Mortgage Broker'], { bold: true });
  addRow(ws, ['Client', meta.clientName]);
  addRow(ws, ['Date', new Date().toLocaleDateString('en-GB')]);
  addRow(ws, ['Advisor', meta.advisorName]);
  addRow(ws, ['Property value', input.propertyValueAed], { money: true });
  addRow(ws, ['Employment / residency', `${input.employment} · ${input.residency}`]);
  addRow(ws, ['Transaction / location', `${input.transactionType} · ${meta.emirate} · ${meta.mortgageType}`]);
  addRow(ws, []);

  const line = (label: string, fn: (r: BankOptionResult) => unknown, o: { bold?: boolean; money?: boolean } = {}) =>
    addRow(ws, [label, ...options.map(fn)], o);
  line('Bank', (r) => r.bank.name, { bold: true });
  line('Loan profile', (r) => LOAN_PROFILE_LABELS[r.input.loanProfile]);
  line('Finance %', (r) => `${r.input.financePct}%`);
  line('Loan amount', (r) => r.loanAmountAed, { money: true });
  line('Tenure (months)', (r) => r.input.tenureMonths);
  line('Fixed rate', (r) => `${r.input.fixedRatePct}% for ${r.input.fixedMonths} months`);
  line('Follow-on rate', (r) => (r.input.fixedMonths < r.input.tenureMonths ? `${r.input.followOnRatePct}%` : 'n/a'));
  line('EMI', (r) => r.first.emi, { money: true });
  line('Life insurance (monthly)', (r) => r.first.lifeInsurance, { money: true });
  line('Property insurance (monthly)', (r) => r.first.propertyInsurance, { money: true });
  line('Total monthly payment', (r) => r.first.total, { bold: true, money: true });
  line('After fixed period', (r) => (r.afterFixed ? `${r.afterFixed.total.toFixed(2)} from month ${r.afterFixed.month}` : 'Fixed for full tenure'));
  if (input.otherLoanEmiAed > 0) line('Incl. other loan EMI', (r) => r.withOtherLoan, { money: true });
  line('Total interest over tenure', (r) => r.totals.interest, { money: true });
  addRow(ws, []);
  addRow(ws, ['Upfront cost'], { bold: true });
  const keys: { key: string; label: string }[] = [];
  for (const r of options) for (const l of r.costLines) if (!keys.some((k) => k.key === l.key)) keys.push({ key: l.key, label: l.label });
  for (const k of keys) line(k.label, (r) => r.costLines.find((l) => l.key === k.key)?.amountAed ?? '', { money: true });
  line('Total paid by customer', (r) => r.customerPaysAed, { bold: true, money: true });
  line('Paid by bank (loan)', (r) => r.bankPaysAed, { money: true });
  addRow(ws, []);
  addRow(ws, ['Bank terms as quoted'], { bold: true });
  line('Rate terms', (r) => r.terms.rateTermsText);
  line('Follow-on rate', (r) => r.terms.followOnText);
  line('Processing fee', (r) => r.terms.processingText);
  line('Valuation fee', (r) => r.bank.valuationText);
  line('Life insurance', (r) => r.bank.lifeInsuranceText);
  line('Property insurance', (r) => r.bank.propertyInsuranceText);
  line('Early settlement', (r) => r.bank.earlySettlementText);
  line('Partial payment', (r) => r.bank.partialPaymentText);
  addRow(ws, []);
  addRow(ws, ['Note: this proposal is approximate and subject to each lender’s terms. Processing and valuation fees depend on the lender finally chosen.']);

  options.forEach((r, i) => {
    const s = wb.addWorksheet(`Option ${i + 1} - ${r.bank.code}`.slice(0, 31));
    s.columns = [10, 9, 16, 16, 16, 16, 14, 14, 14, 16, 18].map((width) => ({ width }));
    addRow(s, ['Month', 'Rate %', 'Opening balance', 'EMI', 'Interest', 'Principal', 'Part payment', 'Life ins.', 'Property ins.', 'Total monthly', 'Closing balance'], { bold: true });
    for (const m of r.schedule) {
      const row = addRow(s, [m.month, m.ratePct, m.openingBalance, m.emi, m.interest, m.principal, m.partPayment, m.lifeInsurance, m.propertyInsurance, m.totalMonthly, m.closingBalance]);
      for (let c = 3; c <= 11; c++) row.getCell(c).numFmt = MONEY;
    }
    s.views = [{ state: 'frozen', ySplit: 1 }];
  });

  const ds = wb.addWorksheet('Documents');
  ds.columns = [{ width: 70 }];
  addRow(ds, [`Documents required (${input.employment})`], { bold: true });
  PROPOSAL_DOCUMENTS[input.employment].forEach((d, n) => addRow(ds, [`${n + 1}. ${d}`]));

  if (opts.hideBankNames) {
    const mask = createBankNameMasker();
    wb.eachSheet((ws) =>
      ws.eachRow((row) =>
        row.eachCell((cell) => {
          if (typeof cell.value === 'string') cell.value = mask(cell.value);
        }),
      ),
    );
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
