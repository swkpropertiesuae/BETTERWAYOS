import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { PROPOSAL_BANKS, PROPOSAL_RATES_SOURCE } from '@/lib/domain/proposal-rates';
import { DEFAULT_FEES, type BankOptionInput, type ProposalInput } from '@/lib/domain/proposal-sheet';
import { BUILTIN_KYC_TEMPLATES } from '@/lib/domain/kyc-templates';
import { buildBrandedDocumentHtml } from '@/lib/workspace/exporters';
import { buildProposalWorkbook } from '@/lib/backup/proposal-workbook';
import { calculateCbuaeEligibility, calculateMaxPrincipalFromEmi } from '@/lib/domain/cbuae-math';
import { buildEligibilitySummary, evaluateBanks } from '@/lib/domain/eligibility';
import {
  calcAdvisorTools,
  calcAmortizationSummary,
  calcBuyoutAndEquityRelease,
  calcBuyToLetYieldAndDscr,
  calcEiborRateShock,
  calcPrepaymentSavings,
  calcRentVsBuyDubai,
  calcUpfrontCashToClose,
} from '@/lib/domain/uae-calculators';

describe('Updated UAE Bank Rates & Official KYC Forms', () => {
  it('keeps 12 proposal banks and populates SIB, ARAB, EIB, AJMAN, ADIB, ENBD, DIB from Updated_Bank_Rates sheet', () => {
    expect(PROPOSAL_BANKS).toHaveLength(12);
    expect(PROPOSAL_RATES_SOURCE).toContain('Updated Bank Rates');

    const byCode = Object.fromEntries(PROPOSAL_BANKS.map((b) => [b.code, b]));

    // Previously null-rate banks must all now have live fixed rates
    expect(byCode.SIB.profiles.NSTL?.fixedRatePct).toBe(4.25);
    expect(byCode.SIB.profiles.SE_FULL?.fixedRatePct).toBe(4.49);
    expect(byCode.SIB.valuationFeeAed).toBe(2625);
    expect(byCode.SIB.lifeInsurancePaPct).toBe(0.21);
    expect(byCode.SIB.propertyInsurancePaPct).toBe(0.0175);

    expect(byCode.ARAB.profiles.STL?.fixedRatePct).toBe(3.98);
    expect(byCode.ARAB.profiles.NSTL?.fixedRatePct).toBe(4.15);
    expect(byCode.ARAB.profiles.SE_FULL?.fixedRatePct).toBe(4.89);

    expect(byCode.EIB.profiles.STL?.fixedRatePct).toBe(3.99);
    expect(byCode.EIB.profiles.NSTL?.fixedRatePct).toBe(4.19);
    expect(byCode.EIB.profiles.NR?.fixedRatePct).toBe(4.19);

    expect(byCode.AJMAN.profiles.STL?.fixedRatePct).toBe(3.99);
    expect(byCode.AJMAN.profiles.NSTL?.fixedRatePct).toBe(4.15);

    // Updated existing banks
    expect(byCode.ADIB.valuationFeeAed).toBe(2625);
    expect(byCode.ADIB.profiles.SE_FULL?.fixedRatePct).toBe(4.69);
    expect(byCode.ENBD.propertyInsurancePaPct).toBe(0.06);
    expect(byCode.DIB.propertyInsurancePaPct).toBe(0.03325);

    // Zero offered profiles left with missing fixedRatePct
    for (const bank of PROPOSAL_BANKS) {
      for (const terms of Object.values(bank.profiles)) {
        if (terms) {
          expect(terms.fixedRatePct).not.toBeNull();
          expect(terms.fixedMonths).not.toBeNull();
        }
      }
    }
  });

  it('includes Salaried & Self-Employed Borrower KYC templates derived from attached DOCX forms', () => {
    const sal = BUILTIN_KYC_TEMPLATES.find((t) => t.code === 'BW-KYC-SALARIED');
    const se = BUILTIN_KYC_TEMPLATES.find((t) => t.code === 'BW-KYC-SELF-EMPLOYED');
    expect(sal).toBeDefined();
    expect(se).toBeDefined();
    expect(sal!.body_template).toContain('HR Email ID for employee verification');
    expect(sal!.body_template).toContain('Date of Joining in current organization');
    expect(se!.body_template).toContain('Number of employees in Company (Only for Self-Employed)');
    expect(sal!.body_template).toContain('Details of Credit Cards with bank names and Limits');
  });
});

