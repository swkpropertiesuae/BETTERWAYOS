'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { useLiveRefresh } from '@/lib/live/client';
import { DAY_LOG_KINDS, type DayLogEntry, type DayLogKind } from '@/lib/day-log/types';

const EMPTY = { title: '', contactName: '', contactPhone: '', company: '', context: '', caseRef: '' };

/** Which boxes each kind needs; everything else stays out of the way. */
const FIELDS: Record<DayLogKind, Array<keyof typeof EMPTY>> = {
  BRIEFING: ['title', 'context'],
  PRESENTATION: ['title', 'company', 'context'],
  B2B_TIEUP: ['company', 'contactName', 'contactPhone', 'context'],
  DOCS_COLLECTED: ['contactName', 'caseRef', 'context'],
  LOGIN: ['contactName', 'caseRef', 'context'],
  VISIT: ['title', 'company', 'contactName', 'context'],
  CALL: ['contactName', 'contactPhone', 'context'],
  NEW_CONTACT: ['contactName', 'contactPhone', 'company', 'context'],
};

const LABELS: Record<keyof typeof EMPTY, string> = {
  title: 'Title',
  contactName: 'Name',
  contactPhone: 'Phone number',
  company: 'Company',
  context: 'What happened and what is next',
  caseRef: 'Case or lead reference',
};

export function DailyActivityPanel() {
  const { toast, user } = useOs();
  const [entries, setEntries] = useState<DayLogEntry[]>([]);
  const [team, setTeam] = useState(false);
  const [today, setToday] = useState('');
  const [kind, setKind] = useState<DayLogKind>('CALL');
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [who, setWho] = useState('');

  const load = useCallback(async () => {
    const r = await fetch('/api/v1/day-log', { cache: 'no-store' });
    if (!r.ok) return;
    const d = (await r.json()) as { entries: DayLogEntry[]; team: boolean; today: string };
    setEntries(d.entries ?? []);
    setTeam(Boolean(d.team));
    setToday(d.today);
  }, []);
  useLiveRefresh(load, ['daylog']);
  useEffect(() => {
    void load();
  }, [load]);

  const people = useMemo(() => Array.from(new Map(entries.map((e) => [e.userId, e.userName])).entries()), [entries]);
  const shown = useMemo(() => entries.filter((e) => !who || e.userId === who), [entries, who]);
  const todays = shown.filter((e) => e.date === today);
  const byDay = useMemo(() => {
    const m = new Map<string, DayLogEntry[]>();
    for (const e of shown) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return Array.from(m.entries()).slice(0, 14);
  }, [shown]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch('/api/v1/day-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, ...form }),
      });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return toast(d.error || 'Could not save', 'err');
      setForm(EMPTY);
      toast('Added to today');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    const r = await fetch(`/api/v1/day-log?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!r.ok) return toast('Could not remove', 'err');
    await load();
  };

  const labelOf = (k: DayLogKind) => DAY_LOG_KINDS.find((x) => x.key === k)?.label ?? k;

  return (
    <div className="space-y-8">
      <section className="bw-card p-6 space-y-6">
        <div>
          <h2 className="text-base font-extrabold">What did you do today?</h2>
          <p className="text-sm text-[var(--bw-muted)] mt-1">Pick one, fill the few boxes, save. Your manager sees it live on the deals board.</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {DAY_LOG_KINDS.map((k) => {
            const n = todays.filter((e) => e.kind === k.key && (!team || e.userId === user?.id || who)).length;
            return (
              <button
                key={k.key}
                type="button"
                onClick={() => setKind(k.key)}
                className={`rounded-2xl border px-4 py-3.5 text-start cursor-pointer transition ${
                  kind === k.key ? 'border-[var(--bw-primary-hover)] bg-[var(--bw-soft)]' : 'border-[var(--bw-line)] hover:border-[var(--bw-primary-hover)]'
                }`}
              >
                <div className="text-sm font-bold">{k.label}</div>
                <div className="text-xs text-[var(--bw-muted)] mt-0.5">{n} today</div>
              </button>
            );
          })}
        </div>
        <form onSubmit={save} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            {FIELDS[kind].map((f) =>
              f === 'context' ? (
                <label key={f} className="sm:col-span-2 block text-sm font-semibold space-y-1.5">
                  {LABELS[f]}
                  <textarea
                    value={form[f]}
                    onChange={(e) => setForm({ ...form, [f]: e.target.value })}
                    rows={3}
                    className="w-full rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-3.5 py-2.5 text-sm font-normal"
                  />
                </label>
              ) : (
                <label key={f} className="block text-sm font-semibold space-y-1.5">
                  {LABELS[f]}
                  <input
                    value={form[f]}
                    onChange={(e) => setForm({ ...form, [f]: e.target.value })}
                    type={f === 'contactPhone' ? 'tel' : 'text'}
                    className="w-full rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-3.5 h-11 text-sm font-normal"
                  />
                </label>
              ),
            )}
          </div>
          <button
            type="submit"
            disabled={busy}
            className="h-11 px-6 rounded-full bg-[var(--bw-primary-hover)] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Plus size={15} /> Add {labelOf(kind).toLowerCase()}
          </button>
        </form>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-extrabold">{team ? 'Team day log' : 'My day log'}</h2>
          {team && people.length > 1 && (
            <select value={who} onChange={(e) => setWho(e.target.value)} className="h-10 rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] px-4 text-sm">
              <option value="">Everyone</option>
              {people.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </div>
        {byDay.length === 0 && <div className="bw-card p-8 text-center text-sm text-[var(--bw-muted)]">Nothing logged yet. Add your first entry above.</div>}
        {byDay.map(([day, rows]) => (
          <div key={day} className="bw-card p-5 space-y-3">
            <div className="text-sm font-extrabold">{day === today ? 'Today' : day}</div>
            <ul className="divide-y divide-[var(--bw-line)]">
              {rows.map((e) => (
                <li key={e.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-bold">
                      <span className="text-[var(--bw-primary-hover)]">{labelOf(e.kind)}</span> · {e.title}
                    </div>
                    {(e.contactName || e.contactPhone || e.company) && (
                      <div className="text-xs text-[var(--bw-muted)]">{[e.contactName, e.contactPhone, e.company].filter(Boolean).join(' · ')}</div>
                    )}
                    {e.context && <div className="text-sm whitespace-pre-wrap break-words">{e.context}</div>}
                    <div className="text-xs text-[var(--bw-muted)]">
                      {team ? `${e.userName} · ` : ''}
                      {new Date(e.createdAt).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit' })}
                      {e.caseRef ? ` · ${e.caseRef}` : ''}
                    </div>
                  </div>
                  {(e.userId === user?.id && e.date === today) || user?.isOwner ? (
                    <button type="button" onClick={() => void remove(e.id)} aria-label="Remove entry" className="p-2 rounded-full hover:bg-[var(--bw-soft)] cursor-pointer text-[var(--bw-muted)]">
                      <Trash2 size={15} />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
