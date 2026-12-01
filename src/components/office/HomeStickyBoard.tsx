'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, BellRing, Check, CheckCircle2, Plus, Trash2, Trophy } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { useInstantApi } from '@/lib/client-cache';
import { fmtMoney, useFormLayout, useOffice } from '@/lib/office/client';
import { SUPERVISOR_ROLES, dubaiToday, type BoardPayload, type BoardTask, type OfficeNote } from '@/lib/office/types';
import { FormCustomiser } from './FormCustomiser';
import { NOTE_BG, NoteComposer } from './NoteComposer';
import { Btn, Empty, Field, Modal, Text, inputCls } from './ui';

const DEPT_BG = ['#fdf3c4', '#d9f0de', '#dbe7fb'];

const BOARD_COLUMNS = [
  { key: 'dailyTasks', label: 'Daily tasks' },
  { key: 'completedToday', label: 'Completed' },
  { key: 'openOverdue', label: 'Overdue' },
  { key: 'closingsToday', label: 'Closings today' },
  { key: 'closingsMonth', label: 'Closings (month)' },
  { key: 'closingsMonthAmount', label: 'Closed amount (month)' },
] as const;

type TaskFilter = 'all' | 'to-me' | 'by-me' | 'open';

/**
 * Home screen board: a sticky note per department (daily tasks, completed tasks and closings for every staff member),
 * tasks shown as "from → to", and the team's sticky notes, alerts and alarms.
 */
