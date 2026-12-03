'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Copy, Eye, EyeOff, Printer, ShieldCheck } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed, StatusPill } from '@/components/os/UiKit';
import { PROPOSAL_RATES_SOURCE, type LoanProfile } from '@/lib/domain/proposal-rates';
import { LOAN_PROFILE_LABELS } from '@/lib/domain/proposal-sheet';
import {
  buildEligibilitySummary,
  evaluateBanks,
  NON_RESIDENT_LTV_PCT,
  STRESS_ADD_PCT,
  type Employment,
  type Residency,
} from '@/lib/domain/eligibility';
import {
  getIndustryMarginDefault,
  SELF_EMPLOYED_INDUSTRY_MARGINS,
  syncEmploymentAndResidency,
  type CbuaeBorrowerProfile,
  type SelfEmployedIndustryKey,
  type SelfEmployedMethod,
} from '@/lib/domain/cbuae-math';
import { openDocumentPreviewStudio } from '@/lib/workspace/exporters';

const input =
  'w-full h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card,white)] text-sm text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]';
const th = 'py-2 px-3 text-start text-xs font-semibold text-[var(--bw-muted)]';
const td = 'py-2.5 px-3 text-[13px] text-[var(--bw-body)] align-top';
const pos = (v: string) => Math.max(0, Number(v) || 0);

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-[var(--bw-body)] mb-1">{label}</span>
      {children}
    </label>
  );
}