describe('Universal Corporate Standard Letterhead (Header, Footer & Watermark)', () => {
  it('embeds inline base64 logos, corporate watermark, header, footer & print-color-adjust in HTML/Word/PDF', () => {
    const html = buildBrandedDocumentHtml({
      filename: 'Corporate_Test',
      title: 'UAE Eligibility Report',
      badge: 'ASSESSMENT',
      metaPairs: [{ label: 'Client', value: 'Amina Al Hashemi' }],
      sections: [{ heading: 'Summary', rows: [{ label: 'Loan', value: 'AED 2,400,000' }] }],
      sealedBy: 'Managing Partner',
    });

    expect(html).toContain('data:image/svg+xml;base64,');
    expect(html).toContain('/brand/betterway-logo-horizontal-light-transparent.svg');
    expect(html).toContain('/brand/betterway-icon.svg');
    expect(html).toContain('class="bw-watermark"');
    expect(html).toContain('BETTERWAY MORTGAGES LLC');
    expect(html).toContain('print-color-adjust: exact');
    expect(html).toContain('AED 0 Client Broker Fee');
    expect(html).toContain('Al Nasr Plaza, Oud Metha');
  });

  it('embeds corporate letterhead, logo image, watermark headerFooter & optional long-term toggle in Excel workbooks', async () => {
    const opt: BankOptionInput = {
      bankCode: 'ENBD',
      loanProfile: 'STL',
      financePct: 80,
      tenureMonths: 300,
      fixedRatePct: 3.89,
      fixedMonths: 24,
      followOnRatePct: 6.26,
      lifeInsurancePaPct: 0.2052,
      propertyInsurancePaPct: 0.06,
      processingFeePct: 0.25,
      processingFeeMinAed: 0,
      valuationFeeAed: 3150,
    };
    const input: ProposalInput = {
      propertyValueAed: 3_000_000,
      residency: 'UAE Resident (Expat)',
      employment: 'Salaried',
      transactionType: 'Resale',
      firstProperty: true,
      fees: DEFAULT_FEES,
      partPaymentAed: 0,
      partPaymentMonth: 12,
      otherLoanEmiAed: 0,
      options: [opt],
    };

    const bufHidden = await buildProposalWorkbook(
      { clientName: 'Test Client', advisorName: 'Advisor', emirate: 'Dubai', mortgageType: 'Conventional', includeLongTermSummary: false },
      input,
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bufHidden as any);

    // Embedded corporate logo image
    expect((wb.model.media ?? []).length).toBeGreaterThanOrEqual(1);

    // Every worksheet has corporate print header/watermark & footer
    for (const ws of wb.worksheets) {
      expect(ws.headerFooter.oddHeader).toContain('BETTERWAY MORTGAGES LLC');
      expect(ws.headerFooter.oddFooter).toContain('Betterway Mortgages LLC');
    }

    // Schedule rowCount contract preserved (301 rows)
    expect(wb.getWorksheet('Option 1 - ENBD')!.rowCount).toBe(301);

    // When includeLongTermSummary is false, Total interest & After fixed period are omitted from Proposal sheet
    const proposalText = wb
      .getWorksheet('Proposal')!
      .getSheetValues()
      .flat()
      .map((v) => String(v ?? ''))
      .join(' ');
    expect(proposalText).toContain('BETTERWAY MORTGAGES LLC');
    expect(proposalText).not.toContain('Total interest over tenure');
    expect(proposalText).not.toContain('After fixed period');
  });

  it('places Total Interest & After Fixed Period behind optional toggle at bottom of Fees and extras in ProposalStudioTab', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/components/workspace/ProposalStudioTab.tsx'), 'utf8');
    expect(src).toContain('const [showLongTermSummary, setShowLongTermSummary] = useState(false);');
    const monthlyIdx = src.indexOf('<SectionRow title="Monthly payment" />');
    const upfrontIdx = src.indexOf('<SectionRow title="Upfront cost" />');
    const feesIdx = src.indexOf('{/* Fees and extras */}');
    const totalInterestIdx = src.indexOf('label="Total interest over tenure"');
    const afterFixedIdx = src.indexOf('label="After fixed period"');

    // Must NOT be between Monthly payment and Upfront cost
    expect(totalInterestIdx).toBeGreaterThan(feesIdx);
    expect(afterFixedIdx).toBeGreaterThan(feesIdx);
    expect(src.slice(monthlyIdx, upfrontIdx)).not.toContain('Total interest over tenure');
    expect(src.slice(monthlyIdx, upfrontIdx)).not.toContain('After fixed period');
  });
});

