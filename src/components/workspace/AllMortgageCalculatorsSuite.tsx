'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Building2,
  Calculator,
  CheckCircle2,
  Copy,
  CreditCard,
  DollarSign,
  Home,
  Landmark,
  Percent,
  PiggyBank,
  Plus,
  Printer,
  RefreshCw,
  Scale,
  ShieldCheck,
  Trash2,
  TrendingUp,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed, GlossyBlackCard, StatusPill } from '@/components/os/UiKit';
import {
  calculateCbuaeEligibility,
  getIndustryMarginDefault,
  SELF_EMPLOYED_INDUSTRY_MARGINS,
  syncEmploymentAndResidency,
  type CbuaeBorrowerProfile,
  type CbuaeResidency,
  type SelfEmployedIndustryKey,
  type SelfEmployedMethod,
} from '@/lib/domain/cbuae-math';
import { computeCreditCardDbrImpact } from '@/lib/domain/credit-desk';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { openDocumentPreviewStudio, type ExportDocumentPayload } from '@/lib/workspace/exporters';
import {
  AED_FX_RATES,
  calcAdvisorTools,
  calcAmortizationSummary,
  calcBuyoutAndEquityRelease,
  calcBuyToLetYieldAndDscr,
  calcEiborRateShock,
  calcPrepaymentSavings,
  calcRentVsBuyDubai,
  calcUpfrontCashToClose,
  type UaeEmirate,
} from '@/lib/domain/uae-calculators';

type CalcToolId =
  | 'emi'
  | 'dbr'
  | 'cash'
  | 'buyout'
  | 'prepay'
  | 'rentbuy'
  | 'offplan'
  | 'yield'
  | 'shock'
  | 'cc'
  | 'advisor'
  | 'fx';

const CALC_TABS: Array<{ id: CalcToolId; label: string; tag: string; icon: React.ComponentType<{ size?: number; className?: string }> }> = [
  { id: 'emi', label: '1. EMI & Amortization', tag: 'Fixed → Var', icon: Calculator },
  { id: 'dbr', label: '2. CBUAE 50% DBR', tag: 'Eligibility', icon: ShieldCheck },
  { id: 'cash', label: '3. DLD & Cash-to-Close', tag: '4 Emirates', icon: Building2 },
  { id: 'buyout', label: '4. Buyout & Equity', tag: '1% Cap', icon: RefreshCw },
  { id: 'prepay', label: '5. Prepayment Saver', tag: '20-30% Free', icon: PiggyBank },
  { id: 'rentbuy', label: '6. Rent vs Buy Dubai', tag: 'Break-Even', icon: Home },
  { id: 'offplan', label: '7. Off-Plan vs Ready', tag: '50% vs 80%', icon: Scale },
  { id: 'yield', label: '8. Rental Yield & DSCR', tag: 'Buy-to-Let', icon: TrendingUp },
  { id: 'shock', label: '9. EIBOR Rate Shock', tag: 'Stress Test', icon: Activity },
  { id: 'cc', label: '10. CC Limit Optimizer', tag: '5% Rule', icon: CreditCard },
  { id: 'advisor', label: '11. DSA, Golden Visa & Age', tag: 'Advisor Pro', icon: Award },
  { id: 'fx', label: '12. Multi-Currency FX', tag: 'AED ↔ FX', icon: DollarSign },
];

const inp =
  'w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] font-mono-num text-xs outline-none focus:border-[var(--bw-primary)]';
const sel =
  'w-full h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs outline-none focus:border-[var(--bw-primary)]';
const num = (v: string) => Math.max(0, Number(v) || 0);

function ltvForProfile(price: number, residency: CbuaeResidency, emp: CbuaeBorrowerProfile): number {
  if (residency === 'non_resident' || emp === 'non_resident_salaried' || emp === 'non_resident_self_employed' || emp === 'non_resident') return 60;
  if (emp === 'self_employed_low_doc') return 60;
  if (residency === 'uae_national') return price <= 5_000_000 ? 85 : 75;
  return price <= 5_000_000 ? 80 : 70;
}

function defaultRateForProfile(residency: CbuaeResidency, emp: CbuaeBorrowerProfile): number {
  if (residency === 'non_resident' || emp.startsWith('non_resident')) return 4.99;
  if (emp.startsWith('self_employed')) return 4.49;
  return 3.89;
}

