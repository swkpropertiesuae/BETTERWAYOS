// Which banks can lend: uses the Proposal Sheet rates (proposal-rates.ts) and CBUAE rules only.
// CBUAE Regulations Regarding Mortgage Loans (rulebook.centralbank.ae), checked 30 Nov 2026:
//  - LTV, first home: UAE national 85% (<= AED 5M) / 75% (> AED 5M); expatriate 80% / 70%.
//  - LTV, second home or investment: national 65%, expatriate 60%. Off-plan: 50% for everyone.
//  - Maximum tenure 25 years. Debt burden (DBR) at most 50% of income.
//  - Maximum age at maturity is set by each bank, not by CBUAE.
// Non-resident LTV and the stress test are bank practice, not CBUAE rules (see NON_RESIDENT_LTV_PCT, STRESS_ADD_PCT).
import { PROPOSAL_BANKS, type LoanProfile, type ProposalBank } from './proposal-rates';

export type Residency = 'uae_national' | 'expat_resident' | 'non_resident';
export type Employment = 'salaried' | 'self_employed';

/** Banks commonly lend non-residents up to 60%; CBUAE sets no separate figure. */
export const NON_RESIDENT_LTV_PCT = 60;
/** Banks test DBR at the offered rate plus a buffer; 2% is the common buffer. */
export const STRESS_ADD_PCT = 2;
/** Banks count 5% of each credit card limit as a monthly debt. */
export const CARD_LIMIT_FACTOR = 0.05;

export function cbuaeMaxLtvPct(p: { residency: Residency; propertyValueAed: number; firstProperty: boolean; offPlan?: boolean }): number {
  if (p.offPlan) return 50;
  if (p.residency === 'non_resident') return NON_RESIDENT_LTV_PCT;
  if (!p.firstProperty) return p.residency === 'uae_national' ? 65 : 60;
  if (p.residency === 'uae_national') return p.propertyValueAed <= 5_000_000 ? 85 : 75;
  return p.propertyValueAed <= 5_000_000 ? 80 : 70;
}

export function annuityPayment(principal: number, annualPct: number, months: number): number {
  if (principal <= 0 || months <= 0) return 0;
  const r = annualPct / 100 / 12;
  if (r === 0) return principal / months;
  return (principal * r) / (1 - Math.pow(1 + r, -months));
}

export interface EligibilityInput {
  monthlyIncomeAed: number;
  propertyValueAed: number;
  existingEmisAed: number;
  creditCardLimitsAed: number;
  residency: Residency;
  employment: Employment;
  firstProperty: boolean;
  preference: 'all' | 'islamic' | 'conventional';
  tenureYears: number;
}

export interface EligibilityRow {
  bank: ProposalBank;
  profile: LoanProfile;
  verdict: 'Eligible' | 'Limited by DBR' | 'Not offered' | 'Rate not in sheet' | 'Not eligible';
  ratePct: number | null;
  ltvCapPct: number;
  maxLoanAed: number;
  emiAed: number;
  stressedDbrPct: number;
  note: string;
}

function profileFor(i: EligibilityInput): LoanProfile {
  if (i.residency === 'non_resident') return 'NR';
  return i.employment === 'self_employed' ? 'SE_FULL' : 'STL';
}

export function evaluateBanks(i: EligibilityInput): EligibilityRow[] {
  const months = Math.round(Math.min(25, Math.max(1, i.tenureYears)) * 12);
  const ltvCap = cbuaeMaxLtvPct({ residency: i.residency, propertyValueAed: i.propertyValueAed, firstProperty: i.firstProperty });
  const otherDebt = Math.max(0, i.existingEmisAed) + Math.max(0, i.creditCardLimitsAed) * CARD_LIMIT_FACTOR;
  const emiRoom = Math.max(0, i.monthlyIncomeAed * 0.5 - otherDebt);
  const profile = profileFor(i);

  const rows = PROPOSAL_BANKS.filter((b) => i.preference === 'all' || (i.preference === 'islamic' ? b.islamic : !b.islamic)).map((bank): EligibilityRow => {
    const terms = bank.profiles[profile];
    const base = { bank, profile, ltvCapPct: ltvCap, maxLoanAed: 0, emiAed: 0, stressedDbrPct: 0 };
    if (!terms) return { ...base, verdict: 'Not offered', ratePct: null, note: 'No product for this client type in the rate sheet.' };
    if (terms.fixedRatePct == null) return { ...base, verdict: 'Rate not in sheet', ratePct: null, note: 'Ask the bank for a rate.' };

    const rate = terms.fixedRatePct;
    const byLtv = Math.round((i.propertyValueAed * ltvCap) / 100);
    const unit = annuityPayment(1, rate + STRESS_ADD_PCT, months);
    const byDbr = unit > 0 ? Math.floor(emiRoom / unit) : 0;
    const maxLoan = Math.max(0, Math.min(byLtv, byDbr));
    const emi = annuityPayment(maxLoan, rate, months);
    const stressed = i.monthlyIncomeAed > 0 ? ((otherDebt + annuityPayment(maxLoan, rate + STRESS_ADD_PCT, months)) / i.monthlyIncomeAed) * 100 : 100;

    if (maxLoan <= 0) return { ...base, verdict: 'Not eligible', ratePct: rate, note: 'Existing debts already use 50% of income.' };
    const limited = byDbr < byLtv;
    return {
      ...base,
      verdict: limited ? 'Limited by DBR' : 'Eligible',
      ratePct: rate,
      maxLoanAed: maxLoan,
      emiAed: Math.round(emi),
      stressedDbrPct: Math.round(stressed * 10) / 10,
      note: limited
        ? `Income supports ${Math.floor((maxLoan / i.propertyValueAed) * 100)}% of value (LTV allows ${ltvCap}%).`
        : `${rate}% fixed for ${(terms.fixedMonths ?? 0) / 12} years.`,
    };
  });

  const rank: Record<EligibilityRow['verdict'], number> = { Eligible: 0, 'Limited by DBR': 1, 'Not eligible': 2, 'Rate not in sheet': 3, 'Not offered': 4 };
  return rows.sort((a, b) => rank[a.verdict] - rank[b.verdict] || (a.ratePct ?? 99) - (b.ratePct ?? 99));
}
