'use client';

import React, { useMemo, useState } from 'react';
import { Banknote, Edit3, Eye, Plus, Save, Trash2 } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtMoney, useFormLayout, useOffice } from '@/lib/office/client';
import { CorporateLetterheadShell } from './CorporateLetterheadShell';
import {
  ADMIN_ROLES,
  UAE_VAT_PCT,
  commissionFigures,
  dubaiToday,
  emptyBank,
  isValidIban,
  isValidSwift,
  newId,
  type AgentCommission,
  type CommissionPayment,
  type PaymentMethod,
} from '@/lib/office/types';
import { FormCustomiser } from './FormCustomiser';
import { Area, Btn, CustomFieldInputs, Empty, Field, Modal, Pick, Pill, Section, Text } from './ui';

const AGENT_TYPES: AgentCommission['agentType'][] = ['External agent', 'Referral partner', 'Agency', 'In-house advisor'];
const METHODS: PaymentMethod[] = ['Bank transfer', 'Cheque', 'Cash', 'Card', 'Other'];
const LIST_COLUMNS = [
  { key: 'client', label: 'Client / case' },
  { key: 'bank', label: 'Bank' },
  { key: 'loan', label: 'Loan amount' },
  { key: 'gross', label: 'Commission (incl. VAT)' },
  { key: 'paid', label: 'Paid' },
  { key: 'balance', label: 'Balance' },
  { key: 'status', label: 'Status' },
];

function blank(): AgentCommission {
  return {
    id: newId('com'),
    agentName: '',
    agentType: 'External agent',
    agentUserId: '',
    agentCompany: '',
    agentPhone: '',
    agentEmail: '',
    agentBank: emptyBank(),
    clientName: '',
    caseRef: '',
    bank: '',
    loanAmount: 0,
    commissionPct: 0.25,
    commissionAmount: 0,
    vatPct: UAE_VAT_PCT,
    currency: 'AED',
    dealDate: dubaiToday(),
    status: 'Pending',
    payments: [],
    notes: '',
    extra: {},
    createdBy: '',
    createdAt: '',
    updatedAt: '',
  };
}

