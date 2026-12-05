import { describe, expect, it } from 'vitest';
import { averageDailyBalance, calculateCbuaeEligibility, calculateMaxPrincipalFromEmi } from '@/lib/domain/cbuae-math';
import { computeCreditCardDbrImpact } from '@/lib/domain/credit-desk';
import { cbuaeMaxLtvPct, evaluateBanks } from '@/lib/domain/eligibility';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { calcUpfrontCashToClose } from '@/lib/domain/uae-calculators';

const base = {
  monthlyIncomeAed: 60_000,
  propertyValueAed: 3_000_000,
  existingEmisAed: 0,
  creditCardLimitsAed: 0,
  residency: 'expat_resident' as const,
  employment: 'salaried' as const,
  firstProperty: true,
  preference: 'all' as const,
  tenureYears: 25,
};

describe('mortgage desk logic (figures checked 30 Nov 2026)', () => {
  it('uses the CBUAE LTV table', () => {
    expect(cbuaeMaxLtvPct({ residency: 'expat_resident', propertyValueAed: 5_000_000, firstProperty: true })).toBe(80);
    expect(cbuaeMaxLtvPct({ residency: 'expat_resident', propertyValueAed: 5_000_001, firstProperty: true })).toBe(70);
    expect(cbuaeMaxLtvPct({ residency: 'uae_national', propertyValueAed: 4_000_000, firstProperty: true })).toBe(85);
    expect(cbuaeMaxLtvPct({ residency: 'uae_national', propertyValueAed: 6_000_000, firstProperty: true })).toBe(75);
    expect(cbuaeMaxLtvPct({ residency: 'uae_national', propertyValueAed: 1_000_000, firstProperty: false })).toBe(65);
    expect(cbuaeMaxLtvPct({ residency: 'expat_resident', propertyValueAed: 1_000_000, firstProperty: false })).toBe(60);
    expect(cbuaeMaxLtvPct({ residency: 'expat_resident', propertyValueAed: 1_000_000, firstProperty: true, offPlan: true })).toBe(50);
  });

  it('EIBOR snapshot is the latest official CBUAE fixing (04 Dec 2026)', () => {
    expect(EIBOR_SNAPSHOT.asOfDate).toBe('2026-12-04');
    expect(EIBOR_SNAPSHOT.latest.threeMonth).toBe(4.49215);
    expect(EIBOR_SNAPSHOT.baseRatePct).toBe(3.9);
  });

  it('eligibility caps the loan at 50% DBR and never exceeds the LTV cap', () => {
    for (const m of evaluateBanks({ ...base, monthlyIncomeAed: 20_000 })) {
      if (m.maxLoanAed > 0) expect(m.stressedDbrPct).toBeLessThanOrEqual(50.05);
      expect(m.maxLoanAed).toBeLessThanOrEqual(3_000_000 * 0.8);
    }
    const big = evaluateBanks({ ...base, monthlyIncomeAed: 1_000_000, propertyValueAed: 8_000_000 });
    for (const m of big) if (m.maxLoanAed) expect(m.maxLoanAed).toBeLessThanOrEqual(8_000_000 * 0.7);
    const nr = evaluateBanks({ ...base, residency: 'non_resident' });
    expect(nr.find((m) => m.bank.code === 'FAB')!.verdict).toBe('Not offered');
  });

  it('average daily balance divides by the days in the month and needs every day', () => {
    const feb = averageDailyBalance(Array(28).fill(10_000), 2026, 2);
    expect(feb.ok && feb.average).toBe(10_000);
    expect(averageDailyBalance(Array(30).fill(1), 2026, 1).ok).toBe(false);
    const usd = averageDailyBalance(Array(31).fill(100), 2026, 1, 'USD');
    expect(usd.ok && usd.averageAed).toBeCloseTo(367.25, 6);
  });

  it('card limit reduction values the freed DBR at the stress rate', () => {
    const r = computeCreditCardDbrImpact([{ bank: 'X', oldLimitAed: 100_000, newLimitAed: 0 }], 5.89);
    expect(r.monthlyDbrFreedAed).toBe(5_000);
    expect(r.extraMortgageCapacityAed).toBe(calculateMaxPrincipalFromEmi(5_000, 5.89, 25));
  });

  it('DBR calculator prices EMI on the loan the client can actually get', () => {
    const r = calculateCbuaeEligibility({
      propertyPriceAed: 3_000_000, monthlyIncomeAed: 20_000, existingEmisAed: 0, creditCardLimitsAed: 0,
      residency: 'expat_resident', borrowerProfile: 'salaried', ageYears: 35, isFirstHome: true,
    });
    expect(r.requestedLoanAed).toBe(r.eligibleLoanAed);
    expect(r.stressedDbrPct).toBeLessThanOrEqual(50);
  });

  it('emirate fees: no Dubai trustee outside Dubai, RAK and Abu Dhabi mortgage registration 0.1%', () => {
    const args = { propertyPriceAed: 2_000_000, ltvPct: 80, processingFeePct: 0, valuationFeeAed: 0, agencyFeePct: 0, feeFinancePct: 0 };
    const rak = calcUpfrontCashToClose({ ...args, emirate: 'Ras Al Khaimah' });
    expect(rak.trusteeFeeAed).toBe(0);
    expect(rak.mortgageRegFeeAed).toBe(1_600);
    const dxb = calcUpfrontCashToClose({ ...args, emirate: 'Dubai (DLD)' });
    expect(dxb.trusteeFeeAed).toBe(4_200);
    expect(dxb.landDeptTransferFeeAed).toBe(80_580);
  });
});
