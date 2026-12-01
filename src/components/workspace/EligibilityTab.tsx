'use client';

import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, Printer } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed } from '@/components/os/UiKit';
import { PROPOSAL_RATES_SOURCE } from '@/lib/domain/proposal-rates';
import { evaluateBanks, NON_RESIDENT_LTV_PCT, STRESS_ADD_PCT, type Employment, type Residency } from '@/lib/domain/eligibility';
import { openDocumentPreviewStudio } from '@/lib/workspace/exporters';

const input =
  'w-full h-9 px-2.5 rounded-md border border-[var(--bw-line-strong)] bg-[var(--bw-card,white)] text-sm text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]';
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
  const { user } = useOs();
  const [income, setIncome] = useState(35_000);
  const [propVal, setPropVal] = useState(2_800_000);
  const [emis, setEmis] = useState(1_500);
  const [ccLimits, setCcLimits] = useState(40_000);
  const [residency, setResidency] = useState<Residency>('expat_resident');
  const [employment, setEmployment] = useState<Employment>('salaried');
  const [firstProperty, setFirstProperty] = useState(true);
  const [pref, setPref] = useState<'all' | 'islamic' | 'conventional'>('all');
  const [tenure, setTenure] = useState(25);
  const [hideBankNames, setHideBankNames] = useState(false);
  const tenureOk = Number.isInteger(tenure) && tenure >= 5 && tenure <= 25;

  const rows = useMemo(
    () =>
      evaluateBanks({
        monthlyIncomeAed: income,
        propertyValueAed: propVal,
        existingEmisAed: emis,
        creditCardLimitsAed: ccLimits,
        residency,
        employment,
        firstProperty,
        preference: pref,
        tenureYears: tenureOk ? tenure : 25,
      }),
    [income, propVal, emis, ccLimits, residency, employment, firstProperty, pref, tenure, tenureOk],
  );
  const eligible = rows.filter((r) => r.verdict === 'Eligible' || r.verdict === 'Limited by DBR').length;

  const exportEligibilityReport = () => {
    const aliases: Record<string, string> = {};
    rows.forEach((r, idx) => {
      const label = `UAE ${r.bank.islamic ? 'Islamic ' : ''}Partner Bank #${idx + 1}`;
      aliases[r.bank.name] = label;
      aliases[r.bank.code] = label;
    });
    openDocumentPreviewStudio(
      {
        filename: 'Betterway_UAE_Mortgage_Eligibility_Report',
        badge: 'UAE MORTGAGE ELIGIBILITY ASSESSMENT',
        title: 'CBUAE Bank Eligibility & Borrowing Capacity Summary',
        subtitle: `Prepared by ${user?.name || 'Betterway Mortgages LLC'} · ${eligible} of ${rows.length} UAE lenders matched`,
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
          { label: 'Monthly Income', value: fmtAed(income) },
          { label: 'Property Value', value: fmtAed(propVal) },
          { label: 'Existing EMIs & Card Limits', value: `${fmtAed(emis)}/mo · Cards ${fmtAed(ccLimits)}` },
          { label: 'Profile & Tenure', value: `${employment} · ${residency.replace('_', ' ')} · ${tenureOk ? tenure : 25} yrs` },
        ],
        sections: [
          {
            heading: 'Matched UAE Mortgage Options',
            rows: rows.map((r, idx) => ({
              label: hideBankNames
                ? `UAE ${r.bank.islamic ? 'Islamic ' : ''}Partner Bank #${idx + 1} (${r.verdict})`
                : `${r.bank.name} (${r.verdict})`,
              value:
                r.maxLoanAed > 0
                  ? `Max ${fmtAed(r.maxLoanAed)} · EMI ${fmtAed(r.emiAed)} @ ${r.ratePct ?? '—'}% · Stressed DBR ${r.stressedDbrPct}%`
                  : r.note,
            })),
          },
        ],
      },
      'preview',
    );
  };

  return (
    <div className="space-y-5 text-[var(--bw-ink)]">
      <section className="bw-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <h2 className="text-sm font-bold">Which UAE banks can lend?</h2>
            <p className="text-xs text-[var(--bw-muted)] mt-0.5">
              Rates from the {PROPOSAL_RATES_SOURCE}. Loan limit is the lower of the CBUAE loan-to-value cap and 50% debt burden, tested at the bank rate + {STRESS_ADD_PCT}%. Cards count at 5% of limit.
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
              onClick={exportEligibilityReport}
              className="bw-btn bw-btn-primary text-xs min-h-[34px] px-3.5 py-1.5"
            >
              <Printer size={13} /> Preview &amp; Send Report
            </button>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Monthly income (AED)">
            <input type="number" min={0} value={income} onChange={(e) => setIncome(pos(e.target.value))} className={`${input} font-mono-num`} />
          </Field>
          <Field label="Property value (AED)">
            <input type="number" min={0} value={propVal} onChange={(e) => setPropVal(pos(e.target.value))} className={`${input} font-mono-num`} />
          </Field>
          <Field label="Existing loan EMIs (AED / month)">
            <input type="number" min={0} value={emis} onChange={(e) => setEmis(pos(e.target.value))} className={`${input} font-mono-num`} />
          </Field>
          <Field label="Total credit card limits (AED)">
            <input type="number" min={0} value={ccLimits} onChange={(e) => setCcLimits(pos(e.target.value))} className={`${input} font-mono-num`} />
          </Field>
          <Field label="Residency">
            <select value={residency} onChange={(e) => setResidency(e.target.value as Residency)} className={input}>
              <option value="expat_resident">UAE resident (expat)</option>
              <option value="uae_national">UAE national</option>
              <option value="non_resident">Non-resident (bank limit {NON_RESIDENT_LTV_PCT}%)</option>
            </select>
          </Field>
          <Field label="Employment">
            <select value={employment} onChange={(e) => setEmployment(e.target.value as Employment)} className={input}>
              <option value="salaried">Salaried</option>
              <option value="self_employed">Self-employed</option>
            </select>
          </Field>
          <Field label="First property?">
            <select value={firstProperty ? 'Yes' : 'No'} onChange={(e) => setFirstProperty(e.target.value === 'Yes')} className={input}>
              <option>Yes</option>
              <option>No</option>
            </select>
          </Field>
          <Field label="Bank type">
            <select value={pref} onChange={(e) => setPref(e.target.value as typeof pref)} className={input}>
              <option value="all">Islamic and conventional</option>
              <option value="islamic">Islamic only</option>
              <option value="conventional">Conventional only</option>
            </select>
          </Field>
          <Field label="Tenure (years, 5–25)">
            <input type="number" min={5} max={25} value={tenure} onChange={(e) => setTenure(Number(e.target.value))} className={`${input} font-mono-num`} />
          </Field>
        </div>
        {!tenureOk && <p className="mt-2 text-xs text-[var(--bw-danger)]">Tenure must be 5 to 25 years. Showing 25 years.</p>}
      </section>

      <section className="bw-card p-0 overflow-x-auto">
        <div className="px-5 pt-4 pb-2 text-sm font-bold flex items-center justify-between gap-2">
          <span>{eligible} of {rows.length} UAE banks can lend</span>
          {hideBankNames && (
            <span className="rounded-full bg-[var(--bw-gold-tint)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--bw-gold-deep)]">
              Client Blind View (Bank Names Masked)
            </span>
          )}
        </div>
        <table className="w-full min-w-[820px] border-collapse">
          <thead>
            <tr className="border-b border-[var(--bw-line-strong)]">
              <th className={th}>Bank</th>
              <th className={th}>Result</th>
              <th className={`${th} text-end`}>Fixed rate</th>
              <th className={`${th} text-end`}>Max loan</th>
              <th className={`${th} text-end`}>EMI</th>
              <th className={`${th} text-end`}>DBR at stress</th>
              <th className={th}>Notes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={r.bank.code} className="border-b border-[var(--bw-line)]">
                <td className={`${td} font-semibold text-[var(--bw-ink)]`}>
                  {hideBankNames ? `UAE ${r.bank.islamic ? 'Islamic ' : ''}Partner Bank #${idx + 1}` : r.bank.name}
                  <div className="text-[11px] font-normal text-[var(--bw-muted)]">{r.bank.islamic ? 'Islamic' : 'Conventional'}</div>
                </td>
                <td className={`${td} font-semibold ${r.verdict === 'Not eligible' ? 'text-[var(--bw-danger)]' : ''}`}>{r.verdict}</td>
                <td className={`${td} text-end font-mono-num`}>{r.ratePct != null ? `${r.ratePct}%` : '—'}</td>
                <td className={`${td} text-end font-mono-num`}>{r.maxLoanAed ? fmtAed(r.maxLoanAed) : '—'}</td>
                <td className={`${td} text-end font-mono-num`}>{r.emiAed ? fmtAed(r.emiAed) : '—'}</td>
                <td className={`${td} text-end font-mono-num`}>{r.maxLoanAed ? `${r.stressedDbrPct}%` : '—'}</td>
                <td className={`${td} text-xs`}>{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
