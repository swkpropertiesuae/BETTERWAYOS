// Credit desk helpers used by the Mortgage Desk statements tab and the calculators.
import { calculateMaxPrincipalFromEmi } from './cbuae-math';

/** Bank statement checks, from the Average Balance workbook ("Bank Statement Summary" check list). */
export const CREDIT_ANALYST_STATEMENT_CHECKLIST = [
  'Opening & Closing Balance match across all months',
  'Inward Cheque Return check (zero recent bounces)',
  'Inter-Account & Related-Party transfers excluded from CTO',
  'Regular Debit & Hidden Liability check (auto-loans, credit cards)',
  'Minimum & Average Daily Balance stability check',
  'Client / Revenue Concentration Risk check',
  'Valid Authentic e-Statement / Bank Stamp verification',
] as const;

/** Credit Card Limit Reduction Impact on CBUAE 5% DBR Liability */
export function computeCreditCardDbrImpact(
  cards: Array<{ bank: string; oldLimitAed: number; newLimitAed: number }>,
  stressRatePct = 6.5,
  tenureYears = 25,
) {
  const oldTotal = cards.reduce((s, c) => s + Math.max(0, Number(c.oldLimitAed || 0)), 0);
  const newTotal = cards.reduce((s, c) => s + Math.max(0, Number(c.newLimitAed || 0)), 0);
  const limitReduced = Math.max(0, oldTotal - newTotal);
  const monthlyDbrFreedAed = Math.round(limitReduced * 0.05);
  // Banks count 5% of each card limit as a monthly debt. The freed amount can carry extra mortgage EMI,
  // valued at the stressed rate (default 6.5%) over 25 years, the same test used for eligibility.
  const extraMortgageCapacityAed = calculateMaxPrincipalFromEmi(monthlyDbrFreedAed, stressRatePct, tenureYears);
  return { oldTotal, newTotal, limitReduced, monthlyDbrFreedAed, extraMortgageCapacityAed };
}
