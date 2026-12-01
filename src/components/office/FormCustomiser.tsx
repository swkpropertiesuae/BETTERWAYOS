'use client';

import React, { useState } from 'react';
import { Plus, Settings2, Trash2 } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { useFormLayout } from '@/lib/office/client';
import { CUSTOMISABLE_FORMS, PAGE_SCOPES, type CustomField, type CustomFieldType } from '@/lib/office/types';
import { Btn, Field, Modal, Pick, Text } from './ui';

const TYPES: CustomFieldType[] = ['text', 'number', 'date', 'textarea', 'select'];

/**
 * Owner-only: add fields / columns / sections to a form and hide built-in ones.
 * Renders nothing for every other role.
 */
export function FormCustomiser({ form, builtIns }: { form: string; builtIns: Array<{ key: string; label: string }> }) {
  const { canCustomise, toast } = useOs();
  const { layout, saveLayout } = useFormLayout(form);
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<CustomField[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [draft, setDraft] = useState({ label: '', type: 'text' as CustomFieldType, section: 'Additional details', options: '' });
  const [busy, setBusy] = useState(false);

  if (!canCustomise) return null;

  const start = () => {
    setFields(layout.fields);
    setHidden(layout.hidden);
    setOpen(true);
  };

  const add = () => {
    const label = draft.label.trim();
    if (!label) return;
    const base = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'field';
    let key = `x_${base}`;
    for (let i = 2; fields.some((f) => f.key === key); i++) key = `x_${base}_${i}`;
    setFields((f) => [
      ...f,
      {
        key,
        label,
        type: draft.type,
        section: draft.section.trim() || 'Additional details',
        options: draft.type === 'select' ? draft.options.split(',').map((o) => o.trim()).filter(Boolean) : undefined,
      },
    ]);
    setDraft((d) => ({ ...d, label: '', options: '' }));
  };

  const move = (i: number, dir: -1 | 1) =>
    setFields((f) => {
      const j = i + dir;
      if (j < 0 || j >= f.length) return f;
      const n = [...f];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  const save = async () => {
    setBusy(true);
    try {
      await saveLayout({ fields, hidden });
      toast(`${CUSTOMISABLE_FORMS[form] ?? PAGE_SCOPES[form]?.label ?? form} layout saved for everyone`);
      setOpen(false);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save', 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Btn small onClick={start} title="Owner only: add or hide fields, columns and sections">
        <Settings2 size={14} /> Customise form
      </Btn>
      {open && (
        <Modal title={`Customise: ${CUSTOMISABLE_FORMS[form] ?? PAGE_SCOPES[form]?.label ?? form}`} onClose={() => setOpen(false)}>
          <div className="grid gap-4">
            <p className="m-0 text-[12.5px] text-[var(--bw-muted)]">
              Changes apply to every account. New fields also appear as columns in the list. A new section name adds a new section to the form.
            </p>

            <div className="grid gap-2 rounded-2xl bg-[var(--bw-card)] p-3 shadow-[inset_0_0_0_1px_var(--bw-line)]">
              <b className="text-[13px] text-[var(--bw-ink)]">Add a field / column</b>
              <div className="grid gap-2 sm:grid-cols-4">
                <Field label="Label" className="sm:col-span-2">
                  <Text value={draft.label} onChange={(v) => setDraft((d) => ({ ...d, label: v }))} placeholder="e.g. Emirates ID" />
                </Field>
                <Field label="Type">
                  <Pick value={draft.type} onChange={(v) => setDraft((d) => ({ ...d, type: v }))} options={TYPES} />
                </Field>
                <Field label="Section">
                  <Text value={draft.section} onChange={(v) => setDraft((d) => ({ ...d, section: v }))} />
                </Field>
                {draft.type === 'select' && (
                  <Field label="Options (comma separated)" className="sm:col-span-4">
                    <Text value={draft.options} onChange={(v) => setDraft((d) => ({ ...d, options: v }))} placeholder="Option A, Option B" />
                  </Field>
                )}
              </div>
              <div>
                <Btn small tone="primary" onClick={add}>
                  <Plus size={14} /> Add field
                </Btn>
              </div>
            </div>

            <div className="grid gap-1.5">
              <b className="text-[13px] text-[var(--bw-ink)]">Your fields ({fields.length})</b>
              {fields.length === 0 && <span className="text-[12px] text-[var(--bw-muted)]">None yet.</span>}
              {fields.map((f, i) => (
                <div key={f.key} className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--bw-card)] px-3 py-2 text-[12.5px] shadow-[inset_0_0_0_1px_var(--bw-line)]">
                  <b className="text-[var(--bw-ink)]">{f.label}</b>
                  <span className="text-[var(--bw-muted)]">
                    {f.type} · {f.section}
                    {f.options?.length ? ` · ${f.options.join(', ')}` : ''}
                  </span>
                  <span className="ms-auto flex gap-1">
                    <Btn small onClick={() => move(i, -1)} title="Move up">↑</Btn>
                    <Btn small onClick={() => move(i, 1)} title="Move down">↓</Btn>
                    <Btn small tone="danger" onClick={() => setFields((x) => x.filter((y) => y.key !== f.key))} title="Remove field">
                      <Trash2 size={13} />
                    </Btn>
                  </span>
                </div>
              ))}
            </div>

            {builtIns.length > 0 && (
              <div className="grid gap-1.5">
                <b className="text-[13px] text-[var(--bw-ink)]">Show or hide built-in fields &amp; columns</b>
                <div className="flex flex-wrap gap-1.5">
                  {builtIns.map((b) => {
                    const off = hidden.includes(b.key);
                    return (
                      <button
                        key={b.key}
                        type="button"
                        aria-pressed={!off}
                        onClick={() => setHidden((h) => (off ? h.filter((x) => x !== b.key) : [...h, b.key]))}
                        className={`rounded-full border-0 px-3 py-1.5 text-[12px] font-semibold ${off ? 'bg-[var(--bw-soft)] text-[var(--bw-muted)] line-through' : 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)]'}`}
                      >
                        {b.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Btn onClick={() => setOpen(false)}>Cancel</Btn>
              <Btn tone="primary" onClick={save} disabled={busy}>
                {busy ? 'Saving…' : 'Save for everyone'}
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