export function HomeStickyBoard() {
  const { user, toast } = useOs();
  const { data: board, reload: refresh } = useInstantApi<BoardPayload>('/api/v1/office/board');
  const notes = useOffice<OfficeNote>('notes', 60_000);
  const { layout: boardLayout, isHidden } = useFormLayout('board');
  const [filter, setFilter] = useState<TaskFilter>('open');
  const [composer, setComposer] = useState(false);
  const [assign, setAssign] = useState(false);

  const staff = useMemo(() => (board?.departments ?? []).flatMap((d) => d.staff.map((s) => ({ id: s.id, name: s.name }))), [board]);
  const cols = BOARD_COLUMNS.filter((c) => !isHidden(c.key) && (c.key !== 'closingsMonthAmount' || user?.role === 'OWNER' || user?.role === 'OFFICE_ADMIN'));

  const tasks = (board?.tasks ?? []).filter((t) =>
    filter === 'to-me' ? t.toId === user?.id : filter === 'by-me' ? t.fromId === user?.id : filter === 'open' ? t.status !== 'Done' : true,
  );
  const live = notes.rows.filter((n) => !n.done).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt));

  return (
    <section aria-label="Today's board" className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--bw-muted)]">Home board · {board?.date ?? dubaiToday()}</div>
          <h2 className="m-0 mt-0.5 text-[20px] font-semibold tracking-[-0.03em] text-[var(--bw-ink)]">Daily tasks, completed &amp; total closings</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <FormCustomiser form="board" builtIns={BOARD_COLUMNS.map((c) => ({ key: c.key, label: c.label }))} />
          <Btn small onClick={() => setAssign(true)}>
            <Plus size={14} /> Assign task
          </Btn>
          <Btn small tone="primary" onClick={() => setComposer(true)}>
            <BellRing size={14} /> Note / alert / alarm
          </Btn>
        </div>
      </div>

      {/* Department sticky notes */}
      <div className="grid gap-4 lg:grid-cols-3">
        {(board?.departments ?? []).map((d, i) => (
          <article
            key={d.key}
            className="relative rounded-[18px] p-4 text-[#2b2414] shadow-[0_1px_2px_rgb(0_0_0/.05),0_12px_24px_-14px_rgb(0_0_0/.25)]"
            style={{ background: DEPT_BG[i % DEPT_BG.length], transform: `rotate(${[-0.6, 0.4, -0.3][i % 3]}deg)` }}
          >
            <span aria-hidden className="absolute -top-2 left-1/2 h-4 w-16 -translate-x-1/2 rounded-sm bg-white/60 shadow-sm" />
            <h3 className="m-0 text-[15px] font-bold tracking-[-0.01em]">{d.label}</h3>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center">
              {[
                { l: 'Daily', v: d.totals.dailyTasks },
                { l: 'Done', v: d.totals.completedToday },
                { l: 'Closings', v: `${d.totals.closingsToday}/${d.totals.closingsMonth}` },
              ].map((x) => (
                <div key={x.l} className="rounded-xl bg-white/55 px-2 py-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.06em] opacity-70">{x.l}</div>
                  <div className="font-mono text-[18px] font-bold leading-tight">{x.v}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-[12px]">
                <thead>
                  <tr className="text-left opacity-70">
                    <th className="py-1 pe-2 font-semibold">Staff</th>
                    {cols.map((c) => (
                      <th key={c.key} className="px-1 py-1 text-right font-semibold whitespace-nowrap">
                        {c.label.replace(' (month)', ' mo.')}
                      </th>
                    ))}
                    {boardLayout.fields.map((f) => (
                      <th key={f.key} className="px-1 py-1 text-right font-semibold">{f.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.staff.map((s) => (
                    <tr key={s.id} className="border-t border-black/10">
                      <td className="py-1.5 pe-2">
                        <b className="block leading-tight">{s.name}</b>
                        <span className="block text-[10.5px] opacity-70">{s.designation}</span>
                      </td>
                      {cols.map((c) => (
                        <td key={c.key} className={`px-1 py-1.5 text-right font-mono ${c.key === 'openOverdue' && s.openOverdue ? 'font-bold text-[#a3261e]' : ''}`}>
                          {c.key === 'closingsMonthAmount' ? (s.closingsMonthAmount ? fmtMoney(s.closingsMonthAmount).replace('.00', '') : '—') : s[c.key]}
                        </td>
                      ))}
                      {boardLayout.fields.map((f) => (
                        <td key={f.key} className="px-1 py-1.5 text-right opacity-60">—</td>
                      ))}
                    </tr>
                  ))}
                  {d.staff.length === 0 && (
                    <tr>
                      <td colSpan={cols.length + 1} className="py-2 opacity-70">No staff in this department.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </article>
        ))}
        {!board && [0, 1, 2].map((i) => <div key={i} className="h-48 animate-pulse rounded-[18px]" style={{ background: DEPT_BG[i] }} />)}
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        {/* Tasks from -> to */}
        <div className="xl:col-span-3 rounded-[var(--bw-card-radius)] border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 shadow-[var(--bw-shadow-raised)]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="m-0 text-[15px] font-semibold text-[var(--bw-ink)]">Tasks · assigned from → to</h3>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filter tasks">
              {(
                [
                  ['open', 'Open'],
                  ['to-me', 'To me'],
                  ['by-me', 'By me'],
                  ['all', 'All'],
                ] as Array<[TaskFilter, string]>
              ).map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={filter === k}
                  onClick={() => setFilter(k)}
                  className={`rounded-full border-0 px-3 py-1 text-[12px] font-semibold ${filter === k ? 'bg-[var(--bw-primary)] text-white' : 'bg-[var(--bw-soft)] text-[var(--bw-muted)]'}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <ul className="m-0 grid max-h-[420px] list-none gap-2 overflow-y-auto p-0 pe-1">
            {tasks.map((t) => (
              <TaskRow key={t.id} t={t} />
            ))}
            {board && tasks.length === 0 && (
              <li>
                <Empty>No tasks here.</Empty>
              </li>
            )}
          </ul>
        </div>

        {/* Sticky notes, alerts, alarms */}
        <div className="xl:col-span-2 rounded-[var(--bw-card-radius)] border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 shadow-[var(--bw-shadow-raised)]">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="m-0 text-[15px] font-semibold text-[var(--bw-ink)]">Sticky notes, alerts &amp; alarms</h3>
            <Link href="/os/office" className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--bw-primary)] no-underline">
              All <ArrowRight size={13} />
            </Link>
          </div>
          <div className="grid max-h-[420px] gap-2.5 overflow-y-auto pe-1 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            {live.slice(0, 12).map((n) => (
              <StickyNote
                key={n.id}
                n={n}
                canDelete={n.createdBy === user?.id || user?.role === 'OWNER'}
                onDone={() => notes.act(n.id, 'done').catch((e: Error) => toast(e.message, 'err'))}
                onDelete={() => notes.remove(n.id).catch((e: Error) => toast(e.message, 'err'))}
              />
            ))}
            {!notes.loading && live.length === 0 && <Empty>No notes yet. Add one with “Note / alert / alarm”.</Empty>}
          </div>
        </div>
      </div>

      {composer && (
        <Modal title="New sticky note, alert or alarm" onClose={() => setComposer(false)}>
          <NoteComposer
            staff={staff}
            onSave={async (n) => {
              await notes.save(n);
              setComposer(false);
            }}
          />
        </Modal>
      )}
      {assign && (
        <AssignTask
          staff={staff}
          onClose={() => setAssign(false)}
          onDone={() => {
            setAssign(false);
            void refresh();
          }}
        />
      )}
    </section>
  );
}

function TaskRow({ t }: { t: BoardTask }) {
  const done = t.status === 'Done';
  const late = !done && t.dueDate < dubaiToday();
  return (
    <li className={`flex items-center gap-3 rounded-[14px] px-3 py-2 shadow-[inset_0_0_0_1px_var(--bw-line)] ${done ? 'opacity-70' : ''}`}>
      <span className={`grid size-7 shrink-0 place-items-center rounded-full ${done ? 'bg-[var(--bw-primary)] text-white' : 'bg-[var(--bw-soft)] text-[var(--bw-muted)]'}`}>
        {done ? <Check size={14} /> : <span className="size-2 rounded-full bg-current" />}
      </span>
      <span className="min-w-0 flex-1">
        <b className={`block truncate text-[13px] text-[var(--bw-ink)] ${done ? 'line-through' : ''}`}>{t.title}</b>
        <span className="block truncate text-[11.5px] text-[var(--bw-muted)]">
          <b className="font-semibold text-[var(--bw-body)]">{t.fromName}</b> → <b className="font-semibold text-[var(--bw-body)]">{t.toName}</b> · due {t.dueDate}
        </span>
      </span>
      <span
        className={`shrink-0 rounded-md px-2 py-0.5 text-[10.5px] font-semibold ${
          late ? 'bg-[var(--bw-danger-tint)] text-[var(--bw-danger)]' : t.priority === 'Critical' || t.priority === 'High' ? 'bg-[var(--bw-warning-tint)] text-[var(--bw-warning)]' : 'bg-[var(--bw-soft)] text-[var(--bw-muted)]'
        }`}
      >
        {late ? 'Overdue' : done ? 'Done' : t.priority}
      </span>
    </li>
  );
}

export function StickyNote({ n, onDone, onDelete, canDelete }: { n: OfficeNote; onDone: () => void; onDelete: () => void; canDelete: boolean }) {
  return (
    <article className="relative rounded-[14px] p-3 text-[#2b2414] shadow-[0_1px_2px_rgb(0_0_0/.06),0_8px_18px_-12px_rgb(0_0_0/.3)]" style={{ background: NOTE_BG[n.color] ?? NOTE_BG.yellow }}>
      <div className="flex items-start gap-2">
        {n.kind !== 'note' && (
          <span className="mt-0.5 rounded bg-black/10 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em]">{n.kind === 'alarm' ? `⏰ ${n.alarmAt.replace('T', ' ')}${n.repeatDaily ? ' daily' : ''}` : 'Alert'}</span>
        )}
        <span className="ms-auto flex gap-1">
          <button type="button" onClick={onDone} title="Mark done" aria-label="Mark done" className="grid size-6 place-items-center rounded-full border-0 bg-white/60 text-[#2b2414]">
            <CheckCircle2 size={13} />
          </button>
          {canDelete && (
            <button type="button" onClick={onDelete} title="Delete" aria-label="Delete" className="grid size-6 place-items-center rounded-full border-0 bg-white/60 text-[#2b2414]">
              <Trash2 size={12} />
            </button>
          )}
        </span>
      </div>
      <b className="mt-1 block text-[13.5px] leading-snug">{n.title}</b>
      {n.body && <p className="m-0 mt-1 whitespace-pre-wrap text-[12px] leading-snug opacity-85">{n.body}</p>}
      <p className="m-0 mt-2 text-[10.5px] opacity-65">
        {n.createdByName} → {n.audienceName || n.audience}
      </p>
    </article>
  );
}

function AssignTask({ staff, onClose, onDone }: { staff: Array<{ id: string; name: string }>; onClose: () => void; onDone: () => void }) {
  const { user, toast } = useOs();
  const supervisor = Boolean(user && SUPERVISOR_ROLES.has(user.role));
  const [f, setF] = useState({ title: '', assignedTo: user?.id ?? '', dueDate: dubaiToday(), priority: 'Normal', description: '' });
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.title.trim()) return toast('Add a task title', 'err');
    setBusy(true);
    try {
      const res = await fetch('/api/v1/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(d.error || 'Could not create task');
      toast('Task assigned');
      onDone();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create task', 'err');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Assign a task" onClose={onClose}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label="Task" className="sm:col-span-2">
          <Text value={f.title} onChange={(v) => setF({ ...f, title: v })} maxLength={200} />
        </Field>
        <Field label="Assign to">
          <select value={f.assignedTo} disabled={!supervisor} onChange={(e) => setF({ ...f, assignedTo: e.target.value })} className={inputCls}>
            {(supervisor ? staff : staff.filter((s) => s.id === user?.id)).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.id === user?.id ? ' (me)' : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Due date">
          <Text type="date" value={f.dueDate} onChange={(v) => setF({ ...f, dueDate: v })} />
        </Field>
        <Field label="Priority">
          <select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })} className={inputCls}>
            {['Critical', 'High', 'Normal', 'Low'].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </Field>
        <Field label="Details" className="sm:col-span-2">
          <textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className={`${inputCls} h-auto py-2`} />
        </Field>
        <p className="m-0 text-[11.5px] text-[var(--bw-muted)] sm:col-span-2">
          From <b>{user?.name}</b> → to <b>{staff.find((s) => s.id === f.assignedTo)?.name ?? '—'}</b>
          {!supervisor ? ' (only managers can assign to others)' : ''}
        </p>
        <div className="sm:col-span-2">
          <Btn type="submit" tone="primary" disabled={busy}>
            <Trophy size={14} /> {busy ? 'Assigning…' : 'Assign task'}
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
