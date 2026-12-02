'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, RotateCcw, Save, Upload } from '@/components/ui/icons';
import { PageHeader } from '@/components/os/UiKit';
import { useOs } from '@/components/os/OsProvider';
import { Area, Btn, Field, Pill, Section, Text, inputCls } from '@/components/office/ui';
import { ChipPicker, DeviceBanner, InlineText, SortableList, Tabs } from '@/components/workflow/Sortable';
import { useUrlTab } from '@/lib/use-url-tab';
import { useWorkflow } from '@/lib/workflow/client';
import {
  CONDITION_LABEL,
  EMPLOYMENT_LABEL,
  EMIRATES,
  RESIDENCY_LABEL,
  fillTemplate,
  normalizePlaybook,
  slugId,
  type Condition,
  CASE_FIELD_KEYS,
  type CaseFieldKey,
  type CustomField,
  type CustomFieldType,
  type FormDef,
  type FormFieldType,
  type Milestone,
  type Employment,
  type Playbook,
  type ProfileRule,
  type Residency,
} from '@/lib/workflow/playbook';
import { LOAN_PROFILE_LABELS, type LoanProfile } from '@/lib/domain/proposal-sheet';

const TABS = ['stages', 'profiles', 'messages', 'banks', 'tracker', 'forms', 'lists', 'fields', 'company'] as const;
type Tab = (typeof TABS)[number];
const CONDITIONS = Object.keys(CONDITION_LABEL) as Condition[];
const FIELD_TYPES: CustomFieldType[] = ['text', 'number', 'date', 'select', 'textarea'];

