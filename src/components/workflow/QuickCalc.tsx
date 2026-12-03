'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileText, Plus } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed } from '@/components/os/UiKit';
import { Btn, Field, Pill, inputCls } from '@/components/office/ui';
import { buildEligibilitySummary, evaluateBanks, type EligibilityInput } from '@/lib/domain/eligibility';
import { useRegister } from '@/lib/registers/client';
import { newRow } from '@/lib/registers/types';
import { useWorkflow } from '@/lib/workflow/client';
import { EMPLOYMENT_LABEL, RESIDENCY_LABEL, ageFromDob, newCase, suggestBanks, type Employment, type MortgageCase, type Residency } from '@/lib/workflow/playbook';
import { proposalForCase } from '@/lib/workflow/proposal-bridge';

const RES_MAP: Record<Residency, EligibilityInput['residency']> = { expat: 'expat_resident', national: 'uae_national', non_resident: 'non_resident' };

/** Quick eligibility (CBUAE + stress test, every bank) and a 2–4 bank proposal in one screen. */
export function QuickCalc() {
  const { user, toast } = useOs();
  const router = useRouter();
  const wf = useWorkflow();
  const proposals = useRegister('proposals_today');
  const [v, setV] = useState({
    client: '',
    residency: 'expat' as Residency,
    employment: 'salaried' as Employment,
    loanType: 'Home loan',
    propertyValueAed: 2_000_000,
    ltvPct: 0,
    monthlyIncomeAed: 40_000,
    cardLimitAed: 0,
    personalLoanEmiAed: 0,
    autoLoanEmiAed: 0,
    mortgageEmiAed: 0,
    otherEmiAed: 0,
    dob: '',
    tenureYears: 25,
    firstProperty: true,
    offPlan: false,
    banks: 3,
  });
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((x) => ({ ...x, [k]: val }));
  const num = (s: string) => Math.max(0, Number(s) || 0);
  const emis = v.personalLoanEmiAed + v.autoLoanEmiAed + v.mortgageEmiAed + v.otherEmiAed;
  const age = ageFromDob(v.dob);

  const elig = useMemo(() => {
    const input: EligibilityInput = {
      monthlyIncomeAed: v.monthlyIncomeAed,
      propertyValueAed: v.propertyValueAed,
      existingEmisAed: emis,
      creditCardLimitsAed: v.cardLimitAed,
      residency: RES_MAP[v.residency],
      employment: v.employment,
      firstProperty: v.firstProperty,
      preference: 'all',
      tenureYears: v.tenureYears,
      offPlan: v.offPlan,
      ageYears: age ?? undefined,
    };
    const rows = evaluateBanks(input);
    return { rows, summary: buildEligibilitySummary(input, rows) };
  }, [v, emis, age]);

  const asCase: MortgageCase = useMemo(
    () =>
      newCase(wf.playbook, {
        clientName: v.client || 'Quick quote',
        residency: v.residency,
        employment: v.employment,
        loanType: v.loanType,
        propertyValueAed: v.propertyValueAed,
        ltvPct: v.ltvPct,
        loanAmountAed: v.ltvPct ? 0 : Math.min(elig.summary.recommendedLoanAed || 0, v.propertyValueAed),
        monthlyIncomeAed: v.monthlyIncomeAed,
        cardLimitAed: v.cardLimitAed,
        personalLoanEmiAed: v.personalLoanEmiAed,
        autoLoanEmiAed: v.autoLoanEmiAed,
        mortgageEmiAed: v.mortgageEmiAed,
        otherEmiAed: v.otherEmiAed,
        dob: v.dob,
        tenureMonths: Math.round(Math.min(elig.summary.effectiveTenureYears || v.tenureYears, v.tenureYears) * 12),
        firstProperty: v.firstProperty,
        transaction: v.offPlan ? 'off_plan' : 'resale',
      }),
    [wf.playbook, v, elig.summary],
  );
  const bankCodes = useMemo(() => suggestBanks(wf.playbook, asCase, v.banks), [wf.playbook, asCase, v.banks]);
  const prop = useMemo(() => proposalForCase(wf.playbook, { ...asCase, proposalBanks: bankCodes }, bankCodes), [wf.playbook, asCase, bankCodes]);
  const s = elig.summary;

  async function saveProposal() {
    if (!proposals.schema) return;
    const names = bankCodes.map((c) => wf.playbook.banks.find((b) => b.code === c)?.name ?? c).join(', ');
    try {
      await proposals.saveRow(
        newRow(proposals.schema, user?.name ?? '', new Date(), {
          client: v.client || 'Quick quote',
          profile: v.employment === 'self_employed' ? 'Self-employed' : 'Salaried',
          loan_type: v.loanType,
          property_value: v.propertyValueAed,
          loan_amount: asCase.loanAmountAed || Math.round((v.propertyValueAed * (v.ltvPct || s.ltvCapPct)) / 100),
          banks: names,
          status: 'Sent',
        }),
      );
      toast('Added to proposals of the day');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save', 'err');
    }
  }

  async function startCase() {
    if (!v.client.trim()) return toast('Enter the client name first', 'err');
    try {
      await wf.saveCase({ ...asCase, clientName: v.client.trim(), advisor: user?.name ?? '', proposalBanks: bankCodes, stageId: wf.playbook.stages.find((x) => x.id === 'proposal')?.id ?? asCase.stageId });
      toast('Case created');
      router.push('/os/cases');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save', 'err');
    }
  }

  const statusTone = s.overallStatus === 'Eligible' ? 'green' : s.overallStatus === 'Limited by DBR' ? 'amber' : 'red';

  return (
    <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
      <form className="bw-card grid content-start gap-3 p-4" onSubmit={(e) => e.preventDefault()}>
        <h3 className="m-0 text-[14px] font-extrabold text-[var(--bw-ink)]">Client</h3>
        <Field label="Client name">
          <input className={inputCls} value={v.client} onChange={(e) => set('client', e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Residency">
            <select className={inputCls} value={v.residency} onChange={(e) => set('residency', e.target.value as Residency)}>
              {Object.entries(RESIDENCY_LABEL).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </select>
          </Field>
          <Field label="Profile">
            <select className={inputCls} value={v.employment} onChange={(e) => set('employment', e.target.value as Employment)}>
              {Object.entries(EMPLOYMENT_LABEL).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </select>
          </Field>
          <Field label="Loan type">
            <select className={inputCls} value={v.loanType} onChange={(e) => set('loanType', e.target.value)}>
              {wf.playbook.lists.loanTypes.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Date of birth">
            <input type="date" className={inputCls} value={v.dob} onChange={(e) => set('dob', e.target.value)} />
          </Field>
          <Field label="Property price">
            <input type="number" className={inputCls} value={v.propertyValueAed || ''} onChange={(e) => set('propertyValueAed', num(e.target.value))} />
          </Field>
          <Field label="LTV wanted % (blank = max)">
            <input type="number" className={inputCls} value={v.ltvPct || ''} onChange={(e) => set('ltvPct', Math.min(100, num(e.target.value)))} />
          </Field>
          <Field label="Tenure (years)">
            <input type="number" className={inputCls} value={v.tenureYears || ''} onChange={(e) => set('tenureYears', Math.min(25, num(e.target.value)))} />
          </Field>
          <Field label="Monthly income">
            <input type="number" className={inputCls} value={v.monthlyIncomeAed || ''} onChange={(e) => set('monthlyIncomeAed', num(e.target.value))} />
          </Field>
          <Field label="Total card limits">
            <input type="number" className={inputCls} value={v.cardLimitAed || ''} onChange={(e) => set('cardLimitAed', num(e.target.value))} />
          </Field>
          <Field label="Personal loan EMI">
            <input type="number" className={inputCls} value={v.personalLoanEmiAed || ''} onChange={(e) => set('personalLoanEmiAed', num(e.target.value))} />
          </Field>
          <Field label="Auto loan EMI">
            <input type="number" className={inputCls} value={v.autoLoanEmiAed || ''} onChange={(e) => set('autoLoanEmiAed', num(e.target.value))} />
          </Field>
          <Field label="Mortgage EMI">
            <input type="number" className={inputCls} value={v.mortgageEmiAed || ''} onChange={(e) => set('mortgageEmiAed', num(e.target.value))} />
          </Field>
          <Field label="Other loan EMI">
            <input type="number" className={inputCls} value={v.otherEmiAed || ''} onChange={(e) => set('otherEmiAed', num(e.target.value))} />
          </Field>
          <Field label="Banks in proposal">
            <select className={inputCls} value={v.banks} onChange={(e) => set('banks', Number(e.target.value))}>
              {[2, 3, 4].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="flex flex-wrap gap-3 text-[12.5px] font-bold text-[var(--bw-ink)]">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={!v.firstProperty} onChange={(e) => set('firstProperty', !e.target.checked)} /> Second property
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={v.offPlan} onChange={(e) => set('offPlan', e.target.checked)} /> Off-plan
          </label>
        </div>
      </form>

      <div className="grid content-start gap-4">
        <div className="bw-card p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h3 className="m-0 text-[14px] font-extrabold text-[var(--bw-ink)]">Eligibility</h3>
            <Pill tone={statusTone}>{s.overallStatus}</Pill>
            <span className="ml-auto flex gap-2">
              <Btn small onClick={saveProposal}>
                <FileText size={13} /> Add to proposals of the day
              </Btn>
              <Btn small tone="primary" onClick={startCase}>
                <Plus size={13} /> Start a case
              </Btn>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kpi k="Max LTV" v={`${s.ltvCapPct}%`} />
            <Kpi k="Max loan by LTV" v={fmtAed(s.maxLoanByLtvAed)} />
            <Kpi k="Recommended loan" v={fmtAed(s.recommendedLoanAed)} strong />
            <Kpi k="EMI (at rate)" v={fmtAed(s.recommendedEmiAed)} />
            <Kpi k="Existing debt / month" v={fmtAed(s.totalExistingDebtAed)} />
            <Kpi k="Current DBR" v={`${s.existingDbrPct}%`} />
            <Kpi k="Tenure used" v={`${s.effectiveTenureYears} years${age != null ? ` (age ${age})` : ''}`} />
            <Kpi k="Cash needed at transfer" v={fmtAed(s.handover.totalCashAtHandoverAed)} />
          </div>
          {s.remediationSteps.length > 0 && (
            <ul className="m-0 mt-3 grid gap-1 pl-4 text-[12px] text-[var(--bw-body)]">
              {s.remediationSteps.slice(0, 4).map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
        </div>

        {prop && (
          <div className="bw-card overflow-x-auto p-4">
            <h3 className="m-0 mb-1 text-[14px] font-extrabold text-[var(--bw-ink)]">Quick proposal — {prop.financePct}% finance</h3>
            <p className="m-0 mb-3 text-[11.5px] text-[var(--bw-muted)]">Best payout first (set payouts in Playbook → Banks & payouts). Same formulas as the Proposal Sheet workbook.</p>
            <table className="w-full min-w-[560px] border-collapse text-[12.5px]">
              <thead>
                <tr className="text-left text-[10.5px] uppercase tracking-wide text-[var(--bw-muted)]">
                  <th className="py-1.5 pr-3">Bank</th>
                  <th className="py-1.5 pr-3">Rate</th>
                  <th className="py-1.5 pr-3">Loan</th>
                  <th className="py-1.5 pr-3">Monthly incl. insurance</th>
                  <th className="py-1.5 pr-3">After fixed</th>
                  <th className="py-1.5 pr-3">Upfront</th>
                  <th className="py-1.5">Payout</th>
                </tr>
              </thead>
              <tbody>
                {prop.result.outcomes.map((o, i) => {
                  const code = bankCodes[i]!;
                  const pb = wf.playbook.banks.find((b) => b.code === code);
                  if (!o) return null;
                  if (!o.ok)
                    return (
                      <tr key={code} className="border-t border-[var(--bw-glass-rim)]">
                        <td className="py-2 pr-3 font-bold">{pb?.name ?? code}</td>
                        <td colSpan={6} className="py-2 text-[12px] text-[var(--bw-danger)]">{o.errors.join(' ')}</td>
                      </tr>
                    );
                  const r = o.result;
                  return (
                    <tr key={code} className="border-t border-[var(--bw-glass-rim)]">
                      <td className="py-2 pr-3 font-bold">{pb?.name ?? code}</td>
                      <td className="py-2 pr-3">
                        {r.input.fixedRatePct}% / {Math.round(r.input.fixedMonths / 12)}y
                      </td>
                      <td className="py-2 pr-3">{fmtAed(r.loanAmountAed)}</td>
                      <td className="py-2 pr-3 font-bold">{fmtAed(Math.round(r.first.total))}</td>
                      <td className="py-2 pr-3">{r.afterFixed ? fmtAed(Math.round(r.afterFixed.total)) : '—'}</td>
                      <td className="py-2 pr-3">{fmtAed(Math.round(r.customerPaysAed))}</td>
                      <td className="py-2 font-bold text-[var(--bw-gold-deep)]">{pb?.payoutPct != null ? fmtAed(Math.round((r.loanAmountAed * pb.payoutPct) / 100)) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="bw-card overflow-x-auto p-4">
          <h3 className="m-0 mb-3 text-[14px] font-extrabold text-[var(--bw-ink)]">Every bank (stress-tested DBR)</h3>
          <table className="w-full min-w-[560px] border-collapse text-[12.5px]">
            <thead>
              <tr className="text-left text-[10.5px] uppercase tracking-wide text-[var(--bw-muted)]">
                <th className="py-1.5 pr-3">Bank</th>
                <th className="py-1.5 pr-3">Result</th>
                <th className="py-1.5 pr-3">Rate</th>
                <th className="py-1.5 pr-3">Max loan</th>
                <th className="py-1.5 pr-3">EMI</th>
                <th className="py-1.5">Note</th>
              </tr>
            </thead>
            <tbody>
              {elig.rows
                .slice()
                .sort((a, b) => b.maxLoanAed - a.maxLoanAed)
                .map((r) => (
                  <tr key={r.bank.code} className="border-t border-[var(--bw-glass-rim)]">
                    <td className="py-1.5 pr-3 font-bold">{r.bank.name}</td>
                    <td className="py-1.5 pr-3">
                      <Pill tone={r.verdict === 'Eligible' ? 'green' : r.verdict === 'Limited by DBR' ? 'amber' : 'red'}>{r.verdict}</Pill>
                    </td>
                    <td className="py-1.5 pr-3">{r.ratePct != null ? `${r.ratePct}%` : '—'}</td>
                    <td className="py-1.5 pr-3">{r.maxLoanAed ? fmtAed(r.maxLoanAed) : '—'}</td>
                    <td className="py-1.5 pr-3">{r.emiAed ? fmtAed(r.emiAed) : '—'}</td>
                    <td className="py-1.5 text-[11.5px] text-[var(--bw-muted)]">{r.note}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Kpi({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="rounded-[8px] bg-[var(--bw-soft)] px-3 py-2">
      <div className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--bw-muted)]">{k}</div>
      <div className={`text-[14px] font-extrabold ${strong ? 'text-[var(--bw-primary)]' : 'text-[var(--bw-ink)]'}`}>{v}</div>
    </div>
  );
}
