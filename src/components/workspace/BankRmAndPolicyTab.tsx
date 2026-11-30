'use client';

import React, { useMemo, useState } from 'react';
import { Mail, PhoneCall } from '@/components/ui/icons';
import { fmtAed } from '@/components/os/UiKit';
import { dialViaSip } from '@/lib/sip-store';
import { answerBankPolicyQuery, evaluateAllBanksEligibility, UAE_BANK_POLICIES, UAE_BANK_RMS } from '@/lib/domain/bank-intelligence';

const input =
  'w-full h-9 px-2.5 rounded-md border border-[var(--bw-line-strong)] bg-[var(--bw-card,white)] text-sm text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]';
const th = 'py-2 px-3 text-start text-xs font-semibold text-[var(--bw-muted)]';
const td = 'py-2.5 px-3 text-[13px] text-[var(--bw-body)] align-top';
const num = (v: string) => (v.trim() === '' ? 0 : Math.max(0, Number(v) || 0));

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-[var(--bw-body)] mb-1">{label}</span>
      {children}
    </label>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex flex-wrap rounded-md border border-[var(--bw-line-strong)] overflow-hidden">
      {options.map(([k, label]) => (
        <button
          key={k}
          type="button"
          onClick={() => onChange(k)}
          aria-pressed={value === k}
          className={`px-3 py-1.5 text-xs font-semibold cursor-pointer border-e last:border-e-0 border-[var(--bw-line)] ${
            value === k ? 'bg-[var(--bw-ink)] text-[var(--bw-card,white)]' : 'bg-[var(--bw-card,white)] text-[var(--bw-body)] hover:bg-[var(--bw-soft)]'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function BankRmAndPolicyTab({ mode }: { mode: 'matcher' | 'matrix' | 'rms' }) {
  const [income, setIncome] = useState(35_000);
  const [propVal, setPropVal] = useState(2_800_000);
  const [emis, setEmis] = useState(1_500);
  const [ccLimits, setCcLimits] = useState(40_000);
  const [residency, setResidency] = useState<'uae_national' | 'expat_resident' | 'non_resident'>('expat_resident');
  const [employment, setEmployment] = useState<'salaried' | 'self_employed'>('salaried');
  const [pref, setPref] = useState<'all' | 'islamic' | 'conventional'>('all');
  const [tenorY, setTenorY] = useState(25);
  const [policyQ, setPolicyQ] = useState('');

  const [matrixFilter, setMatrixFilter] = useState<'all' | 'islamic' | 'conventional' | 'nonres' | 'selfemp' | 'commercial'>('all');
  const [matrixSearch, setMatrixSearch] = useState('');
  const [rmBank, setRmBank] = useState('ALL');
  const [rmSearch, setRmSearch] = useState('');

  const tenorOk = Number.isInteger(tenorY) && tenorY >= 5 && tenorY <= 25;
  const matches = useMemo(
    () =>
      evaluateAllBanksEligibility({
        monthlyIncomeAed: income,
        propertyValueAed: propVal,
        existingEmisAed: emis,
        creditCardLimitsAed: ccLimits,
        residency,
        employment,
        preference: pref,
        tenorYears: tenorOk ? tenorY : 25,
      }),
    [income, propVal, emis, ccLimits, residency, employment, pref, tenorY, tenorOk],
  );
  const answer = useMemo(() => (policyQ.trim() ? answerBankPolicyQuery(policyQ) : null), [policyQ]);

  const filteredMatrix = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    return UAE_BANK_POLICIES.filter((b) => {
      if (matrixFilter === 'islamic' && !b.loanType.includes('Islamic')) return false;
      if (matrixFilter === 'conventional' && !b.loanType.includes('Conventional')) return false;
      if (matrixFilter === 'nonres' && !b.nonResidentSupported) return false;
      if (matrixFilter === 'selfemp' && b.selfEmployedFriendly === 'Strict') return false;
      if (matrixFilter === 'commercial' && !b.commercialSupported) return false;
      if (q && !`${b.name} ${b.short} ${b.stlFixedSummary} ${b.keyNotes} ${b.emirates}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [matrixFilter, matrixSearch]);

  const rmBanks = useMemo(() => ['ALL', ...Array.from(new Set(UAE_BANK_RMS.map((r) => r.bank))).sort()], []);
  const filteredRms = useMemo(() => {
    const q = rmSearch.trim().toLowerCase();
    return UAE_BANK_RMS.filter((r) => {
      if (rmBank !== 'ALL' && r.bank !== rmBank) return false;
      if (q && !`${r.bank} ${r.desk} ${r.rmName} ${r.phone} ${r.email} ${r.escalationName || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rmBank, rmSearch]);

  if (mode === 'matcher') {
    const eligible = matches.filter((m) => m.verdict === 'Eligible').length;
    return (
      <div className="space-y-5 text-[var(--bw-ink)]">
        <section className="bw-card p-5">
          <h2 className="text-sm font-bold">Which banks can lend?</h2>
          <p className="text-xs text-[var(--bw-muted)] mb-3">
            Maximum loan is the lowest of the bank&apos;s LTV, the CBUAE cap (70% expat / 75% national above AED 5M) and 50% debt burden tested at the bank rate + 2%. Credit cards count at 5% of limit (DIB 2%).
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Monthly income (AED)">
              <input type="number" min={0} value={income} onChange={(e) => setIncome(num(e.target.value))} className={`${input} font-mono-num`} />
            </Field>
            <Field label="Property value (AED)">
              <input type="number" min={0} value={propVal} onChange={(e) => setPropVal(num(e.target.value))} className={`${input} font-mono-num`} />
            </Field>
            <Field label="Existing loan EMIs (AED / month)">
              <input type="number" min={0} value={emis} onChange={(e) => setEmis(num(e.target.value))} className={`${input} font-mono-num`} />
            </Field>
            <Field label="Total credit card limits (AED)">
              <input type="number" min={0} value={ccLimits} onChange={(e) => setCcLimits(num(e.target.value))} className={`${input} font-mono-num`} />
            </Field>
            <Field label="Residency">
              <select value={residency} onChange={(e) => setResidency(e.target.value as typeof residency)} className={input}>
                <option value="expat_resident">UAE resident (expat)</option>
                <option value="uae_national">UAE national</option>
                <option value="non_resident">Non-resident</option>
              </select>
            </Field>
            <Field label="Employment">
              <select value={employment} onChange={(e) => setEmployment(e.target.value as typeof employment)} className={input}>
                <option value="salaried">Salaried</option>
                <option value="self_employed">Self-employed</option>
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
              <input type="number" min={5} max={25} value={tenorY} onChange={(e) => setTenorY(Number(e.target.value))} className={`${input} font-mono-num`} />
            </Field>
          </div>
          {!tenorOk && <p className="mt-2 text-xs text-[var(--bw-danger)]">Tenure must be 5 to 25 years. Showing 25 years.</p>}
        </section>

        <section className="bw-card p-0 overflow-x-auto">
          <div className="px-5 pt-4 pb-2 text-sm font-bold">
            {eligible} of {matches.length} banks eligible
          </div>
          <table className="w-full min-w-[820px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--bw-line-strong)]">
                <th className={th}>Bank</th>
                <th className={th}>Result</th>
                <th className={`${th} text-end`}>Rate from</th>
                <th className={`${th} text-end`}>Max loan</th>
                <th className={`${th} text-end`}>EMI</th>
                <th className={`${th} text-end`}>DBR at stress</th>
                <th className={th}>Notes</th>
              </tr>
            </thead>
            <tbody>
              {matches.map((m) => (
                <tr key={m.bank.code} className="border-b border-[var(--bw-line)]">
                  <td className={`${td} font-semibold text-[var(--bw-ink)]`}>
                    {m.bank.name}
                    <div className="text-[11px] font-normal text-[var(--bw-muted)]">{m.bank.loanType}</div>
                  </td>
                  <td className={`${td} ${m.verdict === 'Ineligible' ? 'text-[var(--bw-danger)]' : ''} font-semibold`}>{m.verdict}</td>
                  <td className={`${td} text-end font-mono-num`}>{m.bank.indicativeBestRatePct}%</td>
                  <td className={`${td} text-end font-mono-num`}>
                    {fmtAed(m.maxLoanForPropertyAed)}
                    <div className="text-[11px] text-[var(--bw-muted)]">LTV cap {m.maxAllowedLtvPct}%</div>
                  </td>
                  <td className={`${td} text-end font-mono-num`}>{fmtAed(m.estimatedMonthlyEmiAed)}</td>
                  <td className={`${td} text-end font-mono-num`}>{m.stressedDbrPct}%</td>
                  <td className={`${td} text-xs`}>{m.reasons.join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="bw-card p-5">
          <h2 className="text-sm font-bold mb-2">Policy lookup</h2>
          <input value={policyQ} onChange={(e) => setPolicyQ(e.target.value)} placeholder="e.g. non-resident, self-employed, partial settlement, rental income" className={input} />
          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs">
            {['Non-resident', 'Airline staff', 'Life insurance', 'Partial settlement', 'Self-employed', 'Fastest TAT', 'Rental income'].map((q) => (
              <button key={q} type="button" onClick={() => setPolicyQ(q)} className="underline text-[var(--bw-primary)] cursor-pointer">
                {q}
              </button>
            ))}
          </div>
          {answer && (
            <div className="mt-4">
              <div className="text-[13px] font-semibold mb-2">{answer.headline}</div>
              <ul className="divide-y divide-[var(--bw-line)]">
                {answer.matchedBanks.map((hit) => (
                  <li key={hit.bank} className="py-2 text-[13px]">
                    <div className="font-semibold text-[var(--bw-ink)]">{hit.bank}</div>
                    <div className="text-[var(--bw-body)]">{hit.highlight}</div>
                    {hit.rmContact && <div className="text-xs text-[var(--bw-muted)] mt-0.5">RM: {hit.rmContact}</div>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    );
  }

  if (mode === 'matrix') {
    return (
      <div className="space-y-4 text-[var(--bw-ink)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            value={matrixFilter}
            onChange={setMatrixFilter}
            options={[
              ['all', `All (${UAE_BANK_POLICIES.length})`],
              ['islamic', 'Islamic'],
              ['conventional', 'Conventional'],
              ['selfemp', 'Self-employed'],
              ['nonres', 'Non-resident'],
              ['commercial', 'Commercial'],
            ]}
          />
          <input value={matrixSearch} onChange={(e) => setMatrixSearch(e.target.value)} placeholder="Search bank or policy" className={`${input} sm:w-64`} />
        </div>

        <section className="bw-card p-0 overflow-x-auto">
          <table className="w-full min-w-[1100px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--bw-line-strong)]">
                <th className={th}>Bank</th>
                <th className={th}>Fixed rates</th>
                <th className={th}>After fixed period</th>
                <th className={th}>Fees and insurance</th>
                <th className={th}>Settlement</th>
                <th className={th}>Limits</th>
                <th className={th}>Turnaround (working days)</th>
              </tr>
            </thead>
            <tbody>
              {filteredMatrix.map((b) => (
                <tr key={b.code} className="border-b border-[var(--bw-line)]">
                  <td className={td}>
                    <div className="font-semibold text-[var(--bw-ink)]">{b.name}</div>
                    <div className="text-[11px] text-[var(--bw-muted)]">{b.loanType}</div>
                    <div className="text-[11px] text-[var(--bw-muted)]">{b.emirates}</div>
                  </td>
                  <td className={`${td} text-xs space-y-0.5 max-w-[230px]`}>
                    <div><span className="text-[var(--bw-muted)]">STL:</span> {b.stlFixedSummary}</div>
                    <div><span className="text-[var(--bw-muted)]">NSTL:</span> {b.nstlFixedSummary}</div>
                    <div><span className="text-[var(--bw-muted)]">SE:</span> {b.selfEmployedFixedSummary}</div>
                    <div><span className="text-[var(--bw-muted)]">NR:</span> {b.nonResidentFixedSummary}</div>
                  </td>
                  <td className={`${td} text-xs max-w-[180px]`}>
                    <div>{b.postFixedMargin}</div>
                    <div className="text-[var(--bw-muted)] mt-0.5">Stress test: {b.stressTestRule}</div>
                  </td>
                  <td className={`${td} text-xs space-y-0.5 max-w-[220px]`}>
                    <div><span className="text-[var(--bw-muted)]">Processing:</span> {b.processingFee}</div>
                    <div><span className="text-[var(--bw-muted)]">Valuation:</span> {b.valuationFee}</div>
                    <div><span className="text-[var(--bw-muted)]">Life:</span> {b.lifeInsuranceNote}</div>
                    <div><span className="text-[var(--bw-muted)]">Property:</span> {b.propertyInsuranceNote}</div>
                    <div><span className="text-[var(--bw-muted)]">Fee finance:</span> {b.feeFinance}</div>
                  </td>
                  <td className={`${td} text-xs space-y-0.5 max-w-[190px]`}>
                    <div><span className="text-[var(--bw-muted)]">Partial:</span> {b.partialSettlement}</div>
                    <div><span className="text-[var(--bw-muted)]">Early:</span> {b.earlySettlement}</div>
                  </td>
                  <td className={`${td} text-xs space-y-0.5 font-mono-num`}>
                    <div>LTV: national {b.maxLtvLocalPct}% · expat {b.maxLtvExpatPct}% · NR {b.nonResidentSupported ? `${b.maxLtvNonResPct}%` : 'no'}</div>
                    <div>Min salary {fmtAed(b.minSalaryExpatAed)}</div>
                    <div>Loan {fmtAed(b.minLoanAed, true)} – {fmtAed(b.maxLoanAed, true)}</div>
                    <div>Tenure up to {b.maxTenureYears} years</div>
                  </td>
                  <td className={`${td} text-xs font-mono-num`}>
                    <div className="font-semibold text-[var(--bw-ink)]">{b.totalTatDays} total</div>
                    <div className="text-[var(--bw-muted)]">
                      Pre-approval {b.paTatDays} · valuation {b.valuationTatDays} · offer letter {b.folTatDays}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredMatrix.length === 0 && <p className="p-5 text-xs text-[var(--bw-muted)]">No bank matches.</p>}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-[var(--bw-ink)]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold">Bank contacts ({filteredRms.length})</h2>
          <p className="text-xs text-[var(--bw-muted)]">Relationship managers, submission desks and escalation contacts.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={rmBank} onChange={(e) => setRmBank(e.target.value)} className={`${input} sm:w-52`}>
            {rmBanks.map((b) => (
              <option key={b} value={b}>
                {b === 'ALL' ? 'All banks' : b}
              </option>
            ))}
          </select>
          <input value={rmSearch} onChange={(e) => setRmSearch(e.target.value)} placeholder="Search name, phone, email" className={`${input} sm:w-64`} />
        </div>
      </div>

      <section className="bw-card p-0 overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse">
          <thead>
            <tr className="border-b border-[var(--bw-line-strong)]">
              <th className={th}>Bank / desk</th>
              <th className={th}>Name</th>
              <th className={th}>Phone</th>
              <th className={th}>Email</th>
              <th className={th}>Direct submission</th>
              <th className={th}>Escalation</th>
            </tr>
          </thead>
          <tbody>
            {filteredRms.map((rm, i) => (
              <tr key={`${rm.bank}-${rm.rmName}-${i}`} className="border-b border-[var(--bw-line)]">
                <td className={td}>
                  <div className="font-semibold text-[var(--bw-ink)]">{rm.bank}</div>
                  <div className="text-[11px] text-[var(--bw-muted)]">{rm.desk}</div>
                </td>
                <td className={td}>{rm.rmName}</td>
                <td className={`${td} whitespace-nowrap`}>
                  {rm.phone ? (
                    <span className="inline-flex items-center gap-2">
                      <a href={`tel:${rm.phone.replace(/\s+/g, '')}`} className="font-mono-num hover:underline">
                        {rm.phone}
                      </a>
                      <button
                        type="button"
                        onClick={() => dialViaSip({ number: rm.phone, name: `${rm.rmName} (${rm.bank})`, category: 'Bank RM' })}
                        title="Call from office line"
                        aria-label={`Call ${rm.rmName} from office line`}
                        className="text-[var(--bw-muted)] hover:text-[var(--bw-ink)] cursor-pointer"
                      >
                        <PhoneCall size={13} />
                      </button>
                    </span>
                  ) : (
                    <span className="text-[var(--bw-muted)]">—</span>
                  )}
                </td>
                <td className={td}>
                  {rm.email ? (
                    <a href={`mailto:${rm.email}`} className="inline-flex items-center gap-1 hover:underline break-all">
                      <Mail size={12} className="shrink-0 text-[var(--bw-muted)]" /> {rm.email}
                    </a>
                  ) : (
                    <span className="text-[var(--bw-muted)]">—</span>
                  )}
                </td>
                <td className={td}>{rm.directSubmissionAllowed ? 'Yes' : 'No'}</td>
                <td className={`${td} text-xs`}>
                  {rm.escalationName ? (
                    <>
                      {rm.escalationName}
                      {rm.escalationPhone && <div className="font-mono-num">{rm.escalationPhone}</div>}
                      {rm.escalationEmail && <div className="break-all">{rm.escalationEmail}</div>}
                    </>
                  ) : (
                    <span className="text-[var(--bw-muted)]">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