export function EligibilityTab() {
  const { user, toast } = useOs();
  const [clientName, setClientName] = useState('');
  const [income, setIncome] = useState(35_000);
  const [annualBonusAed, setAnnualBonusAed] = useState(0);
  const [annualRentalIncomeAed, setAnnualRentalIncomeAed] = useState(0);
  const [propVal, setPropVal] = useState(2_800_000);
  const [emis, setEmis] = useState(1_500);
  const [ccLimits, setCcLimits] = useState(40_000);
  const [residency, setResidency] = useState<Residency>('expat_resident');
  const [borrowerProfile, setBorrowerProfile] = useState<CbuaeBorrowerProfile>('salaried');
  const [loanProfile, setLoanProfile] = useState<'auto' | LoanProfile>('auto');
  const [firstProperty, setFirstProperty] = useState(true);
  const [offPlan, setOffPlan] = useState(false);
  const [ageYears, setAgeYears] = useState(35);
  const [pref, setPref] = useState<'all' | 'islamic' | 'conventional'>('all');
  const [tenure, setTenure] = useState(25);
  const [hideBankNames, setHideBankNames] = useState(false);

  // 2026 Self-Employed & Non-Resident Underwriting Inputs
  const [seMethod, setSeMethod] = useState<SelfEmployedMethod>('turnover_12m');
  const [turnover12m, setTurnover12m] = useState(4_800_000);
  const [industryKey, setIndustryKey] = useState<SelfEmployedIndustryKey>('consulting');
  const [industryMarginPct, setIndustryMarginPct] = useState(15);
  const [companySharePct, setCompanySharePct] = useState(100);
  const [netProfitY1, setNetProfitY1] = useState(650_000);
  const [netProfitY2, setNetProfitY2] = useState(720_000);
  const [depreciationAed, setDepreciationAed] = useState(40_000);
  const [directorSalaryMonthly, setDirectorSalaryMonthly] = useState(0);
  const [avgBankCredits, setAvgBankCredits] = useState(65_000);
  const [creditsBelongToCompany, setCreditsBelongToCompany] = useState(false);
  const [lowDocRecognitionPct, setLowDocRecognitionPct] = useState(100);
  const [companyMonthlyEmis, setCompanyMonthlyEmis] = useState(0);
  const [lengthOfBusinessYears, setLengthOfBusinessYears] = useState(3);
  const [foreignHaircutPct, setForeignHaircutPct] = useState(15);

  const employment: Employment =
    borrowerProfile === 'self_employed_full' ||
    borrowerProfile === 'self_employed_low_doc' ||
    borrowerProfile === 'non_resident_self_employed'
      ? 'self_employed'
      : 'salaried';

  const isSelfEmployed = employment === 'self_employed';
  const isNonResident = residency === 'non_resident';

  // Bidirectional Employment <-> Residency synchronisation
  const onEmploymentChange = (nextEmp: CbuaeBorrowerProfile) => {
    const synced = syncEmploymentAndResidency({
      changed: 'employment',
      employment: nextEmp,
      residency,
    });
    setBorrowerProfile(synced.employment);
    setResidency(synced.residency);
    if (synced.employment === 'self_employed_low_doc') {
      setSeMethod('bank_credits_low_doc');
    } else if (
      (synced.employment === 'self_employed_full' || synced.employment === 'non_resident_self_employed') &&
      seMethod === 'bank_credits_low_doc'
    ) {
      setSeMethod('turnover_12m');
    }
    if (loanProfile !== 'auto') {
      if (synced.residency === 'non_resident') setLoanProfile('NR');
      else setLoanProfile(synced.employment.startsWith('self_employed') ? 'SE_FULL' : 'STL');
    }
  };

  const onResidencyChange = (nextRes: Residency) => {
    const synced = syncEmploymentAndResidency({
      changed: 'residency',
      employment: borrowerProfile,
      residency: nextRes,
    });
    setResidency(synced.residency);
    setBorrowerProfile(synced.employment);
    if (loanProfile !== 'auto') {
      if (synced.residency === 'non_resident') setLoanProfile('NR');
      else setLoanProfile(synced.employment.startsWith('self_employed') ? 'SE_FULL' : 'STL');
    }
  };

  const tenureOk = Number.isInteger(tenure) && tenure >= 1 && tenure <= 25;

  const evalInput = useMemo(
    () => ({
      monthlyIncomeAed: income,
      annualBonusAed: isSelfEmployed ? 0 : annualBonusAed,
      annualRentalIncomeAed,
      propertyValueAed: propVal,
      existingEmisAed: emis,
      creditCardLimitsAed: ccLimits,
      residency,
      employment,
      firstProperty,
      offPlan,
      loanProfile: loanProfile === 'auto' ? undefined : loanProfile,
      ageYears,
      preference: pref,
      tenureYears: tenureOk ? tenure : 25,
      selfEmployedMethod: isSelfEmployed ? seMethod : undefined,
      annualCompanyTurnover12mAed: isSelfEmployed && seMethod === 'turnover_12m' ? turnover12m : undefined,
      industryKey: isSelfEmployed ? industryKey : undefined,
      industryMarginPct: isSelfEmployed ? industryMarginPct : undefined,
      companySharePct: isSelfEmployed ? companySharePct : undefined,
      netProfitYear1Aed: isSelfEmployed && seMethod === 'audited_net_profit' ? netProfitY1 : undefined,
      netProfitYear2Aed: isSelfEmployed && seMethod === 'audited_net_profit' ? netProfitY2 : undefined,
      depreciationAddBackAed: isSelfEmployed && seMethod === 'audited_net_profit' ? depreciationAed : undefined,
      directorSalaryMonthlyAed: isSelfEmployed ? directorSalaryMonthly : undefined,
      avgMonthlyBankCreditsAed: isSelfEmployed && seMethod === 'bank_credits_low_doc' ? avgBankCredits : undefined,
      creditsBelongToCompany: isSelfEmployed && seMethod === 'bank_credits_low_doc' ? creditsBelongToCompany : undefined,
      lowDocRecognitionPct: isSelfEmployed && seMethod === 'bank_credits_low_doc' ? lowDocRecognitionPct : undefined,
      companyMonthlyEmisAed: isSelfEmployed ? companyMonthlyEmis : undefined,
      lengthOfBusinessYears: isSelfEmployed ? lengthOfBusinessYears : undefined,
      foreignIncomeHaircutPct: isNonResident ? foreignHaircutPct : 0,
    }),
    [
      income,
      annualBonusAed,
      annualRentalIncomeAed,
      propVal,
      emis,
      ccLimits,
      residency,
      employment,
      firstProperty,
      offPlan,
      loanProfile,
      ageYears,
      pref,
      tenure,
      tenureOk,
      isSelfEmployed,
      isNonResident,
      seMethod,
      turnover12m,
      industryKey,
      industryMarginPct,
      companySharePct,
      netProfitY1,
      netProfitY2,
      depreciationAed,
      directorSalaryMonthly,
      avgBankCredits,
      creditsBelongToCompany,
      lowDocRecognitionPct,
      companyMonthlyEmis,
      lengthOfBusinessYears,
      foreignHaircutPct,
    ],
  );

  const rows = useMemo(() => evaluateBanks(evalInput), [evalInput]);
  const summary = useMemo(() => buildEligibilitySummary(evalInput, rows), [evalInput, rows]);
  const usableBanks = summary.eligibleCount + summary.limitedCount;
  const clientLabel = clientName.trim() || 'Prospective Borrower';

  const copyWhatsAppReport = () => {
    const lines = [
      `*Betterway UAE Mortgage Eligibility & Handover Report*`,
      `Enquiry / Client: ${clientLabel}`,
      `Profile: ${borrowerProfile.replace(/_/g, ' ')} · ${residency.replace(/_/g, ' ')}`,
      `Status: *${summary.overallStatus}* (${usableBanks} of ${rows.length} UAE banks matched)`,
      ``,
      `*Step-by-Step CBUAE Assessment:*`,
      ...summary.calculationSteps.map((s) => `• ${s.label}: ${s.result}`),
      ``,
      `*Advisor Remark:*`,
      summary.advisorRemark,
      ``,
      `*Final Handover Cash Summary:*`,
      `• Property Price: ${fmtAed(summary.handover.propertyValueAed)}`,
      `• Recommended Mortgage: ${fmtAed(summary.handover.loanAmountAed)}`,
      `• Down Payment: ${fmtAed(summary.handover.downPaymentAed)}`,
      `• Est. DLD, Trustee & Bank Fees: ${fmtAed(summary.handover.totalFeesAed)}`,
      `• *Total Cash Required at Handover: ${fmtAed(summary.handover.totalCashAtHandoverAed)}*`,
      `• Est. Monthly EMI: ${fmtAed(summary.handover.estimatedMonthlyEmiAed)}/mo`,
      ``,
      `AED 0 Client Broker Fee · Betterway Mortgages LLC`,
    ];
    void navigator.clipboard?.writeText(lines.join('\n'));
    toast('Eligibility & Handover report copied for WhatsApp.');
  };

  const exportEligibilityReport = () => {
    const aliases: Record<string, string> = {};
    rows.forEach((r, idx) => {
      const label = `UAE ${r.bank.islamic ? 'Islamic ' : ''}Partner Bank #${idx + 1}`;
      aliases[r.bank.name] = label;
      aliases[r.bank.code] = label;
    });
    openDocumentPreviewStudio(
      {
        filename: `Betterway_Eligibility_Handover_Report_${clientLabel.replace(/[^A-Za-z0-9]+/g, '_')}`,
        badge: 'UAE MORTGAGE ELIGIBILITY & HANDOVER REPORT',
        title: `CBUAE Eligibility & Final Handover Summary — ${clientLabel}`,
        subtitle: `Prepared by ${user?.name || 'Betterway Mortgages LLC'} · Status: ${summary.overallStatus} (${usableBanks}/${rows.length} UAE lenders)`,
        sealedBy: user?.name || 'Betterway Mortgages LLC',
        branding: {
          showLetterhead: true,
          showWatermark: true,
          showFooter: true,
          showMeta: true,
          showSeal: true,
          hideBankNames,
          bankAliases: aliases,
        },
        metaPairs: [
          { label: 'Enquiry / Client Name', value: clientLabel },
          { label: 'Assessment Status', value: `${summary.overallStatus} (${usableBanks} of ${rows.length} banks)` },
          { label: 'Assessed Monthly Income', value: `${fmtAed(summary.monthlyIncomeAed)} (${summary.incomeAssessment.formulaHeadline})` },
          { label: 'Target Property Value', value: fmtAed(summary.propertyValueAed) },
          { label: 'Existing EMIs & Card Limits', value: `${fmtAed(summary.existingEmisAed)}/mo · Cards ${fmtAed(ccLimits)} (5% = ${fmtAed(summary.cardBurdenAed)}/mo)` },
          { label: 'Existing DBR vs CBUAE Cap', value: `${summary.existingDbrPct}% existing · 50% CBUAE ceiling · ${summary.incomeMultipleCap}× Annual Cap` },
          { label: 'Profile, Residency & Tenure', value: `${borrowerProfile.replace(/_/g, ' ')} · ${residency.replace('_', ' ')} · ${offPlan ? 'Off-Plan (50%)' : firstProperty ? '1st Home' : '2nd/Investment'} · ${summary.effectiveTenureYears} yrs (Age ${ageYears})` },
        ],
        sections: [
          {
            heading: 'Advisor Verdict & Remark',
            text: `${summary.advisorRemark}\n\nAction Plan:\n${summary.remediationSteps.map((s, idx) => `${idx + 1}. ${s}`).join('\n')}`,
          },
          {
            heading: 'Detailed Step-by-Step CBUAE Calculation Breakdown',
            rows: summary.calculationSteps.map((s) => ({
              label: s.label,
              value: `${s.result}  (${s.formula})`,
            })),
          },
          {
            heading: 'Final Handover Cash & Monthly Outflow Summary',
            rows: [
              { label: 'Target Property Price', value: fmtAed(summary.handover.propertyValueAed) },
              { label: 'Recommended Maximum Mortgage Loan', value: `${fmtAed(summary.handover.loanAmountAed)} (CBUAE LTV Cap ${summary.ltvCapPct}%)` },
              { label: 'Required Down Payment', value: fmtAed(summary.handover.downPaymentAed) },
              { label: 'DLD Transfer Fee (4% + AED 580)', value: fmtAed(summary.handover.dldTransferFeeAed) },
              { label: 'Registration Trustee Fee (incl. VAT)', value: fmtAed(summary.handover.trusteeFeeAed) },
              { label: 'Mortgage Registration Fee (0.25% + AED 290)', value: fmtAed(summary.handover.mortgageRegFeeAed) },
              { label: 'Est. Bank Valuation Fee (incl. VAT)', value: fmtAed(summary.handover.valuationFeeAed) },
              { label: 'Est. Bank Processing Fee (incl. VAT)', value: fmtAed(summary.handover.bankProcessingFeeAed) },
              { label: 'Total Estimated DLD & Bank Fees', value: fmtAed(summary.handover.totalFeesAed) },
              { label: 'TOTAL CASH REQUIRED AT HANDOVER', value: fmtAed(summary.handover.totalCashAtHandoverAed) },
              { label: 'Estimated Monthly Mortgage EMI', value: `${fmtAed(summary.handover.estimatedMonthlyEmiAed)} / mo${summary.recommendedRatePct != null ? ` @ ${summary.recommendedRatePct}%` : ''}` },
              { label: 'Betterway Mortgages Client Fee', value: 'AED 0 (Zero Broker Fee)' },
            ],
          },
          {
            heading: 'UAE Bank-by-Bank Eligibility Matrix',
            rows: rows.map((r, idx) => ({
              label: hideBankNames
                ? `UAE ${r.bank.islamic ? 'Islamic ' : ''}Partner Bank #${idx + 1} (${r.verdict})`
                : `${r.bank.name} (${r.verdict})`,
              value:
                r.maxLoanAed > 0
                  ? `Max ${fmtAed(r.maxLoanAed)} · EMI ${fmtAed(r.emiAed)} @ ${r.ratePct ?? '—'}% · Stressed DBR ${r.stressedDbrPct}% · Handover Cash ${fmtAed(r.totalHandoverCashAed)}`
                  : `DBR ${r.stressedDbrPct}% (Target LTV DBR ${r.targetStressedDbrPct}%) · ${r.note}`,
            })),
          },
        ],
      },
      'preview',
    );
  };

  return (
    <div className="space-y-5 text-[var(--bw-ink)]">
      {/* Input Card */}
      <section className="bw-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <ShieldCheck size={16} className="text-[var(--bw-primary)]" /> UAE Bank Eligibility, Step-by-Step CBUAE Audit &amp; Final Handover
            </h2>
            <p className="text-xs text-[var(--bw-muted)] mt-0.5">
              Rates from {PROPOSAL_RATES_SOURCE}. Supports Salaried, Self-Employed (12M Turnover × Margin × Shareholding %, 2Y Audited Profit &amp; Low-Doc) &amp; Non-Resident (+FX Haircut). Employment &amp; Residency stay synced bidirectionally.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setHideBankNames((v) => !v)}
              className={`bw-btn text-xs min-h-[34px] px-3 py-1.5 ${hideBankNames ? 'bw-btn-primary' : 'bw-btn-outline'}`}
            >
              {hideBankNames ? <EyeOff size={13} /> : <Eye size={13} />}
              {hideBankNames ? 'Bank Names Hidden' : 'Hide Bank Names'}
            </button>
            <button
              type="button"
              onClick={copyWhatsAppReport}
              className="bw-btn bw-btn-outline text-xs min-h-[34px] px-3 py-1.5"
            >
              <Copy size={13} /> Copy WhatsApp
            </button>
            <button
              type="button"
              onClick={exportEligibilityReport}
              className="bw-btn bw-btn-obsidian text-xs min-h-[34px] px-3.5 py-1.5"
            >
              <Printer size={13} /> Detailed Report &amp; Handover (PDF / Word / Image)
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Enquiry / Client name (for report)">
            <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="e.g. Tariq Al Mansoori" className={input} />
          </Field>
          <Field label="Employment Type (Auto-Syncs Residency)">
            <select
              value={borrowerProfile}
              onChange={(e) => onEmploymentChange(e.target.value as CbuaeBorrowerProfile)}
              className={input}
            >
              <option value="salaried">UAE Resident — Salaried (Max Age 65)</option>
              <option value="self_employed_full">UAE Resident — Self-Employed Full Doc (70)</option>
              <option value="self_employed_low_doc">UAE Resident — Self-Employed Low Doc (60% LTV)</option>
              <option value="non_resident_salaried">Non-Resident — Overseas Salaried (60% LTV)</option>
              <option value="non_resident_self_employed">Non-Resident — Overseas Self-Employed (60% LTV)</option>
            </select>
          </Field>
          <Field label="Residency (Auto-Syncs Employment)">
            <select
              value={residency}
              onChange={(e) => onResidencyChange(e.target.value as Residency)}
              className={input}
            >
              <option value="expat_resident">UAE Expat Resident (80% / 70% LTV)</option>
              <option value="uae_national">UAE National (85% / 75% LTV)</option>
              <option value="non_resident">Non-Resident ({NON_RESIDENT_LTV_PCT}% LTV)</option>
            </select>
          </Field>
          <Field label="Property value (AED)">
            <input type="number" min={0} value={propVal} onChange={(e) => setPropVal(pos(e.target.value))} className={`${input} font-mono-num`} />
          </Field>

          {!isSelfEmployed ? (
            <Field label={isNonResident ? 'Overseas Monthly Salary (AED eq.)' : 'Monthly Fixed Salary (AED)'}>
              <input type="number" min={0} value={income} onChange={(e) => setIncome(pos(e.target.value))} className={`${input} font-mono-num`} />
            </Field>
          ) : (
            <Field label="Self-Employed Assessment Method">
              <select
                value={seMethod}
                onChange={(e) => setSeMethod(e.target.value as SelfEmployedMethod)}
                className={input}
              >
                <option value="turnover_12m">12M Company Turnover × Margin × Share %</option>
                <option value="audited_net_profit">2-Year Audited Net Profit × Share %</option>
                <option value="bank_credits_low_doc">Low-Doc 6M/12M Bank Statement Credits</option>
              </select>
            </Field>
          )}

          <Field label="Existing personal EMIs (AED / mo)">
            <input type="number" min={0} value={emis} onChange={(e) => setEmis(pos(e.target.value))} className={`${input} font-mono-num`} />
          </Field>
          <Field label="Total credit card limits (AED · 5% rule)">
            <input type="number" min={0} value={ccLimits} onChange={(e) => setCcLimits(pos(e.target.value))} className={`${input} font-mono-num`} />
          </Field>
          <Field label="Loan profile (rate tier)">
            <select value={loanProfile} onChange={(e) => setLoanProfile(e.target.value as 'auto' | LoanProfile)} className={input}>
              <option value="auto">Auto (STL / SE Full / NR)</option>
              {(Object.keys(LOAN_PROFILE_LABELS) as LoanProfile[]).map((k) => (
                <option key={k} value={k}>
                  {LOAN_PROFILE_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="First property?">
            <select value={firstProperty ? 'Yes' : 'No'} onChange={(e) => setFirstProperty(e.target.value === 'Yes')} className={input}>
              <option value="Yes">Yes (First UAE home)</option>
              <option value="No">No (2nd / Investment)</option>
            </select>
          </Field>
          <Field label="Annual Bonus (50% credited)">
            <input type="number" min={0} disabled={isSelfEmployed} value={isSelfEmployed ? 0 : annualBonusAed} onChange={(e) => setAnnualBonusAed(pos(e.target.value))} className={`${input} font-mono-num disabled:opacity-50`} />
          </Field>
          <Field label="Annual Verified Rent (80% credited)">
            <input type="number" min={0} value={annualRentalIncomeAed} onChange={(e) => setAnnualRentalIncomeAed(pos(e.target.value))} className={`${input} font-mono-num`} />
          </Field>
          {isNonResident && (
            <Field label="Foreign Tax / FX Haircut % (0–30%)">
              <input type="number" min={0} max={50} value={foreignHaircutPct} onChange={(e) => setForeignHaircutPct(Math.min(50, pos(e.target.value)))} className={`${input} font-mono-num`} />
            </Field>
          )}
        </div>

        {/* Dynamic Self-Employed 2026 UAE Formula Panel */}
        {isSelfEmployed && (
          <div className="rounded-2xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold-tint)]/60 dark:bg-[var(--bw-gold-tint)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
                  2026 UAE Self-Employed Underwriting Formula ({seMethod === 'turnover_12m' ? '12M Credit Turnover' : seMethod === 'audited_net_profit' ? '2-Year Audited Net Profit' : 'Low-Doc Bank Credits'})
                </div>
                <div className="text-[11.5px] text-[var(--bw-muted)] font-mono-num mt-0.5">
                  {summary.incomeAssessment.formulaDetail}
                </div>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-[var(--bw-panel)] text-white text-xs font-mono-num font-bold">
                Assessed: {fmtAed(summary.monthlyIncomeAed)} / mo
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {seMethod === 'turnover_12m' && (
                <>
                  <Field label="12-Month Company Credit Turnover (AED)">
                    <input type="number" min={0} value={turnover12m} onChange={(e) => setTurnover12m(pos(e.target.value))} className={`${input} font-mono-num font-bold`} />
                  </Field>
                  <Field label="Industry Sector (UAE Bank Margin)">
                    <select
                      value={industryKey}
                      onChange={(e) => {
                        const k = e.target.value as SelfEmployedIndustryKey;
                        setIndustryKey(k);
                        if (k !== 'custom') setIndustryMarginPct(getIndustryMarginDefault(k));
                      }}
                      className={input}
                    >
                      {SELF_EMPLOYED_INDUSTRY_MARGINS.map((m) => (
                        <option key={m.key} value={m.key}>
                          {m.label} ({m.bankRangeLabel})
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Industry Net Margin %">
                    <input type="number" min={1} max={60} step="0.5" value={industryMarginPct} onChange={(e) => setIndustryMarginPct(Math.min(60, Math.max(1, Number(e.target.value) || 10)))} className={`${input} font-mono-num`} />
                  </Field>
                </>
              )}

              {seMethod === 'audited_net_profit' && (
                <>
                  <Field label="Year 1 Audited Net Profit (AED)">
                    <input type="number" min={0} value={netProfitY1} onChange={(e) => setNetProfitY1(pos(e.target.value))} className={`${input} font-mono-num font-bold`} />
                  </Field>
                  <Field label="Year 2 (Latest) Net Profit (AED)">
                    <input type="number" min={0} value={netProfitY2} onChange={(e) => setNetProfitY2(pos(e.target.value))} className={`${input} font-mono-num font-bold`} />
                  </Field>
                  <Field label="Annual Depreciation Add-Back (AED)">
                    <input type="number" min={0} value={depreciationAed} onChange={(e) => setDepreciationAed(pos(e.target.value))} className={`${input} font-mono-num`} />
                  </Field>
                </>
              )}

              {seMethod === 'bank_credits_low_doc' && (
                <>
                  <Field label="Avg Monthly Bank Credits (6M–12M AED)">
                    <input type="number" min={0} value={avgBankCredits} onChange={(e) => setAvgBankCredits(pos(e.target.value))} className={`${input} font-mono-num font-bold`} />
                  </Field>
                  <Field label="Statement Account Type">
                    <select
                      value={creditsBelongToCompany ? 'company' : 'personal'}
                      onChange={(e) => {
                        const isCo = e.target.value === 'company';
                        setCreditsBelongToCompany(isCo);
                        setLowDocRecognitionPct(isCo ? 30 : 100);
                      }}
                      className={input}
                    >
                      <option value="personal">Personal Account Transfers (100%)</option>
                      <option value="company">Company Account Credits (25–35%)</option>
                    </select>
                  </Field>
                  <Field label="Bank Credit Recognition %">
                    <input type="number" min={5} max={100} value={lowDocRecognitionPct} onChange={(e) => setLowDocRecognitionPct(Math.min(100, Math.max(5, Number(e.target.value) || 30)))} className={`${input} font-mono-num`} />
                  </Field>
                </>
              )}

              <Field label="Company Shareholding % (MOA)">
                <input type="number" min={1} max={100} value={companySharePct} onChange={(e) => setCompanySharePct(Math.min(100, Math.max(1, Number(e.target.value) || 100)))} className={`${input} font-mono-num font-bold`} />
              </Field>
              <Field label="Expensed Director Salary (AED/mo)">
                <input type="number" min={0} value={directorSalaryMonthly} onChange={(e) => setDirectorSalaryMonthly(pos(e.target.value))} className={`${input} font-mono-num`} />
              </Field>
              <Field label="Company Loan EMIs (Apportioned by Share %)">
                <input type="number" min={0} value={companyMonthlyEmis} onChange={(e) => setCompanyMonthlyEmis(pos(e.target.value))} className={`${input} font-mono-num`} />
              </Field>
              <Field label="Length of Business (Years · Min 2)">
                <input type="number" min={0.5} max={40} step="0.5" value={lengthOfBusinessYears} onChange={(e) => setLengthOfBusinessYears(Math.max(0.5, Number(e.target.value) || 2))} className={`${input} font-mono-num`} />
              </Field>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Property status">
            <select value={offPlan ? 'offplan' : 'ready'} onChange={(e) => setOffPlan(e.target.value === 'offplan')} className={input}>
              <option value="ready">Ready / Completed</option>
              <option value="offplan">Off-Plan (50% CBUAE LTV)</option>
            </select>
          </Field>
          <Field label="Client age (years)">
            <input type="number" min={21} max={75} value={ageYears} onChange={(e) => setAgeYears(Math.max(18, Number(e.target.value) || 35))} className={`${input} font-mono-num`} />
          </Field>
          <Field label="Requested tenure (1–25 yrs) / Bank type">
            <div className="grid grid-cols-2 gap-1.5">
              <input type="number" min={1} max={25} value={tenure} onChange={(e) => setTenure(Number(e.target.value))} className={`${input} font-mono-num`} aria-label="Tenure years" />
              <select value={pref} onChange={(e) => setPref(e.target.value as typeof pref)} className={input} aria-label="Bank type">
                <option value="all">All</option>
                <option value="islamic">Islamic</option>
                <option value="conventional">Conv.</option>
              </select>
            </div>
          </Field>
        </div>
        {!tenureOk && <p className="mt-2 text-xs text-[var(--bw-danger)]">Tenure must be 1 to 25 years. Showing 25 years (capped by age limit {summary.ageCapYears}).</p>}
      </section>

      {/* Always-Visible Verdict, Remark & Actionable Fix Plan */}
      <section
        className={`bw-card p-5 border-s-4 ${
          summary.overallStatus === 'Eligible'
            ? 'border-s-[var(--bw-primary)]'
            : summary.overallStatus === 'Limited by DBR'
              ? 'border-s-[var(--bw-gold)]'
              : 'border-s-[var(--bw-danger)]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <CheckCircle2
              size={18}
              className={
                summary.overallStatus === 'Eligible'
                  ? 'text-[var(--bw-primary)]'
                  : summary.overallStatus === 'Limited by DBR'
                    ? 'text-[var(--bw-gold-deep)]'
                    : 'text-[var(--bw-danger)]'
              }
            />
            <h3 className="text-sm font-extrabold">Simple Assessment Verdict &amp; Advisor Remark</h3>
          </div>
          <StatusPill
            label={
              summary.overallStatus === 'Eligible'
                ? `ELIGIBLE · ${summary.eligibleCount} FULL LTV BANKS`
                : summary.overallStatus === 'Limited by DBR'
                  ? `LIMITED BY DBR · ${summary.limitedCount} PARTIAL BANKS`
                  : `ELIGIBILITY BROKEN · EXISTING DBR ${summary.existingDbrPct}%`
            }
            tone={summary.overallStatus === 'Eligible' ? 'emerald' : summary.overallStatus === 'Limited by DBR' ? 'gold' : 'red'}
          />
        </div>
        <p className="text-[13px] font-medium text-[var(--bw-ink)] leading-relaxed">{summary.advisorRemark}</p>

        {summary.remediationSteps.length > 0 && (
          <div className="mt-3 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/70 p-3.5 space-y-1.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--bw-primary)]">
              Recommended Next Steps &amp; Fix Options
            </div>
            <ul className="list-disc ps-5 space-y-1 text-xs text-[var(--bw-body)]">
              {summary.remediationSteps.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Step-by-Step Calculation Breakdown + Final Handover Summary (ALWAYS visible even when broken!) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="lg:col-span-7 bw-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Step-by-Step CBUAE Calculation Breakdown</h3>
            <span className="text-[11px] font-mono-num font-bold text-[var(--bw-muted)]">
              Existing DBR: {summary.existingDbrPct}% / 50% Cap
            </span>
          </div>
          <div className="divide-y divide-[var(--bw-line)]">
            {summary.calculationSteps.map((step) => (
              <div key={step.label} className="py-2.5 flex flex-wrap items-start justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-[var(--bw-ink)]">{step.label}</div>
                  <div className="text-[11px] text-[var(--bw-muted)] font-mono-num mt-0.5">{step.formula}</div>
                </div>
                <div className="font-mono-num font-extrabold text-[var(--bw-primary-ink)] text-end">{step.result}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 bw-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Final Handover Summary</h3>
            <StatusPill label="AED 0 Broker Fee" tone="emerald" />
          </div>
          <dl className="divide-y divide-[var(--bw-line)] text-xs">
            {[
              ['Target Property Value', fmtAed(summary.handover.propertyValueAed), false],
              ['Recommended Max Loan', `${fmtAed(summary.handover.loanAmountAed)} (${summary.ltvCapPct}% LTV cap)`, true],
              ['Required Down Payment', fmtAed(summary.handover.downPaymentAed), false],
              ['DLD Transfer Fee (4% + 580)', fmtAed(summary.handover.dldTransferFeeAed), false],
              ['Registration Trustee Fee', fmtAed(summary.handover.trusteeFeeAed), false],
              ['Mortgage Registration (0.25% + 290)', fmtAed(summary.handover.mortgageRegFeeAed), false],
              ['Est. Bank Valuation & Processing', fmtAed(summary.handover.valuationFeeAed + summary.handover.bankProcessingFeeAed), false],
              ['Total Cash Required at Handover', fmtAed(summary.handover.totalCashAtHandoverAed), true],
              [
                'Est. Monthly Mortgage EMI',
                summary.handover.estimatedMonthlyEmiAed > 0
                  ? `${fmtAed(summary.handover.estimatedMonthlyEmiAed)} / mo${summary.recommendedRatePct != null ? ` @ ${summary.recommendedRatePct}%` : ''}`
                  : 'AED 0 (Requires DBR fix first)',
                true,
              ],
            ].map(([lbl, val, strong]) => (
              <div key={String(lbl)} className="py-2 flex items-center justify-between gap-2">
                <dt className={strong ? 'font-bold text-[var(--bw-ink)]' : 'text-[var(--bw-body)]'}>{lbl}</dt>
                <dd className={`font-mono-num text-end ${strong ? 'font-extrabold text-[var(--bw-primary)]' : 'font-semibold'}`}>{val}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {/* Bank-by-Bank Matrix */}
      <section className="bw-card p-0 overflow-x-auto">
        <div className="px-5 pt-4 pb-2 text-sm font-bold flex items-center justify-between gap-2">
          <span>
            {usableBanks} of {rows.length} UAE banks can lend
            {summary.limitedCount > 0 ? ` (${summary.eligibleCount} full LTV · ${summary.limitedCount} DBR-limited)` : ''}
          </span>
          {hideBankNames && (
            <span className="rounded-full bg-[var(--bw-gold-tint)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--bw-gold-deep)]">
              Client Blind View (Bank Names Masked)
            </span>
          )}
        </div>
        <table className="w-full min-w-[900px] border-collapse">
          <thead>
            <tr className="border-b border-[var(--bw-line-strong)]">
              <th className={th}>Bank</th>
              <th className={th}>Result</th>
              <th className={`${th} text-end`}>Fixed / Stress</th>
              <th className={`${th} text-end`}>Max Loan</th>
              <th className={`${th} text-end`}>EMI</th>
              <th className={`${th} text-end`}>DBR % (Target)</th>
              <th className={`${th} text-end`}>Handover Cash</th>
              <th className={th}>Detailed Remark</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={r.bank.code} className="border-b border-[var(--bw-line)]">
                <td className={`${td} font-semibold text-[var(--bw-ink)]`}>
                  {hideBankNames ? `UAE ${r.bank.islamic ? 'Islamic ' : ''}Partner Bank #${idx + 1}` : r.bank.name}
                  <div className="text-[11px] font-normal text-[var(--bw-muted)]">
                    {r.bank.islamic ? 'Islamic' : 'Conventional'} · {r.profile}
                  </div>
                </td>
                <td
                  className={`${td} font-semibold ${
                    r.verdict === 'Not eligible'
                      ? 'text-[var(--bw-danger)]'
                      : r.verdict === 'Limited by DBR'
                        ? 'text-[var(--bw-gold-deep)]'
                        : r.verdict === 'Eligible'
                          ? 'text-[var(--bw-primary)]'
                          : ''
                  }`}
                >
                  {r.verdict}
                </td>
                <td className={`${td} text-end font-mono-num`}>
                  {r.ratePct != null ? (
                    <>
                      <div>{r.ratePct}%</div>
                      <div className="text-[10.5px] text-[var(--bw-muted)]">stress {r.stressRatePct}%</div>
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td className={`${td} text-end font-mono-num font-bold`}>
                  {r.maxLoanAed > 0 ? fmtAed(r.maxLoanAed) : 'AED 0'}
                  {r.shortfallAed > 0 && r.ratePct != null && (
                    <div className="text-[10.5px] font-normal text-[var(--bw-danger)]">Gap: {fmtAed(r.shortfallAed)}</div>
                  )}
                </td>
                <td className={`${td} text-end font-mono-num`}>{r.emiAed ? fmtAed(r.emiAed) : 'AED 0'}</td>
                <td className={`${td} text-end font-mono-num`}>
                  <div className={r.stressedDbrPct > 50 ? 'text-[var(--bw-danger)] font-bold' : ''}>{r.stressedDbrPct}%</div>
                  {r.ratePct != null && r.targetStressedDbrPct !== r.stressedDbrPct && (
                    <div className="text-[10.5px] text-[var(--bw-muted)]">Full LTV: {r.targetStressedDbrPct}%</div>
                  )}
                </td>
                <td className={`${td} text-end font-mono-num`}>{fmtAed(r.totalHandoverCashAed)}</td>
                <td className={`${td} text-xs`}>{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
