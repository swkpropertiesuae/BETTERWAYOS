'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, Check, CheckCircle2, Copy, ExternalLink, MessageCircle, Trash2 } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed } from '@/components/os/UiKit';
import { Btn, Field, Modal, Pill, Text, inputCls } from '@/components/office/ui';
import { Tabs } from './Sortable';
import {
  EMIRATES,
  EMPLOYMENT_LABEL,
  LEAD_SOURCES,
  RESIDENCY_LABEL,
  TRANSACTION_LABEL,
  docsProgress,
  fillTemplate,
  moveCase,
  nextStageId,
  profileFor,
  rankBanks,
  rulesFor,
  suggestBanks,
  tasksFor,
  templateVars,
  type CaseStatus,
  type MortgageCase,
  type Playbook,
} from '@/lib/workflow/playbook';
import { proposalForCase } from '@/lib/workflow/proposal-bridge';

type Tab = 'overview' | 'documents' | 'proposal' | 'steps' | 'messages' | 'notes';
const STATUS: Record<CaseStatus, string> = { active: 'Active', on_hold: 'On hold', lost: 'Lost', closed: 'Closed' };

export function CaseDrawer({
  pb,
  value,
  onSave,
  onDelete,
  onClose,
  canDelete,
  initialTab = 'overview',
}: {
  pb: Playbook;
  value: MortgageCase;
  onSave: (c: MortgageCase) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
  onClose: () => void;
  canDelete: boolean;
  initialTab?: Tab;
}) {
  const { toast } = useOs();
  const [c, setC] = useState(value);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [state, setState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const first = useRef(true);

  // Autosave 700 ms after the last change.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setState('dirty');
    const tm = setTimeout(async () => {
      if (!c.clientName.trim()) return;
      setState('saving');
      try {
        await onSave(c);
        setState('saved');
      } catch (e) {
        setState('dirty');
        toast(e instanceof Error ? e.message : 'Could not save', 'err');
      }
    }, 700);
    return () => clearTimeout(tm);
  }, [c]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof MortgageCase>(k: K, v: MortgageCase[K]) => setC((x) => ({ ...x, [k]: v }));
  const rule = profileFor(pb, c);
  const rules = rulesFor(pb, c);
  const docs = docsProgress(pb, c);
  const stage = pb.stages.find((s) => s.id === c.stageId);

  return (
    <Modal title={c.clientName || 'New case'} onClose={onClose} wide>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Pill tone="slate">{c.ref}</Pill>
        {rule ? <Pill tone="blue">{rule.label}</Pill> : <Pill tone="amber">Profile not set</Pill>}
        <select
          value={c.stageId}
          onChange={(e) => setC((x) => moveCase(x, e.target.value))}
          className={`${inputCls} !h-8 !w-auto !rounded-full font-bold`}
          style={{ color: stage?.color }}
          aria-label="Stage"
        >
          {pb.stages.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
        <select value={c.status} onChange={(e) => set('status', e.target.value as CaseStatus)} className={`${inputCls} !h-8 !w-auto !rounded-full`} aria-label="Status">
          {Object.entries(STATUS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <span className="ml-auto text-[11.5px] font-semibold text-[var(--bw-muted)]">
          {state === 'saving' ? 'Saving…' : state === 'dirty' ? (c.clientName.trim() ? 'Unsaved' : 'Enter the client name to save') : 'All changes saved'}
        </span>
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: 'Client & rules' },
          { id: 'documents', label: 'Documents', badge: rule ? `${docs.received}/${docs.required}` : '' },
          { id: 'proposal', label: 'Proposal', badge: c.proposalBanks.length || '' },
          { id: 'steps', label: 'Steps' },
          { id: 'messages', label: 'Messages' },
          { id: 'notes', label: 'Notes', badge: c.notes.length || '' },
        ]}
      />

      <div className="mt-4">
        {tab === 'overview' && <Overview pb={pb} c={c} set={set} rules={rules} />}
        {tab === 'documents' && <Documents pb={pb} c={c} setC={setC} />}
        {tab === 'proposal' && <Proposal pb={pb} c={c} setC={setC} />}
        {tab === 'steps' && <Steps pb={pb} c={c} setC={setC} />}
        {tab === 'messages' && <Messages pb={pb} c={c} />}
        {tab === 'notes' && <Notes c={c} setC={setC} />}
      </div>

      {canDelete && (
        <div className="mt-6 flex justify-end border-t border-[var(--bw-glass-rim)] pt-4">
          <Btn
            small
            tone="danger"
            onClick={async () => {
              if (!window.confirm(`Delete the case for ${c.clientName || 'this client'}? This cannot be undone.`)) return;
              await onDelete(c.id);
              onClose();
            }}
          >
            <Trash2 size={14} /> Delete case
          </Btn>
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------

function Overview({ pb, c, set, rules }: { pb: Playbook; c: MortgageCase; set: <K extends keyof MortgageCase>(k: K, v: MortgageCase[K]) => void; rules: ReturnType<typeof rulesFor> }) {
  const n = (v: string) => Math.max(0, Number(v) || 0);
  return (
    <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
      <div className="grid gap-4">
        <Group title="1 · Client">
          <Field label="Client name">
            <Text value={c.clientName} onChange={(v) => set('clientName', v)} />
          </Field>
          <Field label="Phone / WhatsApp">
            <Text value={c.phone} onChange={(v) => set('phone', v)} placeholder="+971 5x xxx xxxx" />
          </Field>
          <Field label="Email">
            <Text value={c.email} onChange={(v) => set('email', v)} />
          </Field>
          <Field label="Nationality">
            <Text value={c.nationality} onChange={(v) => set('nationality', v)} />
          </Field>
          <Field label="Lead source">
            <Sel value={c.source} onChange={(v) => set('source', v)} options={LEAD_SOURCES.map((s) => [s, s])} />
          </Field>
          <Field label="Advisor">
            <Text value={c.advisor} onChange={(v) => set('advisor', v)} />
          </Field>
        </Group>
        <Group title="2 · Property location">
          <Field label="Emirate">
            <Sel value={c.emirate} onChange={(v) => set('emirate', v)} options={EMIRATES.map((s) => [s, s])} />
          </Field>
          <Field label="Community / project">
            <Text value={c.community} onChange={(v) => set('community', v)} />
          </Field>
        </Group>
        <Group title="3 · Profile">
          <Field label="Residency">
            <Sel value={c.residency} onChange={(v) => set('residency', v as MortgageCase['residency'])} options={[['', 'Choose…'], ...Object.entries(RESIDENCY_LABEL)]} />
          </Field>
          <Field label="Employment">
            <Sel value={c.employment} onChange={(v) => set('employment', v as MortgageCase['employment'])} options={[['', 'Choose…'], ...Object.entries(EMPLOYMENT_LABEL)]} />
          </Field>
        </Group>
        <Group title="4 · Deal">
          <Field label="Transaction">
            <Sel value={c.transaction} onChange={(v) => set('transaction', v as MortgageCase['transaction'])} options={Object.entries(TRANSACTION_LABEL)} />
          </Field>
          <Field label="Property">
            <Sel value={c.firstProperty ? '1' : '2'} onChange={(v) => set('firstProperty', v === '1')} options={[['1', 'First property'], ['2', 'Second property']]} />
          </Field>
          <Field label="Property value (AED)">
            <Text type="number" value={c.propertyValueAed || ''} onChange={(v) => set('propertyValueAed', n(v))} />
          </Field>
          <Field label="Loan needed (AED, blank = max)">
            <Text type="number" value={c.loanAmountAed || ''} onChange={(v) => set('loanAmountAed', n(v))} />
          </Field>
          <Field label="Tenure (months, max 300)">
            <Text type="number" value={c.tenureMonths || ''} onChange={(v) => set('tenureMonths', Math.min(300, n(v)))} />
          </Field>
        </Group>
        <Group title="5 · Income & liabilities">
          <Field label="Monthly income (AED)">
            <Text type="number" value={c.monthlyIncomeAed || ''} onChange={(v) => set('monthlyIncomeAed', n(v))} />
          </Field>
          <Field label="Total credit card limit (AED)">
            <Text type="number" value={c.cardLimitAed || ''} onChange={(v) => set('cardLimitAed', n(v))} />
          </Field>
          <Field label="Other loan instalments / month (AED)">
            <Text type="number" value={c.otherEmiAed || ''} onChange={(v) => set('otherEmiAed', n(v))} />
          </Field>
        </Group>
        {pb.customFields.length > 0 && (
          <Group title="More">
            {pb.customFields.map((f) => {
              const v = c.custom[f.id] ?? '';
              const upd = (x: string) => set('custom', { ...c.custom, [f.id]: x });
              return (
                <Field key={f.id} label={f.label} className={f.type === 'textarea' ? 'sm:col-span-2' : ''}>
                  {f.type === 'select' ? (
                    <Sel value={v} onChange={upd} options={[['', '—'], ...f.options.map((o) => [o, o] as [string, string])]} />
                  ) : f.type === 'textarea' ? (
                    <textarea value={v} onChange={(e) => upd(e.target.value)} rows={3} className={`${inputCls} h-auto py-2`} />
                  ) : (
                    <Text type={f.type} value={v} onChange={upd} />
                  )}
                </Field>
              );
            })}
          </Group>
        )}
      </div>

      <aside className="grid content-start gap-3">
        <div className="bw-card p-4">
          <h4 className="m-0 mb-3 text-[13px] font-extrabold text-[var(--bw-ink)]">Rules for this client</h4>
          {!rules ? (
            <p className="m-0 text-[12.5px] text-[var(--bw-muted)]">Set residency and employment to see the LTV, documents, fees and banks for this client.</p>
          ) : (
            <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-2 text-[12.5px]">
              <Stat k="Profile" v={rules.rule.label} wide />
              <Stat k="Max LTV" v={`${rules.maxLtvPct}%`} />
              <Stat k="Max loan" v={c.propertyValueAed ? fmtAed(rules.maxLoanAed) : '—'} />
              <Stat k="Requested LTV" v={rules.requestedLtvPct != null ? `${rules.requestedLtvPct}%` : '—'} bad={!rules.ltvOk} />
              <Stat k="EMI room (50% DBR)" v={rules.dbrRoomAed != null ? fmtAed(rules.dbrRoomAed) : '—'} bad={rules.dbrRoomAed != null && rules.dbrRoomAed <= 0} />
              <Stat k="Pre-approval fee" v={rules.rule.preApprovalFeeAed ? `AED ${rules.rule.preApprovalFeeAed.toLocaleString('en-US')}` : 'None'} />
              <Stat k="Statements" v={`${rules.rule.personalStatementMonths}m personal${rules.rule.companyStatementMonths ? ` + ${rules.rule.companyStatementMonths}m company` : ''}`} />
            </dl>
          )}
          {rules?.warnings.length ? (
            <ul className="m-0 mt-3 grid gap-1.5 p-0">
              {rules.warnings.map((w) => (
                <li key={w} className="flex list-none gap-1.5 text-[12px] text-[var(--bw-body)]">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0 text-[var(--bw-warning)]" />
                  {w}
                </li>
              ))}
            </ul>
          ) : null}
          {rules?.rule.notes ? <p className="m-0 mt-3 rounded-xl bg-[var(--bw-soft)] p-2.5 text-[12px] text-[var(--bw-body)]">{rules.rule.notes}</p> : null}
        </div>
        <p className="m-0 text-[11.5px] text-[var(--bw-muted)]">
          Rules come from the <Link href="/os/playbook?tab=profiles" className="font-bold text-[var(--bw-primary)]">Playbook</Link>. EMI room is indicative: 50% of income less 5% of card limits and other instalments.
        </p>
      </aside>
    </div>
  );
}

function Documents({ pb, c, setC }: { pb: Playbook; c: MortgageCase; setC: React.Dispatch<React.SetStateAction<MortgageCase>> }) {
  const rule = profileFor(pb, c);
  if (!rule) return <NeedProfile />;
  const tpl = pb.templates.find((t) => t.id === rule.docsTemplateId);
  const docs = docsProgress(pb, c);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="bw-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h4 className="m-0 text-[13px] font-extrabold text-[var(--bw-ink)]">Checklist — {rule.label}</h4>
          <Pill tone={docs.missing.length ? 'amber' : 'green'}>
            {docs.received}/{docs.required} required
          </Pill>
        </div>
        <ul className="m-0 grid gap-1 p-0">
          {rule.documents.map((d) => {
            const got = c.docsReceived[d.id];
            return (
              <li key={d.id} className="list-none">
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl px-2 py-1.5 hover:bg-[var(--bw-soft)]">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={Boolean(got)}
                    onChange={(e) =>
                      setC((x) => {
                        const next = { ...x.docsReceived };
                        if (e.target.checked) next[d.id] = new Date().toISOString();
                        else delete next[d.id];
                        return { ...x, docsReceived: next };
                      })
                    }
                  />
                  <span className={`text-[12.5px] ${got ? 'text-[var(--bw-muted)] line-through' : 'text-[var(--bw-ink)]'}`}>
                    {d.label}
                    {!d.required && <span className="ml-1 text-[11px] text-[var(--bw-muted)] no-underline">(optional)</span>}
                  </span>
                  {got && <span className="ml-auto shrink-0 text-[10.5px] text-[var(--bw-muted)]">{new Date(got).toLocaleDateString('en-GB')}</span>}
                </label>
              </li>
            );
          })}
        </ul>
        <p className="m-0 mt-3 text-[11.5px] text-[var(--bw-muted)]">
          Upload the files themselves in <Link href="/os/vault" className="font-bold text-[var(--bw-primary)]">Client documents</Link>.
        </p>
      </div>
      {tpl ? <MessageCard title={tpl.name} text={fillTemplate(tpl.body, templateVars(pb, c))} phone={c.phone} /> : null}
    </div>
  );
}

function Proposal({ pb, c, setC }: { pb: Playbook; c: MortgageCase; setC: React.Dispatch<React.SetStateAction<MortgageCase>> }) {
  const rule = profileFor(pb, c);
  const ranked = useMemo(() => rankBanks(pb, c), [pb, c]);
  const prop = useMemo(() => proposalForCase(pb, c, c.proposalBanks), [pb, c]);
  if (!rule) return <NeedProfile />;
  if (!(c.propertyValueAed > 0)) return <p className="text-[13px] text-[var(--bw-muted)]">Enter the property value on the Client & rules tab first.</p>;

  const toggle = (code: string) =>
    setC((x) => {
      const on = x.proposalBanks.includes(code);
      if (!on && x.proposalBanks.length >= 4) return x;
      return { ...x, proposalBanks: on ? x.proposalBanks.filter((b) => b !== code) : [...x.proposalBanks, code] };
    });

  const options = prop?.result.outcomes ?? [];
  const valid = options.flatMap((o, i) => (o?.ok ? [{ i, r: o.result }] : []));
  const payoutOf = (code: string) => pb.banks.find((b) => b.code === code)?.payoutPct ?? null;
  const best = valid.slice().sort((a, b) => (payoutOf(b.r.bank.code) ?? -1) - (payoutOf(a.r.bank.code) ?? -1) || a.r.first.total - b.r.first.total)[0];

  return (
    <div className="grid gap-4">
      <div className="bw-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 className="m-0 text-[13px] font-extrabold text-[var(--bw-ink)]">Pick 2–4 banks — best payout first</h4>
          <div className="flex gap-2">
            {[2, 3, 4].map((n) => (
              <Btn key={n} small onClick={() => setC((x) => ({ ...x, proposalBanks: suggestBanks(pb, x, n) }))}>
                Top {n}
              </Btn>
            ))}
          </div>
        </div>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {ranked.map((p) => {
            const on = c.proposalBanks.includes(p.bank.code);
            const blocked = p.blockers.length > 0;
            return (
              <button
                key={p.bank.code}
                type="button"
                disabled={blocked && !on}
                onClick={() => toggle(p.bank.code)}
                className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  on ? 'border-[var(--bw-primary)] bg-[var(--bw-primary-tint)]' : 'border-[var(--bw-glass-rim)] bg-white/60 hover:border-[var(--bw-primary)] dark:bg-white/[0.04]'
                }`}
              >
                <span className={`grid size-5 shrink-0 place-items-center rounded-md border ${on ? 'border-[var(--bw-primary)] bg-[var(--bw-primary)] text-white' : 'border-[var(--bw-glass-rim)]'}`}>{on && <Check size={12} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-bold text-[var(--bw-ink)]">{p.bank.name}</span>
                  <span className="block truncate text-[11px] text-[var(--bw-muted)]">{blocked ? p.blockers.join(' · ') : p.bank.notes || ' '}</span>
                </span>
                <span className="shrink-0 text-right text-[11.5px] font-bold text-[var(--bw-gold-deep)]">
                  {p.bank.payoutPct != null ? `${p.bank.payoutPct}%` : <span className="font-medium text-[var(--bw-muted)]">payout?</span>}
                  {p.payoutAed != null && <span className="block text-[10.5px] font-medium">{fmtAed(p.payoutAed)}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {prop && (
        <div className="bw-card overflow-x-auto p-4">
          <h4 className="m-0 mb-1 text-[13px] font-extrabold text-[var(--bw-ink)]">
            Comparison — {prop.financePct}% finance, {Math.round((c.tenureMonths || 300) / 12)} years
          </h4>
          <p className="m-0 mb-3 text-[11.5px] text-[var(--bw-muted)]">Same formulas as the Proposal Sheet workbook. Fine-tune rates and fees in the full proposal maker.</p>
          <table className="w-full min-w-[560px] border-collapse text-[12.5px]">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-[var(--bw-muted)]">
                <th className="py-1.5 pr-3">Bank</th>
                <th className="py-1.5 pr-3">Rate</th>
                <th className="py-1.5 pr-3">Loan</th>
                <th className="py-1.5 pr-3">Monthly (yr 1)</th>
                <th className="py-1.5 pr-3">After fixed</th>
                <th className="py-1.5 pr-3">Upfront cost</th>
                <th className="py-1.5 pr-3">Our payout</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {options.map((o, i) => {
                const code = c.proposalBanks[i]!;
                const name = pb.banks.find((b) => b.code === code)?.name ?? code;
                if (!o) return null;
                if (!o.ok)
                  return (
                    <tr key={code} className="border-t border-[var(--bw-glass-rim)]">
                      <td className="py-2 pr-3 font-bold">{name}</td>
                      <td colSpan={7} className="py-2 text-[12px] text-[var(--bw-danger)]">{o.errors.join(' ')}</td>
                    </tr>
                  );
                const r = o.result;
                const pay = payoutOf(code);
                const chosen = c.chosenBank === code;
                return (
                  <tr key={code} className={`border-t border-[var(--bw-glass-rim)] ${best?.i === i ? 'bg-[var(--bw-gold-tint)] dark:bg-white/[0.04]' : ''}`}>
                    <td className="py-2 pr-3 font-bold">
                      {name}
                      {best?.i === i && <span className="ml-1.5 rounded-full bg-[var(--bw-gold)] px-1.5 text-[10px] text-white">Recommended</span>}
                    </td>
                    <td className="py-2 pr-3">
                      {r.input.fixedRatePct}% / {Math.round(r.input.fixedMonths / 12)}y
                    </td>
                    <td className="py-2 pr-3">{fmtAed(r.loanAmountAed)}</td>
                    <td className="py-2 pr-3 font-bold">{fmtAed(Math.round(r.first.total))}</td>
                    <td className="py-2 pr-3">{r.afterFixed ? fmtAed(Math.round(r.afterFixed.total)) : '—'}</td>
                    <td className="py-2 pr-3">{fmtAed(Math.round(r.customerPaysAed))}</td>
                    <td className="py-2 pr-3 font-bold text-[var(--bw-gold-deep)]">{pay != null ? fmtAed(Math.round((r.loanAmountAed * pay) / 100)) : '—'}</td>
                    <td className="py-2">
                      <Btn small tone={chosen ? 'primary' : 'ghost'} onClick={() => setC((x) => ({ ...x, chosenBank: chosen ? '' : code }))}>
                        {chosen ? <><CheckCircle2 size={13} /> Chosen</> : 'Choose'}
                      </Btn>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/os/mortgage-desk" className="inline-flex items-center gap-1 text-[12.5px] font-bold text-[var(--bw-primary)]">
              Open full proposal maker (PDF / Excel on letterhead) <ExternalLink size={13} />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function Steps({ pb, c, setC }: { pb: Playbook; c: MortgageCase; setC: React.Dispatch<React.SetStateAction<MortgageCase>> }) {
  const currentIdx = pb.stages.findIndex((s) => s.id === c.stageId);
  const next = nextStageId(pb, c);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        {next && (
          <Btn tone="primary" small onClick={() => setC((x) => moveCase(x, next))}>
            Move to {pb.stages.find((s) => s.id === next)?.label} <ArrowRight size={14} />
          </Btn>
        )}
        <Field label="Bank reference" className="w-48">
          <Text value={c.bankRef} onChange={(v) => setC((x) => ({ ...x, bankRef: v }))} />
        </Field>
        <Field label="Pre-approval expiry" className="w-44">
          <Text type="date" value={c.preApprovalExpiry} onChange={(v) => setC((x) => ({ ...x, preApprovalExpiry: v }))} />
        </Field>
      </div>
      <ol className="m-0 grid gap-2 p-0">
        {pb.stages.map((s, i) => {
          const tasks = tasksFor(s, c);
          const done = tasks.filter((t) => c.tasksDone[`${s.id}:${t.id}`]).length;
          const current = s.id === c.stageId;
          return (
            <li key={s.id} className={`list-none rounded-2xl border p-3 ${current ? 'border-[var(--bw-primary)] bg-[var(--bw-primary-tint)]/40' : 'border-[var(--bw-glass-rim)]'}`}>
              <div className="flex items-center gap-2">
                <span className="grid size-6 place-items-center rounded-full text-[11px] font-extrabold text-white" style={{ background: s.color }}>
                  {i < currentIdx ? <Check size={12} /> : i + 1}
                </span>
                <span className="text-[13px] font-extrabold text-[var(--bw-ink)]">{s.label}</span>
                <span className="text-[11.5px] text-[var(--bw-muted)]">
                  {done}/{tasks.length}
                </span>
                {!current && (
                  <button type="button" onClick={() => setC((x) => moveCase(x, s.id))} className="ml-auto cursor-pointer border-0 bg-transparent text-[11.5px] font-bold text-[var(--bw-primary)]">
                    Move here
                  </button>
                )}
              </div>
              {tasks.length > 0 && (current || done > 0 || i < currentIdx) && (
                <ul className="m-0 mt-2 grid gap-0.5 p-0 pl-8">
                  {tasks.map((t) => {
                    const key = `${s.id}:${t.id}`;
                    const at = c.tasksDone[key];
                    return (
                      <li key={t.id} className="list-none">
                        <label className="flex cursor-pointer items-center gap-2 text-[12.5px]">
                          <input
                            type="checkbox"
                            checked={Boolean(at)}
                            onChange={(e) =>
                              setC((x) => {
                                const next = { ...x.tasksDone };
                                if (e.target.checked) next[key] = new Date().toISOString();
                                else delete next[key];
                                return { ...x, tasksDone: next };
                              })
                            }
                          />
                          <span className={at ? 'text-[var(--bw-muted)] line-through' : 'text-[var(--bw-ink)]'}>{t.label}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      <p className="m-0 text-[11.5px] text-[var(--bw-muted)]">
        Stages and checklists come from the <Link href="/os/playbook" className="font-bold text-[var(--bw-primary)]">Playbook</Link>. Tasks marked for self-employed or non-resident only show for those clients.
      </p>
    </div>
  );
}

function Messages({ pb, c }: { pb: Playbook; c: MortgageCase }) {
  const { user } = useOs();
  const vars = templateVars(pb, c, { name: user?.name, title: user?.designation });
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {pb.templates.map((t) => (
        <MessageCard key={t.id} title={t.name} text={fillTemplate(t.body, vars)} phone={c.phone} />
      ))}
    </div>
  );
}

function Notes({ c, setC }: { c: MortgageCase; setC: React.Dispatch<React.SetStateAction<MortgageCase>> }) {
  const { user } = useOs();
  const [text, setText] = useState('');
  return (
    <div className="grid gap-3">
      <div className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note — call outcome, bank feedback, next step…" className={inputCls} />
        <Btn
          tone="primary"
          disabled={!text.trim()}
          onClick={() => {
            setC((x) => ({ ...x, notes: [{ at: new Date().toISOString(), by: user?.name ?? 'Me', text: text.trim() }, ...x.notes] }));
            setText('');
          }}
        >
          Add
        </Btn>
      </div>
      {c.notes.map((n, i) => (
        <div key={`${n.at}${i}`} className="rounded-xl border border-[var(--bw-glass-rim)] px-3 py-2">
          <div className="text-[11px] text-[var(--bw-muted)]">
            {n.by} · {new Date(n.at).toLocaleString('en-GB')}
          </div>
          <div className="whitespace-pre-wrap text-[12.5px] text-[var(--bw-ink)]">{n.text}</div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

export function MessageCard({ title, text, phone }: { title: string; text: string; phone: string }) {
  const { toast } = useOs();
  const digits = phone.replace(/\D/g, '');
  return (
    <div className="bw-card flex flex-col p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="m-0 text-[13px] font-extrabold text-[var(--bw-ink)]">{title}</h4>
        <div className="flex gap-1.5">
          <Btn
            small
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                toast('Copied');
              } catch {
                toast('Copy blocked by the browser', 'err');
              }
            }}
          >
            <Copy size={13} /> Copy
          </Btn>
          {digits.length >= 8 && (
            <a href={`https://wa.me/${digits}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="no-underline">
              <Btn small tone="primary">
                <MessageCircle size={13} /> WhatsApp
              </Btn>
            </a>
          )}
        </div>
      </div>
      <pre className="m-0 flex-1 whitespace-pre-wrap rounded-xl bg-[var(--bw-soft)] p-3 font-sans text-[12.5px] leading-relaxed text-[var(--bw-body)]">{text}</pre>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="m-0 grid gap-3 rounded-2xl border border-[var(--bw-glass-rim)] p-3.5 sm:grid-cols-2">
      <legend className="px-1 text-[11.5px] font-extrabold uppercase tracking-wide text-[var(--bw-primary)]">{title}</legend>
      {children}
    </fieldset>
  );
}

function Sel({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: (readonly [string, string])[] | [string, string][] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
      {options.map(([k, v]) => (
        <option key={k} value={k}>{v}</option>
      ))}
    </select>
  );
}

function Stat({ k, v, wide, bad }: { k: string; v: string; wide?: boolean; bad?: boolean }) {
  return (
    <div className={wide ? 'col-span-2' : ''}>
      <dt className="text-[10.5px] font-bold uppercase tracking-wide text-[var(--bw-muted)]">{k}</dt>
      <dd className={`m-0 font-bold ${bad ? 'text-[var(--bw-danger)]' : 'text-[var(--bw-ink)]'}`}>{v}</dd>
    </div>
  );
}

function NeedProfile() {
  return <p className="text-[13px] text-[var(--bw-muted)]">Set the client&apos;s residency and employment on the Client & rules tab first.</p>;
}
