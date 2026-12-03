/**
 * Runs a case through the Proposal Sheet maths (src/lib/domain/proposal-sheet.ts) without changing it:
 * the workbook formulas stay the single source for EMI, schedule and upfront costs.
 */
import {
  DEFAULT_FEES,
  bankOptionDefaults,
  calculateProposal,
  maxLtvPct,
  type EmploymentStatus,
  type ProposalInput,
  type ProposalResult,
  type Residency as SheetResidency,
  type TransactionType,
} from '@/lib/domain/proposal-sheet';
import { existingEmis, maxLtvFor, maxTenureMonths, profileFor, requestedLoan, type MortgageCase, type Playbook } from './playbook';

const RES: Record<string, SheetResidency> = { expat: 'UAE Resident (Expat)', national: 'UAE National', non_resident: 'Non-Resident' };
const TX: Record<MortgageCase['transaction'], TransactionType> = {
  resale: 'Resale',
  handover: 'Handover',
  handover_equity: 'Handover',
  off_plan: 'Handover',
  buyout: 'Buyout',
  equity: 'Equity Release',
  buyout_equity: 'Buyout + Equity',
};

export function sheetEmployment(c: Pick<MortgageCase, 'residency' | 'employment'>): EmploymentStatus {
  if (c.residency === 'non_resident') return c.employment === 'self_employed' ? 'Non-Resident (Self Employed)' : 'Non-Resident (Salaried)';
  return c.employment === 'self_employed' ? 'Self Employed (Full Doc)' : 'Salaried';
}

export interface CaseProposal {
  financePct: number;
  input: ProposalInput;
  result: ProposalResult;
}

/** Proposal for the case's chosen banks, or null when the case is missing the profile or property value. */
export function proposalForCase(pb: Playbook, c: MortgageCase, bankCodes: string[]): CaseProposal | null {
  const rule = profileFor(pb, c);
  if (!rule || !(c.propertyValueAed > 0) || !bankCodes.length) return null;
  const base = {
    propertyValueAed: c.propertyValueAed,
    residency: RES[c.residency] ?? 'UAE Resident (Expat)',
    employment: sheetEmployment(c),
    transactionType: TX[c.transaction] ?? 'Resale',
    firstProperty: c.firstProperty,
  };
  const cap = Math.min(maxLtvFor(rule, c), maxLtvPct(base));
  const loan = requestedLoan(c);
  const asked = loan > 0 ? (loan / c.propertyValueAed) * 100 : cap;
  const financePct = Math.floor(Math.min(cap, asked) * 100) / 100;
  const tenure = Math.min(maxTenureMonths(c) || 300, 300, Math.max(12, Math.round(c.tenureMonths || 300)));
  const input: ProposalInput = {
    ...base,
    fees: DEFAULT_FEES,
    partPaymentAed: 0,
    partPaymentMonth: 0,
    otherLoanEmiAed: existingEmis(c),
    options: bankCodes.map((code) => bankOptionDefaults(code, rule.loanProfile, financePct, tenure)),
  };
  return { financePct, input, result: calculateProposal(input) };
}
