import { describe, expect, it } from 'vitest';
import { averageDailyBalance, calculateCbuaeEligibility, calculateMaxPrincipalFromEmi } from '@/lib/domain/cbuae-math';
import { answerBankPolicyQuery, computeCreditCardDbrImpact, evaluateAllBanksEligibility, UAE_BANK_POLICIES } from '@/lib/domain/bank-intelligence';

const base = {
  monthlyIncomeAed: 60_000,
  propertyValueAed: 3_000_000,
  existingEmisAed: 0,
  creditCardLimitsAed: 0,
  residency: 'expat_resident' as const,
  employment: 'salaried' as const,
  preference: 'all' as const,
  tenorYears: 25,
};

describe('mortgage desk logic', () => {
  it('average daily balance divides by the days in the month and needs every day', () => {
    const feb = averageDailyBalance(Array(28).fill(10_000), 2026, 2);
    expect(feb.ok && feb.average).toBe(10_000);
    expect(averageDailyBalance(Array(30).fill(1), 2026, 1).ok).toBe(false); // January has 31 days
    const usd = averageDailyBalance(Array(31).fill(100), 2026, 1, 'USD');
    expect(usd.ok && usd.averageAed).toBeCloseTo(367.25, 6);
  });

  it('card limit reduction values the freed DBR at the stress rate', () => {
    const r = computeCreditCardDbrImpact([{ bank: 'X', oldLimitAed: 100_000, newLimitAed: 0 }]);
    expect(r.monthlyDbrFreedAed).toBe(5_000);
    expect(r.extraMortgageCapacityAed).toBe(calculateMaxPrincipalFromEmi(5_000, 6.5, 25));
  });

  it('matcher applies the CBUAE 70% cap above AED 5M and limits the loan by DBR', () => {
    const big = evaluateAllBanksEligibility({ ...base, monthlyIncomeAed: 500_000, propertyValueAed: 8_000_000 });
    for (const m of big) if (m.bank.maxLtvExpatPct >= 70) expect(m.maxAllowedLtvPct).toBeLessThanOrEqual(70);
    const tight = evaluateAllBanksEligibility({ ...base, monthlyIncomeAed: 20_000 });
    for (const m of tight) expect(m.stressedDbrPct).toBeLessThanOrEqual(50.1);
  });

  it('DBR calculator prices EMI on the loan the client can actually get', () => {
    const r = calculateCbuaeEligibility({
      propertyPriceAed: 3_000_000, monthlyIncomeAed: 20_000, existingEmisAed: 0, creditCardLimitsAed: 0,
      residency: 'expat_resident', borrowerProfile: 'salaried', ageYears: 35, isFirstHome: true,
    });
    expect(r.requestedLoanAed).toBe(r.eligibleLoanAed);
    expect(r.stressedDbrPct).toBeLessThanOrEqual(50);
  });

  it('policy lookup links each bank to its own contacts and says when nothing matches', () => {
    const dib = UAE_BANK_POLICIES.find((b) => b.code === 'DIB')!;
    const a = answerBankPolicyQuery(dib.name);
    const hit = a.matchedBanks.find((h) => h.bank.startsWith(dib.name));
    expect(hit?.rmContact).toMatch(/@dib\.ae/i);
    expect(answerBankPolicyQuery('zzzz no such policy').matchedBanks).toHaveLength(0);
  });
});
