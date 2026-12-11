'use client';

import React, { useMemo, useState } from 'react';
import { Copy, Edit3, Eye, Plus, Save, Trash2 } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtMoney, useFormLayout, useOffice } from '@/lib/office/client';
import { CorporateLetterheadShell } from './CorporateLetterheadShell';
import {
  UAE_VAT_PCT,
  dubaiToday,
  emptyBank,
  emptyParty,
  invoiceTotals,
  isValidIban,
  isValidIfsc,
  isValidSwift,
  isValidTrn,
  lineAmount,
  newId,
  nextInvoiceNumber,
  type BankDetails,
  type Invoice,
  type InvoiceKind,
  type InvoiceLine,
  type InvoiceParty,
  type InvoiceStatus,
} from '@/lib/office/types';
import { FormCustomiser } from './FormCustomiser';
import { Btn, CustomFieldInputs, Empty, Field, Modal, Pick, Pill, Section, Text, Area } from './ui';

const CURRENCIES = ['AED', 'USD', 'EUR', 'GBP', 'INR', 'SAR', 'QAR', 'OMR', 'KWD', 'BHD'];
const KINDS: InvoiceKind[] = ['Tax Invoice', 'Proforma Invoice', 'Commission Invoice', 'Credit Note'];
const STATUSES: InvoiceStatus[] = ['Draft', 'Issued', 'Paid', 'Cancelled'];
const KIND_AR: Record<InvoiceKind, string> = {
  'Tax Invoice': 'فاتورة ضريبية',
  'Proforma Invoice': 'فاتورة مبدئية',
  'Commission Invoice': 'فاتورة عمولة',
  'Credit Note': 'إشعار دائن',
};

const LIST_COLUMNS = [
  { key: 'client', label: 'Client / party' },
  { key: 'issueDate', label: 'Date' },
  { key: 'dueDate', label: 'Due' },
  { key: 'vat', label: 'VAT' },
  { key: 'total', label: 'Total' },
  { key: 'status', label: 'Status' },
];
const FORM_FIELDS = [
  { key: 'supplyDate', label: 'Date of supply' },
  { key: 'client.trn', label: 'Client TRN' },
  { key: 'client.contactPerson', label: 'Client contact person' },
  { key: 'clientBank', label: 'Client account details section' },
  { key: 'payTo.ifsc', label: 'IFSC (India)' },
  { key: 'terms', label: 'Terms' },
  { key: 'stamp', label: 'Signature & stamp box' },
];

const DEFAULT_SELLER: InvoiceParty = {
  name: 'Betterway Mortgages LLC',
  company: 'Betterway Mortgages LLC',
  trn: '',
  address: 'Oud Metha, Dubai, United Arab Emirates',
  contactPerson: '',
  phone: '',
  email: 'accounts@betterwaymortgages.com',
};

/* ------------------------------------------------------------------ amount in words */

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const rest = r < 20 ? ONES[r] : `${TENS[Math.floor(r / 10)]}${r % 10 ? `-${ONES[r % 10]}` : ''}`;
  return [h ? `${ONES[h]} Hundred` : '', rest].filter(Boolean).join(' and ');
}
export function amountInWords(amount: number, currency: string): string {
  const safe = Number.isFinite(amount) ? Math.min(Math.abs(amount), 999_999_999_999.99) : 0;
  const totalMinor = Math.round(safe * 100);
  const whole = Math.floor(totalMinor / 100);
  const cents = totalMinor % 100;
  const scales: Array<[number, string]> = [[1e9, 'Billion'], [1e6, 'Million'], [1e3, 'Thousand'], [1, '']];
  let n = whole;
  const parts: string[] = [];
  for (const [v, name] of scales) {
    const q = Math.floor(n / v);
    if (q) parts.push(`${below1000(q)}${name ? ` ${name}` : ''}`);
    n %= v;
  }
  const minor = currency === 'AED' ? 'Fils' : currency === 'INR' ? 'Paise' : 'Cents';
  return `${currency} ${parts.join(' ') || 'Zero'}${cents ? ` and ${below1000(cents)} ${minor}` : ''} Only`;
}

/* ------------------------------------------------------------------ component */