describe('Eligibility Calculator (Broken DBR Diagnostics, Calculations, Remarks & Final Handover)', () => {
  it('never falsely fails max-DBR loans due to rounding dust (e.g. 50.01%)', () => {
    for (const income of [15_000, 20_000, 27_333, 33_333, 42_500, 60_000]) {
      const r = calculateCbuaeEligibility({
        propertyPriceAed: 5_000_000,
        monthlyIncomeAed: income,
        existingEmisAed: 1_250,
        creditCardLimitsAed: 35_000,
        residency: 'expat_resident',
        borrowerProfile: 'salaried',
        ageYears: 34,
        isFirstHome: true,
        interestRatePct: 3.99,
      });
      expect(r.eligible).toBe(true);
      expect(r.stressedDbrPct).toBeLessThanOrEqual(50);
      expect(r.eligibleLoanAed).toBeGreaterThan(0);
    }
  });

  it('preserves full calculations, accurate DBR %, remediation plan & handover cash when eligibility breaks', () => {
    // Existing EMIs (12,000) + 5% of 100,000 cards (5,000) = 17,000/mo on 25,000 salary = 68% existing DBR (broken!)
    const cbuae = calculateCbuaeEligibility({
      propertyPriceAed: 2_500_000,
      monthlyIncomeAed: 25_000,
      existingEmisAed: 12_000,
      creditCardLimitsAed: 100_000,
      residency: 'expat_resident',
      borrowerProfile: 'salaried',
      ageYears: 36,
      isFirstHome: true,
      interestRatePct: 3.99,
    });

    expect(cbuae.eligible).toBe(false);
    expect(cbuae.verdictStatus).toBe('Not Eligible');
    expect(cbuae.existingDbrPct).toBe(68);
    expect(cbuae.stressedDbrPct).toBe(68); // NOT 0%!
    expect(cbuae.availableMortgageEmiAed).toBe(0);
    expect(cbuae.excessMonthlyDebtAed).toBeGreaterThan(0);
    expect(cbuae.requiredCardLimitReductionAed).toBeGreaterThan(0);
    expect(cbuae.calculationSteps.length).toBeGreaterThanOrEqual(6);
    expect(cbuae.advisorRemark).toMatch(/Eligibility broken/i);
    expect(cbuae.totalCashToCloseAed).toBeGreaterThan(2_500_000);

    // Same broken scenario in Bank Eligibility matcher
    const evalIn = {
      monthlyIncomeAed: 25_000,
      propertyValueAed: 2_500_000,
      existingEmisAed: 12_000,
      creditCardLimitsAed: 100_000,
      residency: 'expat_resident' as const,
      employment: 'salaried' as const,
      firstProperty: true,
      preference: 'all' as const,
      tenureYears: 25,
    };
    const rows = evaluateBanks(evalIn);
    expect(rows.every((r) => r.verdict === 'Not eligible')).toBe(true);
    expect(rows[0].stressedDbrPct).toBe(68);
    expect(rows[0].targetStressedDbrPct).toBeGreaterThan(68);

    const summary = buildEligibilitySummary(evalIn, rows);
    expect(summary.overallStatus).toBe('Not Eligible');
    expect(summary.existingDbrPct).toBe(68);
    expect(summary.emiDeficitAed).toBe(4_500); // 17,000 - 12,500
    expect(summary.calculationSteps).toHaveLength(6);
    expect(summary.remediationSteps.length).toBeGreaterThanOrEqual(2);
    expect(summary.handover.totalCashAtHandoverAed).toBeGreaterThan(2_500_000);
  });

  it('gives accurate reason instead of false debt message when property price or income is 0', () => {
    const rowsZeroPrice = evaluateBanks({
      monthlyIncomeAed: 40_000,
      propertyValueAed: 0,
      existingEmisAed: 0,
      creditCardLimitsAed: 0,
      residency: 'expat_resident',
      employment: 'salaried',
      firstProperty: true,
      preference: 'all',
      tenureYears: 25,
    });
    expect(rowsZeroPrice[0].note).toContain('property value');
    expect(rowsZeroPrice[0].note).not.toContain('Existing debts');
  });
});