export default function PlaybookPage() {
  const { toast } = useOs();
  const wf = useWorkflow();
  const [tab, setTab] = useUrlTab<Tab>(TABS, 'stages');
  const [draft, setDraft] = useState<Playbook>(wf.playbook);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => setDraft(wf.playbook), [wf.playbook]);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(wf.playbook), [draft, wf.playbook]);
  const set = <K extends keyof Playbook>(k: K, v: Playbook[K]) => setDraft((d) => ({ ...d, [k]: v }));

  async function save() {
    setSaving(true);
    try {
      await wf.savePlaybook(draft);
      toast('Playbook saved — every case now follows it');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save', 'err');
    } finally {
      setSaving(false);
    }
  }

  async function reset() {
    if (!window.confirm('Reset the whole playbook to the Betterway defaults? Your edits will be lost.')) return;
    await wf.resetPlaybook();
    toast('Playbook reset to defaults');
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `betterway-playbook-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importJson(file: File) {
    try {
      setDraft(normalizePlaybook(JSON.parse(await file.text())));
      toast('Imported — review and press Save');
    } catch {
      toast('That file is not a playbook', 'err');
    }
  }

  const ro = !wf.canEdit;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Settings"
        title="Playbook"
        accent="& templates"
        subtitle="The rules every case follows: stages and their checklists, profile rules (LTV, pre-approval fee, statements, CTO), document lists, WhatsApp messages, bank payouts and extra case fields. Drag to reorder; changes apply after Save."
        actions={
          <>
            <Btn small onClick={exportJson}>
              <Download size={14} /> Export
            </Btn>
            {!ro && (
              <>
                <Btn small onClick={() => fileRef.current?.click()}>
                  <Upload size={14} /> Import
                </Btn>
                <Btn small onClick={reset}>
                  <RotateCcw size={14} /> Reset
                </Btn>
                <Btn small onClick={() => setDraft(wf.playbook)} disabled={!dirty}>
                  Discard
                </Btn>
                <Btn small tone="primary" onClick={save} disabled={!dirty || saving}>
                  <Save size={14} /> {saving ? 'Saving…' : 'Save'}
                </Btn>
              </>
            )}
            <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && void importJson(e.target.files[0])} />
          </>
        }
      />

      {wf.sync === 'device' && <DeviceBanner />}
      {ro && <p className="text-[12.5px] text-[var(--bw-muted)]">You can view the playbook. Only the Owner and managers can change it.</p>}

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'stages', label: 'Stages & checklists', badge: draft.stages.length },
          { id: 'profiles', label: 'Profiles & documents', badge: draft.profiles.length },
          { id: 'messages', label: 'Message templates', badge: draft.templates.length },
          { id: 'banks', label: 'Banks & payouts', badge: draft.banks.filter((b) => b.active).length },
          { id: 'tracker', label: 'Proposal tracker', badge: draft.milestones.length },
          { id: 'forms', label: 'Forms', badge: draft.forms.length },
          { id: 'lists', label: 'Dropdown lists' },
          { id: 'fields', label: 'Case fields', badge: draft.customFields.length || '' },
          { id: 'company', label: 'Company' },
        ]}
      />

      <fieldset disabled={ro} className="m-0 min-w-0 border-0 p-0">
        {tab === 'stages' && <StagesEditor pb={draft} onChange={(v) => set('stages', v)} />}
        {tab === 'profiles' && <ProfilesEditor pb={draft} onChange={(v) => set('profiles', v)} />}
        {tab === 'messages' && <TemplatesEditor pb={draft} onChange={(v) => set('templates', v)} />}
        {tab === 'banks' && <BanksEditor pb={draft} onChange={(v) => set('banks', v)} />}
        {tab === 'tracker' && <TrackerEditor items={draft.milestones} onChange={(v) => set('milestones', v)} />}
        {tab === 'forms' && <FormsEditor forms={draft.forms} onChange={(v) => set('forms', v)} />}
        {tab === 'lists' && <ListsEditor lists={draft.lists} onChange={(v) => set('lists', v)} />}
        {tab === 'fields' && (
          <div className="grid gap-4">
            <BuiltinFieldsEditor overrides={draft.fieldOverrides} onChange={(v) => set('fieldOverrides', v)} />
            <FieldsEditor fields={draft.customFields} onChange={(v) => set('customFields', v)} />
          </div>
        )}
        {tab === 'company' && <CompanyEditor pb={draft} onChange={(v) => set('company', v)} />}
      </fieldset>

      {dirty && !ro && (
        <div className="sticky bottom-4 z-20 flex items-center justify-between gap-3 rounded-[7px] border border-[var(--bw-primary)] bg-[var(--bw-bg)]/95 px-4 py-2 shadow-lg ">
          <span className="text-[12.5px] font-bold text-[var(--bw-ink)]">Unsaved changes</span>
          <div className="flex gap-2">
            <Btn small onClick={() => setDraft(wf.playbook)}>Discard</Btn>
            <Btn small tone="primary" onClick={save} disabled={saving}>
              <Save size={14} /> Save
            </Btn>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

function StagesEditor({ pb, onChange }: { pb: Playbook; onChange: (v: Playbook['stages']) => void }) {
  const ids = pb.stages.map((s) => s.id);
  return (
    <Section
      title="Stages — left to right on the case board"
      actions={
        <Btn small onClick={() => onChange([...pb.stages, { id: slugId('new stage', ids), label: 'New stage', slaHours: 24, color: '#56736a', tasks: [] }])}>
          <Plus size={14} /> Add stage
        </Btn>
      }
    >
      <SortableList
        items={pb.stages}
        onChange={onChange}
        keyOf={(s) => s.id}
        onDuplicate={(s) => ({ ...structuredClone(s), id: slugId(s.label, ids), label: `${s.label} (copy)` })}
        render={(s, _i, update) => (
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input type="color" value={s.color} onChange={(e) => update({ ...s, color: e.target.value })} className="size-7 cursor-pointer rounded-full border-0 bg-transparent p-0" title="Column colour" />
              <InlineText value={s.label} onChange={(v) => update({ ...s, label: v })} className="max-w-xs font-extrabold" />
              <label className="flex items-center gap-1 text-[11.5px] text-[var(--bw-muted)]">
                Flag after
                <input
                  type="number"
                  min={0}
                  value={s.slaHours}
                  onChange={(e) => update({ ...s, slaHours: Math.max(0, Number(e.target.value) || 0) })}
                  className={`${inputCls} !h-7 !w-16 !px-2`}
                />
                hours (0 = never)
              </label>
            </div>
            <div className="ml-1 border-l-2 pl-3" style={{ borderColor: s.color }}>
              <SortableList
                items={s.tasks}
                onChange={(tasks) => update({ ...s, tasks })}
                keyOf={(x) => x.id}
                render={(task, _j, upd) => (
                  <div className="grid gap-1">
                    <InlineText value={task.label} onChange={(v) => upd({ ...task, label: v })} />
                    <ConditionEditor value={task.only} onChange={(only) => upd({ ...task, only })} />
                  </div>
                )}
                empty={<p className="text-[12px] text-[var(--bw-muted)]">No checklist yet.</p>}
              />
              <button
                type="button"
                onClick={() => update({ ...s, tasks: [...s.tasks, { id: slugId('new task', s.tasks.map((x) => x.id)), label: 'New task', only: [] }] })}
                className="mt-2 cursor-pointer border-0 bg-transparent text-[12px] font-bold text-[var(--bw-primary)]"
              >
                + Add task
              </button>
            </div>
          </div>
        )}
      />
    </Section>
  );
}

/** "Every case" or the chosen conditions; click to open the full picker. */
function ConditionEditor({ value, onChange }: { value: Condition[]; onChange: (v: Condition[]) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1.5 pl-1.5">
      {open ? (
        <ChipPicker value={value} options={CONDITIONS} labels={CONDITION_LABEL} onChange={onChange} />
      ) : value.length ? (
        value.map((c) => (
          <Pill key={c} tone="blue">
            {CONDITION_LABEL[c]}
          </Pill>
        ))
      ) : (
        <span className="text-[11px] text-[var(--bw-muted)]">Every case</span>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} className="cursor-pointer border-0 bg-transparent text-[11px] font-bold text-[var(--bw-primary)]">
        {open ? 'Done' : value.length ? 'Change' : 'Limit to…'}
      </button>
    </div>
  );
}

function ProfilesEditor({ pb, onChange }: { pb: Playbook; onChange: (v: ProfileRule[]) => void }) {
  const ids = pb.profiles.map((p) => p.id);
  const num = (v: string) => Math.max(0, Number(v) || 0);
  return (
    <Section
      title="Client profiles — picked from residency + employment"
      actions={
        <Btn small onClick={() => onChange([...pb.profiles, { ...structuredClone(pb.profiles[0]!), id: slugId('new profile', ids), label: 'New profile' }])}>
          <Plus size={14} /> Add profile
        </Btn>
      }
    >
      <SortableList
        items={pb.profiles}
        onChange={onChange}
        keyOf={(p) => p.id}
        onDuplicate={(p) => ({ ...structuredClone(p), id: slugId(p.label, ids), label: `${p.label} (copy)` })}
        render={(p, _i, update) => (
          <details className="group">
            <summary className="flex cursor-pointer flex-wrap items-center gap-2 list-none">
              <span className="text-[13.5px] font-extrabold text-[var(--bw-ink)]">{p.label}</span>
              <Pill tone="blue">LTV {p.ltvFirstPct}%</Pill>
              {p.preApprovalFeeAed > 0 && <Pill tone="amber">Fee AED {p.preApprovalFeeAed.toLocaleString('en-US')}</Pill>}
              {p.ctoCheck && <Pill tone="slate">CTO check</Pill>}
              <Pill tone="green">{p.documents.length} documents</Pill>
              <span className="text-[11.5px] text-[var(--bw-muted)] group-open:hidden">— click to edit</span>
            </summary>
            <div className="mt-3 grid gap-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Name">
                  <Text value={p.label} onChange={(v) => update({ ...p, label: v })} />
                </Field>
                <Field label="Residency">
                  <select className={inputCls} value={p.residency} onChange={(e) => update({ ...p, residency: e.target.value as Residency })}>
                    {Object.entries(RESIDENCY_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Employment">
                  <select className={inputCls} value={p.employment} onChange={(e) => update({ ...p, employment: e.target.value as Employment })}>
                    {Object.entries(EMPLOYMENT_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Rate sheet column">
                  <select className={inputCls} value={p.loanProfile} onChange={(e) => update({ ...p, loanProfile: e.target.value as LoanProfile })}>
                    {Object.entries(LOAN_PROFILE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Max LTV — first property ≤ AED 5M (%)">
                  <Text type="number" value={p.ltvFirstPct} onChange={(v) => update({ ...p, ltvFirstPct: num(v) })} />
                </Field>
                <Field label="Max LTV — above AED 5M (%)">
                  <Text type="number" value={p.ltvAbove5mPct} onChange={(v) => update({ ...p, ltvAbove5mPct: num(v) })} />
                </Field>
                <Field label="Max LTV — second property (%)">
                  <Text type="number" value={p.ltvSecondPct} onChange={(v) => update({ ...p, ltvSecondPct: num(v) })} />
                </Field>
                <Field label="Pre-approval fee (AED, 0 = none)">
                  <Text type="number" value={p.preApprovalFeeAed} onChange={(v) => update({ ...p, preApprovalFeeAed: num(v) })} />
                </Field>
                <Field label="Personal statements (months)">
                  <Text type="number" value={p.personalStatementMonths} onChange={(v) => update({ ...p, personalStatementMonths: num(v) })} />
                </Field>
                <Field label="Company statements (months, 0 = none)">
                  <Text type="number" value={p.companyStatementMonths} onChange={(v) => update({ ...p, companyStatementMonths: num(v) })} />
                </Field>
                <Field label="Document message">
                  <select className={inputCls} value={p.docsTemplateId} onChange={(e) => update({ ...p, docsTemplateId: e.target.value })}>
                    {pb.templates.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </Field>
                <label className="flex items-center gap-2 self-end pb-2 text-[12.5px] font-bold text-[var(--bw-ink)]">
                  <input type="checkbox" checked={p.ctoCheck} onChange={(e) => update({ ...p, ctoCheck: e.target.checked })} />
                  Credit turnover & average balance check
                </label>
              </div>
              <Field label="Notes shown on the case">
                <Area value={p.notes} onChange={(v) => update({ ...p, notes: v })} rows={2} />
              </Field>
              <div>
                <div className="mb-1.5 text-[12px] font-bold text-[var(--bw-muted)]">Documents to collect</div>
                <SortableList
                  items={p.documents}
                  onChange={(documents) => update({ ...p, documents })}
                  keyOf={(x) => x.id}
                  render={(doc, _j, upd) => (
                    <div className="grid gap-1">
                      <div className="flex items-center gap-2">
                        <InlineText value={doc.label} onChange={(v) => upd({ ...doc, label: v })} />
                        <label className="flex shrink-0 items-center gap-1 text-[11.5px] text-[var(--bw-muted)]">
                          <input type="checkbox" checked={doc.required} onChange={(e) => upd({ ...doc, required: e.target.checked })} />
                          Required
                        </label>
                      </div>
                      <ConditionEditor value={doc.only ?? []} onChange={(only) => upd({ ...doc, only })} />
                    </div>
                  )}
                />
                <button
                  type="button"
                  onClick={() => update({ ...p, documents: [...p.documents, { id: slugId('new document', p.documents.map((x) => x.id)), label: 'New document', required: true }] })}
                  className="mt-2 cursor-pointer border-0 bg-transparent text-[12px] font-bold text-[var(--bw-primary)]"
                >
                  + Add document
                </button>
              </div>
            </div>
          </details>
        )}
      />
    </Section>
  );
}

const SAMPLE_VARS = {
  companyName: 'Betterway Mortgage',
  companyEmail: 'info@betterwaymortgages.com',
  advisorName: 'Shabib Siraj',
  advisorTitle: 'Senior Advisor',
  clientName: 'Mr. Ahmed',
  location: 'Dubai Hills, Dubai',
  bankName: 'Emirates NBD',
  bankCount: 3,
  preApprovalFee: '1,050',
  ref: 'BW-2612-AB12',
};

function TemplatesEditor({ pb, onChange }: { pb: Playbook; onChange: (v: Playbook['templates']) => void }) {
  const ids = pb.templates.map((t) => t.id);
  const [preview, setPreview] = useState<string | null>(null);
  return (
    <Section
      title="Message templates"
      actions={
        <Btn small onClick={() => onChange([...pb.templates, { id: slugId('new message', ids), name: 'New message', body: 'Dear {{clientName}},\n\n' }])}>
          <Plus size={14} /> Add message
        </Btn>
      }
    >
      <p className="mb-3 text-[12px] text-[var(--bw-muted)]">
        Placeholders filled from the case: {Object.keys(SAMPLE_VARS).map((k) => `{{${k}}}`).join('  ')}
      </p>
      <SortableList
        items={pb.templates}
        onChange={onChange}
        keyOf={(t) => t.id}
        onDuplicate={(t) => ({ ...t, id: slugId(t.name, ids), name: `${t.name} (copy)` })}
        canDelete={(t) => !pb.profiles.some((p) => p.docsTemplateId === t.id)}
        render={(t, _i, update) => (
          <div className="grid gap-2">
            <div className="flex items-center gap-2">
              <InlineText value={t.name} onChange={(v) => update({ ...t, name: v })} className="font-extrabold" />
              <Btn small onClick={() => setPreview(preview === t.id ? null : t.id)}>{preview === t.id ? 'Edit' : 'Preview'}</Btn>
            </div>
            {preview === t.id ? (
              <pre className="m-0 whitespace-pre-wrap rounded-[8px] bg-[var(--bw-soft)] p-3 font-sans text-[12.5px] text-[var(--bw-body)]">{fillTemplate(t.body, SAMPLE_VARS)}</pre>
            ) : (
              <textarea value={t.body} rows={Math.min(16, t.body.split('\n').length + 1)} onChange={(e) => update({ ...t, body: e.target.value })} className={`${inputCls} h-auto py-2 font-mono text-[12px] leading-relaxed`} />
            )}
          </div>
        )}
      />
    </Section>
  );
}

function BanksEditor({ pb, onChange }: { pb: Playbook; onChange: (v: Playbook['banks']) => void }) {
  const missing = pb.banks.filter((b) => b.active && b.payoutPct == null).length;
  return (
    <Section
      title="Banks & our payout — proposals list the best payout first"
      actions={
        <Btn small onClick={() => onChange([...pb.banks, { code: slugId('NEW', pb.banks.map((b) => b.code)).toUpperCase(), name: 'New bank', active: true, payoutPct: null, minLoanAed: 0, emirates: [], notes: '' }])}>
          <Plus size={14} /> Add bank
        </Btn>
      }
    >
      {missing > 0 && (
        <p className="mb-3 rounded-[8px] bg-[var(--bw-warning-tint)] px-3 py-2 text-[12.5px] font-semibold text-[var(--bw-warning)]">
          Enter the payout % for {missing} active bank{missing > 1 ? 's' : ''} so proposals can rank by payout. Until then they rank last.
        </p>
      )}
      <SortableList
        items={pb.banks}
        onChange={onChange}
        keyOf={(b) => b.code}
        render={(b, _i, update) => (
          <div className="grid gap-2 sm:grid-cols-[1.4fr_0.7fr_0.9fr_auto] sm:items-center">
            <InlineText value={b.name} onChange={(v) => update({ ...b, name: v })} className="font-extrabold" />
            <label className="flex items-center gap-1 text-[11.5px] text-[var(--bw-muted)]">
              Payout
              <input
                type="number"
                step="0.01"
                min={0}
                placeholder="—"
                value={b.payoutPct ?? ''}
                onChange={(e) => update({ ...b, payoutPct: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })}
                className={`${inputCls} !h-7 !w-20 !px-2`}
              />
              %
            </label>
            <label className="flex items-center gap-1 text-[11.5px] text-[var(--bw-muted)]">
              Min loan
              <input type="number" min={0} value={b.minLoanAed || ''} placeholder="0" onChange={(e) => update({ ...b, minLoanAed: Math.max(0, Number(e.target.value) || 0) })} className={`${inputCls} !h-7 !w-28 !px-2`} />
            </label>
            <label className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--bw-ink)]">
              <input type="checkbox" checked={b.active} onChange={(e) => update({ ...b, active: e.target.checked })} /> Active
            </label>
            <div className="sm:col-span-4">
              <ChipPicker<string>
                value={b.emirates}
                options={EMIRATES}
                labels={Object.fromEntries(EMIRATES.map((e) => [e, e]))}
                onChange={(emirates) => update({ ...b, emirates })}
              />
              <span className="ml-1 text-[11px] text-[var(--bw-muted)]">{b.emirates.length ? 'Lends only in these emirates' : 'Lends in every emirate'}</span>
            </div>
            <div className="sm:col-span-4">
              <InlineText value={b.notes} onChange={(v) => update({ ...b, notes: v })} placeholder="Notes (RM contact, special policy, promo…)" className="text-[12px]" />
            </div>
          </div>
        )}
      />
    </Section>
  );
}

function FieldsEditor({ fields, onChange }: { fields: CustomField[]; onChange: (v: CustomField[]) => void }) {
  const ids = fields.map((f) => f.id);
  return (
    <Section
      title="Extra fields on every case"
      actions={
        <Btn small onClick={() => onChange([...fields, { id: slugId('new field', ids), label: 'New field', type: 'text', options: [] }])}>
          <Plus size={14} /> Add field
        </Btn>
      }
    >
      <SortableList
        items={fields}
        onChange={onChange}
        keyOf={(f) => f.id}
        empty={<p className="text-[12.5px] text-[var(--bw-muted)]">No extra fields. Add one for anything else you want to record on a case (e.g. developer, project, referral agent).</p>}
        render={(f, _i, update) => (
          <div className="grid gap-2 sm:grid-cols-[1fr_140px_1.2fr] sm:items-center">
            <InlineText value={f.label} onChange={(v) => update({ ...f, label: v })} className="font-bold" />
            <select className={`${inputCls} !h-8`} value={f.type} onChange={(e) => update({ ...f, type: e.target.value as CustomFieldType })}>
              {FIELD_TYPES.map((x) => (
                <option key={x} value={x}>{x}</option>
              ))}
            </select>
            {f.type === 'select' ? (
              <InlineText value={f.options.join(', ')} onChange={(v) => update({ ...f, options: v.split(',').map((s) => s.trim()).filter(Boolean) })} placeholder="Options, comma separated" />
            ) : (
              <span />
            )}
          </div>
        )}
      />
    </Section>
  );
}

function TrackerEditor({ items, onChange }: { items: Milestone[]; onChange: (v: Milestone[]) => void }) {
  const ids = items.map((x) => x.id);
  return (
    <Section
      title="Proposal tracker — steps tracked on every case"
      actions={
        <Btn small onClick={() => onChange([...items, { id: slugId('new step', ids), label: 'New step', amount: false }])}>
          <Plus size={14} /> Add step
        </Btn>
      }
    >
      <SortableList
        items={items}
        onChange={onChange}
        keyOf={(x) => x.id}
        render={(m, _i, upd) => (
          <div className="flex items-center gap-3">
            <InlineText value={m.label} onChange={(v) => upd({ ...m, label: v })} className="font-bold" />
            <label className="flex shrink-0 items-center gap-1 text-[11.5px] text-[var(--bw-muted)]">
              <input type="checkbox" checked={m.amount} onChange={(e) => upd({ ...m, amount: e.target.checked })} /> Amount
            </label>
          </div>
        )}
      />
    </Section>
  );
}

function FormsEditor({ forms, onChange }: { forms: FormDef[]; onChange: (v: FormDef[]) => void }) {
  const ids = forms.map((x) => x.id);
  return (
    <Section
      title="Forms — information sheets and forms to sign, filled and printed from each case"
      actions={
        <Btn small onClick={() => onChange([...forms, { id: slugId('new form', ids), name: 'New form', employment: '', sections: [{ id: 'main', title: 'Details', fields: [] }] }])}>
          <Plus size={14} /> Add form
        </Btn>
      }
    >
      <SortableList
        items={forms}
        onChange={onChange}
        keyOf={(x) => x.id}
        onDuplicate={(x) => ({ ...structuredClone(x), id: slugId(x.name, ids), name: `${x.name} (copy)` })}
        render={(fd, _i, upd) => (
          <details>
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2">
              <span className="text-[13.5px] font-extrabold text-[var(--bw-ink)]">{fd.name}</span>
              <Pill tone="slate">{fd.sections.reduce((n, sec) => n + sec.fields.length, 0)} fields</Pill>
              {fd.employment && <Pill tone="blue">{EMPLOYMENT_LABEL[fd.employment]} only</Pill>}
            </summary>
            <div className="mt-3 grid gap-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Form name">
                  <Text value={fd.name} onChange={(v) => upd({ ...fd, name: v })} />
                </Field>
                <Field label="Offer for">
                  <select className={inputCls} value={fd.employment} onChange={(e) => upd({ ...fd, employment: e.target.value as FormDef['employment'] })}>
                    <option value="">Every case</option>
                    {Object.entries(EMPLOYMENT_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>{v} only</option>
                    ))}
                  </select>
                </Field>
              </div>
              <SortableList
                items={fd.sections}
                onChange={(sections) => upd({ ...fd, sections })}
                keyOf={(x) => x.id}
                render={(sec, _j, updSec) => (
                  <div className="grid gap-2">
                    <InlineText value={sec.title} onChange={(v) => updSec({ ...sec, title: v })} className="font-extrabold" />
                    <SortableList
                      items={sec.fields}
                      onChange={(fields) => updSec({ ...sec, fields })}
                      keyOf={(x) => x.id}
                      render={(fl, _k, updF) => (
                        <div className="flex items-center gap-2">
                          <InlineText value={fl.label} onChange={(v) => updF({ ...fl, label: v })} />
                          <select className={`${inputCls} !h-7 !w-28 !px-2 text-[11.5px]`} value={fl.type} onChange={(e) => updF({ ...fl, type: e.target.value as FormFieldType })}>
                            <option value="text">Text</option>
                            <option value="textarea">Long text</option>
                            <option value="date">Date</option>
                            <option value="checkbox">Tick box</option>
                          </select>
                        </div>
                      )}
                    />
                    <button
                      type="button"
                      onClick={() => updSec({ ...sec, fields: [...sec.fields, { id: slugId('new field', sec.fields.map((x) => x.id)), label: 'New field', type: 'text' }] })}
                      className="justify-self-start cursor-pointer border-0 bg-transparent text-[12px] font-bold text-[var(--bw-primary)]"
                    >
                      + Add field
                    </button>
                  </div>
                )}
              />
              <button
                type="button"
                onClick={() => upd({ ...fd, sections: [...fd.sections, { id: slugId('new section', fd.sections.map((x) => x.id)), title: 'New section', fields: [] }] })}
                className="justify-self-start cursor-pointer border-0 bg-transparent text-[12px] font-bold text-[var(--bw-primary)]"
              >
                + Add section
              </button>
            </div>
          </details>
        )}
      />
    </Section>
  );
}

function ListsEditor({ lists, onChange }: { lists: Playbook['lists']; onChange: (v: Playbook['lists']) => void }) {
  const one = (key: keyof Playbook['lists'], title: string) => (
    <Section
      title={title}
      actions={
        <Btn small onClick={() => onChange({ ...lists, [key]: [...lists[key], 'New option'] })}>
          <Plus size={14} /> Add option
        </Btn>
      }
    >
      <SortableList items={lists[key]} onChange={(v) => onChange({ ...lists, [key]: v })} keyOf={(x, i) => `${i}`} render={(v, _i, upd) => <InlineText value={v} onChange={upd} />} />
    </Section>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {one('loanTypes', 'Loan types')}
      {one('leadSources', 'Lead sources')}
      <p className="m-0 text-[12px] text-[var(--bw-muted)] lg:col-span-2">Dropdowns inside registers (coordinator, logins, proposals …) are edited on each register under “Columns & form”.</p>
    </div>
  );
}

function BuiltinFieldsEditor({ overrides, onChange }: { overrides: Playbook['fieldOverrides']; onChange: (v: Playbook['fieldOverrides']) => void }) {
  return (
    <Section title="Built-in case fields — rename or hide">
      <div className="grid gap-1.5 sm:grid-cols-2">
        {(Object.keys(CASE_FIELD_KEYS) as CaseFieldKey[]).map((k) => {
          const o = overrides[k] ?? {};
          return (
            <div key={k} className="flex items-center gap-2 rounded-[8px] border border-[var(--bw-glass-rim)] px-2.5 py-1.5">
              <InlineText value={o.label ?? ''} placeholder={CASE_FIELD_KEYS[k]} onChange={(v) => onChange({ ...overrides, [k]: { ...o, label: v || undefined } })} className={o.hidden ? 'opacity-50' : ''} />
              <label className="flex shrink-0 items-center gap-1 text-[11.5px] text-[var(--bw-muted)]">
                <input type="checkbox" checked={Boolean(o.hidden)} onChange={(e) => onChange({ ...overrides, [k]: { ...o, hidden: e.target.checked } })} /> Hide
              </label>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

function CompanyEditor({ pb, onChange }: { pb: Playbook; onChange: (v: Playbook['company']) => void }) {
  const c = pb.company;
  return (
    <Section title="Company details used in messages and proposals">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Company name">
          <Text value={c.name} onChange={(v) => onChange({ ...c, name: v })} />
        </Field>
        <Field label="Email for documents">
          <Text value={c.email} onChange={(v) => onChange({ ...c, email: v })} />
        </Field>
        <Field label="Phone / WhatsApp">
          <Text value={c.phone} onChange={(v) => onChange({ ...c, phone: v })} />
        </Field>
        <Field label="Banks in a proposal by default (2–4)">
          <Text type="number" value={c.defaultBanksInProposal} onChange={(v) => onChange({ ...c, defaultBanksInProposal: Math.max(2, Math.min(4, Number(v) || 3)) })} />
        </Field>
      </div>
    </Section>
  );
}
