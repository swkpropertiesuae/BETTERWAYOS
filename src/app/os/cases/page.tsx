'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, FileText, KanbanSquare, LayoutGrid, Plus, Search, Settings2 } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed, PageHeader } from '@/components/os/UiKit';
import { Btn, Field, Modal, Text, inputCls } from '@/components/office/ui';
import { CaseDrawer, MessageCard } from '@/components/workflow/CaseDrawer';
import { DeviceBanner } from '@/components/workflow/Sortable';
import { useWorkflow } from '@/lib/workflow/client';
import {
  EMIRATES,
  EMPLOYMENT_LABEL,
  RESIDENCY_LABEL,
  TRANSACTION_LABEL,
  docsProgress,
  fillTemplate,
  isOverdue,
  moveCase,
  newCase,
  profileFor,
  rulesFor,
  stageProgress,
  templateVars,
  type CaseStatus,
  type MortgageCase,
  type Playbook,
} from '@/lib/workflow/playbook';

type View = 'board' | 'list';

export default function CasesPage() {
  const { toast, user } = useOs();
  const wf = useWorkflow();
  const router = useRouter();
  const sp = useSearchParams();
  const [view, setView] = useState<View>('board');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<CaseStatus | 'all'>('active');
  const [mine, setMine] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  useEffect(() => {
    if (sp?.get('new') === '1') setNewOpen(true);
    try {
      const v = window.localStorage.getItem('bw.cases.view');
      if (v === 'list' || v === 'board') setView(v);
    } catch {
      /* ignore */
    }
  }, [sp]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return wf.cases.filter(
      (c) =>
        (status === 'all' || c.status === status) &&
        (!mine || c.advisor === user?.name) &&
        (!term || [c.clientName, c.phone, c.ref, c.community, c.emirate, c.advisor].some((x) => x?.toLowerCase().includes(term))),
    );
  }, [wf.cases, q, status, mine, user?.name]);

  const open = wf.cases.find((c) => c.id === openId) ?? null;
  const overdue = shown.filter((c) => isOverdue(wf.playbook, c)).length;
  const pipelineValue = shown.reduce((s, c) => s + (c.loanAmountAed || rulesFor(wf.playbook, c)?.maxLoanAed || 0), 0);

  function pickView(v: View) {
    setView(v);
    try {
      window.localStorage.setItem('bw.cases.view', v);
    } catch {
      /* ignore */
    }
  }

  async function move(c: MortgageCase, stageId: string) {
    try {
      await wf.saveCase(moveCase(c, stageId));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not move the case', 'err');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Mortgage pipeline"
        title="Cases"
        subtitle="Every lead from first message to commission. Drag a card to move it; open it for the client's rules, documents, bank proposal, steps and messages."
        actions={
          <>
            <Link href="/os/playbook" className="no-underline">
              <Btn small>
                <Settings2 size={14} /> Playbook
              </Btn>
            </Link>
            <Btn tone="primary" onClick={() => setNewOpen(true)}>
              <Plus size={15} /> New lead
            </Btn>
          </>
        }
      />

      {wf.sync === 'device' && <DeviceBanner />}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <Search size={15} className="pointer-events-none absolute z-10 left-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search client, phone, ref, area…" className={`${inputCls} !pl-9`} />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value as CaseStatus | 'all')} className={`${inputCls} !w-auto`} aria-label="Status">
          <option value="active">Active</option>
          <option value="on_hold">On hold</option>
          <option value="closed">Closed</option>
          <option value="lost">Lost</option>
          <option value="all">All</option>
        </select>
        <label className="flex items-center gap-1.5 text-[12.5px] font-bold text-[var(--bw-ink)]">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Only mine
        </label>
        <div className="ml-auto flex items-center gap-3 text-[12px] text-[var(--bw-muted)]">
          <span>
            <b className="text-[var(--bw-ink)]">{shown.length}</b> cases · <b className="text-[var(--bw-ink)]">{fmtAed(pipelineValue, true)}</b> loans
          </span>
          {overdue > 0 && (
            <span className="inline-flex items-center gap-1 font-bold text-[var(--bw-danger)]">
              <AlertTriangle size={13} /> {overdue} stuck
            </span>
          )}
          <div className="flex rounded-full border border-[var(--bw-glass-rim)] p-0.5">
            <ViewBtn on={view === 'board'} onClick={() => pickView('board')} label="Board">
              <KanbanSquare size={14} />
            </ViewBtn>
            <ViewBtn on={view === 'list'} onClick={() => pickView('list')} label="List">
              <LayoutGrid size={14} />
            </ViewBtn>
          </div>
        </div>
      </div>

      {wf.sync === 'loading' ? (
        <p className="text-[13px] text-[var(--bw-muted)]">Loading cases…</p>
      ) : view === 'board' ? (
        <Board pb={wf.playbook} cases={shown} onOpen={setOpenId} onMove={move} />
      ) : (
        <List pb={wf.playbook} cases={shown} onOpen={setOpenId} />
      )}

      {wf.sync !== 'loading' && wf.cases.length === 0 && (
        <div className="bw-card grid place-items-center gap-2 p-8 text-center">
          <FileText size={28} className="text-[var(--bw-muted)]" />
          <p className="m-0 text-[13.5px] font-bold text-[var(--bw-ink)]">No cases yet</p>
          <p className="m-0 max-w-md text-[12.5px] text-[var(--bw-muted)]">Add your first lead: we ask where the property is, the client&apos;s residency and employment, and set up the right documents, rules and steps.</p>
          <Btn tone="primary" onClick={() => setNewOpen(true)}>
            <Plus size={15} /> New lead
          </Btn>
        </div>
      )}

      {newOpen && (
        <NewLead
          pb={wf.playbook}
          advisor={user?.name ?? ''}
          onClose={() => {
            setNewOpen(false);
            if (sp?.get('new')) router.replace('/os/cases');
          }}
          onCreate={async (c) => {
            try {
              await wf.saveCase(c);
              setNewOpen(false);
              setOpenId(c.id);
              toast('Lead added');
            } catch (e) {
              toast(e instanceof Error ? e.message : 'Could not save', 'err');
            }
          }}
        />
      )}

      {open && (
        <CaseDrawer
          key={open.id}
          pb={wf.playbook}
          value={open}
          onSave={wf.saveCase}
          onDelete={wf.deleteCase}
          canDelete={wf.canEdit}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

function ViewBtn({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-pressed={on}
      className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border-0 px-2.5 text-[11.5px] font-bold ${on ? 'bg-[var(--bw-primary)] text-white' : 'bg-transparent text-[var(--bw-muted)]'}`}
    >
      {children} {label}
    </button>
  );
}

function Board({ pb, cases, onOpen, onMove }: { pb: Playbook; cases: MortgageCase[]; onOpen: (id: string) => void; onMove: (c: MortgageCase, stageId: string) => void }) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);
  return (
    <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-3" style={{ scrollSnapType: 'x proximity' }}>
      {pb.stages.map((s) => {
        const list = cases.filter((c) => c.stageId === s.id);
        return (
          <section
            key={s.id}
            onDragOver={(e) => {
              if (!dragId) return;
              e.preventDefault();
              setOverStage(s.id);
            }}
            onDragLeave={() => setOverStage((x) => (x === s.id ? null : x))}
            onDrop={(e) => {
              e.preventDefault();
              const c = cases.find((x) => x.id === dragId);
              if (c) onMove(c, s.id);
              setDragId(null);
              setOverStage(null);
            }}
            className={`flex w-[272px] shrink-0 flex-col rounded-[22px] border p-2.5 transition ${
              overStage === s.id ? 'border-[var(--bw-primary)] bg-[var(--bw-primary-tint)]/50' : 'border-[var(--bw-glass-rim)] bg-white/40 dark:bg-white/[0.03]'
            }`}
            style={{ scrollSnapAlign: 'start' }}
          >
            <header className="mb-2 flex items-center gap-2 px-1">
              <span className="size-2.5 rounded-full" style={{ background: s.color }} />
              <h3 className="m-0 flex-1 truncate text-[12.5px] font-extrabold text-[var(--bw-ink)]">{s.label}</h3>
              <span className="rounded-full bg-white/80 px-2 text-[11px] font-bold text-[var(--bw-muted)] dark:bg-white/10">{list.length}</span>
            </header>
            <div className="grid min-h-[80px] content-start gap-2">
              {list.map((c) => (
                <CaseCard key={c.id} pb={pb} c={c} onOpen={() => onOpen(c.id)} onDragStart={() => setDragId(c.id)} onDragEnd={() => setDragId(null)} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function CaseCard({ pb, c, onOpen, onDragStart, onDragEnd }: { pb: Playbook; c: MortgageCase; onOpen: () => void; onDragStart: () => void; onDragEnd: () => void }) {
  const rule = profileFor(pb, c);
  const sp = stageProgress(pb, c);
  const docs = docsProgress(pb, c);
  const late = isOverdue(pb, c);
  const bank = pb.banks.find((b) => b.code === c.chosenBank);
  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onClick={onOpen}
      className={`grid cursor-pointer gap-1.5 rounded-2xl border bg-[var(--bw-card)] p-3 text-left shadow-[0_1px_2px_rgba(16,38,31,0.06)] transition hover:-translate-y-px hover:shadow-md ${
        late ? 'border-[var(--bw-danger-line)]' : 'border-[var(--bw-glass-rim)]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="truncate text-[13px] font-extrabold text-[var(--bw-ink)]">{c.clientName}</span>
        {late && <AlertTriangle size={14} className="shrink-0 text-[var(--bw-danger)]" />}
      </div>
      <div className="truncate text-[11.5px] text-[var(--bw-muted)]">
        {[c.community, c.emirate].filter(Boolean).join(', ') || 'Location not set'}
        {c.propertyValueAed ? ` · ${fmtAed(c.propertyValueAed, true)}` : ''}
      </div>
      <div className="flex flex-wrap gap-1">
        <Tag tone={rule ? 'blue' : 'amber'}>{rule ? rule.label : 'Profile?'}</Tag>
        {bank && <Tag tone="gold">{bank.name}</Tag>}
        {c.status !== 'active' && <Tag tone="slate">{c.status.replace('_', ' ')}</Tag>}
      </div>
      <div className="flex items-center gap-3 text-[10.5px] font-semibold text-[var(--bw-muted)]">
        {sp.total > 0 && (
          <span className="flex flex-1 items-center gap-1.5">
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--bw-line)]">
              <span className="block h-full rounded-full bg-[var(--bw-primary)]" style={{ width: `${(sp.done / sp.total) * 100}%` }} />
            </span>
            {sp.done}/{sp.total}
          </span>
        )}
        {docs.required > 0 && <span>Docs {docs.received}/{docs.required}</span>}
        {c.advisor && <span className="truncate">{c.advisor.split(' ')[0]}</span>}
      </div>
    </button>
  );
}

function Tag({ children, tone }: { children: React.ReactNode; tone: 'blue' | 'amber' | 'gold' | 'slate' }) {
  const cls = {
    blue: 'bg-[var(--bw-info-tint)] text-[var(--bw-info)]',
    amber: 'bg-[var(--bw-warning-tint)] text-[var(--bw-warning)]',
    gold: 'bg-[var(--bw-gold-tint)] text-[var(--bw-gold-deep)]',
    slate: 'bg-[var(--bw-soft)] text-[var(--bw-muted)]',
  }[tone];
  return <span className={`max-w-full truncate rounded-full px-2 py-0.5 text-[10.5px] font-bold ${cls}`}>{children}</span>;
}

function List({ pb, cases, onOpen }: { pb: Playbook; cases: MortgageCase[]; onOpen: (id: string) => void }) {
  if (!cases.length) return null;
  return (
    <div className="bw-card overflow-x-auto p-0">
      <table className="w-full min-w-[820px] border-collapse text-[12.5px]">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-[var(--bw-muted)]">
            {['Client', 'Ref', 'Stage', 'Profile', 'Location', 'Value', 'Loan', 'Bank', 'Docs', 'Advisor', 'Updated'].map((h) => (
              <th key={h} className="px-3 py-2.5">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cases.map((c) => {
            const stage = pb.stages.find((s) => s.id === c.stageId);
            const docs = docsProgress(pb, c);
            return (
              <tr key={c.id} onClick={() => onOpen(c.id)} className="cursor-pointer border-t border-[var(--bw-glass-rim)] hover:bg-[var(--bw-soft)]">
                <td className="px-3 py-2 font-bold text-[var(--bw-ink)]">
                  {c.clientName}
                  {isOverdue(pb, c) && <AlertTriangle size={12} className="ml-1 inline text-[var(--bw-danger)]" />}
                </td>
                <td className="px-3 py-2 text-[var(--bw-muted)]">{c.ref}</td>
                <td className="px-3 py-2">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ background: stage?.color }} />
                    {stage?.label ?? c.stageId}
                  </span>
                </td>
                <td className="px-3 py-2">{profileFor(pb, c)?.label ?? '—'}</td>
                <td className="px-3 py-2">{[c.community, c.emirate].filter(Boolean).join(', ')}</td>
                <td className="px-3 py-2">{c.propertyValueAed ? fmtAed(c.propertyValueAed, true) : '—'}</td>
                <td className="px-3 py-2">{c.loanAmountAed ? fmtAed(c.loanAmountAed, true) : '—'}</td>
                <td className="px-3 py-2">{pb.banks.find((b) => b.code === c.chosenBank)?.name ?? '—'}</td>
                <td className="px-3 py-2">{docs.required ? `${docs.received}/${docs.required}` : '—'}</td>
                <td className="px-3 py-2">{c.advisor || '—'}</td>
                <td className="px-3 py-2 text-[var(--bw-muted)]">{new Date(c.updatedAt).toLocaleDateString('en-GB')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** New lead in the order the advisor asks: contact → location → residency → employment → deal. */
function NewLead({ pb, advisor, onClose, onCreate }: { pb: Playbook; advisor: string; onClose: () => void; onCreate: (c: MortgageCase) => void }) {
  const [c, setC] = useState(() => newCase(pb, { advisor }));
  const set = <K extends keyof MortgageCase>(k: K, v: MortgageCase[K]) => setC((x) => ({ ...x, [k]: v }));
  const greeting = pb.templates.find((t) => t.id === 'greeting') ?? pb.templates[0];
  const rule = profileFor(pb, c);
  const docTpl = rule ? pb.templates.find((t) => t.id === rule.docsTemplateId) : null;
  const vars = templateVars(pb, c, { name: advisor });

  return (
    <Modal title="New lead" onClose={onClose} wide>
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (c.clientName.trim()) onCreate({ ...c, clientName: c.clientName.trim() });
          }}
        >
          <Step n={1} title="Applicants">
            <Field label="Main applicant *">
              <Text value={c.clientName} onChange={(v) => set('clientName', v)} autoFocus required />
            </Field>
            <Field label="Mobile / WhatsApp">
              <Text value={c.phone} onChange={(v) => set('phone', v)} placeholder="+971 5x xxx xxxx" />
            </Field>
            <Field label="Main applicant email">
              <Text type="email" value={c.email} onChange={(v) => set('email', v)} />
            </Field>
            <Field label="Lead source">
              <select className={inputCls} value={c.source} onChange={(e) => set('source', e.target.value)}>
                {pb.lists.leadSources.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            {c.coApplicants.map((co, i) => (
              <React.Fragment key={i}>
                <Field label={`Co-applicant ${i + 1}`}>
                  <Text value={co.name} onChange={(v) => set('coApplicants', c.coApplicants.map((x, j) => (j === i ? { ...x, name: v } : x)))} />
                </Field>
                <Field label={`Co-applicant ${i + 1} email`}>
                  <Text type="email" value={co.email} onChange={(v) => set('coApplicants', c.coApplicants.map((x, j) => (j === i ? { ...x, email: v } : x)))} />
                </Field>
              </React.Fragment>
            ))}
          </Step>
          <Step n={2} title="Where is the property?">
            <Field label="Emirate">
              <select className={inputCls} value={c.emirate} onChange={(e) => set('emirate', e.target.value)}>
                {EMIRATES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="Community / project">
              <Text value={c.community} onChange={(v) => set('community', v)} />
            </Field>
          </Step>
          <Step n={3} title="Resident, national or non-resident?">
            <Choice value={c.residency} options={RESIDENCY_LABEL} onChange={(v) => set('residency', v)} />
          </Step>
          <Step n={4} title="Salaried or self-employed?">
            <Choice value={c.employment} options={EMPLOYMENT_LABEL} onChange={(v) => set('employment', v)} />
          </Step>
          <Step n={5} title="What is the deal? (fill what you know)">
            <Field label="Transaction">
              <select className={inputCls} value={c.transaction} onChange={(e) => set('transaction', e.target.value as MortgageCase['transaction'])}>
                {Object.entries(TRANSACTION_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </Field>
            <Field label="Loan type">
              <select className={inputCls} value={c.loanType} onChange={(e) => set('loanType', e.target.value)}>
                {pb.lists.loanTypes.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="Property price (AED)">
              <Text type="number" value={c.propertyValueAed || ''} onChange={(v) => set('propertyValueAed', Math.max(0, Number(v) || 0))} />
            </Field>
            <Field label="Monthly income (AED)">
              <Text type="number" value={c.monthlyIncomeAed || ''} onChange={(v) => set('monthlyIncomeAed', Math.max(0, Number(v) || 0))} />
            </Field>
          </Step>
          <div className="flex justify-end gap-2">
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn tone="primary" type="submit" disabled={!c.clientName.trim()}>
              <Plus size={14} /> Add lead
            </Btn>
          </div>
        </form>
        <div className="grid content-start gap-3">
          {greeting && <MessageCard title={`Send now: ${greeting.name}`} text={fillTemplate(greeting.body, vars)} phone={c.phone} />}
          {docTpl && <MessageCard title={`Then: ${docTpl.name}`} text={fillTemplate(docTpl.body, vars)} phone={c.phone} />}
          {rule && (
            <p className="m-0 rounded-xl bg-[var(--bw-soft)] p-3 text-[12px] text-[var(--bw-body)]">
              <b>{rule.label}:</b> max LTV {rule.ltvFirstPct}%{rule.preApprovalFeeAed ? `, pre-approval fee AED ${rule.preApprovalFeeAed.toLocaleString('en-US')}` : ''}
              {rule.ctoCheck ? `, ${rule.personalStatementMonths}-month balance & turnover check` : ''}.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <fieldset className="m-0 grid gap-3 rounded-2xl border border-[var(--bw-glass-rim)] p-3.5 sm:grid-cols-2">
      <legend className="flex items-center gap-2 px-1 text-[12.5px] font-extrabold text-[var(--bw-ink)]">
        <span className="grid size-5 place-items-center rounded-full bg-[var(--bw-primary)] text-[10.5px] text-white">{n}</span>
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

function Choice<T extends string>({ value, options, onChange }: { value: T | ''; options: Record<T, string>; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2 sm:col-span-2">
      {(Object.entries(options) as [T, string][]).map(([k, label]) => (
        <button
          key={k}
          type="button"
          onClick={() => onChange(k)}
          className={`h-9 cursor-pointer rounded-full border px-4 text-[12.5px] font-bold transition ${
            value === k ? 'border-[var(--bw-primary)] bg-[var(--bw-primary)] text-white' : 'border-[var(--bw-glass-rim)] bg-white/70 text-[var(--bw-ink)] hover:border-[var(--bw-primary)] dark:bg-white/[0.05]'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