export function AllMortgageCalculatorsSuite() {
  const { user, toast } = useOs();
  const advisorName = user?.name || 'Betterway Mortgages LLC';
  const [active, setActive] = useState<CalcToolId>('emi');

  // 1. EMI & Amortization (with synced Employment Type <-> Residency)
  const [emiProfile, setEmiProfile] = useState<{ employment: CbuaeBorrowerProfile; residency: CbuaeResidency }>({
    employment: 'salaried',
    residency: 'expat_resident',
  });
  const [emiIn, setEmiIn] = useState({
    propertyPriceAed: 3_200_000,
    ltvPct: 80,
    fixedRatePct: 3.89,
    fixedYears: 3,
    reversionRatePct: 5.95,
    tenureYears: 25,
    lifeInsAnnualPct: 0.21,
    propInsAnnualPct: 0.04,
  });

  const handleEmiSync = (changed: 'employment' | 'residency', value: string) => {
    const synced = syncEmploymentAndResidency({
      changed,
      employment: changed === 'employment' ? (value as CbuaeBorrowerProfile) : emiProfile.employment,
      residency: changed === 'residency' ? (value as CbuaeResidency) : emiProfile.residency,
    });
    setEmiProfile(synced);
    setEmiIn((prev) => ({
      ...prev,
      ltvPct: ltvForProfile(prev.propertyPriceAed, synced.residency, synced.employment),
      fixedRatePct: defaultRateForProfile(synced.residency, synced.employment),
    }));
  };

  // 2. DBR & Max Borrowing (Salaried, Self-Employed 12M Turnover / Audited Net Profit / Low-Doc & Non-Resident)
  const [dbrClientName, setDbrClientName] = useState('');
  const [dbrIn, setDbrIn] = useState({
    propertyPriceAed: 3_500_000,
    monthlyIncomeAed: 42_000,
    annualBonusAed: 60_000,
    annualRentIncomeAed: 120_000,
    existingEmisAed: 2_000,
    creditCardLimitsAed: 50_000,
    residency: 'expat_resident' as CbuaeResidency,
    borrowerProfile: 'salaried' as CbuaeBorrowerProfile,
    ageYears: 35,
    isFirstHome: true,
    isOffPlan: false,
    interestRatePct: 3.99,
    // Self-Employed & Non-Resident underwriting fields
    selfEmployedMethod: 'turnover_12m' as SelfEmployedMethod,
    annualCompanyTurnover12mAed: 4_800_000,
    industryKey: 'consulting' as SelfEmployedIndustryKey,
    industryMarginPct: 15,
    companySharePct: 100,
    netProfitYear1Aed: 650_000,
    netProfitYear2Aed: 720_000,
    depreciationAddBackAed: 40_000,
    directorSalaryMonthlyAed: 0,
    avgMonthlyBankCreditsAed: 65_000,
    creditsBelongToCompany: false,
    lowDocRecognitionPct: 100,
    companyMonthlyEmisAed: 0,
    lengthOfBusinessYears: 3,
    foreignIncomeHaircutPct: 15,
  });

  const handleDbrSync = (changed: 'employment' | 'residency', value: string) => {
    const synced = syncEmploymentAndResidency({
      changed,
      employment: changed === 'employment' ? (value as CbuaeBorrowerProfile) : dbrIn.borrowerProfile,
      residency: changed === 'residency' ? (value as CbuaeResidency) : dbrIn.residency,
    });
    setDbrIn((prev) => ({
      ...prev,
      borrowerProfile: synced.employment,
      residency: synced.residency,
      selfEmployedMethod:
        synced.employment === 'self_employed_low_doc'
          ? 'bank_credits_low_doc'
          : synced.employment === 'self_employed_full' || synced.employment === 'non_resident_self_employed'
            ? prev.selfEmployedMethod === 'bank_credits_low_doc'
              ? 'turnover_12m'
              : prev.selfEmployedMethod
            : prev.selfEmployedMethod,
      interestRatePct: defaultRateForProfile(synced.residency, synced.employment),
    }));
  };

  // 3. Upfront Cash-to-Close
  const [cashIn, setCashIn] = useState({
    emirate: 'Dubai (DLD)' as UaeEmirate,
    propertyPriceAed: 3_000_000,
    ltvPct: 80,
    processingFeePct: 0.5,
    valuationFeeAed: 3150,
    agencyFeePct: 2,
    feeFinancePct: 0,
  });

  // 4. Buyout & Equity Release
  const [buyoutIn, setBuyoutIn] = useState({
    currentBalanceAed: 2_200_000,
    currentRatePct: 6.15,
    remainingYears: 20,
    newRatePct: 3.89,
    newTenureYears: 20,
    equityReleaseAed: 250_000,
    valuationFeeAed: 2625,
    newProcessingFeePct: 0,
  });

  // 5. Partial Prepayment
  const [prepayIn, setPrepayIn] = useState({
    loanAed: 2_500_000,
    annualRatePct: 4.19,
    tenureYears: 25,
    annualExtraPaymentAed: 100_000,
    oneTimeLumpSumAed: 200_000,
    lumpSumYear: 2,
  });

  // 6. Rent vs Buy Dubai
  const [rvbIn, setRvbIn] = useState({
    annualRentAed: 175_000,
    annualRentGrowthPct: 5,
    propertyPriceAed: 2_600_000,
    ltvPct: 80,
    interestRatePct: 3.99,
    tenureYears: 25,
    annualServiceChargeAed: 24_000,
    annualAppreciationPct: 5,
    horizonYears: 7,
  });

  // 7. Off-Plan vs Ready
  const [offplanPrice, setOffplanPrice] = useState(2_500_000);
  const [offplanRate, setOffplanRate] = useState(4.99);
  const [readyRate, setReadyRate] = useState(3.89);
  const [offplanTenure, setOffplanTenure] = useState(25);

  // 8. Rental Yield & DSCR
  const [yieldIn, setYieldIn] = useState({
    propertyPriceAed: 2_200_000,
    annualRentAed: 165_000,
    sizeSqft: 1_250,
    serviceChargePerSqftAed: 18,
    vacancyAndMaintPct: 5,
    ltvPct: 75,
    interestRatePct: 3.99,
    tenureYears: 25,
  });

  // 9. EIBOR Rate Shock (auto-synced with live CBUAE 3M EIBOR)
  const [shockIn, setShockIn] = useState({
    loanAed: 2_800_000,
    tenureYears: 25,
    fixedRatePct: 3.99,
    eibor3mPct: EIBOR_SNAPSHOT.latest.threeMonth,
    bankMarginPct: 1.5,
  });

  useEffect(() => {
    let active = true;
    fetch('/api/v1/rates/live', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const live3m = Number(d?.snapshot?.eibor?.threeMonth);
        if (active && Number.isFinite(live3m) && live3m > 0) {
          setShockIn((prev) => ({ ...prev, eibor3mPct: live3m }));
        }
      })
      .catch(() => {});
    const onRatesUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ snapshot?: { eibor?: { threeMonth?: number } } }>).detail;
      const live3m = Number(detail?.snapshot?.eibor?.threeMonth);
      if (active && Number.isFinite(live3m) && live3m > 0) {
        setShockIn((prev) => ({ ...prev, eibor3mPct: live3m }));
      }
    };
    window.addEventListener('bw:live-rates-updated', onRatesUpdated);
    return () => {
      active = false;
      window.removeEventListener('bw:live-rates-updated', onRatesUpdated);
    };
  }, []);

  // 10. CC Limit Optimizer
  const [ccStressRate, setCcStressRate] = useState(5.99);
  const [ccRows, setCcRows] = useState([
    { bank: 'ENBD Visa Infinite', oldLimitAed: 80_000, newLimitAed: 20_000 },
    { bank: 'ADCB TouchPoints', oldLimitAed: 45_000, newLimitAed: 15_000 },
    { bank: 'Mashreq Solitaire', oldLimitAed: 35_000, newLimitAed: 0 },
    { bank: 'DIB Prime', oldLimitAed: 25_000, newLimitAed: 10_000 },
  ]);

  // 11. Advisor Pro (DSA + Golden Visa + Age Tenure)
  const [advIn, setAdvIn] = useState({
    propertyPriceAed: 2_500_000,
    loanAmountAed: 2_000_000,
    ageYears: 42,
    employment: 'Salaried' as 'Salaried' | 'Self-Employed',
    isUaeNational: false,
    bankDsaPct: 0.85,
    advisorSplitPct: 40,
    thirdPartySplitPct: 20,
  });

  // 12. Two-Way Multi-Currency Converter
  const [fxAmount, setFxAmount] = useState(2_500_000);
  const [fxSourceCode, setFxSourceCode] = useState<'AED' | 'USD' | 'EUR' | 'GBP' | 'SAR' | 'INR'>('AED');

  // Computed results
  const emiOut = useMemo(() => calcAmortizationSummary(emiIn), [emiIn]);
  const dbrIsSelfEmployed =
    dbrIn.borrowerProfile === 'self_employed_full' ||
    dbrIn.borrowerProfile === 'self_employed_low_doc' ||
    dbrIn.borrowerProfile === 'non_resident_self_employed';
  const dbrIsNonResident = dbrIn.residency === 'non_resident';

  const dbrOut = useMemo(
    () =>
      calculateCbuaeEligibility({
        propertyPriceAed: dbrIn.propertyPriceAed,
        monthlyIncomeAed: dbrIsSelfEmployed ? 0 : dbrIn.monthlyIncomeAed,
        annualBonusAed: dbrIsSelfEmployed ? 0 : dbrIn.annualBonusAed,
        annualRentalIncomeAed: dbrIn.annualRentIncomeAed,
        existingEmisAed: dbrIn.existingEmisAed,
        creditCardLimitsAed: dbrIn.creditCardLimitsAed,
        residency: dbrIn.residency,
        borrowerProfile: dbrIn.borrowerProfile,
        ageYears: dbrIn.ageYears,
        isFirstHome: dbrIn.isFirstHome,
        isOffPlan: dbrIn.isOffPlan,
        interestRatePct: dbrIn.interestRatePct,
        stressRatePct: Number((Math.max(0, dbrIn.interestRatePct) + 2).toFixed(2)),
        selfEmployedMethod: dbrIsSelfEmployed ? dbrIn.selfEmployedMethod : undefined,
        annualCompanyTurnover12mAed:
          dbrIsSelfEmployed && dbrIn.selfEmployedMethod === 'turnover_12m' ? dbrIn.annualCompanyTurnover12mAed : undefined,
        industryKey: dbrIsSelfEmployed ? dbrIn.industryKey : undefined,
        industryMarginPct: dbrIsSelfEmployed ? dbrIn.industryMarginPct : undefined,
        companySharePct: dbrIsSelfEmployed ? dbrIn.companySharePct : undefined,
        netProfitYear1Aed:
          dbrIsSelfEmployed && dbrIn.selfEmployedMethod === 'audited_net_profit' ? dbrIn.netProfitYear1Aed : undefined,
        netProfitYear2Aed:
          dbrIsSelfEmployed && dbrIn.selfEmployedMethod === 'audited_net_profit' ? dbrIn.netProfitYear2Aed : undefined,
        depreciationAddBackAed:
          dbrIsSelfEmployed && dbrIn.selfEmployedMethod === 'audited_net_profit' ? dbrIn.depreciationAddBackAed : undefined,
        directorSalaryMonthlyAed: dbrIsSelfEmployed ? dbrIn.directorSalaryMonthlyAed : undefined,
        avgMonthlyBankCreditsAed:
          dbrIsSelfEmployed && dbrIn.selfEmployedMethod === 'bank_credits_low_doc' ? dbrIn.avgMonthlyBankCreditsAed : undefined,
        creditsBelongToCompany:
          dbrIsSelfEmployed && dbrIn.selfEmployedMethod === 'bank_credits_low_doc' ? dbrIn.creditsBelongToCompany : undefined,
        lowDocRecognitionPct:
          dbrIsSelfEmployed && dbrIn.selfEmployedMethod === 'bank_credits_low_doc' ? dbrIn.lowDocRecognitionPct : undefined,
        companyMonthlyEmisAed: dbrIsSelfEmployed ? dbrIn.companyMonthlyEmisAed : undefined,
        lengthOfBusinessYears: dbrIsSelfEmployed ? dbrIn.lengthOfBusinessYears : undefined,
        foreignIncomeHaircutPct: dbrIsNonResident ? dbrIn.foreignIncomeHaircutPct : 0,
      }),
    [dbrIn, dbrIsSelfEmployed, dbrIsNonResident],
  );
  const effectiveMonthlyIncome = dbrOut.assessedMonthlyIncomeAed;
  const cashOut = useMemo(() => calcUpfrontCashToClose(cashIn), [cashIn]);
  const buyoutOut = useMemo(() => calcBuyoutAndEquityRelease(buyoutIn), [buyoutIn]);
  const prepayOut = useMemo(() => calcPrepaymentSavings(prepayIn), [prepayIn]);
  const rvbOut = useMemo(() => calcRentVsBuyDubai(rvbIn), [rvbIn]);
  const offplanEmi = useMemo(
    () =>
      calcAmortizationSummary({
        propertyPriceAed: offplanPrice,
        ltvPct: 50,
        fixedRatePct: offplanRate,
        fixedYears: 3,
        reversionRatePct: offplanRate + 1,
        tenureYears: offplanTenure,
        lifeInsAnnualPct: 0.2,
        propInsAnnualPct: 0.04,
      }),
    [offplanPrice, offplanRate, offplanTenure],
  );
  const readyEmi = useMemo(
    () =>
      calcAmortizationSummary({
        propertyPriceAed: offplanPrice,
        ltvPct: 80,
        fixedRatePct: readyRate,
        fixedYears: 3,
        reversionRatePct: readyRate + 1.5,
        tenureYears: offplanTenure,
        lifeInsAnnualPct: 0.2,
        propInsAnnualPct: 0.04,
      }),
    [offplanPrice, readyRate, offplanTenure],
  );
  const offplanCash = useMemo(
    () =>
      calcUpfrontCashToClose({
        emirate: 'Dubai (DLD)',
        propertyPriceAed: offplanPrice,
        ltvPct: 50,
        processingFeePct: 0.5,
        valuationFeeAed: 3150,
        agencyFeePct: 0,
        feeFinancePct: 0,
      }),
    [offplanPrice],
  );
  const readyCash = useMemo(
    () =>
      calcUpfrontCashToClose({
        emirate: 'Dubai (DLD)',
        propertyPriceAed: offplanPrice,
        ltvPct: 80,
        processingFeePct: 0.5,
        valuationFeeAed: 3150,
        agencyFeePct: 2,
        feeFinancePct: 0,
      }),
    [offplanPrice],
  );
  const yieldOut = useMemo(() => calcBuyToLetYieldAndDscr(yieldIn), [yieldIn]);
  const shockOut = useMemo(() => calcEiborRateShock(shockIn), [shockIn]);
  const ccOut = useMemo(() => computeCreditCardDbrImpact(ccRows, ccStressRate), [ccRows, ccStressRate]);
  const advOut = useMemo(() => calcAdvisorTools(advIn), [advIn]);

  const fxAmountInAed = useMemo(() => {
    if (fxSourceCode === 'AED') return fxAmount;
    const match = AED_FX_RATES.find((r) => r.code === fxSourceCode);
    return match ? fxAmount / match.perAed : fxAmount;
  }, [fxAmount, fxSourceCode]);

  const copySummary = (text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    toast('Client WhatsApp summary copied to clipboard!');
  };

  const openBrandedExport = (payload: Omit<ExportDocumentPayload, 'sealedBy'>) => {
    openDocumentPreviewStudio(
      {
        ...payload,
        sealedBy: advisorName,
        branding: {
          showLetterhead: true,
          showWatermark: true,
          showFooter: true,
          showMeta: true,
          showSeal: true,
          ...payload.branding,
        },
      },
      'preview',
    );
  };

  return (
    <div className="space-y-6">
      {/* 12-Calculator Interactive Launcher Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 no-print">
        {CALC_TABS.map((t) => {
          const Icon = t.icon;
          const isAct = active === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActive(t.id)}
              className={`p-3 rounded-2xl border text-start cursor-pointer transition flex flex-col justify-between gap-2 ${
                isAct
                  ? 'bg-[var(--bw-panel)] text-white border-[var(--bw-primary-mid)]/60 shadow-lg ring-1 ring-[var(--bw-primary-mid)]/40'
                  : 'bg-white dark:bg-[var(--bw-card)] text-[var(--bw-ink)] border-[var(--bw-line)] hover:border-[var(--bw-primary)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`size-7 rounded-lg flex items-center justify-center ${
                    isAct ? 'bg-[var(--bw-primary-mid)]/20 text-[var(--bw-primary-bright)]' : 'bg-[var(--bw-soft)] text-[var(--bw-primary)]'
                  }`}
                >
                  <Icon size={14} />
                </span>
                <span
                  className={`text-[9.5px] font-extrabold px-2 py-0.5 rounded-full ${
                    isAct ? 'bg-[var(--bw-gold-soft)] text-[var(--bw-panel)]' : 'bg-[var(--bw-soft)] text-[var(--bw-muted)]'
                  }`}
                >
                  {t.tag}
                </span>
              </div>
              <div className="text-[11.5px] font-extrabold leading-tight">{t.label}</div>
            </button>
          );
        })}
      </div>

      {/* 1. EMI & FULL AMORTIZATION */}
      {active === 'emi' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bw-card p-5 space-y-4">
            <h2 className="font-display text-base font-extrabold flex items-center gap-2">
              <Calculator size={16} className="text-[var(--bw-primary)]" /> UAE Mortgage EMI &amp; Fixed→Variable Schedule
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold">Employment Type (Auto-Syncs)</span>
                <select
                  value={emiProfile.employment}
                  onChange={(e) => handleEmiSync('employment', e.target.value)}
                  className={sel}
                >
                  <option value="salaried">Resident — Salaried</option>
                  <option value="self_employed_full">Resident — Self-Employed (Full Doc)</option>
                  <option value="self_employed_low_doc">Resident — Self-Employed (Low Doc 60%)</option>
                  <option value="non_resident_salaried">Non-Resident — Salaried (60%)</option>
                  <option value="non_resident_self_employed">Non-Resident — Self-Employed (60%)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold">Residency (Auto-Syncs)</span>
                <select
                  value={emiProfile.residency}
                  onChange={(e) => handleEmiSync('residency', e.target.value)}
                  className={sel}
                >
                  <option value="expat_resident">UAE Expat Resident (80%/70%)</option>
                  <option value="uae_national">UAE National (85%/75%)</option>
                  <option value="non_resident">Non-Resident (60% LTV)</option>
                </select>
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-bold">Property Value (AED)</span>
                <input
                  type="number"
                  value={emiIn.propertyPriceAed}
                  onChange={(e) => {
                    const price = num(e.target.value);
                    setEmiIn({
                      ...emiIn,
                      propertyPriceAed: price,
                      ltvPct: Math.min(emiIn.ltvPct, ltvForProfile(price, emiProfile.residency, emiProfile.employment)),
                    });
                  }}
                  className={`${inp} font-bold`}
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold">LTV (%)</span>
                <input type="number" min={10} max={85} value={emiIn.ltvPct} onChange={(e) => setEmiIn({ ...emiIn, ltvPct: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Tenure (Years)</span>
                <input type="number" min={1} max={25} value={emiIn.tenureYears} onChange={(e) => setEmiIn({ ...emiIn, tenureYears: Math.max(1, num(e.target.value)) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Fixed Rate (%)</span>
                <input type="number" step="0.01" value={emiIn.fixedRatePct} onChange={(e) => setEmiIn({ ...emiIn, fixedRatePct: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Fixed Period (Yrs)</span>
                <input type="number" min={0} max={10} value={emiIn.fixedYears} onChange={(e) => setEmiIn({ ...emiIn, fixedYears: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Post-Fixed Rate (%)</span>
                <input type="number" step="0.01" value={emiIn.reversionRatePct} onChange={(e) => setEmiIn({ ...emiIn, reversionRatePct: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Life Ins. (% p.a.)</span>
                <input type="number" step="0.01" value={emiIn.lifeInsAnnualPct} onChange={(e) => setEmiIn({ ...emiIn, lifeInsAnnualPct: num(e.target.value) })} className={inp} />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-bold">Property Ins. (% p.a.)</span>
                <input type="number" step="0.005" value={emiIn.propInsAnnualPct} onChange={(e) => setEmiIn({ ...emiIn, propInsAnnualPct: num(e.target.value) })} className={inp} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  copySummary(
                    `Betterway Mortgages Estimate (${emiProfile.employment.replace(/_/g, ' ')} · ${emiProfile.residency.replace(/_/g, ' ')}):\nProperty: ${fmtAed(emiIn.propertyPriceAed)}\nLoan (${emiIn.ltvPct}% LTV): ${fmtAed(emiOut.loanAed)}\nFixed EMI (${emiIn.fixedRatePct}% for ${emiIn.fixedYears}Y): ${fmtAed(emiOut.fixedEmiAed)}/mo\nTotal Monthly (incl. Life & Property Ins): ${fmtAed(emiOut.totalMonthlyWithInsAed)}/mo\nPost-Fixed Est. EMI: ${fmtAed(emiOut.postFixedEmiAed)}/mo\nAED 0 Client Broker Fee — Betterway Mortgages LLC`,
                  )
                }
                className="bw-btn bw-btn-obsidian flex-1 text-xs"
              >
                <Copy size={13} /> Copy WhatsApp
              </button>
              <button
                type="button"
                onClick={() =>
                  openBrandedExport({
                    filename: `Betterway_UAE_Mortgage_Estimate_${Math.round(emiIn.propertyPriceAed / 1000)}k`,
                    title: 'UAE Mortgage EMI & Amortization Estimate',
                    subtitle: `${emiProfile.employment.replace(/_/g, ' ')} · ${emiProfile.residency.replace(/_/g, ' ')} · ${emiIn.ltvPct}% LTV · ${emiIn.fixedRatePct}% Fixed (${emiIn.fixedYears}Y)`,
                    badge: 'MORTGAGE EMI ESTIMATE',
                    metaPairs: [
                      { label: 'Employment & Residency', value: `${emiProfile.employment.replace(/_/g, ' ')} · ${emiProfile.residency.replace(/_/g, ' ')}` },
                      { label: 'Property Price', value: fmtAed(emiIn.propertyPriceAed) },
                      { label: 'Down Payment', value: `${fmtAed(emiOut.downPaymentAed)} (${100 - emiIn.ltvPct}%)` },
                      { label: 'Loan Amount', value: `${fmtAed(emiOut.loanAed)} (${emiIn.ltvPct}% LTV)` },
                      { label: 'Fixed Monthly EMI', value: `${fmtAed(emiOut.fixedEmiAed)} / mo (${emiIn.fixedRatePct}% for ${emiIn.fixedYears}Y)` },
                      { label: 'Monthly Life + Property Ins.', value: `${fmtAed(emiOut.monthlyLifeInsAed)} + ${fmtAed(emiOut.monthlyPropInsAed)}` },
                      { label: 'Total Monthly incl. Insurance', value: `${fmtAed(emiOut.totalMonthlyWithInsAed)} / mo` },
                      { label: 'Post-Fixed Reversion EMI', value: `${fmtAed(emiOut.postFixedEmiAed)} / mo @ ${emiIn.reversionRatePct}%` },
                      { label: 'Estimated Total Interest', value: fmtAed(emiOut.totalInterestAed) },
                    ],
                    sections: [
                      {
                        heading: 'Yearly Amortization Highlights (First 10 Years)',
                        rows: emiOut.yearlySchedule.slice(0, 10).map((r) => ({
                          label: `Year ${r.year} (${r.ratePct}%)`,
                          value: `EMI ${fmtAed(r.emiAed)} · Principal ${fmtAed(r.principalPaidAed)} · Interest ${fmtAed(r.interestPaidAed)} · Bal ${fmtAed(r.endingBalanceAed)}`,
                        })),
                      },
                    ],
                  })
                }
                className="bw-btn bw-btn-primary text-xs"
              >
                <Printer size={13} /> Corporate Export
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <GlossyBlackCard className="p-4" accent="emerald">
                <div className="text-[10px] font-bold uppercase text-slate-400">Fixed Monthly EMI</div>
                <div className="font-display text-xl font-extrabold font-mono-num text-[var(--bw-primary-bright)] mt-1">{fmtAed(emiOut.fixedEmiAed)}</div>
                <div className="text-[10px] text-slate-300">Incl. Ins: {fmtAed(emiOut.totalMonthlyWithInsAed)}</div>
              </GlossyBlackCard>
              <GlossyBlackCard className="p-4" accent="gold">
                <div className="text-[10px] font-bold uppercase text-slate-400">Post-Fixed EMI</div>
                <div className="font-display text-xl font-extrabold font-mono-num text-[var(--bw-gold-soft)] mt-1">{fmtAed(emiOut.postFixedEmiAed)}</div>
                <div className="text-[10px] text-slate-300">@ {emiIn.reversionRatePct}% reversion</div>
              </GlossyBlackCard>
              <GlossyBlackCard className="p-4" accent="dual">
                <div className="text-[10px] font-bold uppercase text-slate-400">Loan Amount</div>
                <div className="font-display text-xl font-extrabold font-mono-num text-white mt-1">{fmtAed(emiOut.loanAed, true)}</div>
                <div className="text-[10px] text-slate-300">Down: {fmtAed(emiOut.downPaymentAed, true)}</div>
              </GlossyBlackCard>
              <GlossyBlackCard className="p-4" accent="emerald">
                <div className="text-[10px] font-bold uppercase text-slate-400">Total Interest</div>
                <div className="font-display text-xl font-extrabold font-mono-num text-white mt-1">{fmtAed(emiOut.totalInterestAed, true)}</div>
                <div className="text-[10px] text-[var(--bw-primary-bright)]">Total: {fmtAed(emiOut.totalPayableAed, true)}</div>
              </GlossyBlackCard>
            </div>

            <div className="bw-card overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--bw-line)] font-display text-xs font-extrabold">
                Year-by-Year Amortization Schedule ({emiIn.tenureYears} Years)
              </div>
              <div className="max-h-72 overflow-auto">
                <table className="w-full min-w-[540px] text-xs">
                  <thead className="sticky top-0 bg-[var(--bw-panel)] text-white text-[10px]">
                    <tr>
                      <th className="py-2 px-3 text-start">Yr</th>
                      <th className="py-2 px-3 text-center">Rate</th>
                      <th className="py-2 px-3 text-end">Monthly EMI</th>
                      <th className="py-2 px-3 text-end">Principal Paid</th>
                      <th className="py-2 px-3 text-end">Interest Paid</th>
                      <th className="py-2 px-3 text-end">Ending Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--bw-line)] font-mono-num">
                    {emiOut.yearlySchedule.map((row) => (
                      <tr key={row.year} className="hover:bg-[var(--bw-hover)]">
                        <td className="py-2 px-3 font-bold">Y{row.year}</td>
                        <td className="py-2 px-3 text-center">{row.ratePct}%</td>
                        <td className="py-2 px-3 text-end font-bold">{fmtAed(row.emiAed)}</td>
                        <td className="py-2 px-3 text-end text-[var(--bw-primary)]">{fmtAed(row.principalPaidAed)}</td>
                        <td className="py-2 px-3 text-end text-[var(--bw-gold-deep)]">{fmtAed(row.interestPaidAed)}</td>
                        <td className="py-2 px-3 text-end font-bold">{fmtAed(row.endingBalanceAed)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. CBUAE 50% DBR & ELIGIBILITY — SALARIED, SELF-EMPLOYED (12M TURNOVER / AUDITED PROFIT / LOW DOC) & NON-RESIDENT */}
      {active === 'dbr' && (
        <div className="space-y-5">
          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 bw-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-extrabold flex items-center gap-2">
                  <ShieldCheck size={16} className="text-[var(--bw-primary)]" /> CBUAE 50% DBR &amp; Maximum Loan Power
                </h2>
                <span className="text-[11px] font-bold text-[var(--bw-muted)]">
                  Stress: {dbrOut.stressRatePct.toFixed(2)}% · Cap: {dbrOut.incomeMultipleCap}× Annual
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="col-span-2 space-y-1">
                  <span className="font-bold">Enquiry / Client Name (for Corporate Report)</span>
                  <input value={dbrClientName} onChange={(e) => setDbrClientName(e.target.value)} placeholder="e.g. Khalid Al Nuaimi" className={sel} />
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Employment Type (Auto-Syncs)</span>
                  <select value={dbrIn.borrowerProfile} onChange={(e) => handleDbrSync('employment', e.target.value)} className={sel}>
                    <option value="salaried">Resident — Salaried (Max Age 65)</option>
                    <option value="self_employed_full">Resident — Self-Employed Full Doc (70)</option>
                    <option value="self_employed_low_doc">Resident — Self-Employed Low Doc (60%)</option>
                    <option value="non_resident_salaried">Non-Resident — Overseas Salaried (60%)</option>
                    <option value="non_resident_self_employed">Non-Resident — Overseas Self-Employed (60%)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Residency (Auto-Syncs)</span>
                  <select value={dbrIn.residency} onChange={(e) => handleDbrSync('residency', e.target.value)} className={sel}>
                    <option value="expat_resident">UAE Expat Resident (80%/70%)</option>
                    <option value="uae_national">UAE National (85%/75%)</option>
                    <option value="non_resident">Non-Resident (60% LTV)</option>
                  </select>
                </label>

                {!dbrIsSelfEmployed ? (
                  <>
                    <label className="space-y-1">
                      <span className="font-bold">{dbrIsNonResident ? 'Overseas Monthly Salary (AED eq.)' : 'Fixed Monthly Salary (AED)'}</span>
                      <input type="number" value={dbrIn.monthlyIncomeAed} onChange={(e) => setDbrIn({ ...dbrIn, monthlyIncomeAed: num(e.target.value) })} className={`${inp} font-bold`} />
                    </label>
                    <label className="space-y-1">
                      <span className="font-bold">Annual Bonus (50% credited)</span>
                      <input type="number" value={dbrIn.annualBonusAed} onChange={(e) => setDbrIn({ ...dbrIn, annualBonusAed: num(e.target.value) })} className={inp} />
                    </label>
                  </>
                ) : (
                  <div className="col-span-2 rounded-xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold-tint)]/65 dark:bg-[var(--bw-gold-tint)] p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
                        2026 UAE Self-Employed Formula
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--bw-panel)] text-white font-mono-num text-[11px] font-bold">
                        Assessed: {fmtAed(effectiveMonthlyIncome)}/mo
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="col-span-2 space-y-1">
                        <span className="font-bold">Underwriting Method</span>
                        <select
                          value={dbrIn.selfEmployedMethod}
                          onChange={(e) => {
                            const nextMethod = e.target.value as SelfEmployedMethod;
                            const nextProfile: CbuaeBorrowerProfile =
                              dbrIn.residency === 'non_resident'
                                ? dbrIn.borrowerProfile
                                : nextMethod === 'bank_credits_low_doc'
                                  ? 'self_employed_low_doc'
                                  : dbrIn.borrowerProfile === 'self_employed_low_doc'
                                    ? 'self_employed_full'
                                    : dbrIn.borrowerProfile;
                            setDbrIn({
                              ...dbrIn,
                              selfEmployedMethod: nextMethod,
                              borrowerProfile: nextProfile,
                              interestRatePct: defaultRateForProfile(dbrIn.residency, nextProfile),
                            });
                          }}
                          className={sel}
                        >
                          <option value="turnover_12m">12-Month Company Turnover × Industry Margin × Share %</option>
                          <option value="audited_net_profit">2-Year Audited Net Profit × Share % + Add-Backs</option>
                          <option value="bank_credits_low_doc">Low-Doc 6M/12M Bank Statement Credits (60% LTV)</option>
                        </select>
                      </label>

                      {dbrIn.selfEmployedMethod === 'turnover_12m' && (
                        <>
                          <label className="space-y-1">
                            <span className="font-bold">12M Company Turnover (AED)</span>
                            <input type="number" value={dbrIn.annualCompanyTurnover12mAed} onChange={(e) => setDbrIn({ ...dbrIn, annualCompanyTurnover12mAed: num(e.target.value) })} className={`${inp} font-bold`} />
                          </label>
                          <label className="space-y-1">
                            <span className="font-bold">Industry Margin %</span>
                            <input type="number" step="0.5" min={1} max={60} value={dbrIn.industryMarginPct} onChange={(e) => setDbrIn({ ...dbrIn, industryMarginPct: Math.min(60, Math.max(1, num(e.target.value))) })} className={inp} />
                          </label>
                          <label className="col-span-2 space-y-1">
                            <span className="font-bold">Industry Sector Benchmark</span>
                            <select
                              value={dbrIn.industryKey}
                              onChange={(e) => {
                                const k = e.target.value as SelfEmployedIndustryKey;
                                setDbrIn({
                                  ...dbrIn,
                                  industryKey: k,
                                  industryMarginPct: k === 'custom' ? dbrIn.industryMarginPct : getIndustryMarginDefault(k),
                                });
                              }}
                              className={sel}
                            >
                              {SELF_EMPLOYED_INDUSTRY_MARGINS.map((m) => (
                                <option key={m.key} value={m.key}>
                                  {m.label} ({m.bankRangeLabel})
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="col-span-2 space-y-1">
                            <span className="font-bold">Expensed Director Salary (AED/mo)</span>
                            <input type="number" min={0} value={dbrIn.directorSalaryMonthlyAed} onChange={(e) => setDbrIn({ ...dbrIn, directorSalaryMonthlyAed: num(e.target.value) })} className={inp} />
                          </label>
                        </>
                      )}

                      {dbrIn.selfEmployedMethod === 'audited_net_profit' && (
                        <>
                          <label className="space-y-1">
                            <span className="font-bold">Year 1 Audited Profit (AED)</span>
                            <input type="number" value={dbrIn.netProfitYear1Aed} onChange={(e) => setDbrIn({ ...dbrIn, netProfitYear1Aed: num(e.target.value) })} className={`${inp} font-bold`} />
                          </label>
                          <label className="space-y-1">
                            <span className="font-bold">Year 2 (Latest) Profit (AED)</span>
                            <input type="number" value={dbrIn.netProfitYear2Aed} onChange={(e) => setDbrIn({ ...dbrIn, netProfitYear2Aed: num(e.target.value) })} className={`${inp} font-bold`} />
                          </label>
                          <label className="space-y-1">
                            <span className="font-bold">Annual Depreciation Add-Back (AED)</span>
                            <input type="number" value={dbrIn.depreciationAddBackAed} onChange={(e) => setDbrIn({ ...dbrIn, depreciationAddBackAed: num(e.target.value) })} className={inp} />
                          </label>
                          <label className="space-y-1">
                            <span className="font-bold">Expensed Director Salary (AED/mo)</span>
                            <input type="number" min={0} value={dbrIn.directorSalaryMonthlyAed} onChange={(e) => setDbrIn({ ...dbrIn, directorSalaryMonthlyAed: num(e.target.value) })} className={inp} />
                          </label>
                        </>
                      )}

                      {dbrIn.selfEmployedMethod === 'bank_credits_low_doc' && (
                        <>
                          <label className="col-span-2 space-y-1">
                            <span className="font-bold">Statement Account Type</span>
                            <select
                              value={dbrIn.creditsBelongToCompany ? 'company' : 'personal'}
                              onChange={(e) => {
                                const isCompany = e.target.value === 'company';
                                setDbrIn({
                                  ...dbrIn,
                                  creditsBelongToCompany: isCompany,
                                  lowDocRecognitionPct: isCompany ? 30 : 100,
                                });
                              }}
                              className={sel}
                            >
                              <option value="personal">Personal Bank Account Credits (100% default recognition)</option>
                              <option value="company">Company Bank Account Credits (× Share % × 30% default)</option>
                            </select>
                          </label>
                          <label className="space-y-1">
                            <span className="font-bold">Avg Monthly Bank Credits (AED)</span>
                            <input type="number" value={dbrIn.avgMonthlyBankCreditsAed} onChange={(e) => setDbrIn({ ...dbrIn, avgMonthlyBankCreditsAed: num(e.target.value) })} className={`${inp} font-bold`} />
                          </label>
                          <label className="space-y-1">
                            <span className="font-bold">Recognition %</span>
                            <input type="number" min={5} max={100} value={dbrIn.lowDocRecognitionPct} onChange={(e) => setDbrIn({ ...dbrIn, lowDocRecognitionPct: Math.min(100, Math.max(5, num(e.target.value))) })} className={inp} />
                          </label>
                        </>
                      )}

                      <label className="space-y-1">
                        <span className="font-bold">Company Shareholding % (MOA)</span>
                        <input type="number" min={1} max={100} value={dbrIn.companySharePct} onChange={(e) => setDbrIn({ ...dbrIn, companySharePct: Math.min(100, Math.max(1, num(e.target.value))) })} className={`${inp} font-bold`} />
                      </label>
                      <label className="space-y-1">
                        <span className="font-bold">Company Loan EMIs (AED/mo)</span>
                        <input type="number" value={dbrIn.companyMonthlyEmisAed} onChange={(e) => setDbrIn({ ...dbrIn, companyMonthlyEmisAed: num(e.target.value) })} className={inp} />
                      </label>
                      <label className="col-span-2 space-y-1">
                        <span className="font-bold">Length of Business (Years · Min 2 Yrs Standard)</span>
                        <input type="number" min={0} max={50} step="0.5" value={dbrIn.lengthOfBusinessYears} onChange={(e) => setDbrIn({ ...dbrIn, lengthOfBusinessYears: Math.max(0, Number(e.target.value) || 0) })} className={inp} />
                      </label>
                    </div>
                  </div>
                )}

                {dbrIsNonResident && (
                  <label className="col-span-2 space-y-1">
                    <span className="font-bold">Non-Resident Foreign Tax / FX Haircut % (0% if already net AED)</span>
                    <input type="number" min={0} max={50} value={dbrIn.foreignIncomeHaircutPct} onChange={(e) => setDbrIn({ ...dbrIn, foreignIncomeHaircutPct: Math.min(50, num(e.target.value)) })} className={inp} />
                  </label>
                )}

                <label className="space-y-1">
                  <span className="font-bold">Annual Rental Income (80%)</span>
                  <input type="number" value={dbrIn.annualRentIncomeAed} onChange={(e) => setDbrIn({ ...dbrIn, annualRentIncomeAed: num(e.target.value) })} className={inp} />
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Target Property Price (AED)</span>
                  <input type="number" value={dbrIn.propertyPriceAed} onChange={(e) => setDbrIn({ ...dbrIn, propertyPriceAed: num(e.target.value) })} className={`${inp} font-bold`} />
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Existing Personal EMIs (AED/mo)</span>
                  <input type="number" value={dbrIn.existingEmisAed} onChange={(e) => setDbrIn({ ...dbrIn, existingEmisAed: num(e.target.value) })} className={inp} />
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Total CC Limits (5% CBUAE)</span>
                  <input type="number" value={dbrIn.creditCardLimitsAed} onChange={(e) => setDbrIn({ ...dbrIn, creditCardLimitsAed: num(e.target.value) })} className={inp} />
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Borrower Age (Yrs)</span>
                  <input type="number" min={21} max={75} value={dbrIn.ageYears} onChange={(e) => setDbrIn({ ...dbrIn, ageYears: Math.max(18, num(e.target.value)) })} className={inp} />
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Offered Rate (%)</span>
                  <input type="number" step="0.01" value={dbrIn.interestRatePct} onChange={(e) => setDbrIn({ ...dbrIn, interestRatePct: num(e.target.value) })} className={inp} />
                </label>
                <label className="space-y-1">
                  <span className="font-bold">First UAE Property?</span>
                  <select value={dbrIn.isFirstHome ? 'yes' : 'no'} onChange={(e) => setDbrIn({ ...dbrIn, isFirstHome: e.target.value === 'yes' })} className={sel}>
                    <option value="yes">Yes (1st Home LTV)</option>
                    <option value="no">No (2nd / Investment)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Property Status</span>
                  <select value={dbrIn.isOffPlan ? 'offplan' : 'ready'} onChange={(e) => setDbrIn({ ...dbrIn, isOffPlan: e.target.value === 'offplan' })} className={sel}>
                    <option value="ready">Ready / Secondary</option>
                    <option value="offplan">Off-Plan (50% Cap)</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    copySummary(
                      `*Betterway CBUAE Eligibility & Handover Report*\nClient: ${dbrClientName || 'Borrower'}\nVerdict: *${dbrOut.verdictStatus}*\nRecognized Income: ${fmtAed(effectiveMonthlyIncome)}/mo\nExisting Debt (EMIs + 5% CC): ${fmtAed(dbrOut.existingMonthlyDebtAed)}/mo (${dbrOut.existingDbrPct}% DBR)\nMax Loan Allowed: ${fmtAed(dbrOut.eligibleLoanAed)} (${dbrOut.actualLtvPct}% LTV · ${dbrOut.maxTenureYears} yrs)\nMonthly EMI @ ${dbrOut.interestRatePct}%: ${fmtAed(dbrOut.monthlyEmiAtRateAed)}/mo\nStressed DBR (@ ${dbrOut.stressRatePct}%): ${dbrOut.stressedDbrPct}%\n\n*Final Handover Cash:*\n• Down Payment: ${fmtAed(dbrOut.downPaymentAed)}\n• DLD & Bank Fees: ${fmtAed(dbrOut.dldClosingCostsAed)}\n• *Total Cash at Handover: ${fmtAed(dbrOut.totalCashToCloseAed)}*\n\n*Remark:* ${dbrOut.advisorRemark}\nAED 0 Client Broker Fee — Betterway Mortgages LLC`,
                    )
                  }
                  className="bw-btn bw-btn-obsidian flex-1 text-xs"
                >
                  <Copy size={13} /> Copy WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openBrandedExport({
                      filename: `Betterway_CBUAE_Eligibility_Handover_${(dbrClientName || 'Client').replace(/[^A-Za-z0-9]+/g, '_')}`,
                      badge: 'CBUAE ELIGIBILITY & FINAL HANDOVER REPORT',
                      title: `UAE Mortgage Eligibility & Handover Report — ${dbrClientName || 'Prospective Borrower'}`,
                      subtitle: `Verdict: ${dbrOut.verdictStatus} · Tested at ${dbrOut.stressRatePct.toFixed(2)}% CBUAE Stress Rate`,
                      metaPairs: [
                        { label: 'Client / Profile', value: `${dbrClientName || 'Borrower'} · ${dbrIn.borrowerProfile.replace(/_/g, ' ')} (${dbrIn.residency.replace(/_/g, ' ')})` },
                        { label: 'Recognized Monthly Income', value: fmtAed(effectiveMonthlyIncome) },
                        { label: 'Target Property Value', value: fmtAed(dbrIn.propertyPriceAed) },
                        { label: 'Existing Debt (EMIs + 5% CC)', value: `${fmtAed(dbrOut.existingMonthlyDebtAed)} / mo (${dbrOut.existingDbrPct}% existing DBR)` },
                        { label: 'Eligibility Verdict', value: dbrOut.verdictStatus },
                        { label: 'Maximum Approved Loan', value: `${fmtAed(dbrOut.eligibleLoanAed)} (${dbrOut.actualLtvPct}% LTV · ${dbrOut.maxTenureYears} yrs)` },
                        { label: 'Stressed DBR %', value: `${dbrOut.stressedDbrPct}% (Target Full-LTV DBR: ${dbrOut.targetStressedDbrPct}%)` },
                        { label: 'Total Cash at Handover', value: fmtAed(dbrOut.totalCashToCloseAed) },
                      ],
                      sections: [
                        {
                          heading: 'Advisor Verdict & Remark',
                          text: dbrOut.advisorRemark + (dbrOut.reasons.length ? `\n\nCBUAE Flags:\n${dbrOut.reasons.map((r, i) => `${i + 1}. ${r}`).join('\n')}` : ''),
                        },
                        {
                          heading: 'Step-by-Step CBUAE Calculation Breakdown',
                          rows: dbrOut.calculationSteps.map((s) => ({
                            label: s.step,
                            value: `${s.value} (${s.formula})`,
                          })),
                        },
                        {
                          heading: 'Final Handover Cash Breakdown',
                          rows: [
                            { label: 'Target Property Price', value: fmtAed(dbrIn.propertyPriceAed) },
                            { label: 'Approved / Recommended Loan', value: fmtAed(dbrOut.eligibleLoanAed) },
                            { label: 'Required Down Payment', value: fmtAed(dbrOut.downPaymentAed) },
                            { label: 'DLD Transfer Fee (4% + AED 580)', value: fmtAed(dbrOut.closingBreakdown.dldTransferFee) },
                            { label: 'Registration Trustee Fee', value: fmtAed(dbrOut.closingBreakdown.trusteeFee) },
                            { label: 'Mortgage Registration (0.25% + AED 290)', value: fmtAed(dbrOut.closingBreakdown.mortgageRegFee) },
                            { label: 'Bank Valuation & Arrangement Est.', value: fmtAed(dbrOut.closingBreakdown.bankValuationFee + dbrOut.closingBreakdown.bankArrangementFee) },
                            { label: 'TOTAL CASH REQUIRED AT HANDOVER', value: fmtAed(dbrOut.totalCashToCloseAed) },
                            { label: 'Estimated Monthly EMI', value: `${fmtAed(dbrOut.monthlyEmiAtRateAed)} / mo @ ${dbrOut.interestRatePct}%` },
                          ],
                        },
                      ],
                    })
                  }
                  className="bw-btn bw-btn-primary text-xs"
                >
                  <Printer size={13} /> Detailed Report &amp; Handover
                </button>
              </div>
            </div>

            <GlossyBlackCard className="lg:col-span-6 p-6 space-y-4" accent="dual">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-extrabold text-white">CBUAE Eligibility Verdict</h3>
                <StatusPill
                  label={
                    dbrOut.verdictStatus === 'Eligible'
                      ? 'CBUAE PASS (<=50% DBR)'
                      : dbrOut.verdictStatus === 'Partially Eligible (DBR Limited)'
                        ? 'PARTIAL · DBR LIMITED'
                        : 'ELIGIBILITY BROKEN (>50% DBR)'
                  }
                  tone={dbrOut.verdictStatus === 'Eligible' ? 'emerald' : dbrOut.verdictStatus === 'Partially Eligible (DBR Limited)' ? 'gold' : 'red'}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Recognized Monthly Income</div>
                  <div className="font-mono-num text-xl font-extrabold text-white mt-0.5">{fmtAed(effectiveMonthlyIncome)}</div>
                  <div className="text-[10px] text-slate-300">50% CBUAE Cap: {fmtAed(dbrOut.maxAllowedTotalDebtAed)}/mo</div>
                </div>
                <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Max Allowed Loan</div>
                  <div className="font-mono-num text-xl font-extrabold text-[var(--bw-primary-bright)] mt-0.5">{fmtAed(dbrOut.eligibleLoanAed, true)}</div>
                  <div className="text-[10px] text-slate-300">
                    Actual LTV {dbrOut.actualLtvPct}% (Cap {dbrOut.maxLtvPct}%) · {dbrOut.maxTenureYears} yrs
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Stressed DBR %</div>
                  <div className={`font-mono-num text-xl font-extrabold mt-0.5 ${dbrOut.stressedDbrPct > 50 ? 'text-[var(--bw-danger-soft)]' : 'text-[var(--bw-gold-soft)]'}`}>
                    {dbrOut.stressedDbrPct.toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-slate-300">
                    Existing {dbrOut.existingDbrPct}% · Full LTV {dbrOut.targetStressedDbrPct}%
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Monthly EMI ({dbrOut.interestRatePct}%)</div>
                  <div className="font-mono-num text-xl font-extrabold text-white mt-0.5">{fmtAed(dbrOut.monthlyEmiAtRateAed)}</div>
                  <div className="text-[10px] text-[var(--bw-primary-bright)]">
                    Room: {fmtAed(dbrOut.availableMortgageEmiAed)}/mo · CC 5%: {fmtAed(dbrOut.cardMonthlyLiabilityAed)}
                  </div>
                </div>
              </div>

              {/* Advisor Remark & Diagnostic Alerts (ALWAYS visible, especially when broken!) */}
              <div
                className={`rounded-xl p-3.5 text-xs border ${
                  dbrOut.verdictStatus === 'Eligible'
                    ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-100'
                    : dbrOut.verdictStatus === 'Partially Eligible (DBR Limited)'
                      ? 'bg-amber-950/50 border-amber-500/40 text-amber-100'
                      : 'bg-rose-950/60 border-rose-500/50 text-rose-100'
                }`}
              >
                <div className="font-extrabold uppercase tracking-wider text-[10px] mb-1">Advisor Remark &amp; Fix Guidance</div>
                <p className="leading-relaxed">{dbrOut.advisorRemark}</p>
                {dbrOut.reasons.length > 0 && (
                  <ul className="mt-2 list-disc ps-4 space-y-0.5 text-[11px] opacity-90">
                    {dbrOut.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                )}
              </div>
            </GlossyBlackCard>
          </div>

          {/* Detailed Step-by-Step Calculations + Final Handover Card (ALWAYS shown even when broken!) */}
          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bw-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold">Detailed Step-by-Step CBUAE Calculations</h3>
                {dbrOut.loanShortfallVsLtvAed > 0 && (
                  <StatusPill label={`LTV Gap: ${fmtAed(dbrOut.loanShortfallVsLtvAed)}`} tone="gold" />
                )}
              </div>
              <div className="divide-y divide-[var(--bw-line)]">
                {dbrOut.calculationSteps.map((s) => (
                  <div key={s.step} className="py-2.5 flex flex-wrap items-start justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-[var(--bw-ink)]">{s.step}</div>
                      <div className="text-[11px] text-[var(--bw-muted)] font-mono-num">{s.formula}</div>
                    </div>
                    <div className="font-mono-num font-extrabold text-[var(--bw-primary)] text-end">{s.value}</div>
                  </div>
                ))}
              </div>
              {(dbrOut.excessMonthlyDebtAed > 0 || dbrOut.loanShortfallVsLtvAed > 0) && (
                <div className="rounded-xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold-tint)] p-3 text-xs space-y-1">
                  <div className="font-extrabold text-[var(--bw-ink)]">Quick Remediation Numbers (to unlock Full {dbrOut.maxLtvPct}% LTV)</div>
                  <div className="grid sm:grid-cols-3 gap-2 font-mono-num text-[11.5px]">
                    <div>Reduce EMIs by: <strong>{fmtAed(dbrOut.excessMonthlyDebtAed)}/mo</strong></div>
                    <div>OR Cut CC Limits: <strong>{fmtAed(dbrOut.requiredCardLimitReductionAed)}</strong></div>
                    <div>OR Extra Income: <strong>{fmtAed(dbrOut.requiredExtraMonthlyIncomeAed)}/mo</strong></div>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bw-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold">Final Handover Cash Summary</h3>
                <StatusPill label={dbrOut.goldenVisaEligible ? 'Golden Visa >= 2M' : 'AED 0 Broker Fee'} tone="emerald" />
              </div>
              <dl className="divide-y divide-[var(--bw-line)] text-xs">
                {[
                  ['Target Property Price', fmtAed(dbrIn.propertyPriceAed), false],
                  ['Recommended Max Loan', fmtAed(dbrOut.eligibleLoanAed), true],
                  ['Required Down Payment', fmtAed(dbrOut.downPaymentAed), false],
                  ['DLD Transfer Fee (4% + 580)', fmtAed(dbrOut.closingBreakdown.dldTransferFee), false],
                  ['Registration Trustee Fee', fmtAed(dbrOut.closingBreakdown.trusteeFee), false],
                  ['Mortgage Registration (0.25% + 290)', fmtAed(dbrOut.closingBreakdown.mortgageRegFee), false],
                  ['Est. Valuation & Bank Arrangement', fmtAed(dbrOut.closingBreakdown.bankValuationFee + dbrOut.closingBreakdown.bankArrangementFee), false],
                  ['Total Cash Required at Handover', fmtAed(dbrOut.totalCashToCloseAed), true],
                  ['Est. Monthly EMI', `${fmtAed(dbrOut.monthlyEmiAtRateAed)} / mo`, true],
                ].map(([lbl, val, strong]) => (
                  <div key={String(lbl)} className="py-2 flex items-center justify-between gap-2">
                    <dt className={strong ? 'font-bold text-[var(--bw-ink)]' : 'text-[var(--bw-body)]'}>{lbl}</dt>
                    <dd className={`font-mono-num ${strong ? 'font-extrabold text-[var(--bw-primary)]' : 'font-semibold'}`}>{val}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      )}

      {/* 3. UPFRONT CASH-TO-CLOSE & DLD/ADM/SHARJAH/RAK */}
      {active === 'cash' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bw-card p-5 space-y-4">
            <h2 className="font-display text-base font-extrabold flex items-center gap-2">
              <Building2 size={16} className="text-[var(--bw-primary)]" /> UAE Upfront Cash-to-Close &amp; DLD Calculator
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="col-span-2 space-y-1">
                <span className="font-bold">Emirate Land Department</span>
                <select value={cashIn.emirate} onChange={(e) => setCashIn({ ...cashIn, emirate: e.target.value as UaeEmirate })} className={`${sel} font-bold`}>
                  <option>Dubai (DLD)</option>
                  <option>Abu Dhabi (ADM)</option>
                  <option>Sharjah (SRERD)</option>
                  <option>Ras Al Khaimah</option>
                </select>
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-bold">Property Price (AED)</span>
                <input type="number" value={cashIn.propertyPriceAed} onChange={(e) => setCashIn({ ...cashIn, propertyPriceAed: num(e.target.value) })} className={`${inp} font-bold`} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">LTV (%)</span>
                <input type="number" value={cashIn.ltvPct} onChange={(e) => setCashIn({ ...cashIn, ltvPct: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Fee Finance Added (%)</span>
                <input type="number" min={0} max={7} step="0.5" value={cashIn.feeFinancePct} onChange={(e) => setCashIn({ ...cashIn, feeFinancePct: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Bank PF (%)</span>
                <input type="number" step="0.05" value={cashIn.processingFeePct} onChange={(e) => setCashIn({ ...cashIn, processingFeePct: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Valuation Fee (AED)</span>
                <input type="number" value={cashIn.valuationFeeAed} onChange={(e) => setCashIn({ ...cashIn, valuationFeeAed: num(e.target.value) })} className={inp} />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-bold">Real Estate Agency Fee (% + 5% VAT)</span>
                <input type="number" step="0.25" value={cashIn.agencyFeePct} onChange={(e) => setCashIn({ ...cashIn, agencyFeePct: num(e.target.value) })} className={inp} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  copySummary(
                    `*Betterway Upfront Cash-to-Close (${cashIn.emirate})*\nProperty: ${fmtAed(cashIn.propertyPriceAed)} · LTV ${cashIn.ltvPct}%\nDown Payment: ${fmtAed(cashOut.downPaymentAed)}\nLand Dept & Trustee: ${fmtAed(cashOut.landDeptTransferFeeAed + cashOut.trusteeFeeAed)}\nMortgage Reg + Bank Fees: ${fmtAed(cashOut.mortgageRegFeeAed + cashOut.bankProcessingFeeAed + cashOut.valuationInclVatAed)}\nAgency Fee (+VAT): ${fmtAed(cashOut.agencyFeeInclVatAed)}\n*Net Cash on Transfer Day: ${fmtAed(cashOut.netUpfrontCashAed)}*`,
                  )
                }
                className="bw-btn bw-btn-obsidian flex-1 text-xs"
              >
                <Copy size={13} /> Copy WhatsApp
              </button>
              <button
                type="button"
                onClick={() =>
                  openBrandedExport({
                    filename: `Betterway_Cash_To_Close_${cashIn.emirate.replace(/[^A-Za-z0-9]+/g, '_')}`,
                    badge: 'UPFRONT CASH-TO-CLOSE SUMMARY',
                    title: `UAE Transfer & Cash-to-Close — ${cashIn.emirate}`,
                    subtitle: `Property ${fmtAed(cashIn.propertyPriceAed)} · ${cashIn.ltvPct}% LTV`,
                    metaPairs: [
                      { label: 'Emirate', value: cashIn.emirate },
                      { label: 'Property Price', value: fmtAed(cashIn.propertyPriceAed) },
                      { label: 'Base Mortgage Loan', value: `${fmtAed(cashOut.baseLoanAed)} (${cashIn.ltvPct}%)` },
                      { label: 'Net Cash Required at Handover', value: fmtAed(cashOut.netUpfrontCashAed) },
                    ],
                    sections: [
                      {
                        heading: 'Itemized Transfer & Closing Costs',
                        rows: [
                          { label: 'Down Payment', value: fmtAed(cashOut.downPaymentAed) },
                          { label: `${cashIn.emirate} Transfer Fee`, value: fmtAed(cashOut.landDeptTransferFeeAed) },
                          { label: 'Registration Trustee Fee', value: fmtAed(cashOut.trusteeFeeAed) },
                          { label: 'Mortgage Registration Fee', value: fmtAed(cashOut.mortgageRegFeeAed) },
                          { label: 'Bank Processing Fee (+5% VAT)', value: fmtAed(cashOut.bankProcessingFeeAed) },
                          { label: 'Bank Valuation Fee (incl. VAT)', value: fmtAed(cashOut.valuationInclVatAed) },
                          { label: 'Agency Fee (+5% VAT)', value: fmtAed(cashOut.agencyFeeInclVatAed) },
                          { label: 'Less: Fee Finance Rolled In', value: `- ${fmtAed(cashOut.feeFinanceAddedAed)}` },
                          { label: 'NET CASH REQUIRED ON TRANSFER DAY', value: fmtAed(cashOut.netUpfrontCashAed) },
                        ],
                      },
                    ],
                  })
                }
                className="bw-btn bw-btn-primary text-xs"
              >
                <Printer size={13} /> Corporate Export
              </button>
            </div>
          </div>

          <GlossyBlackCard className="lg:col-span-7 p-6 space-y-4" accent="gold">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10.5px] uppercase font-extrabold text-[var(--bw-gold-soft)]">Net Cash Required on Transfer Day</div>
                <div className="font-display text-3xl font-extrabold font-mono-num text-white mt-0.5">{fmtAed(cashOut.netUpfrontCashAed)}</div>
              </div>
              <StatusPill label="AED 0 Betterway Fee" tone="emerald" />
            </div>
            <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
              {[
                ['Down Payment', cashOut.downPaymentAed],
                [`${cashIn.emirate} Transfer Fee`, cashOut.landDeptTransferFeeAed],
                ['Registration Trustee Fee', cashOut.trusteeFeeAed],
                ['Mortgage Registration Fee', cashOut.mortgageRegFeeAed],
                ['Bank Processing Fee (+5% VAT)', cashOut.bankProcessingFeeAed],
                ['Bank Valuation Fee (incl. VAT)', cashOut.valuationInclVatAed],
                ['Agency Fee (if applicable +5% VAT)', cashOut.agencyFeeInclVatAed],
                ['Less: Fee Finance Rolled In', -cashOut.feeFinanceAddedAed],
              ].map(([lbl, amt]) => (
                <div key={String(lbl)} className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10">
                  <span className="text-slate-300">{lbl}</span>
                  <span className={`font-mono-num font-extrabold ${Number(amt) < 0 ? 'text-[var(--bw-primary-bright)]' : 'text-white'}`}>
                    {Number(amt) < 0 ? `- ${fmtAed(Math.abs(Number(amt)))}` : fmtAed(Number(amt))}
                  </span>
                </div>
              ))}
            </div>
          </GlossyBlackCard>
        </div>
      )}

      {/* 4. BUYOUT / REFINANCE & EQUITY RELEASE */}
      {active === 'buyout' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bw-card p-5 space-y-4">
            <h2 className="font-display text-base font-extrabold flex items-center gap-2">
              <RefreshCw size={16} className="text-[var(--bw-primary)]" /> Mortgage Buyout &amp; Equity Release Calculator
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold">Current Balance (AED)</span>
                <input type="number" value={buyoutIn.currentBalanceAed} onChange={(e) => setBuyoutIn({ ...buyoutIn, currentBalanceAed: num(e.target.value) })} className={`${inp} font-bold`} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Current Rate (%)</span>
                <input type="number" step="0.05" value={buyoutIn.currentRatePct} onChange={(e) => setBuyoutIn({ ...buyoutIn, currentRatePct: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">New UAE Bank Rate (%)</span>
                <input type="number" step="0.05" value={buyoutIn.newRatePct} onChange={(e) => setBuyoutIn({ ...buyoutIn, newRatePct: num(e.target.value) })} className={`${inp} font-bold`} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Remaining Tenure (Yrs)</span>
                <input type="number" min={1} max={25} value={buyoutIn.remainingYears} onChange={(e) => setBuyoutIn({ ...buyoutIn, remainingYears: Math.max(1, num(e.target.value)) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">New Tenure (Yrs)</span>
                <input type="number" min={1} max={25} value={buyoutIn.newTenureYears} onChange={(e) => setBuyoutIn({ ...buyoutIn, newTenureYears: Math.max(1, num(e.target.value)) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Cash-Out Equity (AED)</span>
                <input type="number" value={buyoutIn.equityReleaseAed} onChange={(e) => setBuyoutIn({ ...buyoutIn, equityReleaseAed: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Valuation Fee (AED)</span>
                <input type="number" value={buyoutIn.valuationFeeAed} onChange={(e) => setBuyoutIn({ ...buyoutIn, valuationFeeAed: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">New Bank PF (%)</span>
                <input type="number" step="0.05" value={buyoutIn.newProcessingFeePct} onChange={(e) => setBuyoutIn({ ...buyoutIn, newProcessingFeePct: num(e.target.value) })} className={inp} />
              </label>
            </div>
            <button
              type="button"
              onClick={() =>
                openBrandedExport({
                  filename: 'Betterway_Buyout_Refinance_Analysis',
                  badge: 'MORTGAGE BUYOUT & EQUITY RELEASE',
                  title: 'UAE Mortgage Refinance & Break-Even Analysis',
                  subtitle: `Switch from ${buyoutIn.currentRatePct}% to ${buyoutIn.newRatePct}% · Balance ${fmtAed(buyoutIn.currentBalanceAed)}`,
                  sections: [
                    {
                      heading: 'Buyout & Switching Cost Summary',
                      rows: [
                        { label: 'Current Monthly EMI', value: `${fmtAed(buyoutOut.oldEmiAed)} @ ${buyoutIn.currentRatePct}%` },
                        { label: 'Pure Buyout New EMI', value: `${fmtAed(buyoutOut.pureBuyoutEmiAed)} @ ${buyoutIn.newRatePct}%` },
                        { label: 'Monthly Saving (Pure Buyout)', value: fmtAed(buyoutOut.monthlyPureSavingAed) },
                        { label: 'New Loan with Equity Release', value: `${fmtAed(buyoutOut.newLoanAed)} · EMI ${fmtAed(buyoutOut.newEmiAed)}/mo` },
                        { label: 'CBUAE Early Settlement Cap (1% / 10k+VAT)', value: fmtAed(buyoutOut.earlySettlementFeeAed) },
                        { label: 'DLD Mortgage Re-Reg + Trustee + Valuation + PF', value: fmtAed(buyoutOut.totalSwitchingCostAed - buyoutOut.earlySettlementFeeAed) },
                        { label: 'Total Switching Cost', value: fmtAed(buyoutOut.totalSwitchingCostAed) },
                        { label: 'Break-Even Period', value: buyoutOut.breakEvenMonths > 0 ? `${buyoutOut.breakEvenMonths} Months` : 'No Monthly Saving' },
                        { label: '5-Year Net Savings', value: fmtAed(buyoutOut.fiveYearNetSavingsAed) },
                      ],
                    },
                  ],
                })
              }
              className="bw-btn bw-btn-primary w-full text-xs"
            >
              <Printer size={13} /> Corporate Export (PDF / Word / Image)
            </button>
          </div>

          <GlossyBlackCard className="lg:col-span-7 p-6 space-y-4" accent="emerald">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase font-bold text-slate-400">Monthly Saving (Pure Buyout)</div>
                <div className={`font-mono-num text-xl font-extrabold mt-0.5 ${buyoutOut.monthlyPureSavingAed > 0 ? 'text-[var(--bw-primary-bright)]' : 'text-[var(--bw-danger-soft)]'}`}>
                  {fmtAed(buyoutOut.monthlyPureSavingAed)}/mo
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase font-bold text-slate-400">Break-Even Time</div>
                <div className="font-mono-num text-xl font-extrabold text-[var(--bw-gold-soft)] mt-0.5">
                  {buyoutOut.monthlyPureSavingAed > 0 ? `${buyoutOut.breakEvenMonths} Months` : 'No Saving'}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase font-bold text-slate-400">5-Year Net Savings</div>
                <div className="font-mono-num text-xl font-extrabold text-white mt-0.5">{fmtAed(buyoutOut.fiveYearNetSavingsAed)}</div>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-2.5 text-xs pt-2 border-t border-white/10">
              <div className="flex justify-between"><span>Old EMI ({buyoutIn.currentRatePct}%):</span><strong className="font-mono-num">{fmtAed(buyoutOut.oldEmiAed)}</strong></div>
              <div className="flex justify-between"><span>New EMI (w/ Equity {fmtAed(buyoutIn.equityReleaseAed, true)}):</span><strong className="font-mono-num text-[var(--bw-primary-bright)]">{fmtAed(buyoutOut.newEmiAed)}</strong></div>
              <div className="flex justify-between"><span>CBUAE Early Settlement Cap:</span><strong className="font-mono-num">{fmtAed(buyoutOut.earlySettlementFeeAed)}</strong></div>
              <div className="flex justify-between"><span>DLD Re-Reg + Trustee ({fmtAed(buyoutOut.trusteeFeeAed)}):</span><strong className="font-mono-num">{fmtAed(buyoutOut.dldMortgageReRegAed + buyoutOut.trusteeFeeAed)}</strong></div>
              <div className="flex justify-between sm:col-span-2"><span>Total Switching Cost (All-In):</span><strong className="font-mono-num text-[var(--bw-gold-soft)]">{fmtAed(buyoutOut.totalSwitchingCostAed)}</strong></div>
            </div>
          </GlossyBlackCard>
        </div>
      )}

      {/* 5. PARTIAL PREPAYMENT & LUMP-SUM INTEREST SAVER */}
      {active === 'prepay' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bw-card p-5 space-y-4">
            <h2 className="font-display text-base font-extrabold flex items-center gap-2">
              <PiggyBank size={16} className="text-[var(--bw-primary)]" /> Annual Partial Settlement &amp; Lump-Sum Saver
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold">Loan Amount (AED)</span>
                <input type="number" value={prepayIn.loanAed} onChange={(e) => setPrepayIn({ ...prepayIn, loanAed: num(e.target.value) })} className={`${inp} font-bold`} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Interest Rate (%)</span>
                <input type="number" step="0.05" value={prepayIn.annualRatePct} onChange={(e) => setPrepayIn({ ...prepayIn, annualRatePct: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Tenure (Years)</span>
                <input type="number" min={1} max={25} value={prepayIn.tenureYears} onChange={(e) => setPrepayIn({ ...prepayIn, tenureYears: Math.max(1, num(e.target.value)) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Lump-Sum Year</span>
                <input type="number" min={1} max={25} value={prepayIn.lumpSumYear} onChange={(e) => setPrepayIn({ ...prepayIn, lumpSumYear: Math.max(1, num(e.target.value)) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Annual Free Prepayment (AED/yr)</span>
                <input type="number" value={prepayIn.annualExtraPaymentAed} onChange={(e) => setPrepayIn({ ...prepayIn, annualExtraPaymentAed: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">One-Time Lump Sum (AED)</span>
                <input type="number" value={prepayIn.oneTimeLumpSumAed} onChange={(e) => setPrepayIn({ ...prepayIn, oneTimeLumpSumAed: num(e.target.value) })} className={inp} />
              </label>
            </div>
            <button
              type="button"
              onClick={() =>
                openBrandedExport({
                  filename: 'Betterway_Prepayment_Interest_Saver',
                  badge: 'PARTIAL PREPAYMENT ANALYSIS',
                  title: 'UAE Mortgage Prepayment & Interest Savings Plan',
                  subtitle: `Loan ${fmtAed(prepayIn.loanAed)} @ ${prepayIn.annualRatePct}% over ${prepayIn.tenureYears} yrs`,
                  sections: [
                    {
                      heading: 'Prepayment Impact Summary',
                      rows: [
                        { label: 'Original Monthly EMI', value: fmtAed(prepayOut.baseEmi) },
                        { label: 'Baseline Total Interest', value: fmtAed(prepayOut.baseTotalInterestAed) },
                        { label: 'New Total Interest', value: fmtAed(prepayOut.newTotalInterestAed) },
                        { label: 'Total Interest Saved', value: fmtAed(prepayOut.interestSavedAed) },
                        { label: 'Time Cut Off Mortgage', value: `${prepayOut.yearsSaved} Years (${prepayOut.monthsSaved} months)` },
                        { label: 'New Payoff Horizon', value: `${prepayOut.newPayoffYears} Years` },
                      ],
                    },
                  ],
                })
              }
              className="bw-btn bw-btn-primary w-full text-xs"
            >
              <Printer size={13} /> Corporate Export
            </button>
          </div>

          <GlossyBlackCard className="lg:col-span-7 p-6 grid sm:grid-cols-3 gap-4 items-center" accent="emerald">
            <div>
              <div className="text-[10.5px] uppercase font-bold text-slate-400">Total Interest Saved</div>
              <div className="font-display text-2xl font-extrabold font-mono-num text-[var(--bw-primary-bright)] mt-1">{fmtAed(prepayOut.interestSavedAed)}</div>
              <div className="text-[11px] text-slate-300">Base: {fmtAed(prepayOut.baseTotalInterestAed, true)}</div>
            </div>
            <div>
              <div className="text-[10.5px] uppercase font-bold text-slate-400">Time Cut Off Mortgage</div>
              <div className="font-display text-2xl font-extrabold font-mono-num text-[var(--bw-gold-soft)] mt-1">{prepayOut.yearsSaved} Years</div>
              <div className="text-[11px] text-slate-300">({prepayOut.monthsSaved} months saved)</div>
            </div>
            <div>
              <div className="text-[10.5px] uppercase font-bold text-slate-400">New Payoff Horizon</div>
              <div className="font-display text-2xl font-extrabold font-mono-num text-white mt-1">{prepayOut.newPayoffYears} Years</div>
              <div className="text-[11px] text-slate-300">vs {prepayIn.tenureYears} yrs original</div>
            </div>
          </GlossyBlackCard>
        </div>
      )}

      {/* 6. RENT VS BUY DUBAI */}
      {active === 'rentbuy' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bw-card p-5 space-y-4">
            <h2 className="font-display text-base font-extrabold flex items-center gap-2">
              <Home size={16} className="text-[var(--bw-primary)]" /> Dubai Rent vs Buy Wealth Break-Even
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold">Current Annual Rent (AED)</span>
                <input type="number" value={rvbIn.annualRentAed} onChange={(e) => setRvbIn({ ...rvbIn, annualRentAed: num(e.target.value) })} className={`${inp} font-bold`} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Property Price (AED)</span>
                <input type="number" value={rvbIn.propertyPriceAed} onChange={(e) => setRvbIn({ ...rvbIn, propertyPriceAed: num(e.target.value) })} className={`${inp} font-bold`} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Stay Horizon (Years)</span>
                <input type="number" min={1} max={25} value={rvbIn.horizonYears} onChange={(e) => setRvbIn({ ...rvbIn, horizonYears: Math.max(1, num(e.target.value)) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Appreciation (% p.a.)</span>
                <input type="number" step="0.5" value={rvbIn.annualAppreciationPct} onChange={(e) => setRvbIn({ ...rvbIn, annualAppreciationPct: Number(e.target.value) || 0 })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Mortgage LTV (%)</span>
                <input type="number" min={10} max={85} value={rvbIn.ltvPct} onChange={(e) => setRvbIn({ ...rvbIn, ltvPct: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Interest Rate (%)</span>
                <input type="number" step="0.05" value={rvbIn.interestRatePct} onChange={(e) => setRvbIn({ ...rvbIn, interestRatePct: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Rent Growth (% p.a.)</span>
                <input type="number" step="0.5" value={rvbIn.annualRentGrowthPct} onChange={(e) => setRvbIn({ ...rvbIn, annualRentGrowthPct: Number(e.target.value) || 0 })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Service Charge (AED/yr)</span>
                <input type="number" value={rvbIn.annualServiceChargeAed} onChange={(e) => setRvbIn({ ...rvbIn, annualServiceChargeAed: num(e.target.value) })} className={inp} />
              </label>
            </div>
            <button
              type="button"
              onClick={() =>
                openBrandedExport({
                  filename: 'Betterway_Dubai_Rent_vs_Buy_Report',
                  badge: 'DUBAI RENT VS BUY ANALYSIS',
                  title: 'Dubai Rent vs Buy Wealth Comparison',
                  subtitle: `${rvbIn.horizonYears}-Year Horizon · ${rvbOut.verdict}`,
                  sections: [
                    {
                      heading: 'Comparison Results',
                      rows: [
                        { label: 'Verdict', value: rvbOut.verdict },
                        { label: 'Break-Even Year', value: rvbOut.breakEvenLabel },
                        { label: `Total Rent Paid (${rvbIn.horizonYears}Y)`, value: fmtAed(rvbOut.totalRentPaidAed) },
                        { label: 'Monthly Mortgage EMI', value: fmtAed(rvbOut.emiAed) },
                        { label: 'Projected Future Property Value', value: fmtAed(rvbOut.futurePropertyValAed) },
                        { label: 'Remaining Loan Balance', value: fmtAed(rvbOut.remainingLoanAed) },
                        { label: 'Net Home Equity Built', value: fmtAed(rvbOut.netEquityBuiltAed) },
                        { label: 'Net Wealth Advantage of Buying', value: fmtAed(rvbOut.buyNetAdvantageAed) },
                      ],
                    },
                  ],
                })
              }
              className="bw-btn bw-btn-primary w-full text-xs"
            >
              <Printer size={13} /> Corporate Export
            </button>
          </div>

          <GlossyBlackCard className="lg:col-span-7 p-6 space-y-4" accent="dual">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-extrabold text-white">{rvbOut.verdict}</h3>
              <StatusPill label={`Break-Even: ${rvbOut.breakEvenLabel}`} tone={rvbOut.breakEvenYear > 0 ? 'gold' : 'red'} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase font-bold text-slate-400">{rvbIn.horizonYears}Y Rent Sunk</div>
                <div className="font-mono-num text-lg font-extrabold text-[var(--bw-danger-soft)] mt-0.5">{fmtAed(rvbOut.totalRentPaidAed, true)}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase font-bold text-slate-400">Net Home Equity Built</div>
                <div className="font-mono-num text-lg font-extrabold text-[var(--bw-primary-bright)] mt-0.5">{fmtAed(rvbOut.netEquityBuiltAed, true)}</div>
              </div>
              <div className="p-3.5 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase font-bold text-slate-400">Monthly EMI</div>
                <div className="font-mono-num text-lg font-extrabold text-[var(--bw-gold-soft)] mt-0.5">{fmtAed(rvbOut.emiAed)}</div>
              </div>
            </div>
            <div className="flex justify-between text-xs text-slate-300 pt-2 border-t border-white/10">
              <span>Net Wealth Advantage (Buy vs Rent):</span>
              <strong className={`font-mono-num ${rvbOut.buyNetAdvantageAed >= 0 ? 'text-[var(--bw-primary-bright)]' : 'text-[var(--bw-danger-soft)]'}`}>
                {fmtAed(rvbOut.buyNetAdvantageAed)}
              </strong>
            </div>
          </GlossyBlackCard>
        </div>
      )}

      {/* 7. OFF-PLAN (50% LTV) VS READY (80% LTV) */}
      {active === 'offplan' && (
        <div className="space-y-4">
          <div className="bw-card p-5 grid sm:grid-cols-4 gap-3 text-xs items-end">
            <label className="space-y-1">
              <span className="font-bold">Property Price (AED)</span>
              <input type="number" value={offplanPrice} onChange={(e) => setOffplanPrice(num(e.target.value))} className={`${inp} font-bold`} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Off-Plan Rate (%)</span>
              <input type="number" step="0.05" value={offplanRate} onChange={(e) => setOffplanRate(num(e.target.value))} className={inp} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Ready Resale Rate (%)</span>
              <input type="number" step="0.05" value={readyRate} onChange={(e) => setReadyRate(num(e.target.value))} className={inp} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Tenure (Years)</span>
              <div className="flex gap-2">
                <input type="number" min={1} max={25} value={offplanTenure} onChange={(e) => setOffplanTenure(Math.max(1, num(e.target.value)))} className={inp} />
                <button
                  type="button"
                  onClick={() =>
                    openBrandedExport({
                      filename: 'Betterway_OffPlan_vs_Ready_Comparison',
                      badge: 'OFF-PLAN VS READY COMPARISON',
                      title: 'CBUAE Off-Plan (50% LTV) vs Ready (80% LTV) Comparison',
                      subtitle: `Property ${fmtAed(offplanPrice)} · ${offplanTenure}Y Tenure`,
                      sections: [
                        {
                          heading: 'Off-Plan (50% CBUAE Cap)',
                          rows: [
                            { label: 'Max Mortgage (50% LTV)', value: fmtAed(offplanEmi.loanAed) },
                            { label: 'Total Cash Required (50% Down + Oqood & Fees)', value: fmtAed(offplanCash.netUpfrontCashAed) },
                            { label: `Monthly EMI (@ ${offplanRate}%)`, value: `${fmtAed(offplanEmi.fixedEmiAed)} / mo` },
                          ],
                        },
                        {
                          heading: 'Ready Property (80% Expat Cap)',
                          rows: [
                            { label: 'Max Mortgage (80% LTV)', value: fmtAed(readyEmi.loanAed) },
                            { label: 'Total Cash Required (20% Down + DLD & Fees)', value: fmtAed(readyCash.netUpfrontCashAed) },
                            { label: `Monthly EMI (@ ${readyRate}%)`, value: `${fmtAed(readyEmi.fixedEmiAed)} / mo` },
                          ],
                        },
                      ],
                    })
                  }
                  className="bw-btn bw-btn-primary text-xs shrink-0 px-3"
                >
                  <Printer size={13} /> Export
                </button>
              </div>
            </label>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <GlossyBlackCard className="p-6 space-y-2.5" accent="gold">
              <StatusPill label="CBUAE Off-Plan Cap: 50% LTV" tone="gold" />
              <h3 className="font-display text-lg font-extrabold text-white">Off-Plan Construction / Handover</h3>
              <div className="text-xs text-slate-300 space-y-1.5 pt-1">
                <div className="flex justify-between"><span>Buyer Cash Required (50% + Oqood &amp; Bank Fees):</span><strong className="font-mono-num text-[var(--bw-gold-soft)]">{fmtAed(offplanCash.netUpfrontCashAed)}</strong></div>
                <div className="flex justify-between"><span>Max Bank Mortgage (50% LTV):</span><strong className="font-mono-num text-white">{fmtAed(offplanEmi.loanAed)}</strong></div>
                <div className="flex justify-between"><span>Est. Monthly EMI ({offplanTenure}Y @ {offplanRate}%):</span><strong className="font-mono-num text-[var(--bw-primary-bright)]">{fmtAed(offplanEmi.fixedEmiAed)}/mo</strong></div>
              </div>
            </GlossyBlackCard>
            <GlossyBlackCard className="p-6 space-y-2.5" accent="emerald">
              <StatusPill label="CBUAE Ready Cap: 80% LTV Expat" tone="emerald" />
              <h3 className="font-display text-lg font-extrabold text-white">Ready Resale / Secondary</h3>
              <div className="text-xs text-slate-300 space-y-1.5 pt-1">
                <div className="flex justify-between"><span>Buyer Cash Required (20% + DLD, Trustee &amp; Fees):</span><strong className="font-mono-num text-[var(--bw-primary-bright)]">{fmtAed(readyCash.netUpfrontCashAed)}</strong></div>
                <div className="flex justify-between"><span>Max Bank Mortgage (80% LTV):</span><strong className="font-mono-num text-white">{fmtAed(readyEmi.loanAed)}</strong></div>
                <div className="flex justify-between"><span>Est. Monthly EMI ({offplanTenure}Y @ {readyRate}%):</span><strong className="font-mono-num text-[var(--bw-gold-soft)]">{fmtAed(readyEmi.fixedEmiAed)}/mo</strong></div>
              </div>
            </GlossyBlackCard>
          </div>
        </div>
      )}

      {/* 8. RENTAL YIELD & DSCR */}
      {active === 'yield' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bw-card p-5 space-y-4">
            <h2 className="font-display text-base font-extrabold flex items-center gap-2">
              <TrendingUp size={16} className="text-[var(--bw-primary)]" /> Buy-to-Let Rental Yield &amp; Investor DSCR
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold">Purchase Price (AED)</span>
                <input type="number" value={yieldIn.propertyPriceAed} onChange={(e) => setYieldIn({ ...yieldIn, propertyPriceAed: num(e.target.value) })} className={`${inp} font-bold`} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Annual Rent (AED)</span>
                <input type="number" value={yieldIn.annualRentAed} onChange={(e) => setYieldIn({ ...yieldIn, annualRentAed: num(e.target.value) })} className={`${inp} font-bold`} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Unit Size (Sq.Ft)</span>
                <input type="number" value={yieldIn.sizeSqft} onChange={(e) => setYieldIn({ ...yieldIn, sizeSqft: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Service Charge (AED/sqft)</span>
                <input type="number" value={yieldIn.serviceChargePerSqftAed} onChange={(e) => setYieldIn({ ...yieldIn, serviceChargePerSqftAed: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">LTV (%)</span>
                <input type="number" min={0} max={85} value={yieldIn.ltvPct} onChange={(e) => setYieldIn({ ...yieldIn, ltvPct: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Interest Rate (%)</span>
                <input type="number" step="0.05" value={yieldIn.interestRatePct} onChange={(e) => setYieldIn({ ...yieldIn, interestRatePct: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Tenure (Years)</span>
                <input type="number" min={1} max={25} value={yieldIn.tenureYears} onChange={(e) => setYieldIn({ ...yieldIn, tenureYears: Math.max(1, num(e.target.value)) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Vacancy &amp; Maint. (%)</span>
                <input type="number" min={0} max={50} value={yieldIn.vacancyAndMaintPct} onChange={(e) => setYieldIn({ ...yieldIn, vacancyAndMaintPct: num(e.target.value) })} className={inp} />
              </label>
            </div>
            <button
              type="button"
              onClick={() =>
                openBrandedExport({
                  filename: 'Betterway_BuyToLet_Yield_DSCR',
                  badge: 'BUY-TO-LET INVESTOR REPORT',
                  title: 'UAE Rental Yield, Cashflow & DSCR Report',
                  subtitle: `${fmtAed(yieldIn.propertyPriceAed)} · Rent ${fmtAed(yieldIn.annualRentAed)}/yr`,
                  sections: [
                    {
                      heading: 'Investor Metrics',
                      rows: [
                        { label: 'Gross Rental Yield', value: `${yieldOut.grossYieldPct}%` },
                        { label: 'Net Rental Yield', value: `${yieldOut.netYieldPct}%` },
                        { label: 'Annual Service Charge', value: fmtAed(yieldOut.annualServiceChargeAed) },
                        { label: 'Net Operating Income (NOI)', value: fmtAed(yieldOut.netOperatingIncomeAed) },
                        { label: 'Monthly Mortgage EMI', value: fmtAed(yieldOut.monthlyEmiAed) },
                        { label: 'Monthly Net Cashflow', value: fmtAed(yieldOut.monthlyNetCashflowAed) },
                        { label: 'Cash-on-Cash ROI', value: `${yieldOut.cashOnCashRoiPct}%` },
                        { label: 'Debt Service Coverage Ratio (DSCR)', value: `${yieldOut.dscr}x (${yieldOut.dscrVerdict})` },
                      ],
                    },
                  ],
                })
              }
              className="bw-btn bw-btn-primary w-full text-xs"
            >
              <Printer size={13} /> Corporate Export
            </button>
          </div>

          <GlossyBlackCard className="lg:col-span-7 p-6 space-y-4" accent="emerald">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-extrabold text-white">Investor Return Metrics</h3>
              <StatusPill label={`DSCR ${yieldOut.dscr}x · ${yieldOut.dscrVerdict}`} tone={yieldOut.dscr >= 1.25 ? 'emerald' : 'gold'} />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase text-slate-400 font-bold">Gross Yield</div>
                <div className="font-mono-num text-xl font-extrabold text-[var(--bw-primary-bright)]">{yieldOut.grossYieldPct}%</div>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase text-slate-400 font-bold">Net Yield</div>
                <div className="font-mono-num text-xl font-extrabold text-[var(--bw-gold-soft)]">{yieldOut.netYieldPct}%</div>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase text-slate-400 font-bold">Monthly Cashflow</div>
                <div className={`font-mono-num text-xl font-extrabold ${yieldOut.monthlyNetCashflowAed >= 0 ? 'text-[var(--bw-primary-bright)]' : 'text-[var(--bw-danger-soft)]'}`}>
                  {fmtAed(yieldOut.monthlyNetCashflowAed)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase text-slate-400 font-bold">Cash-on-Cash ROI</div>
                <div className="font-mono-num text-xl font-extrabold text-white">{yieldOut.cashOnCashRoiPct}%</div>
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-2 text-xs text-slate-300 pt-2 border-t border-white/10 font-mono-num">
              <div>NOI: <strong className="text-white">{fmtAed(yieldOut.netOperatingIncomeAed)}/yr</strong></div>
              <div>Loan EMI: <strong className="text-white">{fmtAed(yieldOut.monthlyEmiAed)}/mo</strong></div>
              <div>Service Chg: <strong className="text-white">{fmtAed(yieldOut.annualServiceChargeAed)}/yr</strong></div>
            </div>
          </GlossyBlackCard>
        </div>
      )}

      {/* 9. EIBOR RATE SHOCK SIMULATOR */}
      {active === 'shock' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bw-card p-5 space-y-3 text-xs">
            <h2 className="font-display text-base font-extrabold flex items-center gap-2">
              <Activity size={16} className="text-[var(--bw-primary)]" /> Fixed vs EIBOR Rate Shock
            </h2>
            <label className="block space-y-1">
              <span className="font-bold">Loan Amount (AED)</span>
              <input type="number" value={shockIn.loanAed} onChange={(e) => setShockIn({ ...shockIn, loanAed: num(e.target.value) })} className={`${inp} font-bold`} />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="font-bold">Tenure (Yrs)</span>
                <input type="number" min={1} max={25} value={shockIn.tenureYears} onChange={(e) => setShockIn({ ...shockIn, tenureYears: Math.max(1, num(e.target.value)) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Fixed Rate (%)</span>
                <input type="number" step="0.05" value={shockIn.fixedRatePct} onChange={(e) => setShockIn({ ...shockIn, fixedRatePct: num(e.target.value) })} className={inp} />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="font-bold">3M EIBOR (%)</span>
                <input type="number" step="0.01" value={shockIn.eibor3mPct} onChange={(e) => setShockIn({ ...shockIn, eibor3mPct: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Bank Margin (%)</span>
                <input type="number" step="0.05" value={shockIn.bankMarginPct} onChange={(e) => setShockIn({ ...shockIn, bankMarginPct: num(e.target.value) })} className={inp} />
              </label>
            </div>
            <button
              type="button"
              onClick={() =>
                openBrandedExport({
                  filename: 'Betterway_EIBOR_Rate_Shock',
                  badge: 'EIBOR STRESS TEST',
                  title: 'Fixed vs Variable EIBOR Rate Shock Analysis',
                  subtitle: `Loan ${fmtAed(shockIn.loanAed)} · Fixed ${shockIn.fixedRatePct}% vs 3M EIBOR ${shockIn.eibor3mPct}% + ${shockIn.bankMarginPct}%`,
                  sections: [
                    {
                      heading: `Scenarios vs Fixed EMI (${fmtAed(shockOut.fixedEmi)}/mo)`,
                      rows: shockOut.scenarios.map((s) => ({
                        label: `${s.label} (${s.ratePct}%)`,
                        value: `EMI ${fmtAed(s.emiAed)}/mo · Diff ${s.monthlyDiffVsFixedAed >= 0 ? '+' : ''}${fmtAed(s.monthlyDiffVsFixedAed)}/mo · 3Y Impact ${fmtAed(s.threeYearDiffAed)}`,
                      })),
                    },
                  ],
                })
              }
              className="bw-btn bw-btn-primary w-full text-xs"
            >
              <Printer size={13} /> Corporate Export
            </button>
          </div>
          <div className="lg:col-span-8 bw-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--bw-line)] flex flex-wrap items-center justify-between gap-2">
              <span className="font-display text-sm font-extrabold">Scenario Comparison vs Fixed EMI ({fmtAed(shockOut.fixedEmi)}/mo)</span>
              <StatusPill label={`Current Var: ${shockOut.baseVarRate}%`} tone="navy" />
            </div>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-xs">
              <thead>
                <tr className="bg-[var(--bw-panel)] text-white text-[10px]">
                  <th className="py-2.5 px-4 text-start">EIBOR Scenario</th>
                  <th className="py-2.5 px-3 text-center">Effective Rate</th>
                  <th className="py-2.5 px-3 text-end">Monthly EMI</th>
                  <th className="py-2.5 px-3 text-end">Monthly Diff vs Fixed</th>
                  <th className="py-2.5 px-4 text-end">3-Year Cost Diff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bw-line)] font-mono-num">
                {shockOut.scenarios.map((s) => (
                  <tr key={s.label} className="hover:bg-[var(--bw-hover)]">
                    <td className="py-3 px-4 font-sans font-bold">{s.label}</td>
                    <td className="py-3 px-3 text-center font-bold">{s.ratePct}%</td>
                    <td className="py-3 px-3 text-end font-extrabold">{fmtAed(s.emiAed)}</td>
                    <td className={`py-3 px-3 text-end font-bold ${s.monthlyDiffVsFixedAed <= 0 ? 'text-[var(--bw-primary)]' : 'text-[var(--bw-danger)]'}`}>
                      {s.monthlyDiffVsFixedAed >= 0 ? `+${fmtAed(s.monthlyDiffVsFixedAed)}` : fmtAed(s.monthlyDiffVsFixedAed)}
                    </td>
                    <td className="py-3 px-4 text-end font-bold">{fmtAed(s.threeYearDiffAed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}

      {/* 10. CREDIT CARD LIMIT OPTIMIZER */}
      {active === 'cc' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bw-card p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-extrabold flex items-center gap-2">
                <CreditCard size={16} className="text-[var(--bw-primary)]" /> Credit Card Limit Optimizer (CBUAE 5% Rule)
              </h2>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-[11px] font-bold">
                  <span>Stress %:</span>
                  <input type="number" step="0.05" value={ccStressRate} onChange={(e) => setCcStressRate(num(e.target.value))} className="w-16 h-7 px-2 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] font-mono-num" />
                </label>
                <button
                  type="button"
                  onClick={() => setCcRows((prev) => [...prev, { bank: `Card ${prev.length + 1}`, oldLimitAed: 20_000, newLimitAed: 0 }])}
                  className="bw-btn bw-btn-outline text-[11px] min-h-[30px] px-2.5 py-1"
                >
                  <Plus size={12} /> Add Card
                </button>
              </div>
            </div>

            <div className="grid grid-cols-[1.3fr_1fr_1fr_auto] gap-2 text-[11px] font-bold text-[var(--bw-muted)] px-1">
              <span>Bank / Card Name</span>
              <span>Current Limit (AED)</span>
              <span>Target Limit (AED)</span>
              <span />
            </div>

            {ccRows.map((c, idx) => (
              <div key={idx} className="grid grid-cols-[1.3fr_1fr_1fr_auto] gap-2 items-center">
                <input
                  value={c.bank}
                  onChange={(e) => setCcRows((prev) => prev.map((x, i) => (i === idx ? { ...x, bank: e.target.value } : x)))}
                  className={sel}
                />
                <input
                  type="number"
                  value={c.oldLimitAed}
                  onChange={(e) => setCcRows((prev) => prev.map((x, i) => (i === idx ? { ...x, oldLimitAed: num(e.target.value) } : x)))}
                  className={inp}
                />
                <input
                  type="number"
                  value={c.newLimitAed}
                  onChange={(e) => setCcRows((prev) => prev.map((x, i) => (i === idx ? { ...x, newLimitAed: Math.min(x.oldLimitAed, num(e.target.value)) } : x)))}
                  className="h-9 px-3 rounded-xl border border-[var(--bw-primary)] bg-[var(--bw-primary-tint)]/50 font-mono-num font-bold text-xs"
                />
                <button
                  type="button"
                  onClick={() => setCcRows((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Remove card"
                  className="grid size-8 place-items-center rounded-full border border-[var(--bw-line)] text-[var(--bw-muted)] hover:text-[var(--bw-danger)] cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
          <GlossyBlackCard className="lg:col-span-5 p-6 space-y-4" accent="emerald">
            <div>
              <div className="text-[10.5px] uppercase font-bold text-slate-400">Extra Mortgage Capacity Unlocked</div>
              <div className="font-display text-3xl font-extrabold font-mono-num text-[var(--bw-primary-bright)] mt-1">{fmtAed(ccOut.extraMortgageCapacityAed)}</div>
            </div>
            <div className="text-xs text-slate-300 space-y-1.5 pt-2 border-t border-white/10">
              <div className="flex justify-between"><span>Current Total CC Limits:</span><strong className="font-mono-num text-white">{fmtAed(ccOut.oldTotal)}</strong></div>
              <div className="flex justify-between"><span>Target Total CC Limits:</span><strong className="font-mono-num text-white">{fmtAed(ccOut.newTotal)}</strong></div>
              <div className="flex justify-between"><span>Total CC Limit Reduced:</span><strong className="font-mono-num text-[var(--bw-primary-bright)]">{fmtAed(ccOut.limitReduced)}</strong></div>
              <div className="flex justify-between"><span>Monthly DBR Freed (5%):</span><strong className="font-mono-num text-[var(--bw-gold-soft)]">{fmtAed(ccOut.monthlyDbrFreedAed)}/mo</strong></div>
            </div>
            <button
              type="button"
              onClick={() =>
                openBrandedExport({
                  filename: 'Betterway_CC_DBR_Optimization_Plan',
                  badge: 'CREDIT CARD DBR OPTIMIZATION PLAN',
                  title: 'Credit Card Limit Reduction Action Plan',
                  subtitle: `Unlocks ${fmtAed(ccOut.extraMortgageCapacityAed)} extra borrowing power @ ${ccStressRate}% stress`,
                  sections: [
                    {
                      heading: 'Card-by-Card Reduction Plan',
                      rows: ccRows.map((c) => ({
                        label: c.bank,
                        value: `${fmtAed(c.oldLimitAed)} → ${fmtAed(c.newLimitAed)} (Reduce by ${fmtAed(Math.max(0, c.oldLimitAed - c.newLimitAed))})`,
                      })),
                    },
                    {
                      heading: 'Total CBUAE DBR Impact',
                      rows: [
                        { label: 'Total Limit Reduced', value: fmtAed(ccOut.limitReduced) },
                        { label: 'Monthly DBR Freed (5% Rule)', value: `${fmtAed(ccOut.monthlyDbrFreedAed)} / mo` },
                        { label: 'Extra Mortgage Capacity Unlocked', value: fmtAed(ccOut.extraMortgageCapacityAed) },
                      ],
                    },
                  ],
                })
              }
              className="bw-btn bw-btn-primary w-full text-xs"
            >
              <Printer size={13} /> Corporate Export
            </button>
          </GlossyBlackCard>
        </div>
      )}

      {/* 11. ADVISOR PRO TOOLS (BANK DSA SPLIT + GOLDEN VISA + MAX AGE TENURE) */}
      {active === 'advisor' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bw-card p-5 space-y-4">
            <h2 className="font-display text-base font-extrabold flex items-center gap-2">
              <Award size={16} className="text-[var(--bw-primary)]" /> Bank DSA Payout, Golden Visa &amp; Max Tenure Checker
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold">Property Value (AED)</span>
                <input type="number" value={advIn.propertyPriceAed} onChange={(e) => setAdvIn({ ...advIn, propertyPriceAed: num(e.target.value) })} className={`${inp} font-bold`} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Disbursed Loan (AED)</span>
                <input type="number" value={advIn.loanAmountAed} onChange={(e) => setAdvIn({ ...advIn, loanAmountAed: num(e.target.value) })} className={`${inp} font-bold`} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Client Age (Yrs)</span>
                <input type="number" value={advIn.ageYears} onChange={(e) => setAdvIn({ ...advIn, ageYears: num(e.target.value) })} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Profile</span>
                <select value={advIn.employment} onChange={(e) => setAdvIn({ ...advIn, employment: e.target.value as 'Salaried' | 'Self-Employed' })} className={sel}>
                  <option>Salaried</option>
                  <option>Self-Employed</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold">UAE National?</span>
                <select value={advIn.isUaeNational ? 'yes' : 'no'} onChange={(e) => setAdvIn({ ...advIn, isUaeNational: e.target.value === 'yes' })} className={sel}>
                  <option value="no">No (Expat)</option>
                  <option value="yes">Yes (Max Age 70)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold">Bank DSA Rate (%)</span>
                <input type="number" step="0.05" value={advIn.bankDsaPct} onChange={(e) => setAdvIn({ ...advIn, bankDsaPct: num(e.target.value) })} className={inp} />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="font-bold">Advisor Split % / 3rd-Party RERA Split %</span>
                <div className="flex gap-2">
                  <input type="number" value={advIn.advisorSplitPct} onChange={(e) => setAdvIn({ ...advIn, advisorSplitPct: num(e.target.value) })} className={inp} />
                  <input type="number" value={advIn.thirdPartySplitPct} onChange={(e) => setAdvIn({ ...advIn, thirdPartySplitPct: num(e.target.value) })} className={inp} />
                </div>
              </label>
            </div>
            <button
              type="button"
              onClick={() =>
                openBrandedExport({
                  filename: 'Betterway_DSA_GoldenVisa_Summary',
                  badge: 'ADVISOR DSA & GOLDEN VISA SHEET',
                  title: 'Bank DSA Payout, 5% VAT & Golden Visa Summary',
                  subtitle: `Disbursed Loan ${fmtAed(advIn.loanAmountAed)} · DSA ${advIn.bankDsaPct}%`,
                  sections: [
                    {
                      heading: 'DSA Commission & Split Breakdown',
                      rows: [
                        { label: 'Gross Bank DSA Payout', value: fmtAed(advOut.grossBankDsaAed) },
                        { label: 'FTA UAE VAT (5%)', value: fmtAed(advOut.ftaVat5PctAed) },
                        { label: 'Total Bank Tax Invoice', value: fmtAed(advOut.totalBankInvoiceAed) },
                        { label: `Advisor Split (${advIn.advisorSplitPct}%)`, value: fmtAed(advOut.advisorPayoutAed) },
                        { label: `3rd-Party Partner (${advIn.thirdPartySplitPct}%)`, value: fmtAed(advOut.thirdPartyPayoutAed) },
                        { label: 'Betterway Net Revenue', value: fmtAed(advOut.houseNetAed) },
                        { label: '10-Year UAE Golden Visa Status', value: advOut.goldenVisaEligible ? 'Eligible (>= AED 2M)' : `Shortfall ${fmtAed(advOut.goldenVisaShortfallAed)}` },
                        { label: 'Maximum Tenure by Age', value: `${advOut.maxTenureByAge} Years (Maturity Age Cap ${advOut.maxAge})` },
                      ],
                    },
                  ],
                })
              }
              className="bw-btn bw-btn-primary w-full text-xs"
            >
              <Printer size={13} /> Corporate Export
            </button>
          </div>

          <GlossyBlackCard className="lg:col-span-7 p-6 space-y-4" accent="gold">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-sm font-extrabold text-white">
                <CheckCircle2 size={16} className={advOut.goldenVisaEligible ? 'text-[var(--bw-primary-bright)]' : 'text-[var(--bw-warning-soft)]'} />
                {advOut.goldenVisaEligible
                  ? '10-Year UAE Golden Visa Eligible (Property >= AED 2M)'
                  : `Golden Visa Shortfall: ${fmtAed(advOut.goldenVisaShortfallAed)}`}
              </div>
              <StatusPill label={`Max Tenure: ${advOut.maxTenureByAge} Yrs (Cap Age ${advOut.maxAge})`} tone="gold" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase text-slate-400 font-bold">Gross Bank DSA</div>
                <div className="font-mono-num text-lg font-extrabold text-white">{fmtAed(advOut.grossBankDsaAed)}</div>
                <div className="text-[10px] text-slate-300">+5% VAT: {fmtAed(advOut.ftaVat5PctAed)}</div>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase text-slate-400 font-bold">Advisor Split ({advIn.advisorSplitPct}%)</div>
                <div className="font-mono-num text-lg font-extrabold text-[var(--bw-primary-bright)]">{fmtAed(advOut.advisorPayoutAed)}</div>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase text-slate-400 font-bold">3rd-Party ({advIn.thirdPartySplitPct}%)</div>
                <div className="font-mono-num text-lg font-extrabold text-[var(--bw-gold-soft)]">{fmtAed(advOut.thirdPartyPayoutAed)}</div>
              </div>
              <div className="p-3 rounded-xl bg-white/[0.06] border border-white/10">
                <div className="text-[10px] uppercase text-slate-400 font-bold">Betterway Net</div>
                <div className="font-mono-num text-lg font-extrabold text-white">{fmtAed(advOut.houseNetAed)}</div>
              </div>
            </div>
          </GlossyBlackCard>
        </div>
      )}

      {/* 12. TWO-WAY MULTI-CURRENCY CONVERTER (NON-RESIDENT BUYERS) */}
      {active === 'fx' && (
        <div className="bw-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-extrabold flex items-center gap-2">
                <Landmark size={16} className="text-[var(--bw-primary)]" /> Non-Resident &amp; International Buyer Currency Converter
              </h2>
              <p className="text-xs text-[var(--bw-muted)]">Two-way instant conversion between AED, USD, EUR, GBP, SAR &amp; INR for international mortgage buyers.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <select
                value={fxSourceCode}
                onChange={(e) => setFxSourceCode(e.target.value as typeof fxSourceCode)}
                className="h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] font-extrabold"
              >
                <option value="AED">AED</option>
                {AED_FX_RATES.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.code}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={fxAmount}
                onChange={(e) => setFxAmount(num(e.target.value))}
                className="w-44 h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] font-mono-num font-extrabold"
              />
              <button
                type="button"
                onClick={() =>
                  openBrandedExport({
                    filename: 'Betterway_FX_Currency_Quote',
                    badge: 'MULTI-CURRENCY MORTGAGE CONVERSION',
                    title: 'UAE Property & Mortgage Currency Conversion',
                    subtitle: `Source: ${fxSourceCode} ${fxAmount.toLocaleString('en-US')} (AED ${Math.round(fxAmountInAed).toLocaleString('en-US')})`,
                    sections: [
                      {
                        heading: 'Indicative Currency Equivalents',
                        rows: [
                          { label: 'AED · UAE Dirham', value: `AED ${Math.round(fxAmountInAed).toLocaleString('en-US')}` },
                          ...AED_FX_RATES.map((fx) => ({
                            label: `${fx.code} · ${fx.name}`,
                            value: `${fx.code} ${Math.round(fxAmountInAed * fx.perAed).toLocaleString('en-US')}`,
                          })),
                        ],
                      },
                    ],
                  })
                }
                className="bw-btn bw-btn-primary text-xs min-h-[36px]"
              >
                <Printer size={13} /> Export
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <GlossyBlackCard className="p-4 space-y-1" accent="gold">
              <div className="text-[10.5px] font-bold uppercase text-[var(--bw-gold-soft)]">AED · UAE Dirham</div>
              <div className="font-display text-xl font-extrabold font-mono-num text-white">
                {Math.round(fxAmountInAed).toLocaleString('en-US')}
              </div>
              <div className="text-[10px] text-[var(--bw-primary-bright)] flex items-center gap-1">
                <Percent size={10} /> CBUAE Pegged Base
              </div>
            </GlossyBlackCard>
            {AED_FX_RATES.map((fx) => (
              <GlossyBlackCard key={fx.code} className="p-4 space-y-1" accent="emerald">
                <div className="text-[10.5px] font-bold uppercase text-[var(--bw-gold-soft)]">{fx.code} · {fx.name}</div>
                <div className="font-display text-xl font-extrabold font-mono-num text-white">
                  {Math.round(fxAmountInAed * fx.perAed).toLocaleString('en-US')}
                </div>
                <div className="text-[10px] text-[var(--bw-primary-bright)] flex items-center gap-1">
                  <Percent size={10} /> 1 AED = {fx.perAed.toFixed(4)} {fx.code}
                </div>
              </GlossyBlackCard>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
