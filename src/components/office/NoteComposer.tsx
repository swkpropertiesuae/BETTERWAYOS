'use client';

import React, { useState } from 'react';
import { BellRing, Pin, Plus } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { useFormLayout } from '@/lib/office/client';
import { NOTE_BG, NOTE_COLORS, SUPERVISOR_ROLES, dubaiNowLocal, newId, type NoteKind, type OfficeNote } from '@/lib/office/types';
import { Area, Btn, CustomFieldInputs, Field, Text, inputCls } from './ui';

export { NOTE_BG };

const KIND_LABEL: Record<NoteKind, string> = { note: 'Sticky note', alert: 'Pop-up alert', alarm: 'Alarm' };

export function NoteComposer({
  staff,
  onSave,
  defaultKind = 'note',
}: {
  staff: Array<{ id: string; name: string }>;
  onSave: (n: OfficeNote) => Promise<unknown>;
  defaultKind?: NoteKind;
}) {
  const { user, toast } = useOs();
  const { layout, isHidden } = useFormLayout('note');
  const canBroadcast = Boolean(user && SUPERVISOR_ROLES.has(user.role));
  const blank = (): OfficeNote => ({
    id: newId('note'),
    kind: defaultKind,
    title: '',
    body: '',
    color: defaultKind === 'alert' ? 'pink' : defaultKind === 'alarm' ? 'orange' : 'yellow',
    audience: 'me',
    audienceName: 'Only me',
    alarmAt: '',
    repeatDaily: false,
    pinned: false,
    done: false,
    dismissedBy: [],
    extra: {},
    createdBy: '',
    createdByName: '',
    createdAt: '',
    updatedAt: '',
  });
  const [n, setN] = useState<OfficeNote>(blank);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof OfficeNote>(k: K, v: OfficeNote[K]) => setN((x) => ({ ...x, [k]: v }));

  const audiences = [
    { id: 'me', name: 'Only me' },
    ...(canBroadcast ? [{ id: 'all', name: 'Whole team' }, ...staff.filter((s) => s.id !== user?.id)] : []),
  ];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!n.title.trim()) return toast('Add a title', 'err');
    if (n.kind === 'alarm' && !n.alarmAt) return toast('Pick the alarm date and time', 'err');
    setBusy(true);
    try {
      await onSave({ ...n, title: n.title.trim(), audienceName: audiences.find((a) => a.id === n.audience)?.name ?? n.audience });
      toast(`${KIND_LABEL[n.kind]} saved`);
      setN({ ...blank(), kind: n.kind, color: n.color, audience: n.audience });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save', 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Type">
        {(['note', 'alert', 'alarm'] as NoteKind[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={n.kind === k}
            onClick={() => setN((x) => ({ ...x, kind: k, color: k === 'alert' ? 'pink' : k === 'alarm' ? 'orange' : x.color }))}
            className={`rounded-full border-0 px-3 py-1.5 text-[12px] font-semibold ${n.kind === k ? 'bg-[var(--bw-primary)] text-white' : 'bg-[var(--bw-soft)] text-[var(--bw-muted)]'}`}
          >
            {k === 'alarm' ? <BellRing size={12} className="me-1 inline" /> : k === 'note' ? <Pin size={12} className="me-1 inline" /> : null}
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Title" className="sm:col-span-2">
          <Text value={n.title} onChange={(v) => set('title', v)} maxLength={120} placeholder={n.kind === 'alarm' ? 'e.g. Call ENBD RM about valuation' : 'e.g. Submit Form F for Mr. Khan'} />
        </Field>
        {!isHidden('body') && (
          <Field label="Details" className="sm:col-span-2">
            <Area value={n.body} onChange={(v) => set('body', v)} rows={2} />
          </Field>
        )}
        <Field label="Who sees it">
          <select value={n.audience} onChange={(e) => set('audience', e.target.value)} className={inputCls}>
            {audiences.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        {!isHidden('color') && (
          <Field label="Colour">
            <div className="flex h-10 items-center gap-1.5">
              {NOTE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  aria-pressed={n.color === c}
                  onClick={() => set('color', c)}
                  className="size-7 rounded-full border-0"
                  style={{ background: NOTE_BG[c], boxShadow: n.color === c ? '0 0 0 2px var(--bw-primary)' : 'inset 0 0 0 1px rgb(0 0 0 / .1)' }}
                />
              ))}
            </div>
          </Field>
        )}
        {n.kind === 'alarm' && (
          <>
            <Field label="Alarm date & time (Dubai)">
              <Text type="datetime-local" value={n.alarmAt} min={dubaiNowLocal().slice(0, 10) + 'T00:00'} onChange={(v) => set('alarmAt', v)} />
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-[12.5px] font-semibold text-[var(--bw-ink)]">
              <input type="checkbox" checked={n.repeatDaily} onChange={(e) => set('repeatDaily', e.target.checked)} /> Repeat every day
            </label>
          </>
        )}
      </div>
      <p className="m-0 text-[11.5px] text-[var(--bw-muted)]">
        {audiences.find((a) => a.id === n.audience)?.name}
        {n.kind === 'alert' ? ' — pops up once for each person until they dismiss it.' : n.kind === 'alarm' ? ' — rings with a sound and pop-up at the set time.' : ' — stays pinned on the home board.'}
      </p>
      <CustomFieldInputs fields={layout.fields} values={n.extra} onChange={(extra) => set('extra', extra)} />
      <div>
        <Btn type="submit" tone="primary" disabled={busy}>
          <Plus size={14} /> {busy ? 'Saving…' : `Add ${KIND_LABEL[n.kind].toLowerCase()}`}
        </Btn>
      </div>
    </form>
  );
}
