'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Save } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { useFormLayout } from '@/lib/office/client';
import { canUseScope } from '@/lib/office/types';
import { Btn, CustomFieldInputs, Modal, Pick, Text } from './ui';

/**
 * Owner customisation for a list + create form on an existing page: hidden built-in fields / columns,
 * extra fields shown as columns, extra inputs on the create form, and an editor for existing rows.
 */
export function useCustomRecords(scope: string) {
  const { user, toast } = useOs();
  const { layout, isHidden } = useFormLayout(scope);
  const canEdit = canUseScope(scope, user?.role);
  const [values, setValues] = useState<Record<string, Record<string, string>>>({});
  const [draft, setDraft] = useState<Record<string, string>>({});
  const hasFields = layout.fields.length > 0;

  useEffect(() => {
    if (!hasFields || !canEdit) return;
    fetch(`/api/v1/office/extras?scope=${encodeURIComponent(scope)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { values: {} }))
      .then((d: { values?: Record<string, Record<string, string>> }) => setValues(d.values ?? {}))
      .catch(() => undefined);
  }, [scope, hasFields, canEdit]);

  const saveFor = useCallback(
    async (id: string, vals: Record<string, string>) => {
      const r = await fetch('/api/v1/office/extras', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope, id, values: vals }),
      });
      const d = (await r.json().catch(() => ({}))) as { values?: Record<string, string>; error?: string };
      if (!r.ok) {
        toast(d.error || 'Could not save extra fields', 'err');
        return;
      }
      setValues((v) => ({ ...v, [id]: d.values ?? vals }));
    },
    [scope, toast],
  );

  /** Call after the create form's record is saved, with the new record's id. */
  const commitDraft = useCallback(
    async (id: string | null | undefined) => {
      if (id && hasFields && Object.values(draft).some(Boolean)) await saveFor(String(id), draft);
      setDraft({});
    },
    [draft, hasFields, saveFor],
  );

  return { scope, layout, show: (key: string) => !isHidden(key), values, draft, setDraft, saveFor, commitDraft, canEdit };
}

export type CustomRecords = ReturnType<typeof useCustomRecords>;

export function ExtraTh({ c, className = '' }: { c: CustomRecords; className?: string }) {
  if (!c.canEdit) return null;
  return (
    <>
      {c.layout.fields.map((f) => (
        <th key={f.key} className={className}>
          {f.label}
        </th>
      ))}
    </>
  );
}

export function ExtraTd({ c, id, className = '' }: { c: CustomRecords; id: string; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!c.canEdit || c.layout.fields.length === 0) return null;
  const v = c.values[id] ?? {};
  return (
    <>
      {c.layout.fields.map((f, i) => (
        <td key={f.key} className={className}>
          <span className="inline-flex items-center gap-1">
            {v[f.key] || '—'}
            {i === c.layout.fields.length - 1 && (
              <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }} aria-label="Edit extra fields" title="Edit extra fields" className="border-0 bg-transparent p-0.5 text-[var(--bw-primary)]">
                <Edit3 size={12} />
              </button>
            )}
          </span>
        </td>
      ))}
      {open && <ExtraEditor c={c} id={id} onClose={() => setOpen(false)} />}
    </>
  );
}

/** For card lists (no table): the extra values as small labelled chips with an edit button. */
export function ExtraChips({ c, id }: { c: CustomRecords; id: string }) {
  const [open, setOpen] = useState(false);
  if (!c.canEdit || c.layout.fields.length === 0) return null;
  const v = c.values[id] ?? {};
  return (
    <div className="flex w-full flex-wrap items-center gap-1.5 text-[11px]">
      {c.layout.fields.map((f) => (
        <span key={f.key} className="rounded-md bg-[var(--bw-card)] px-2 py-0.5 shadow-[inset_0_0_0_1px_var(--bw-line)]">
          <span className="text-[var(--bw-muted)]">{f.label}:</span> <b>{v[f.key] || '—'}</b>
        </span>
      ))}
      <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }} className="inline-flex items-center gap-1 border-0 bg-transparent text-[11px] font-semibold text-[var(--bw-primary)]">
        <Edit3 size={11} /> Edit
      </button>
      {open && <ExtraEditor c={c} id={id} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** Compact extra inputs for a create form (values kept in `c.draft` until `c.commitDraft(id)`). */
export function ExtraFormFields({ c }: { c: CustomRecords }) {
  if (!c.canEdit || c.layout.fields.length === 0) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {c.layout.fields.map((f) => {
        const v = c.draft[f.key] ?? '';
        const set = (x: string) => c.setDraft({ ...c.draft, [f.key]: x });
        return (
          <label key={f.key} className={`grid gap-1 text-[11px] font-bold ${f.type === 'textarea' ? 'sm:col-span-2' : ''}`}>
            {f.label}
            {f.type === 'select' ? (
              <Pick value={v} onChange={set} options={['', ...(f.options ?? [])]} />
            ) : f.type === 'textarea' ? (
              <textarea rows={2} value={v} onChange={(e) => set(e.target.value)} className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] p-2.5 text-xs" />
            ) : (
              <Text value={v} onChange={set} type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} />
            )}
          </label>
        );
      })}
    </div>
  );
}

function ExtraEditor({ c, id, onClose }: { c: CustomRecords; id: string; onClose: () => void }) {
  const [vals, setVals] = useState<Record<string, string>>(c.values[id] ?? {});
  const [busy, setBusy] = useState(false);
  return (
    // rows and cards that open on click must not see clicks from this modal (backdrop included)
    <div onClick={(e) => e.stopPropagation()}>
    <Modal title="Extra fields" onClose={onClose}>
      <div className="grid gap-3">
        <CustomFieldInputs fields={c.layout.fields} values={vals} onChange={setVals} />
        <div className="flex justify-end gap-2">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn
            tone="primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await c.saveFor(id, vals);
              setBusy(false);
              onClose();
            }}
          >
            <Save size={14} /> Save
          </Btn>
        </div>
      </div>
    </Modal>
    </div>
  );
}