describe('All 12 UAE Mortgage Calculators — Edge Cases & Accuracy', () => {
  it('Rent vs Buy reports breakEvenYear=0 and "> N Years" when buying never breaks even', () => {
    const r = calcRentVsBuyDubai({
      annualRentAed: 60_000,
      annualRentGrowthPct: 0,
      propertyPriceAed: 4_000_000,
      ltvPct: 80,
      interestRatePct: 6.5,
      tenureYears: 25,
      annualServiceChargeAed: 40_000,
      annualAppreciationPct: 0,
      horizonYears: 5,
    });
    expect(r.breakEvenYear).toBe(0);
    expect(r.breakEvenLabel).toBe('> 5 Years');
  });

  it('Buyout uses DLD trustee fee scale (2,100 < 500k, 4,200 >= 500k) and handles no-saving gracefully', () => {
    const small = calcBuyoutAndEquityRelease({
      currentBalanceAed: 400_000,
      currentRatePct: 6.0,
      remainingYears: 15,
      newRatePct: 4.0,
      newTenureYears: 15,
      equityReleaseAed: 0,
      valuationFeeAed: 2625,
      newProcessingFeePct: 0,
    });
    expect(small.trusteeFeeAed).toBe(2100);
    expect(small.monthlyPureSavingAed).toBeGreaterThan(0);

    const noSave = calcBuyoutAndEquityRelease({
      currentBalanceAed: 1_500_000,
      currentRatePct: 3.9,
      remainingYears: 20,
      newRatePct: 4.5,
      newTenureYears: 20,
      equityReleaseAed: 0,
      valuationFeeAed: 2625,
      newProcessingFeePct: 0,
    });
    expect(noSave.trusteeFeeAed).toBe(4200);
    expect(noSave.breakEvenMonths).toBe(0);
  });

  it('Prepayment, Amortization, Cash-to-Close, Yield, EIBOR Shock & Advisor tools remain mathematically sound', () => {
    const emi = calcAmortizationSummary({
      propertyPriceAed: 3_000_000,
      ltvPct: 80,
      fixedRatePct: 3.99,
      fixedYears: 3,
      reversionRatePct: 6.0,
      tenureYears: 25,
      lifeInsAnnualPct: 0.2,
      propInsAnnualPct: 0.05,
    });
    expect(emi.loanAed).toBe(2_400_000);
    expect(emi.yearlySchedule).toHaveLength(25);
    expect(emi.yearlySchedule.at(-1)!.endingBalanceAed).toBeLessThan(100);

    const prepay = calcPrepaymentSavings({
      loanAed: 2_000_000,
      annualRatePct: 4.2,
      tenureYears: 25,
      annualExtraPaymentAed: 100_000,
      oneTimeLumpSumAed: 150_000,
      lumpSumYear: 2,
    });
    expect(prepay.interestSavedAed).toBeGreaterThan(300_000);
    expect(prepay.monthsSaved).toBeGreaterThan(60);

    const y = calcBuyToLetYieldAndDscr({
      propertyPriceAed: 2_000_000,
      annualRentAed: 160_000,
      sizeSqft: 1_000,
      serviceChargePerSqftAed: 15,
      vacancyAndMaintPct: 5,
      ltvPct: 75,
      interestRatePct: 3.99,
      tenureYears: 25,
    });
    expect(y.grossYieldPct).toBe(8);
    expect(y.dscr).toBeGreaterThan(1.2);

    const shock = calcEiborRateShock({ loanAed: 2_000_000, tenureYears: 25, fixedRatePct: 3.99, eibor3mPct: 4.41, bankMarginPct: 1.5 });
    expect(shock.scenarios).toHaveLength(4);

    const adv = calcAdvisorTools({
      propertyPriceAed: 2_500_000,
      loanAmountAed: 2_000_000,
      ageYears: 45,
      employment: 'Salaried',
      isUaeNational: true,
      bankDsaPct: 0.85,
      advisorSplitPct: 40,
      thirdPartySplitPct: 10,
    });
    expect(adv.maxAge).toBe(70);
    expect(adv.maxTenureByAge).toBe(25);
    expect(adv.goldenVisaEligible).toBe(true);
    expect(adv.grossBankDsaAed).toBe(17_000);

    const cash = calcUpfrontCashToClose({
      emirate: 'Dubai (DLD)',
      propertyPriceAed: 2_000_000,
      ltvPct: 80,
      processingFeePct: 0.5,
      valuationFeeAed: 3150,
      agencyFeePct: 2,
      feeFinancePct: 0,
    });
    expect(cash.netUpfrontCashAed).toBeGreaterThan(500_000);

    expect(calculateMaxPrincipalFromEmi(10_000, 6.0, 25)).toBeGreaterThan(1_500_000);
  });
});
