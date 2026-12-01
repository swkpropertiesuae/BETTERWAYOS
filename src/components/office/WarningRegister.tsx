'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Edit3, Eye, Plus, Save, ShieldAlert, Trash2 } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { useInstantApi } from '@/lib/client-cache';
import { useFormLayout, useOffice } from '@/lib/office/client';
import { CorporateLetterheadShell } from './CorporateLetterheadShell';
import { WARNING_CATEGORIES, WARNING_LEVELS, dubaiToday, newId, type BoardPayload, type WarningRecord } from '@/lib/office/types';
import { FormCustomiser } from './FormCustomiser';
import { Area, Btn, CustomFieldInputs, Empty, Field, Modal, Pick, Pill, Section, Text, inputCls } from './ui';

const LEVEL_TONE = (l: string): 'amber' | 'red' | 'slate' => (/final|suspension|termination/i.test(l) ? 'red' : /written/i.test(l) ? 'amber' : 'slate');
const BUILT_INS = [
  { key: 'previousWarnings', label: 'Previous warnings' },
  { key: 'consequence', label: 'Consequence if repeated' },
  { key: 'reviewDate', label: 'Review date' },
  { key: 'witness', label: 'Witness' },
];

export function WarningRegister() {
  const { user, toast } = useOs();
  const owner = user?.role === 'OWNER';
  const w = useOffice<WarningRecord>('warnings');
  const { data: board } = useInstantApi<BoardPayload>('/api/v1/office/board');
  const staff = useMemo(() => (board?.departments ?? []).flatMap((d) => d.staff), [board]);
  const [edit, setEdit] = useState<WarningRecord | null>(null);
  const [view, setView] = useState<WarningRecord | null>(null);
  const [who, setWho] = useState('');

  const shown = w.rows.filter((r) => !who || r.employeeId === who);
  const byEmployee = useMemo(() => {
    const m = new Map<string, { name: string; count: number; open: number }>();
    for (const r of w.rows) {
      const cur = m.get(r.employeeId) ?? { name: r.employeeName, count: 0, open: 0 };
      m.set(r.employeeId, { name: r.employeeName, count: cur.count + 1, open: cur.open + (r.status === 'Open' ? 1 : 0) });
    }
    return [...m.entries()];
  }, [w.rows]);

  const blank = (): WarningRecord => ({
    id: newId('warn'),
    refNo: `BW-WRN-${new Date().getFullYear()}-${String(w.rows.length + 1).padStart(3, '0')}`,
    employeeId: '',
    employeeName: '',
    employeeDesignation: '',
    department: '',
    level: 'Verbal warning',
    category: 'Attendance & punctuality',
    incidentDate: dubaiToday(),
    issuedDate: dubaiToday(),
    subject: '',
    details: '',
    previousWarnings: '',
    actionRequired: '',
    consequence: 'Any repetition may lead to further disciplinary action in line with UAE Labour Law (Federal Decree-Law No. 33 of 2021) and company policy.',
    reviewDate: '',
    witness: '',
    acknowledged: false,
    acknowledgedAt: '',
    employeeResponse: '',
    status: 'Open',
    extra: {},
    issuedBy: '',
    issuedByName: '',
    createdAt: '',
    updatedAt: '',
  });

  const save = async (r: WarningRecord) => {
    try {
      const rec = await w.save(r);
      toast(`Warning ${rec.refNo} saved`);
      setEdit(null);
      setView(rec);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save', 'err');
    }
  };

  if (w.error) return <Empty>{w.error}</Empty>;

  return (
    <div className="grid gap-4">
      {owner && byEmployee.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={!who} onClick={() => setWho('')} className={`rounded-full border-0 px-3 py-1.5 text-[12px] font-semibold ${!who ? 'bg-[var(--bw-primary)] text-white' : 'bg-[var(--bw-card)] text-[var(--bw-muted)]'}`}>
            All ({w.rows.length})
          </button>
          {byEmployee.map(([id, x]) => (
            <button key={id} type="button" aria-pressed={who === id} onClick={() => setWho(id)} className={`rounded-full border-0 px-3 py-1.5 text-[12px] font-semibold ${who === id ? 'bg-[var(--bw-primary)] text-white' : 'bg-[var(--bw-card)] text-[var(--bw-muted)]'}`}>
              {x.name} · {x.count}
              {x.open ? ` (${x.open} open)` : ''}
            </button>
          ))}
        </div>
      )}

      <Section
        title={owner ? 'Warning register' : 'My warnings'}
        actions={
          owner ? (
            <div className="flex flex-wrap gap-2">
              <FormCustomiser form="warning" builtIns={BUILT_INS} />
              <Btn small tone="primary" onClick={() => setEdit(blank())}>
                <Plus size={14} /> Issue warning
              </Btn>
            </div>
          ) : null
        }
      >
        {shown.length === 0 ? (
          <Empty>{w.loading ? 'Loading…' : owner ? 'No warnings issued.' : 'You have no warnings on record.'}</Empty>
        ) : (
          <ul className="m-0 grid list-none gap-2 p-0">
            {shown.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-[14px] px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--bw-line)]">
                <span className="grid size-9 place-items-center rounded-full bg-[var(--bw-danger-tint)] text-[var(--bw-danger)]">
                  <ShieldAlert size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[13.5px] text-[var(--bw-ink)]">
                    {r.employeeName} — {r.subject || r.category}
                  </b>
                  <span className="block truncate text-[11.5px] text-[var(--bw-muted)]">
                    {r.refNo} · {r.category} · issued {r.issuedDate} by {r.issuedByName}
                  </span>
                </span>
                <Pill tone={LEVEL_TONE(r.level)}>{r.level}</Pill>
                <Pill tone={r.acknowledged ? 'green' : 'amber'}>{r.acknowledged ? 'Acknowledged' : 'Awaiting acknowledgement'}</Pill>
                {r.status !== 'Open' && <Pill>{r.status}</Pill>}
                <span className="flex gap-1">
                  <Btn small onClick={() => setView(r)} title="Open letter"><Eye size={13} /></Btn>
                  {owner && <Btn small onClick={() => setEdit(r)} title="Edit"><Edit3 size={13} /></Btn>}
                  {owner && (
                    <Btn small tone="danger" title="Delete" onClick={() => window.confirm(`Delete warning ${r.refNo}? This removes it from the register.`) && w.remove(r.id).catch((e: Error) => toast(e.message, 'err'))}>
                      <Trash2 size={13} />
                    </Btn>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {edit && <WarningEditor initial={edit} staff={staff} onClose={() => setEdit(null)} onSave={save} />}
      {view && (
        <WarningLetter
          r={view}
          canAck={view.employeeId === user?.id && !view.acknowledged}
          onAck={async (response) => {
            try {
              const rec = await w.act(view.id, 'acknowledge', { response });
              setView(rec);
              toast('Warning acknowledged');
            } catch (e) {
              toast(e instanceof Error ? e.message : 'Could not acknowledge', 'err');
            }
          }}
          onClose={() => setView(null)}
        />
      )}
    </div>
  );
}

function WarningEditor({
  initial,
  staff,
  onClose,
  onSave,
}: {
  initial: WarningRecord;
  staff: Array<{ id: string; name: string; designation: string; department: string }>;
  onClose: () => void;
  onSave: (r: WarningRecord) => Promise<void>;
}) {
  const { layout, isHidden } = useFormLayout('warning');
  const [r, setR] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof WarningRecord>(k: K, v: WarningRecord[K]) => setR((x) => ({ ...x, [k]: v }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!r.employeeId) return alert('Choose the employee.');
    if (!r.subject.trim() || !r.details.trim()) return alert('Add the subject and the full details.');
    setBusy(true);
    try {
      await onSave(r);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={initial.createdAt ? `Edit ${initial.refNo}` : 'Issue a warning'} onClose={onClose} wide>
      <form onSubmit={submit} className="grid gap-4">
        <Section title="Employee">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Employee">
              <select
                value={r.employeeId}
                onChange={(e) => {
                  const s = staff.find((x) => x.id === e.target.value);
                  setR((x) => ({ ...x, employeeId: e.target.value, employeeName: s?.name ?? '', employeeDesignation: s?.designation ?? '', department: s?.department ?? '' }));
                }}
                className={inputCls}
              >
                <option value="">Choose…</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} — {s.designation}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Designation"><Text value={r.employeeDesignation} onChange={(v) => set('employeeDesignation', v)} /></Field>
            <Field label="Department"><Text value={r.department} onChange={(v) => set('department', v)} /></Field>
          </div>
        </Section>
        <Section title="Warning">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Reference no."><Text value={r.refNo} onChange={(v) => set('refNo', v)} /></Field>
            <Field label="Level"><Pick value={r.level} onChange={(v) => set('level', v)} options={WARNING_LEVELS} /></Field>
            <Field label="Category"><Pick value={r.category} onChange={(v) => set('category', v)} options={WARNING_CATEGORIES} /></Field>
            <Field label="Incident date"><Text type="date" value={r.incidentDate} onChange={(v) => set('incidentDate', v)} /></Field>
            <Field label="Issued date"><Text type="date" value={r.issuedDate} onChange={(v) => set('issuedDate', v)} /></Field>
            <Field label="Status"><Pick value={r.status} onChange={(v) => set('status', v)} options={['Open', 'Closed', 'Withdrawn']} /></Field>
            <Field label="Subject" className="sm:col-span-3"><Text value={r.subject} onChange={(v) => set('subject', v)} maxLength={160} placeholder="e.g. Repeated late arrival without notice" /></Field>
            <Field label="Full details of the incident" className="sm:col-span-3"><Area value={r.details} onChange={(v) => set('details', v)} rows={5} /></Field>
            {!isHidden('previousWarnings') && <Field label="Previous warnings / history" className="sm:col-span-3"><Area value={r.previousWarnings} onChange={(v) => set('previousWarnings', v)} rows={2} /></Field>}
            <Field label="Improvement / action required" className="sm:col-span-3"><Area value={r.actionRequired} onChange={(v) => set('actionRequired', v)} rows={3} /></Field>
            {!isHidden('consequence') && <Field label="Consequence if repeated" className="sm:col-span-3"><Area value={r.consequence} onChange={(v) => set('consequence', v)} rows={2} /></Field>}
            {!isHidden('reviewDate') && <Field label="Review date"><Text type="date" value={r.reviewDate} onChange={(v) => set('reviewDate', v)} /></Field>}
            {!isHidden('witness') && <Field label="Witness"><Text value={r.witness} onChange={(v) => set('witness', v)} /></Field>}
          </div>
        </Section>
        <CustomFieldInputs fields={layout.fields} values={r.extra} onChange={(extra) => set('extra', extra)} />
        <div className="flex justify-end gap-2">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" tone="primary" disabled={busy}><Save size={14} /> {busy ? 'Saving…' : 'Save to register'}</Btn>
        </div>
      </form>
    </Modal>
  );
}

function WarningLetter({ r, canAck, onAck, onClose }: { r: WarningRecord; canAck: boolean; onAck: (response: string) => Promise<void>; onClose: () => void }) {
  const { layout, isHidden } = useFormLayout('warning');
  const [response, setResponse] = useState('');
  const row = (label: string, value: string) =>
    value ? (
      <div>
        <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#167D62]">{label}</div>
        <p className="m-0 mt-0.5 whitespace-pre-wrap text-[13px] leading-relaxed">{value}</p>
      </div>
    ) : null;
  return (
    <Modal title={`Warning ${r.refNo}`} onClose={onClose} wide>
      <CorporateLetterheadShell
        printId="bw-warning-letter"
        docLabel={r.level.toUpperCase()}
        refNo={r.refNo}
        dateLabel={r.issuedDate}
        toggles={[
          { key: 'previousWarnings', label: 'Previous History' },
          { key: 'consequence', label: 'Consequence' },
          { key: 'reviewDate', label: 'Review Date' },
          { key: 'signatures', label: 'Signatures' },
        ]}
      >
        {({ visible }) => (
          <div className="grid gap-4 text-[#12221d]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d6e7e1] pb-3">
              <div className="text-[18px] font-extrabold uppercase text-[#b83227]">{r.level}</div>
              <div className="text-right text-[12px] text-[#445952]">
                <span>Ref: <b className="font-mono text-[#12221d]">{r.refNo}</b></span>
                <span className="ms-3">Issued: <b className="text-[#12221d]">{r.issuedDate}</b></span>
              </div>
            </div>
            <div className="grid gap-1 text-[13px] sm:grid-cols-2">
              <div>To: <b>{r.employeeName}</b></div>
              <div>Designation: <b>{r.employeeDesignation || '—'}</b></div>
              <div>Department: <b>{r.department || '—'}</b></div>
              <div>Incident date: <b>{r.incidentDate}</b></div>
              <div>Category: <b>{r.category}</b></div>
              <div>Status: <b>{r.status}</b></div>
            </div>
            <div className="text-[14px] font-bold">Subject: {r.subject}</div>
            {row('Details of the incident', r.details)}
            {!isHidden('previousWarnings') && visible('previousWarnings') && row('Previous warnings', r.previousWarnings)}
            {row('Improvement / action required', r.actionRequired)}
            {!isHidden('consequence') && visible('consequence') && row('Consequence if repeated', r.consequence)}
            {!isHidden('reviewDate') && visible('reviewDate') && r.reviewDate && row('Review date', r.reviewDate)}
            {layout.fields.filter((f) => r.extra?.[f.key]).map((f) => row(f.label, r.extra[f.key]))}
            {r.employeeResponse && row('Employee response', r.employeeResponse)}
            {visible('signatures') && (
              <div className="mt-6 grid grid-cols-1 gap-8 text-[11.5px] text-[#5b6d66] sm:grid-cols-3">
                <div className="border-t border-[#12221d] pt-1">Issued by: {r.issuedByName}</div>
                {!isHidden('witness') && <div className="border-t border-[#12221d] pt-1">Witness: {r.witness || ''}</div>}
                <div className="border-t border-[#12221d] pt-1">
                  Employee acknowledgement: {r.acknowledged ? `acknowledged ${r.acknowledgedAt.slice(0, 16).replace('T', ' ')}` : ''}
                </div>
              </div>
            )}
          </div>
        )}
      </CorporateLetterheadShell>
      {canAck && (
        <Section title="Acknowledge this warning">
          <p className="m-0 mb-2 text-[12.5px] text-[var(--bw-muted)]">Acknowledging confirms you received this letter. It does not mean you agree. Add your response if you want it on record.</p>
          <Area value={response} onChange={setResponse} rows={3} placeholder="Your response (optional)" />
          <div className="mt-3">
            <Btn tone="primary" onClick={() => void onAck(response)}>
              <CheckCircle2 size={14} /> Acknowledge receipt
            </Btn>
          </div>
        </Section>
      )}
    </Modal>
  );
}
