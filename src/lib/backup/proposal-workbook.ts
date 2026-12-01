import ExcelJS from 'exceljs';
import {
  calculateProposal,
  LOAN_PROFILE_LABELS,
  PROPOSAL_DOCUMENTS,
  type BankOptionResult,
  type ProposalInput,
} from '@/lib/domain/proposal-sheet';
import { sanitizeSpreadsheetRow } from '@/lib/security/guards';

const MONEY = '#,##0.00';
const BOLD = { bold: true };

function addRow(ws: ExcelJS.Worksheet, cells: unknown[], opts: { bold?: boolean; money?: boolean } = {}) {
  const row = ws.addRow(sanitizeSpreadsheetRow(cells));
  if (opts.bold) row.font = BOLD;
  if (opts.money) row.eachCell((c, i) => i > 1 && typeof c.value === 'number' && (c.numFmt = MONEY));
  row.alignment = { vertical: 'top', wrapText: true };
  return row;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function maskTextWithAliases(raw: string, hideBankNames: boolean, bankAliases: Record<string, string>): string {
  if (!hideBankNames || !raw) return raw;
  let out = raw;
  for (const [k, v] of Object.entries(bankAliases).sort((a, b) => b[0].length - a[0].length)) {
    if (!k.trim() || !v.trim()) continue;
    const esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${esc}\\b`, 'gi'), v);
  }
  return out;
}

/**
 * Corporate proposal workbook: Betterway Mortgages LLC header, comparison sheet laid out like
 * the original Proposal sheet, one full monthly schedule per option, and the document list.
 * Supports hiding bank names ("Blind Proposal Mode") across labels, terms, and worksheet tabs.
 */
export async function buildProposalWorkbook(
  meta: {
    clientName: string;
    advisorName: string;
    emirate: string;
    mortgageType: string;
    hideBankNames?: boolean;
    bankAliases?: Record<string, string>;
  },
  input: ProposalInput,
) {
  const result = calculateProposal(input);
  if (!result.ready) throw new Error(result.problems.join(' '));
  const options = result.outcomes.map((o) => (o?.ok ? o.result : null)).filter((r): r is BankOptionResult => Boolean(r));
  const hideBanks = Boolean(meta.hideBankNames);

  const aliasMap: Record<string, string> = { ...(meta.bankAliases ?? {}) };
  options.forEach((r, i) => {
    const fallbackAlias = `UAE Partner Bank ${OPTION_LETTERS[i] ?? i + 1}`;
    if (!aliasMap[r.bank.name]) aliasMap[r.bank.name] = fallbackAlias;
    if (!aliasMap[r.bank.code]) aliasMap[r.bank.code] = `Bank ${OPTION_LETTERS[i] ?? i + 1}`;
  });
  const displayBank = (r: BankOptionResult, i: number) =>
    hideBanks ? aliasMap[r.bank.name] || `UAE Partner Bank ${OPTION_LETTERS[i] ?? i + 1}` : r.bank.name;
  const scrub = (s: string) => maskTextWithAliases(s, hideBanks, aliasMap);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Betterway Mortgages LLC';
  wb.created = new Date();

  const ws = wb.addWorksheet('Proposal');
  ws.columns = [{ width: 34 }, ...options.map(() => ({ width: 40 }))];
  addRow(ws, ['BETTERWAY MORTGAGES LLC — UAE MORTGAGE PROPOSAL'], { bold: true });
  addRow(ws, ['Office', 'Al Nasr Plaza, Oud Metha · Dubai, United Arab Emirates · betterwaymortgages.com']);
  addRow(ws, ['Client', meta.clientName]);
  addRow(ws, ['Date', new Date().toLocaleDateString('en-GB')]);
  addRow(ws, ['Advisor', meta.advisorName]);
  addRow(ws, ['Property value', input.propertyValueAed], { money: true });
  addRow(ws, ['Employment / residency', `${input.employment} · ${input.residency}`]);
  addRow(ws, ['Transaction / location', `${input.transactionType} · ${meta.emirate} · ${meta.mortgageType}`]);
  if (hideBanks) addRow(ws, ['Confidentiality', 'Partner bank names hidden prior to mandate confirmation']);
  addRow(ws, []);

  const line = (label: string, fn: (r: BankOptionResult, i: number) => unknown, o: { bold?: boolean; money?: boolean } = {}) =>
    addRow(ws, [label, ...options.map((r, i) => fn(r, i))], o);

  line('Lender / Option', (r, i) => displayBank(r, i), { bold: true });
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
  addRow(ws, ['Lender terms as quoted'], { bold: true });
  line('Rate terms', (r) => scrub(r.terms.rateTermsText));
  line('Follow-on rate', (r) => scrub(r.terms.followOnText));
  line('Processing fee', (r) => scrub(r.terms.processingText));
  line('Valuation fee', (r) => scrub(r.bank.valuationText));
  line('Life insurance', (r) => scrub(r.bank.lifeInsuranceText));
  line('Property insurance', (r) => scrub(r.bank.propertyInsuranceText));
  line('Early settlement', (r) => scrub(r.bank.earlySettlementText));
  line('Partial payment', (r) => scrub(r.bank.partialPaymentText));
  addRow(ws, []);
  addRow(ws, [
    'Betterway Mortgages LLC · AED 0 Client Broker Fee · Figures are indicative and subject to final lender approval & CBUAE regulations.',
  ]);

  options.forEach((r, i) => {
    const tabCode = hideBanks ? `Bank ${OPTION_LETTERS[i] ?? i + 1}` : r.bank.code;
    const s = wb.addWorksheet(`Option ${i + 1} - ${tabCode}`.slice(0, 31));
    s.columns = [10, 9, 16, 16, 16, 16, 14, 14, 14, 16, 18].map((width) => ({ width }));
    addRow(
      s,
      ['Month', 'Rate %', 'Opening balance', 'EMI', 'Interest', 'Principal', 'Part payment', 'Life ins.', 'Property ins.', 'Total monthly', 'Closing balance'],
      { bold: true },
    );
    for (const m of r.schedule) {
      const row = addRow(s, [
        m.month,
        m.ratePct,
        m.openingBalance,
        m.emi,
        m.interest,
        m.principal,
        m.partPayment,
        m.lifeInsurance,
        m.propertyInsurance,
        m.totalMonthly,
        m.closingBalance,
      ]);
      for (let c = 3; c <= 11; c++) row.getCell(c).numFmt = MONEY;
    }
    s.views = [{ state: 'frozen', ySplit: 1 }];
  });

  const ds = wb.addWorksheet('Documents');
  ds.columns = [{ width: 70 }];
  addRow(ds, [`Documents required (${input.employment})`], { bold: true });
  PROPOSAL_DOCUMENTS[input.employment].forEach((d, n) => addRow(ds, [`${n + 1}. ${d}`]));

  return Buffer.from(await wb.xlsx.writeBuffer());
}
