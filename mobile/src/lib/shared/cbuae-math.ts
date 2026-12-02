export interface CbuaeEligibilityInput {
  propertyPriceAed: number;
  monthlyIncomeAed: number;
  existingEmisAed: number;
  creditCardLimitsAed: number;
  residency: 'uae_national' | 'expat_resident' | 'non_resident';
  borrowerProfile: 'salaried' | 'self_employed_full' | 'self_employed_low_doc' | 'non_resident';
  ageYears: number;
  isFirstHome: boolean;
  isOffPlan?: boolean;
  interestRatePct?: number;
  stressRatePct?: number;
  requestedLoanAed?: number;
}

export interface CbuaeClosingBreakdown {
  dldTransferFee: number;
  trusteeFee: number;
  mortgageRegFee: number;
  bankValuationFee: number;
  bankArrangementFee: number;
  total: number;
}

export interface CbuaeCalculationStep {
  step: string;
  formula: string;
  value: string;
}

export interface CbuaeEligibilityResult {
  maxLtvPct: number;
  maxLoanByLtvAed: number;
  maxTenureYears: number;
  interestRatePct: number;
  stressRatePct: number;
  cardMonthlyLiabilityAed: number;
  existingMonthlyDebtAed: number;
  existingDbrPct: number;
  maxAllowedTotalDebtAed: number;
  availableMortgageEmiAed: number;
  maxLoanByDbrAed: number;
  eligibleLoanAed: number;
  requestedLoanAed: number;
  actualLtvPct: number;
  monthlyEmiAtRateAed: number;
  monthlyEmiAtStressAed: number;
  stressedDbrPct: number;
  targetLoanEmiAtRateAed: number;
  targetLoanEmiAtStressAed: number;
  targetStressedDbrPct: number;
  excessMonthlyDebtAed: number;
  requiredCardLimitReductionAed: number;
  requiredExtraMonthlyIncomeAed: number;
  loanShortfallVsLtvAed: number;
  maxAffordablePropertyPriceAed: number;
  verdictStatus: 'Eligible' | 'Partially Eligible (DBR Limited)' | 'Not Eligible';
  eligible: boolean;
  reasons: string[];
  advisorRemark: string;
  calculationSteps: CbuaeCalculationStep[];
  closingBreakdown: CbuaeClosingBreakdown;
  dldClosingCostsAed: number;
  downPaymentAed: number;
  totalCashToCloseAed: number;
  goldenVisaEligible: boolean;
}