export function AgentCommissions() {
  const { user, toast } = useOs();
  const admin = Boolean(user && ADMIN_ROLES.has(user.role));
  const com = useOffice<AgentCommission>('commissions');
  const { layout, isHidden } = useFormLayout('commission');
  const [edit, setEdit] = useState<AgentCommission | null>(null);
  const [view, setView] = useState<AgentCommission | null>(null);
  const [agent, setAgent] = useState('');

  const agents = useMemo(() => [...new Set(com.rows.map((r) => r.agentName).filter(Boolean))].sort(), [com.rows]);
  const shown = com.rows.filter((r) => !agent || r.agentName === agent);
  const sum = shown.reduce(
    (a, r) => {
      if (r.status === 'Cancelled') return a;
      const f = commissionFigures(r);
      return { gross: a.gross + f.gross, paid: a.paid + f.paid, balance: a.balance + f.balance };
    },
    { gross: 0, paid: 0, balance: 0 },
  );

  const save = async (c: AgentCommission): Promise<AgentCommission | null> => {
    try {
      const rec = await com.save(c);
      toast('Commission record saved');
      setEdit(null);
      if (view?.id === rec.id) setView(rec);
      return rec;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save', 'err');
      return null;
    }
  };

  if (com.error) return <Empty>{com.error}</Empty>;

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { l: 'Commission due (incl. VAT)', v: sum.gross },
          { l: 'Paid out', v: sum.paid },
          { l: 'Balance to pay', v: sum.balance },
        ].map((k, i) => (
          <div key={k.l} className={`rounded-[var(--bw-card-radius)] p-4 shadow-[var(--bw-shadow-raised)] ${i === 2 ? 'bg-[linear-gradient(135deg,var(--bw-panel-raised),var(--bw-panel-deep))] text-white' : 'bg-[var(--bw-card)]'}`}>
            <div className={`text-[12px] font-semibold ${i === 2 ? 'text-white/75' : 'text-[var(--bw-muted)]'}`}>{k.l}</div>
            <div className="mt-2 font-mono text-[20px] font-bold">{fmtMoney(k.v)}</div>
          </div>
        ))}
      </div>

      <Section
        title={admin ? 'Agent commissions' : 'My commissions'}
        actions={
          admin ? (
            <div className="flex flex-wrap gap-2">
              <FormCustomiser form="commission" builtIns={LIST_COLUMNS} />
              <Btn small tone="primary" onClick={() => setEdit(blank())}>
                <Plus size={14} /> New commission
              </Btn>
            </div>
          ) : null
        }
      >
        {agents.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {['', ...agents].map((a) => (
              <button
                key={a || 'all'}
                type="button"
                aria-pressed={agent === a}
                onClick={() => setAgent(a)}
                className={`rounded-full border-0 px-3 py-1 text-[12px] font-semibold ${agent === a ? 'bg-[var(--bw-primary)] text-white' : 'bg-[var(--bw-soft)] text-[var(--bw-muted)]'}`}
              >
                {a || 'All agents'}
              </button>
            ))}
          </div>
        )}
        {shown.length === 0 ? (
          <Empty>{com.loading ? 'Loading…' : 'No commission records yet.'}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[12.5px]">
              <thead>
                <tr className="text-left text-[var(--bw-muted)]">
                  <th className="px-2 py-2 font-semibold">Agent</th>
                  {LIST_COLUMNS.filter((c) => !isHidden(c.key)).map((c) => (
                    <th key={c.key} className={`px-2 py-2 font-semibold ${['loan', 'gross', 'paid', 'balance'].includes(c.key) ? 'text-right' : ''}`}>{c.label}</th>
                  ))}
                  {layout.fields.map((f) => (
                    <th key={f.key} className="px-2 py-2 font-semibold">{f.label}</th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const f = commissionFigures(r);
                  const cell: Record<string, React.ReactNode> = {
                    client: (
                      <>
                        {r.clientName || '—'}
                        {r.caseRef && <span className="block text-[10.5px] text-[var(--bw-muted)]">{r.caseRef}</span>}
                      </>
                    ),
                    bank: r.bank || '—',
                    loan: fmtMoney(r.loanAmount, r.currency),
                    gross: fmtMoney(f.gross, r.currency),
                    paid: fmtMoney(f.paid, r.currency),
                    balance: <b className={f.balance > 0 ? 'text-[var(--bw-danger)]' : ''}>{fmtMoney(f.balance, r.currency)}</b>,
                    status: <Pill tone={r.status === 'Paid' ? 'green' : r.status === 'Partly paid' ? 'amber' : r.status === 'Cancelled' ? 'red' : 'slate'}>{r.status}</Pill>,
                  };
                  return (
                    <tr key={r.id} className="border-t border-[var(--bw-line)]">
                      <td className="px-2 py-2">
                        <b>{r.agentName}</b>
                        <span className="block text-[10.5px] text-[var(--bw-muted)]">{[r.agentType, r.agentCompany].filter(Boolean).join(' · ')}</span>
                      </td>
                      {LIST_COLUMNS.filter((c) => !isHidden(c.key)).map((c) => (
                        <td key={c.key} className={`px-2 py-2 ${['loan', 'gross', 'paid', 'balance'].includes(c.key) ? 'text-right font-mono' : ''}`}>{cell[c.key]}</td>
                      ))}
                      {layout.fields.map((fl) => (
                        <td key={fl.key} className="px-2 py-2">{r.extra?.[fl.key] || '—'}</td>
                      ))}
                      <td className="px-2 py-2">
                        <span className="flex justify-end gap-1">
                          <Btn small onClick={() => setView(r)} title="Details & payments"><Eye size={13} /></Btn>
                          {admin && <Btn small onClick={() => setEdit(r)} title="Edit"><Edit3 size={13} /></Btn>}
                          {admin && (
                            <Btn small tone="danger" title="Delete" onClick={() => window.confirm(`Delete the commission record for ${r.agentName}?`) && com.remove(r.id).catch((e: Error) => toast(e.message, 'err'))}>
                              <Trash2 size={13} />
                            </Btn>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {edit && <CommissionEditor initial={edit} onClose={() => setEdit(null)} onSave={save} />}
      {view && <CommissionDetail c={view} admin={admin} onClose={() => setView(null)} onSave={save} />}
    </div>
  );
}

function CommissionEditor({ initial, onClose, onSave }: { initial: AgentCommission; onClose: () => void; onSave: (c: AgentCommission) => Promise<AgentCommission | null> }) {
  const { layout } = useFormLayout('commission');
  const [c, setC] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof AgentCommission>(k: K, v: AgentCommission[K]) => setC((x) => ({ ...x, [k]: v }));
  const setBank = (k: keyof AgentCommission['agentBank'], v: string) => setC((x) => ({ ...x, agentBank: { ...x.agentBank, [k]: v } }));
  const f = commissionFigures(c);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!c.agentName.trim()) return alert('Add the agent name.');
    setBusy(true);
    try {
      await onSave(c);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={initial.createdAt ? `Edit commission · ${initial.agentName}` : 'New agent commission'} onClose={onClose} wide>
      <form onSubmit={submit} className="grid gap-4">
        <Section title="Agent">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Agent name"><Text value={c.agentName} onChange={(v) => set('agentName', v)} /></Field>
            <Field label="Type"><Pick value={c.agentType} onChange={(v) => set('agentType', v)} options={AGENT_TYPES} /></Field>
            <Field label="Company / agency"><Text value={c.agentCompany} onChange={(v) => set('agentCompany', v)} /></Field>
            <Field label="Contact number"><Text type="tel" value={c.agentPhone} onChange={(v) => set('agentPhone', v)} /></Field>
            <Field label="Email"><Text type="email" value={c.agentEmail} onChange={(v) => set('agentEmail', v)} /></Field>
            <Field label="Staff user id (lets an in-house advisor see this record)"><Text value={c.agentUserId} onChange={(v) => set('agentUserId', v)} placeholder="e.g. USR-07" /></Field>
          </div>
        </Section>
        <Section title="Deal">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Client name"><Text value={c.clientName} onChange={(v) => set('clientName', v)} /></Field>
            <Field label="Case / file ref"><Text value={c.caseRef} onChange={(v) => set('caseRef', v)} /></Field>
            <Field label="Bank"><Text value={c.bank} onChange={(v) => set('bank', v)} /></Field>
            <Field label="Deal date"><Text type="date" value={c.dealDate} onChange={(v) => set('dealDate', v)} /></Field>
            <Field label="Loan amount"><Text type="number" value={c.loanAmount} onChange={(v) => set('loanAmount', Number(v))} /></Field>
            <Field label="Commission % of loan"><Text type="number" step="any" value={c.commissionPct} onChange={(v) => set('commissionPct', Number(v))} /></Field>
            <Field label="Or fixed commission (excl. VAT)"><Text type="number" step="any" value={c.commissionAmount} onChange={(v) => set('commissionAmount', Number(v))} /></Field>
            <Field label="VAT %"><Pick value={String(c.vatPct)} onChange={(v) => set('vatPct', Number(v))} options={['5', '0']} /></Field>
            <Field label="Status"><Pick value={c.status} onChange={(v) => set('status', v)} options={['Pending', 'Partly paid', 'Paid', 'On hold', 'Cancelled']} /></Field>
          </div>
          <p className="m-0 mt-3 text-[12.5px] text-[var(--bw-body)]">
            Commission {fmtMoney(f.base)} + VAT {fmtMoney(f.vat)} = <b>{fmtMoney(f.gross)}</b>. Paid / partly paid is set automatically from the payment records.
          </p>
        </Section>
        <Section title="Agent bank account">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Account name"><Text value={c.agentBank.accountName} onChange={(v) => setBank('accountName', v)} /></Field>
            <Field label="Bank"><Text value={c.agentBank.bankName} onChange={(v) => setBank('bankName', v)} /></Field>
            <Field label="Account no."><Text value={c.agentBank.accountNumber} onChange={(v) => setBank('accountNumber', v)} /></Field>
            <Field label="IBAN" hint={c.agentBank.iban && !isValidIban(c.agentBank.iban) ? 'IBAN check failed' : undefined}><Text value={c.agentBank.iban} onChange={(v) => setBank('iban', v.toUpperCase())} /></Field>
            <Field label="SWIFT" hint={c.agentBank.swift && !isValidSwift(c.agentBank.swift) ? 'SWIFT is 8 or 11 characters' : undefined}><Text value={c.agentBank.swift} onChange={(v) => setBank('swift', v.toUpperCase())} /></Field>
            <Field label="IFSC (India)"><Text value={c.agentBank.ifsc} onChange={(v) => setBank('ifsc', v.toUpperCase())} /></Field>
          </div>
        </Section>
        <Section title="Notes">
          <Area value={c.notes} onChange={(v) => set('notes', v)} />
        </Section>
        <CustomFieldInputs fields={layout.fields} values={c.extra} onChange={(extra) => set('extra', extra)} />
        <div className="flex justify-end gap-2">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" tone="primary" disabled={busy}><Save size={14} /> {busy ? 'Saving…' : 'Save'}</Btn>
        </div>
      </form>
    </Modal>
  );
}

function CommissionDetail({ c, admin, onClose, onSave }: { c: AgentCommission; admin: boolean; onClose: () => void; onSave: (c: AgentCommission) => Promise<AgentCommission | null> }) {
  const { layout } = useFormLayout('commission');
  const f = commissionFigures(c);
  const [payBusy, setPayBusy] = useState(false);
  const [p, setP] = useState<CommissionPayment>({ id: newId('pay'), date: dubaiToday(), amount: Math.max(0, f.balance), method: 'Bank transfer', reference: '', note: '' });
  const addPayment = async () => {
    if (payBusy) return;
    if (!(p.amount > 0)) return alert('Enter the amount paid.');
    setPayBusy(true);
    try {
      const saved = await onSave({ ...c, payments: [...c.payments, p] });
      if (saved) {
        setP({
          id: newId('pay'),
          date: dubaiToday(),
          amount: Math.max(0, commissionFigures(saved).balance),
          method: 'Bank transfer',
          reference: '',
          note: '',
        });
      }
    } finally {
      setPayBusy(false);
    }
  };
  const removePayment = async (paymentId: string) => {
    if (payBusy) return;
    if (!window.confirm('Remove this payment record?')) return;
    setPayBusy(true);
    try {
      const saved = await onSave({ ...c, payments: c.payments.filter((y) => y.id !== paymentId) });
      if (saved) {
        setP((prev) => ({ ...prev, amount: Math.max(0, commissionFigures(saved).balance) }));
      }
    } finally {
      setPayBusy(false);
    }
  };
  return (
    <Modal title={`Commission · ${c.agentName}`} onClose={onClose} wide>
      <CorporateLetterheadShell
        printId="bw-commission-sheet"
        docLabel="COMMISSION STATEMENT"
        refNo={c.caseRef || c.id.slice(-6).toUpperCase()}
        dateLabel={c.dealDate}
        allowHideBanks
        toggles={[
          { key: 'payments', label: 'Payment Records' },
          { key: 'agentBank', label: 'Agent Bank Details' },
          { key: 'notes', label: 'Notes & Custom Fields' },
        ]}
      >
        {({ visible, hideBankNames }) => (
          <div className="grid gap-4 text-[#12221d]">
            <div className="flex flex-wrap justify-between gap-4 border-b border-[#d6e7e1] pb-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#167D62]">Agent commission statement</div>
                <div className="text-[20px] font-extrabold">{c.agentName}</div>
                <div className="text-[12px] text-[#445952]">{[c.agentType, c.agentCompany, c.agentPhone, c.agentEmail].filter(Boolean).join(' · ')}</div>
              </div>
              <div className="text-right text-[12px]">
                <div>Client: <b>{c.clientName || '—'}</b></div>
                <div>Case: <b>{c.caseRef || '—'}</b> · Bank: <b>{hideBankNames ? 'UAE Partner Bank' : (c.bank || '—')}</b></div>
                <div>Deal date: <b>{c.dealDate}</b></div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-[12px]">
              {[
                ['Loan amount', fmtMoney(c.loanAmount, c.currency)],
                ['Commission', fmtMoney(f.base, c.currency)],
                [`VAT ${c.vatPct}%`, fmtMoney(f.vat, c.currency)],
                ['Paid', fmtMoney(f.paid, c.currency)],
                ['Balance', fmtMoney(f.balance, c.currency)],
              ].map(([l, v]) => (
                <div key={l} className="rounded-xl bg-[#f4fbf8] p-3 border border-[#e1ece8]">
                  <div className="text-[#5b6d66]">{l}</div>
                  <div className="font-mono text-[14px] font-bold">{v}</div>
                </div>
              ))}
            </div>
            {visible('payments') && (
              <div>
                <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.1em] text-[#167D62]">Payment records</div>
                {c.payments.length === 0 ? (
                  <p className="m-0 text-[12px] text-[#5b6d66]">No payments recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] border-collapse text-[12px]">
                    <thead>
                      <tr className="bg-[#167D62] text-left text-white">
                        <th className="px-2 py-1.5">Date</th>
                        <th className="px-2 py-1.5">Method</th>
                        <th className="px-2 py-1.5">Reference</th>
                        <th className="px-2 py-1.5">Note</th>
                        <th className="px-2 py-1.5 text-right">Amount</th>
                        {admin && <th className="no-print" />}
                      </tr>
                    </thead>
                    <tbody>
                      {c.payments.map((x) => (
                        <tr key={x.id} className="border-b border-[#e1ece8]">
                          <td className="px-2 py-1.5 font-mono">{x.date}</td>
                          <td className="px-2 py-1.5">{x.method}</td>
                          <td className="px-2 py-1.5 font-mono">{x.reference || '—'}</td>
                          <td className="px-2 py-1.5">{x.note || '—'}</td>
                          <td className="px-2 py-1.5 text-right font-mono font-semibold">{fmtMoney(x.amount, c.currency)}</td>
                          {admin && (
                            <td className="no-print px-2 py-1.5 text-right">
                              <button
                                type="button"
                                aria-label="Remove payment"
                                disabled={payBusy}
                                onClick={() => void removePayment(x.id)}
                                className="border-0 bg-transparent text-[#c23b3b] disabled:opacity-50"
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                )}
              </div>
            )}
            {visible('agentBank') && (c.agentBank.iban || c.agentBank.accountNumber) && (
              <div className="text-[12px]">
                <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.1em] text-[#167D62]">Agent bank account</div>
                {[c.agentBank.accountName, hideBankNames ? 'UAE Beneficiary Bank' : c.agentBank.bankName, c.agentBank.accountNumber && `A/C ${c.agentBank.accountNumber}`, c.agentBank.iban && `IBAN ${c.agentBank.iban}`, c.agentBank.swift && `SWIFT ${c.agentBank.swift}`, c.agentBank.ifsc && `IFSC ${c.agentBank.ifsc}`]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
            {visible('notes') && layout.fields.some((fl) => c.extra?.[fl.key]) && (
              <div className="grid gap-1 text-[12px] sm:grid-cols-2">
                {layout.fields.filter((fl) => c.extra?.[fl.key]).map((fl) => (
                  <div key={fl.key}><span className="text-[#5b6d66]">{fl.label}: </span><b>{c.extra[fl.key]}</b></div>
                ))}
              </div>
            )}
            {visible('notes') && c.notes && <p className="m-0 whitespace-pre-wrap text-[12px]"><b>Notes: </b>{c.notes}</p>}
          </div>
        )}
      </CorporateLetterheadShell>

      {admin && (
        <Section title="Record a payment">
          <div className="grid gap-3 sm:grid-cols-5">
            <Field label="Date"><Text type="date" value={p.date} onChange={(v) => setP({ ...p, date: v })} /></Field>
            <Field label="Amount"><Text type="number" step="any" value={p.amount} onChange={(v) => setP({ ...p, amount: Number(v) })} /></Field>
            <Field label="Method"><Pick value={p.method} onChange={(v) => setP({ ...p, method: v })} options={METHODS} /></Field>
            <Field label="Reference / cheque no."><Text value={p.reference} onChange={(v) => setP({ ...p, reference: v })} /></Field>
            <Field label="Note"><Text value={p.note} onChange={(v) => setP({ ...p, note: v })} /></Field>
          </div>
          <div className="mt-3">
            <Btn tone="primary" disabled={payBusy} onClick={() => void addPayment()}>
              <Banknote size={14} /> {payBusy ? 'Saving…' : 'Add payment'}
            </Btn>
          </div>
        </Section>
      )}
    </Modal>
  );
}