function blankInvoice(existing: Invoice[]): Invoice {
  const last = existing[0];
  const today = dubaiToday();
  const due = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date(Date.now() + 30 * 86_400_000));
  return {
    id: newId('inv'),
    kind: 'Tax Invoice',
    number: nextInvoiceNumber(existing),
    issueDate: today,
    supplyDate: today,
    dueDate: due,
    currency: 'AED',
    status: 'Draft',
    seller: last?.seller ?? DEFAULT_SELLER,
    client: emptyParty(),
    payTo: last?.payTo ?? { ...emptyBank(), accountName: 'Betterway Mortgages LLC' },
    clientBank: emptyBank(),
    lines: [{ id: newId('ln'), description: 'Mortgage advisory & processing fee', qty: 1, rate: 0, vatPct: UAE_VAT_PCT }],
    notes: '',
    terms: 'Payment due within 30 days by bank transfer. Please quote the invoice number as the payment reference.',
    extra: {},
    createdBy: '',
    createdAt: '',
    updatedAt: '',
  };
}

export function InvoiceStudio() {
  const { toast } = useOs();
  const inv = useOffice<Invoice>('invoices');
  const { layout, isHidden } = useFormLayout('invoice');
  const [edit, setEdit] = useState<Invoice | null>(null);
  const [preview, setPreview] = useState<Invoice | null>(null);
  const [q, setQ] = useState('');

  const shown = inv.rows.filter((r) => !q || `${r.number} ${r.client.name} ${r.client.company}`.toLowerCase().includes(q.toLowerCase()));
  const totals = useMemo(() => {
    const activeTaxable = inv.rows.filter((r) => r.kind !== 'Proforma Invoice');
    const signOf = (r: Invoice) => (r.kind === 'Credit Note' ? -1 : 1);
    const issued = activeTaxable.filter((r) => r.status === 'Issued');
    return {
      count: inv.rows.length,
      outstanding: issued.reduce((s, r) => s + signOf(r) * invoiceTotals(r.lines).total, 0),
      paid: activeTaxable.filter((r) => r.status === 'Paid').reduce((s, r) => s + signOf(r) * invoiceTotals(r.lines).total, 0),
      vat: activeTaxable
        .filter((r) => r.status !== 'Cancelled' && r.status !== 'Draft')
        .reduce((s, r) => s + signOf(r) * invoiceTotals(r.lines).vat, 0),
    };
  }, [inv.rows]);

  const save = async (i: Invoice) => {
    try {
      const rec = await inv.save(i);
      toast(`Invoice ${rec.number} saved`);
      setEdit(null);
      setPreview(rec);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save invoice', 'err');
    }
  };

  if (inv.error) return <Empty>{inv.error}</Empty>;

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { l: 'Invoices', v: String(totals.count) },
          { l: 'Outstanding (issued)', v: fmtMoney(totals.outstanding) },
          { l: 'Paid', v: fmtMoney(totals.paid) },
          { l: 'Output VAT (5%)', v: fmtMoney(totals.vat) },
        ].map((k, i) => (
          <div key={k.l} className={`rounded-[var(--bw-card-radius)] p-4 shadow-[var(--bw-shadow-raised)] ${i === 0 ? 'bg-[linear-gradient(135deg,var(--bw-panel-raised),var(--bw-panel-deep))] text-white' : 'bg-[var(--bw-card)]'}`}>
            <div className={`text-[12px] font-semibold ${i === 0 ? 'text-white/75' : 'text-[var(--bw-muted)]'}`}>{k.l}</div>
            <div className="mt-2 font-mono text-[20px] font-bold tracking-[-0.02em]">{k.v}</div>
          </div>
        ))}
      </div>

      <Section
        title="Invoices"
        actions={
          <div className="flex flex-wrap gap-2">
            <FormCustomiser form="invoice" builtIns={[...LIST_COLUMNS, ...FORM_FIELDS]} />
            <Btn small tone="primary" onClick={() => setEdit(blankInvoice(inv.rows))}>
              <Plus size={14} /> New invoice
            </Btn>
          </div>
        }
      >
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search number or client…" aria-label="Search invoices" className="mb-3 h-9 w-full max-w-xs rounded-full border-0 bg-[var(--bw-soft)] px-4 text-[13px] outline-none" />
        {shown.length === 0 ? (
          <Empty>{inv.loading ? 'Loading…' : 'No invoices yet. Create the first one.'}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[12.5px]">
              <thead>
                <tr className="text-left text-[var(--bw-muted)]">
                  <th className="px-2 py-2 font-semibold">Number</th>
                  {LIST_COLUMNS.filter((c) => !isHidden(c.key)).map((c) => (
                    <th key={c.key} className={`px-2 py-2 font-semibold ${c.key === 'total' || c.key === 'vat' ? 'text-right' : ''}`}>{c.label}</th>
                  ))}
                  {layout.fields.map((f) => (
                    <th key={f.key} className="px-2 py-2 font-semibold">{f.label}</th>
                  ))}
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const t = invoiceTotals(r.lines);
                  const isPaidLocked = r.status === 'Paid';
                  const cell: Record<string, React.ReactNode> = {
                    client: r.client.company || r.client.name || '—',
                    issueDate: r.issueDate,
                    dueDate: r.dueDate,
                    vat: fmtMoney(t.vat, r.currency),
                    total: <b>{fmtMoney(t.total, r.currency)}</b>,
                    status: <Pill tone={r.status === 'Paid' ? 'green' : r.status === 'Issued' ? 'blue' : r.status === 'Cancelled' ? 'red' : 'slate'}>{r.status}</Pill>,
                  };
                  return (
                    <tr key={r.id} className="border-t border-[var(--bw-line)]">
                      <td className="px-2 py-2 font-mono font-semibold">
                        {r.number}
                        <span className="block font-sans text-[10.5px] font-medium text-[var(--bw-muted)]">{r.kind}</span>
                      </td>
                      {LIST_COLUMNS.filter((c) => !isHidden(c.key)).map((c) => (
                        <td key={c.key} className={`px-2 py-2 ${c.key === 'total' || c.key === 'vat' ? 'text-right font-mono' : ''}`}>{cell[c.key]}</td>
                      ))}
                      {layout.fields.map((f) => (
                        <td key={f.key} className="px-2 py-2">{r.extra?.[f.key] || '—'}</td>
                      ))}
                      <td className="px-2 py-2">
                        <span className="flex justify-end gap-1">
                          <Btn small onClick={() => setPreview(r)} title="Preview"><Eye size={13} /></Btn>
                          <Btn
                            small
                            disabled={isPaidLocked}
                            onClick={() => setEdit(r)}
                            title={isPaidLocked ? 'Paid invoices are locked; issue a Credit Note for adjustments' : 'Edit'}
                          >
                            <Edit3 size={13} />
                          </Btn>
                          <Btn
                            small
                            onClick={() => {
                              const today = dubaiToday();
                              setEdit({
                                ...r,
                                id: newId('inv'),
                                number: nextInvoiceNumber(inv.rows),
                                status: 'Draft',
                                issueDate: today,
                                supplyDate: today,
                                createdAt: '',
                                updatedAt: '',
                                createdBy: '',
                                lines: r.lines.map((l) => ({ ...l, id: newId('ln') })),
                              });
                            }}
                            title="Duplicate"
                          >
                            <Copy size={13} />
                          </Btn>
                          <Btn
                            small
                            tone="danger"
                            disabled={isPaidLocked}
                            title={isPaidLocked ? 'Paid invoices cannot be deleted' : 'Delete'}
                            onClick={() => {
                              if (isPaidLocked) return;
                              if (window.confirm(`Delete invoice ${r.number}? This cannot be undone.`)) inv.remove(r.id).catch((e: Error) => toast(e.message, 'err'));
                            }}
                          >
                            <Trash2 size={13} />
                          </Btn>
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

      {edit && <InvoiceEditor initial={edit} onClose={() => setEdit(null)} onSave={save} />}
      {preview && (
        <Modal title={`${preview.kind} ${preview.number}`} onClose={() => setPreview(null)} wide>
          <CorporateLetterheadShell
            printId="bw-invoice-sheet"
            docLabel={preview.kind.toUpperCase()}
            refNo={preview.number}
            dateLabel={preview.issueDate}
            toggles={[
              { key: 'vatSummary', label: 'VAT Summary' },
              { key: 'words', label: 'Amount in Words' },
              { key: 'payTo', label: 'Bank Details' },
              { key: 'notes', label: 'Notes & Terms' },
              { key: 'stamp', label: 'Signature & Stamp' },
            ]}
            actions={
              <Btn
                small
                disabled={preview.status === 'Paid'}
                title={preview.status === 'Paid' ? 'Paid invoices are locked; issue a Credit Note for adjustments' : 'Full Edit'}
                onClick={() => {
                  if (preview.status === 'Paid') return;
                  setEdit(preview);
                  setPreview(null);
                }}
              >
                <Edit3 size={13} /> Full Edit
              </Btn>
            }
          >
            {({ visible }) => (
              <InvoiceSheet
                inv={preview}
                hidden={[
                  ...layout.hidden,
                  ...(!visible('vatSummary') ? ['vatSummary'] : []),
                  ...(!visible('words') ? ['words'] : []),
                  ...(!visible('payTo') ? ['payTo', 'clientBank'] : []),
                  ...(!visible('notes') ? ['notes', 'terms'] : []),
                  ...(!visible('stamp') ? ['stamp'] : []),
                ]}
                fields={layout.fields}
              />
            )}
          </CorporateLetterheadShell>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ editor */

function PartyFields({ p, onChange, hidePrefix, isHidden }: { p: InvoiceParty; onChange: (p: InvoiceParty) => void; hidePrefix: string; isHidden: (k: string) => boolean }) {
  const set = (k: keyof InvoiceParty) => (v: string) => onChange({ ...p, [k]: v });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Person / party name"><Text value={p.name} onChange={set('name')} /></Field>
      <Field label="Company name"><Text value={p.company} onChange={set('company')} /></Field>
      {!isHidden(`${hidePrefix}.trn`) && (
        <Field label="TRN (UAE VAT, 15 digits)" hint={p.trn && !isValidTrn(p.trn) ? 'TRN should be 15 digits' : undefined}>
          <Text value={p.trn} onChange={set('trn')} inputMode="numeric" />
        </Field>
      )}
      {!isHidden(`${hidePrefix}.contactPerson`) && <Field label="Concerned person"><Text value={p.contactPerson} onChange={set('contactPerson')} /></Field>}
      <Field label="Contact number"><Text value={p.phone} onChange={set('phone')} type="tel" /></Field>
      <Field label="Email"><Text value={p.email} onChange={set('email')} type="email" /></Field>
      <Field label="Address" className="sm:col-span-2"><Area value={p.address} onChange={set('address')} rows={2} /></Field>
    </div>
  );
}

function BankFields({ b, onChange, showIfsc }: { b: BankDetails; onChange: (b: BankDetails) => void; showIfsc: boolean }) {
  const set = (k: keyof BankDetails) => (v: string) => onChange({ ...b, [k]: v });
  const india = /india/i.test(b.country) || b.currency === 'INR';
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Account name"><Text value={b.accountName} onChange={set('accountName')} /></Field>
      <Field label="Bank name"><Text value={b.bankName} onChange={set('bankName')} placeholder="e.g. Emirates NBD, HDFC Bank" /></Field>
      <Field label="Branch"><Text value={b.branch} onChange={set('branch')} /></Field>
      <Field label="Account number"><Text value={b.accountNumber} onChange={set('accountNumber')} /></Field>
      <Field label="IBAN" hint={b.iban && !isValidIban(b.iban) ? 'IBAN check failed (UAE IBAN is AE + 21 digits)' : undefined}>
        <Text value={b.iban} onChange={(v) => set('iban')(v.toUpperCase())} placeholder="AE07 0331 2345 6789 0123 456" />
      </Field>
      <Field label="SWIFT / BIC" hint={b.swift && !isValidSwift(b.swift) ? 'SWIFT is 8 or 11 characters' : undefined}>
        <Text value={b.swift} onChange={(v) => set('swift')(v.toUpperCase())} placeholder="EBILAEAD" />
      </Field>
      {(showIfsc || india) && (
        <Field label="IFSC (India)" hint={b.ifsc && !isValidIfsc(b.ifsc) ? 'IFSC is 11 characters, 5th is 0' : undefined}>
          <Text value={b.ifsc} onChange={(v) => set('ifsc')(v.toUpperCase())} placeholder="HDFC0001234" />
        </Field>
      )}
      <Field label="Country"><Text value={b.country} onChange={set('country')} /></Field>
      <Field label="Account currency"><Pick value={b.currency || 'AED'} onChange={set('currency')} options={CURRENCIES} /></Field>
    </div>
  );
}

function InvoiceEditor({ initial, onClose, onSave }: { initial: Invoice; onClose: () => void; onSave: (i: Invoice) => Promise<void> }) {
  const { layout, isHidden } = useFormLayout('invoice');
  const [i, setI] = useState<Invoice>(initial);
  const [busy, setBusy] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const set = <K extends keyof Invoice>(k: K, v: Invoice[K]) => setI((x) => ({ ...x, [k]: v }));
  const setLine = (id: string, patch: Partial<InvoiceLine>) => set('lines', i.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const t = invoiceTotals(i.lines);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!i.client.name.trim() && !i.client.company.trim()) return alert('Add the client / party name.');
    if (i.lines.length === 0) return alert('Add at least one line.');
    setBusy(true);
    try {
      await onSave(i);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={initial.createdAt ? `Edit ${initial.number}` : 'New invoice'} onClose={onClose} wide>
      <div className="mb-3 flex gap-2">
        <Btn small onClick={() => setShowPreview((v) => !v)}>
          <Eye size={13} /> {showPreview ? 'Hide preview' : 'Live preview'}
        </Btn>
      </div>
      <div className={`grid gap-4 ${showPreview ? 'xl:grid-cols-2' : ''}`}>
        <form onSubmit={submit} className="grid gap-4">
          <Section title="Invoice details">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Document type"><Pick value={i.kind} onChange={(v) => set('kind', v)} options={KINDS} /></Field>
              <Field label="Invoice number"><Text value={i.number} onChange={(v) => set('number', v)} /></Field>
              <Field label="Status"><Pick value={i.status} onChange={(v) => set('status', v)} options={STATUSES} /></Field>
              <Field label="Invoice date"><Text type="date" value={i.issueDate} onChange={(v) => set('issueDate', v)} /></Field>
              {!isHidden('supplyDate') && <Field label="Date of supply"><Text type="date" value={i.supplyDate} onChange={(v) => set('supplyDate', v)} /></Field>}
              <Field label="Due date"><Text type="date" value={i.dueDate} onChange={(v) => set('dueDate', v)} /></Field>
              <Field label="Currency"><Pick value={i.currency} onChange={(v) => set('currency', v)} options={CURRENCIES} /></Field>
            </div>
          </Section>

          <Section title="From (seller)">
            <PartyFields p={i.seller} onChange={(p) => set('seller', p)} hidePrefix="seller" isHidden={isHidden} />
          </Section>

          <Section title="Bill to (client / party)">
            <PartyFields p={i.client} onChange={(p) => set('client', p)} hidePrefix="client" isHidden={isHidden} />
          </Section>

          <Section
            title="Line items"
            actions={
              <Btn small onClick={() => set('lines', [...i.lines, { id: newId('ln'), description: '', qty: 1, rate: 0, vatPct: UAE_VAT_PCT }])}>
                <Plus size={13} /> Add row
              </Btn>
            }
          >
            <div className="grid gap-2">
              {i.lines.map((l, idx) => (
                <div key={l.id} className="grid grid-cols-12 items-end gap-2 rounded-xl bg-[var(--bw-soft)] p-2">
                  <Field label={`#${idx + 1} Description`} className="col-span-12 sm:col-span-5">
                    <Text value={l.description} onChange={(v) => setLine(l.id, { description: v })} />
                  </Field>
                  <Field label="Qty" className="col-span-4 sm:col-span-1">
                    <Text type="number" value={l.qty} min={0} step="any" onChange={(v) => setLine(l.id, { qty: Number(v) })} />
                  </Field>
                  <Field label="Rate (excl. VAT)" className="col-span-8 sm:col-span-2">
                    <Text type="number" value={l.rate} step="any" onChange={(v) => setLine(l.id, { rate: Number(v) })} />
                  </Field>
                  <Field label="VAT %" className="col-span-6 sm:col-span-1">
                    <select value={String(l.vatPct)} onChange={(e) => setLine(l.id, { vatPct: Number(e.target.value) })} className="h-10 w-full rounded-xl border-[1.5px] border-[var(--bw-line)] bg-[var(--bw-card)] px-2 text-[13px]">
                      <option value="5">5%</option>
                      <option value="0">0% (zero-rated / exempt)</option>
                    </select>
                  </Field>
                  <div className="col-span-4 pb-2 text-right font-mono text-[13px] font-semibold sm:col-span-2">{fmtMoney(lineAmount(l), i.currency)}</div>
                  <div className="col-span-2 pb-1 text-right sm:col-span-1">
                    <Btn small tone="danger" onClick={() => set('lines', i.lines.filter((x) => x.id !== l.id))} title="Remove row">
                      <Trash2 size={13} />
                    </Btn>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 ms-auto grid max-w-xs gap-1 text-[13px]">
              <div className="flex justify-between"><span>Subtotal (excl. VAT)</span><b className="font-mono">{fmtMoney(t.subtotal, i.currency)}</b></div>
              <div className="flex justify-between"><span>VAT</span><b className="font-mono">{fmtMoney(t.vat, i.currency)}</b></div>
              <div className="flex justify-between border-t border-[var(--bw-line)] pt-1 text-[15px]"><span>Total</span><b className="font-mono">{fmtMoney(t.total, i.currency)}</b></div>
            </div>
          </Section>

          <Section title="Pay to (our bank account)">
            <BankFields b={i.payTo} onChange={(b) => set('payTo', b)} showIfsc={!isHidden('payTo.ifsc') && Boolean(i.payTo.ifsc)} />
          </Section>

          {!isHidden('clientBank') && (
            <Section title="Client / party account details">
              <BankFields b={i.clientBank} onChange={(b) => set('clientBank', b)} showIfsc={false} />
            </Section>
          )}

          <Section title="Notes & terms">
            <div className="grid gap-3">
              <Field label="Notes (shown on invoice)"><Area value={i.notes} onChange={(v) => set('notes', v)} rows={2} /></Field>
              {!isHidden('terms') && <Field label="Payment terms"><Area value={i.terms} onChange={(v) => set('terms', v)} rows={2} /></Field>}
            </div>
          </Section>

          <CustomFieldInputs fields={layout.fields} values={i.extra} onChange={(extra) => set('extra', extra)} />

          <div className="sticky bottom-0 flex justify-end gap-2 bg-[var(--bw-bg)] py-2">
            <Btn onClick={onClose}>Cancel</Btn>
            <Btn type="submit" tone="primary" disabled={busy}>
              <Save size={14} /> {busy ? 'Saving…' : 'Save & preview'}
            </Btn>
          </div>
        </form>
        {showPreview && (
          <div className="hidden xl:block">
            <div className="sticky top-0 origin-top scale-[0.8]">
              <InvoiceSheet inv={i} hidden={layout.hidden} fields={layout.fields} />
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ printable sheet */

function BankBlock({ title, b }: { title: string; b: BankDetails }) {
  const rows: Array<[string, string]> = [
    ['Account name', b.accountName],
    ['Bank', [b.bankName, b.branch].filter(Boolean).join(', ')],
    ['Account no.', b.accountNumber],
    ['IBAN', b.iban],
    ['SWIFT / BIC', b.swift],
    ['IFSC', b.ifsc],
    ['Country / currency', [b.country, b.currency].filter(Boolean).join(' · ')],
  ];
  const filled = rows.filter(([, v]) => v);
  if (!filled.length) return null;
  return (
    <div>
      <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#1d7347]">{title}</div>
      <table className="w-full text-[11.5px]">
        <tbody>
          {filled.map(([k, v]) => (
            <tr key={k}>
              <td className="py-0.5 pe-3 text-[#646d67] whitespace-nowrap">{k}</td>
              <td className="py-0.5 font-mono font-semibold">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function InvoiceSheet({ inv, hidden, fields }: { inv: Invoice; hidden: string[]; fields: Array<{ key: string; label: string }> }) {
  const t = invoiceTotals(inv.lines);
  const h = (k: string) => hidden.includes(k);
  const party = (p: InvoiceParty, label: string, prefix: string) => (
    <div>
      <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#1d7347]">{label}</div>
      <div className="text-[14px] font-bold">{p.company || p.name || '—'}</div>
      {p.company && p.name && p.name !== p.company && <div className="text-[12px]">{p.name}</div>}
      {p.address && <div className="whitespace-pre-wrap text-[12px] text-[#3c453f]">{p.address}</div>}
      {!h(`${prefix}.contactPerson`) && p.contactPerson && <div className="text-[12px]">Attn: {p.contactPerson}</div>}
      <div className="text-[12px] text-[#3c453f]">{[p.phone, p.email].filter(Boolean).join(' · ')}</div>
      {!h(`${prefix}.trn`) && p.trn && <div className="mt-0.5 text-[12px] font-semibold">TRN: {p.trn}</div>}
    </div>
  );
  return (
    <div className="w-full text-[#12221d]">
      <div className="flex flex-wrap items-start justify-between gap-6 border-b border-[#d6e7e1] pb-4">
        <div className="sm:max-w-[55%]">
          <div className="text-[16px] font-extrabold tracking-[-0.02em] text-[#0f3d30]">{inv.seller.company || inv.seller.name}</div>
          {inv.seller.address && <div className="whitespace-pre-wrap text-[12px] text-[#445952]">{inv.seller.address}</div>}
          <div className="text-[12px] text-[#445952]">{[inv.seller.phone, inv.seller.email].filter(Boolean).join(' · ')}</div>
          {inv.seller.trn && <div className="mt-1 text-[12px] font-semibold">TRN: {inv.seller.trn}</div>}
        </div>
        <div className="text-right">
          <div className="text-[24px] font-extrabold uppercase tracking-[-0.02em] text-[#167D62]">{inv.kind}</div>
          <div className="text-[15px] font-semibold" dir="rtl">{KIND_AR[inv.kind]}</div>
          <table className="ms-auto mt-2 text-[12px]">
            <tbody>
              <tr><td className="pe-3 text-[#5b6d66]">Invoice no.</td><td className="font-mono font-bold">{inv.number}</td></tr>
              <tr><td className="pe-3 text-[#5b6d66]">Invoice date</td><td className="font-mono">{inv.issueDate}</td></tr>
              {!h('supplyDate') && inv.supplyDate && <tr><td className="pe-3 text-[#5b6d66]">Date of supply</td><td className="font-mono">{inv.supplyDate}</td></tr>}
              <tr><td className="pe-3 text-[#5b6d66]">Due date</td><td className="font-mono">{inv.dueDate}</td></tr>
              {inv.status !== 'Draft' && <tr><td className="pe-3 text-[#5b6d66]">Status</td><td className="font-semibold">{inv.status}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-5 grid gap-6 sm:grid-cols-2">{party(inv.client, 'Bill to', 'client')}</div>

      <div className="mt-6 overflow-x-auto">
      <table className="w-full min-w-[600px] border-collapse text-[12px]">
        <thead>
          <tr className="bg-[#167D62] text-white">
            <th className="px-2 py-2 text-left font-semibold">#</th>
            <th className="px-2 py-2 text-left font-semibold">Description</th>
            <th className="px-2 py-2 text-right font-semibold">Qty</th>
            <th className="px-2 py-2 text-right font-semibold">Rate</th>
            <th className="px-2 py-2 text-right font-semibold">Taxable amount</th>
            <th className="px-2 py-2 text-right font-semibold">VAT %</th>
            <th className="px-2 py-2 text-right font-semibold">VAT</th>
            <th className="px-2 py-2 text-right font-semibold">Total ({inv.currency})</th>
          </tr>
        </thead>
        <tbody>
          {inv.lines.map((l, i) => {
            const a = lineAmount(l);
            const v = Math.round(a * l.vatPct) / 100;
            return (
              <tr key={l.id} className="border-b border-[#e1ece8]">
                <td className="px-2 py-2 align-top">{i + 1}</td>
                <td className="px-2 py-2 align-top">{l.description || '—'}</td>
                <td className="px-2 py-2 text-right align-top font-mono">{l.qty}</td>
                <td className="px-2 py-2 text-right align-top font-mono">{l.rate.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                <td className="px-2 py-2 text-right align-top font-mono">{a.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                <td className="px-2 py-2 text-right align-top font-mono">{l.vatPct}%</td>
                <td className="px-2 py-2 text-right align-top font-mono">{v.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                <td className="px-2 py-2 text-right align-top font-mono font-semibold">{(a + v).toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-6">
        <div className="max-w-[55%] text-[11.5px]">
          {!h('vatSummary') && (
            <>
              <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#167D62]">VAT summary</div>
              <table>
                <tbody>
                  {t.byRate.map((r) => (
                    <tr key={r.rate}>
                      <td className="pe-3">{r.rate === 0 ? 'Zero-rated (0%)' : `Standard rated (${r.rate}%)`}</td>
                      <td className="pe-3 font-mono">{fmtMoney(r.taxable, inv.currency)}</td>
                      <td className="font-mono">VAT {fmtMoney(r.vat, inv.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {!h('words') && <div className="mt-3 italic text-[#445952]">{amountInWords(t.total, inv.currency)}</div>}
        </div>
        <table className="ms-auto min-w-[260px] text-[13px]">
          <tbody>
            <tr><td className="py-1 pe-4">Total excl. VAT</td><td className="py-1 text-right font-mono">{fmtMoney(t.subtotal, inv.currency)}</td></tr>
            <tr><td className="py-1 pe-4">VAT amount</td><td className="py-1 text-right font-mono">{fmtMoney(t.vat, inv.currency)}</td></tr>
            <tr className="bg-[#e6f4ef] text-[15px] font-extrabold text-[#0f3d30]"><td className="px-2 py-2">Total payable</td><td className="px-2 py-2 text-right font-mono">{fmtMoney(t.total, inv.currency)}</td></tr>
          </tbody>
        </table>
      </div>

      {!h('payTo') && (
        <div className="mt-6 grid gap-6 border-t border-[#e1ece8] pt-4 sm:grid-cols-2">
          <BankBlock title="Please pay to" b={h('payTo.ifsc') ? { ...inv.payTo, ifsc: '' } : inv.payTo} />
          {!h('clientBank') && <BankBlock title="Client / party account" b={inv.clientBank} />}
        </div>
      )}

      {fields.some((f) => inv.extra?.[f.key]) && (
        <div className="mt-4 grid gap-1 text-[12px] sm:grid-cols-2">
          {fields.filter((f) => inv.extra?.[f.key]).map((f) => (
            <div key={f.key}><span className="text-[#5b6d66]">{f.label}: </span><b>{inv.extra[f.key]}</b></div>
          ))}
        </div>
      )}

      {((!h('notes') && inv.notes) || (!h('terms') && inv.terms)) && (
        <div className="mt-4 grid gap-2 text-[11.5px] text-[#445952]">
          {!h('notes') && inv.notes && <div className="whitespace-pre-wrap"><b className="text-[#12221d]">Notes: </b>{inv.notes}</div>}
          {!h('terms') && inv.terms && <div className="whitespace-pre-wrap"><b className="text-[#12221d]">Terms: </b>{inv.terms}</div>}
        </div>
      )}

      {!h('stamp') && (
        <div className="mt-8 grid grid-cols-2 gap-10 text-[11px] text-[#5b6d66]">
          <div className="border-t border-[#12221d] pt-1">Authorised signatory &amp; company stamp</div>
          <div className="border-t border-[#12221d] pt-1">Received by (name, signature, date)</div>
        </div>
      )}
      <p className="m-0 mt-5 text-center text-[10px] text-[#5b6d66]">
        {inv.kind === 'Tax Invoice' ? 'This is a tax invoice issued under UAE Federal Decree-Law No. 8 of 2017 on Value Added Tax. ' : ''}
        Amounts in {inv.currency}.
      </p>
    </div>
  );
}