function rawMonthlyEmi(principalAed: number, annualRatePct: number, tenureYears: number): number {
  if (principalAed <= 0 || tenureYears <= 0) return 0;
  const n = Math.round(tenureYears * 12);
  const r = annualRatePct / 100 / 12;
  if (r <= 0) return principalAed / n;
  return (principalAed * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
}

export function calculateMonthlyEmi(principalAed: number, annualRatePct: number, tenureYears: number): number {
  return Math.round(rawMonthlyEmi(principalAed, annualRatePct, tenureYears));
}

export function calculateMaxPrincipalFromEmi(maxEmiAed: number, annualRatePct: number, tenureYears: number): number {
  if (maxEmiAed <= 0 || tenureYears <= 0) return 0;
  const n = Math.round(tenureYears * 12);
  const r = annualRatePct / 100 / 12;
  if (r <= 0) return Math.floor(maxEmiAed * n);
  const pv = (maxEmiAed * (Math.pow(1 + r, n) - 1)) / (r * Math.pow(1 + r, n));
  // Use Math.floor so the resulting EMI at stress rate never rounds above the 50% CBUAE cap.
  return Math.floor(pv);
}

export function calculateDldClosingCosts(propertyPriceAed: number, loanAmountAed: number): CbuaeClosingBreakdown {
  const price = Math.max(0, propertyPriceAed);
  const loan = Math.max(0, loanAmountAed);
  const dldTransferFee = price > 0 ? Math.round(price * 0.04) + 580 : 0;
  const trusteeFee = price <= 0 ? 0 : price >= 500_000 ? 4_200 : 2_100; // incl. 5% VAT
  const mortgageRegFee = loan > 0 ? Math.round(loan * 0.0025) + 290 : 0;
  const bankValuationFee = loan > 0 ? 3_150 : 0; // typical incl. VAT
  const bankArrangementFee = loan > 0 ? Math.round(loan * 0.00525) : 0; // 0.5% + 5% VAT
  const total = dldTransferFee + trusteeFee + mortgageRegFee + bankValuationFee + bankArrangementFee;
  return {
    dldTransferFee,
    trusteeFee,
    mortgageRegFee,
    bankValuationFee,
    bankArrangementFee,
    total,
  };
}

const fmtNum = (n: number) => `AED ${Math.round(n).toLocaleString('en-US')}`;

export function calculateCbuaeEligibility(input: CbuaeEligibilityInput): CbuaeEligibilityResult {
  const propertyPrice = Math.max(0, Number(input.propertyPriceAed) || 0);
  const monthlyIncome = Math.max(0, Number(input.monthlyIncomeAed) || 0);
  const existingEmis = Math.max(0, Number(input.existingEmisAed) || 0);
  const ccLimits = Math.max(0, Number(input.creditCardLimitsAed) || 0);
  const ageYears = Math.max(18, Math.min(85, Number(input.ageYears) || 35));

  const reasons: string[] = [];
  let maxLtvPct = 80;

  if (input.isOffPlan) {
    maxLtvPct = 50;
  } else if (input.residency === 'non_resident' || input.borrowerProfile === 'non_resident') {
    maxLtvPct = 60;
  } else if (input.borrowerProfile === 'self_employed_low_doc') {
    maxLtvPct = input.isFirstHome ? 60 : 50;
  } else if (!input.isFirstHome) {
    maxLtvPct = input.residency === 'uae_national' ? 65 : 60;
  } else if (input.residency === 'uae_national') {
    maxLtvPct = propertyPrice <= 5_000_000 ? 85 : 75;
  } else {
    maxLtvPct = propertyPrice <= 5_000_000 ? 80 : 70;
  }

  const maxAge = input.borrowerProfile === 'salaried' && input.residency !== 'uae_national' ? 65 : 70;
  const rawTenureRemaining = maxAge - ageYears;
  const maxTenureYears = Math.max(1, Math.min(25, rawTenureRemaining));
  const rate = Math.max(0, Number(input.interestRatePct ?? 3.99));
  const stressRate = Math.max(rate, Number(input.stressRatePct ?? Number((rate + 2).toFixed(2))));

  const maxLoanByLtvAed = Math.round((propertyPrice * maxLtvPct) / 100);
  const cardMonthlyLiabilityAed = Math.round(ccLimits * 0.05);
  const existingMonthlyDebtAed = Math.round(existingEmis + cardMonthlyLiabilityAed);
  const existingDbrPct =
    monthlyIncome > 0 ? Number(((existingMonthlyDebtAed / monthlyIncome) * 100).toFixed(2)) : existingMonthlyDebtAed > 0 ? 100 : 0;

  const maxAllowedTotalDebtAed = Math.floor(monthlyIncome * 0.5);
  const rawEmiRoom = monthlyIncome * 0.5 - existingMonthlyDebtAed;
  const availableMortgageEmiAed = Math.max(0, Math.floor(rawEmiRoom));
  const maxLoanByDbrAed = calculateMaxPrincipalFromEmi(availableMortgageEmiAed, stressRate, maxTenureYears);

  const eligibleLoanAed = Math.max(0, Math.min(maxLoanByLtvAed, maxLoanByDbrAed));
  const requestedLoanAed = input.requestedLoanAed != null ? Math.max(0, input.requestedLoanAed) : eligibleLoanAed;
  const actualLtvPct = propertyPrice > 0 ? Number(((requestedLoanAed / propertyPrice) * 100).toFixed(2)) : 0;

  const monthlyEmiAtRateAed = calculateMonthlyEmi(requestedLoanAed, rate, maxTenureYears);
  const exactStressEmi = rawMonthlyEmi(requestedLoanAed, stressRate, maxTenureYears);
  const monthlyEmiAtStressAed = Math.round(exactStressEmi);

  // Use exact unrounded stress EMI for CBUAE 50% DBR precision (prevents 50.01% rounding false-fail).
  const rawStressedDbrPct =
    monthlyIncome > 0
      ? ((exactStressEmi + existingMonthlyDebtAed) / monthlyIncome) * 100
      : requestedLoanAed > 0 || existingMonthlyDebtAed > 0
        ? 100
        : 0;
  const stressedDbrPct = Number(rawStressedDbrPct.toFixed(2));

  // Full-LTV target figures (always computed so broken/limited eligibility still shows exact numbers!)
  const targetLoanEmiAtRateAed = calculateMonthlyEmi(maxLoanByLtvAed, rate, maxTenureYears);
  const exactTargetStressEmi = rawMonthlyEmi(maxLoanByLtvAed, stressRate, maxTenureYears);
  const targetLoanEmiAtStressAed = Math.round(exactTargetStressEmi);
  const targetStressedDbrPct =
    monthlyIncome > 0
      ? Number((((exactTargetStressEmi + existingMonthlyDebtAed) / monthlyIncome) * 100).toFixed(2))
      : maxLoanByLtvAed > 0
        ? 100
        : 0;

  // Remediation / gap calculations
  const monthlyShortfallForTarget = Math.max(0, Math.ceil(exactTargetStressEmi + existingMonthlyDebtAed - monthlyIncome * 0.5));
  const excessMonthlyDebtAed =
    rawEmiRoom < 0
      ? Math.ceil(Math.abs(rawEmiRoom))
      : monthlyShortfallForTarget;
  const requiredCardLimitReductionAed = excessMonthlyDebtAed > 0 ? Math.ceil(excessMonthlyDebtAed / 0.05) : 0;
  const requiredExtraMonthlyIncomeAed = excessMonthlyDebtAed > 0 ? Math.ceil(excessMonthlyDebtAed * 2) : 0;
  const loanShortfallVsLtvAed = Math.max(0, maxLoanByLtvAed - eligibleLoanAed);
  const maxAffordablePropertyPriceAed = maxLtvPct > 0 ? Math.floor(maxLoanByDbrAed / (maxLtvPct / 100)) : 0;

  if (propertyPrice <= 0) {
    reasons.push('Enter a valid target property price greater than AED 0.');
  }
  if (monthlyIncome <= 0) {
    reasons.push('Monthly income is AED 0 — income is required to qualify under CBUAE 50% DBR rules.');
  }
  if (rawTenureRemaining < 1) {
    reasons.push(`Borrower age (${ageYears}) reaches/exceeds bank maturity limit (${maxAge} years).`);
  }
  if (rawEmiRoom <= 0 && monthlyIncome > 0) {
    reasons.push(
      `Existing monthly obligations (${fmtNum(existingMonthlyDebtAed)} = ${existingDbrPct}% DBR) already consume or exceed the 50% CBUAE limit (${fmtNum(maxAllowedTotalDebtAed)}/mo) by ${fmtNum(Math.ceil(Math.abs(rawEmiRoom)))}/mo.`,
    );
  }
  if (stressedDbrPct > 50.0001) {
    reasons.push(`Stressed DBR ${stressedDbrPct}% exceeds CBUAE 50% cap (tested at ${stressRate.toFixed(2)}%).`);
  }
  if (actualLtvPct > maxLtvPct) {
    reasons.push(`Requested LTV ${actualLtvPct}% exceeds CBUAE ${maxLtvPct}% cap.`);
  }
  if (input.borrowerProfile === 'salaried' && monthlyIncome > 0 && monthlyIncome < 10_000) {
    reasons.push('Resident salaried minimum salary threshold is AED 10,000/month across UAE banks.');
  }

  const eligible = reasons.length === 0 && eligibleLoanAed > 0;
  const isPartiallyLimited = eligible && maxLoanByDbrAed < maxLoanByLtvAed;
  const verdictStatus: CbuaeEligibilityResult['verdictStatus'] = !eligible
    ? 'Not Eligible'
    : isPartiallyLimited
      ? 'Partially Eligible (DBR Limited)'
      : 'Eligible';

  let advisorRemark = '';
  if (!eligible) {
    if (monthlyIncome <= 0 || propertyPrice <= 0) {
      advisorRemark = 'Incomplete inputs: enter both monthly income and target property price to generate a binding CBUAE assessment.';
    } else if (rawEmiRoom <= 0) {
      advisorRemark = `Eligibility broken: existing liabilities (${fmtNum(existingMonthlyDebtAed)}/mo, ${existingDbrPct}% DBR) exceed the 50% cap (${fmtNum(maxAllowedTotalDebtAed)}/mo). Clear ${fmtNum(Math.ceil(Math.abs(rawEmiRoom)))}/mo in loan EMIs or cancel/reduce credit card limits by ${fmtNum(Math.ceil(Math.abs(rawEmiRoom) / 0.05))} just to reach 50% DBR, or reduce card limits by ${fmtNum(requiredCardLimitReductionAed)} / add a co-borrower earning ${fmtNum(requiredExtraMonthlyIncomeAed)}/mo to qualify for full ${maxLtvPct}% LTV (${fmtNum(maxLoanByLtvAed)}).`;
    } else {
      advisorRemark = `${reasons.join(' ')} Reduce monthly liabilities by ${fmtNum(excessMonthlyDebtAed)}/mo (or reduce credit card limits by ${fmtNum(requiredCardLimitReductionAed)}) to restore CBUAE compliance.`;
    }
  } else if (isPartiallyLimited) {
    advisorRemark = `Approved up to ${fmtNum(eligibleLoanAed)} (${actualLtvPct}% LTV) due to 50% DBR ceiling — ${fmtNum(loanShortfallVsLtvAed)} below full ${maxLtvPct}% LTV (${fmtNum(maxLoanByLtvAed)}). To bridge the gap: pay ${fmtNum(loanShortfallVsLtvAed)} extra down payment, OR reduce credit card limits by ${fmtNum(requiredCardLimitReductionAed)} (frees ${fmtNum(monthlyShortfallForTarget)}/mo DBR), OR add ${fmtNum(requiredExtraMonthlyIncomeAed)}/mo co-borrower income. Full ${maxLtvPct}% LTV is achievable on properties up to ${fmtNum(maxAffordablePropertyPriceAed)}.`;
  } else {
    advisorRemark = `Strong CBUAE Pass: qualifies for full ${maxLtvPct}% LTV (${fmtNum(eligibleLoanAed)}) at ${stressedDbrPct}% stressed DBR (well within 50% ceiling) over ${maxTenureYears} years. Ready for bank pre-approval submission.`;
  }

  const downPaymentAed = Math.max(0, propertyPrice - requestedLoanAed);
  const closingBreakdown = calculateDldClosingCosts(propertyPrice, requestedLoanAed);

  const calculationSteps: CbuaeCalculationStep[] = [
    {
      step: '1. Monthly Income & 50% CBUAE Debt Ceiling',
      formula: `${fmtNum(monthlyIncome)} × 50%`,
      value: `${fmtNum(maxAllowedTotalDebtAed)} / mo`,
    },
    {
      step: '2. Existing Monthly Obligations (EMIs + 5% Card Limits)',
      formula: `${fmtNum(existingEmis)} EMIs + (${fmtNum(ccLimits)} × 5% = ${fmtNum(cardMonthlyLiabilityAed)})`,
      value: `${fmtNum(existingMonthlyDebtAed)} / mo (${existingDbrPct}% existing DBR)`,
    },
    {
      step: '3. Available Monthly Room for New Mortgage (at Stress Rate)',
      formula: `${fmtNum(maxAllowedTotalDebtAed)} − ${fmtNum(existingMonthlyDebtAed)}`,
      value:
        rawEmiRoom < 0
          ? `AED 0 (Deficit of ${fmtNum(Math.ceil(Math.abs(rawEmiRoom)))} / mo over 50% cap)`
          : `${fmtNum(availableMortgageEmiAed)} / mo`,
    },
    {
      step: '4. Maximum Tenure & CBUAE Stress Rate',
      formula: `Min(25 yrs, Max Age ${maxAge} − Age ${ageYears}) · Offer ${rate.toFixed(2)}% + 2% stress`,
      value: `${maxTenureYears} years @ ${stressRate.toFixed(2)}% stress rate`,
    },
    {
      step: '5. Borrowing Power by DBR vs CBUAE LTV Cap',
      formula: `DBR Max ${fmtNum(maxLoanByDbrAed)} vs LTV ${maxLtvPct}% (${fmtNum(maxLoanByLtvAed)})`,
      value: `${fmtNum(eligibleLoanAed)} recommended (${actualLtvPct}% LTV)`,
    },
    {
      step: '6. Target Full-LTV Stress Test',
      formula: `EMI on ${fmtNum(maxLoanByLtvAed)} @ ${stressRate.toFixed(2)}% = ${fmtNum(targetLoanEmiAtStressAed)}/mo + ${fmtNum(existingMonthlyDebtAed)}/mo`,
      value: `${targetStressedDbrPct}% DBR (${targetStressedDbrPct <= 50 ? 'PASS' : `OVER by ${(targetStressedDbrPct - 50).toFixed(2)}%`})`,
    },
  ];

  return {
    maxLtvPct,
    maxLoanByLtvAed,
    maxTenureYears,
    interestRatePct: rate,
    stressRatePct: stressRate,
    cardMonthlyLiabilityAed,
    existingMonthlyDebtAed,
    existingDbrPct,
    maxAllowedTotalDebtAed,
    availableMortgageEmiAed,
    maxLoanByDbrAed,
    eligibleLoanAed,
    requestedLoanAed,
    actualLtvPct,
    monthlyEmiAtRateAed,
    monthlyEmiAtStressAed,
    stressedDbrPct,
    targetLoanEmiAtRateAed,
    targetLoanEmiAtStressAed,
    targetStressedDbrPct,
    excessMonthlyDebtAed,
    requiredCardLimitReductionAed,
    requiredExtraMonthlyIncomeAed,
    loanShortfallVsLtvAed,
    maxAffordablePropertyPriceAed,
    verdictStatus,
    eligible,
    reasons,
    advisorRemark,
    calculationSteps,
    closingBreakdown,
    dldClosingCostsAed: closingBreakdown.total,
    downPaymentAed,
    totalCashToCloseAed: downPaymentAed + closingBreakdown.total,
    goldenVisaEligible: propertyPrice >= 2_000_000,
  };
}

export function calculateBuyoutSavings(params: {
  outstandingBalanceAed: number;
  currentRatePct: number;
  newRatePct: number;
  remainingYears: number;
}) {
  const balance = Math.max(0, params.outstandingBalanceAed);
  const currentEmi = calculateMonthlyEmi(balance, params.currentRatePct, params.remainingYears);
  const newEmi = calculateMonthlyEmi(balance, params.newRatePct, params.remainingYears);
  const monthlySavingsAed = Math.max(0, currentEmi - newEmi);
  // CBUAE early settlement cap: 1% of remaining balance or AED 10,000, whichever is lower (+ 5% VAT)
  const earlySettlementBase = Math.min(balance * 0.01, 10_000);
  const earlySettlementInclVat = Math.round(earlySettlementBase * 1.05);
  const trusteeFee = balance >= 500_000 ? 4_200 : 2_100;
  const switchingCostsAed = earlySettlementInclVat + 3_150 + trusteeFee + Math.round(balance * 0.0025 + 290);
  const breakEvenMonths = monthlySavingsAed > 0 ? Math.ceil(switchingCostsAed / monthlySavingsAed) : 0;
  const fiveYearNetSavingsAed = monthlySavingsAed * Math.min(60, params.remainingYears * 12) - switchingCostsAed;
  return {
    currentEmi,
    newEmi,
    monthlySavingsAed,
    earlySettlementInclVat,
    switchingCostsAed,
    breakEvenMonths,
    fiveYearNetSavingsAed,
  };
}

export interface MonthlyStatementRow {
  month: string;
  creditsAed: number;
  minBalanceAed: number;
  avgBalanceAed: number;
  transactionCount?: number;
}

/** Matches Betterway CTO Calculation_.xlsx & Average Balance_.xlsx rules for Low-Doc & Non-Resident checks. */
export function calculateCtoAndAvgBalance(rows: MonthlyStatementRow[]) {
  if (!rows.length) {
    return {
      monthsCount: 0,
      totalCreditsAed: 0,
      avgMonthlyCreditsAed: 0,
      lowestEndBalanceAed: 0,
      overallAvgBalanceAed: 0,
      qualifiesLowDocSelfEmployed: false,
      qualifiesNonResident: false,
      indicativeMaxLoanAed: 0,
      notes: ['Add 6 months of personal bank statement figures.'],
    };
  }
  const totalCreditsAed = rows.reduce((s, r) => s + Number(r.creditsAed || 0), 0);
  const avgMonthlyCreditsAed = Math.round(totalCreditsAed / rows.length);
  const lowestEndBalanceAed = Math.min(...rows.map((r) => Number(r.minBalanceAed || 0)));
  const overallAvgBalanceAed = Math.round(rows.reduce((s, r) => s + Number(r.avgBalanceAed || 0), 0) / rows.length);

  // Betterway 15-Year Playbook:
  // Self-Employed Low-Doc: >=40k/mo credits & >=15k maintained balance -> up to AED 2.0M (50-60% LTV)
  // Non-Resident: >=40k/mo credits, >=15k month-end balance, >=25k avg balance -> up to AED 2.2M
  const qualifiesLowDocSelfEmployed = rows.length >= 6 && avgMonthlyCreditsAed >= 40_000 && lowestEndBalanceAed >= 15_000;
  const qualifiesNonResident = qualifiesLowDocSelfEmployed && overallAvgBalanceAed >= 25_000;

  const notes: string[] = [];
  if (rows.length < 6) notes.push('Banks require minimum 6 continuous months of statements.');
  if (avgMonthlyCreditsAed < 40_000) notes.push(`Average monthly credits AED ${avgMonthlyCreditsAed.toLocaleString()} is below AED 40,000 Low-Doc/Non-Resident threshold.`);
  if (lowestEndBalanceAed < 15_000) notes.push(`Lowest month-end balance AED ${lowestEndBalanceAed.toLocaleString()} fell below AED 15,000 minimum maintenance rule.`);
  if (overallAvgBalanceAed < 25_000) notes.push(`Overall average balance AED ${overallAvgBalanceAed.toLocaleString()} is below AED 25,000 Non-Resident threshold.`);
  if (notes.length === 0) notes.push('Meets Betterway Low-Doc Self-Employed (up to AED 2.0M) and Non-Resident (up to AED 2.2M) bank statement thresholds.');

  return {
    monthsCount: rows.length,
    totalCreditsAed,
    avgMonthlyCreditsAed,
    lowestEndBalanceAed,
    overallAvgBalanceAed,
    qualifiesLowDocSelfEmployed,
    qualifiesNonResident,
    indicativeMaxLoanAed: qualifiesNonResident ? 2_200_000 : qualifiesLowDocSelfEmployed ? 2_000_000 : 0,
    notes,
  };
}

/** USD to AED at the CBUAE fixed peg. */
export const USD_AED_PEG = 3.6725;

/**
 * Average daily balance for one calendar month, as in the Average Balance workbook:
 * sum of each day's closing balance divided by the number of days in that month.
 * Every day must be present (days without transactions repeat the previous closing balance),
 * otherwise the average would be overstated or understated.
 */
export function averageDailyBalance(balances: number[], year: number, month: number, currency: 'AED' | 'USD' = 'AED') {
  const days = new Date(year, month, 0).getDate(); // month is 1-12
  const clean = balances.filter((n) => Number.isFinite(n));
  if (clean.length !== balances.length) return { ok: false as const, days, error: 'Some balances are not numbers.' };
  if (clean.length !== days) return { ok: false as const, days, error: `Enter ${days} daily balances (got ${clean.length}).` };
  const avg = clean.reduce((s, n) => s + n, 0) / days;
  return { ok: true as const, days, average: avg, averageAed: currency === 'USD' ? avg * USD_AED_PEG : avg };
}
