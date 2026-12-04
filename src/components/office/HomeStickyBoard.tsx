'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Edit3,
  MessageSquarePlus,
  Paperclip,
  PhoneCall,
  Plus,
  Save,
  Search,
  Trash2,
  Trophy,
  UserCheck,
  X,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { AttachmentChips, AttachmentPicker } from '@/components/os/AttachmentPicker';
import { StatusPill } from '@/components/os/UiKit';
import { TaskFollowUpDrawer, type FollowUpTaskItem } from '@/components/os/TaskFollowUpDrawer';
import { invalidateApiCache, useInstantApi } from '@/lib/client-cache';
import { useOffice } from '@/lib/office/client';
import {
  NOTE_COLORS,
  dubaiToday,
  newId,
  type BoardPayload,
  type BoardTask,
  type NoteKind,
  type OfficeNote,
  type StickyFontStyle,
} from '@/lib/office/types';
import { canAssignTaskToOthers } from '@/lib/tasks/unified';
import { uploadFilesToScope } from '@/lib/workspace/attachments-types';
import { ExtraChips, ExtraFormFields, useCustomRecords } from './CustomColumns';
import { FormCustomiser } from './FormCustomiser';
import { NOTE_BG, NoteComposer } from './NoteComposer';
import { PAGE_EDIT_STATE_EVENT } from './PageSections';
import { Btn, Empty, Field, Modal, Text, inputCls } from './ui';

const STICKY_FONT_CSS: Record<StickyFontStyle, string> = {
  normal: 'inherit',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  handwritten: '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive',
};

const STICKY_FONT_OPTIONS: Array<{ value: StickyFontStyle; label: string }> = [
  { value: 'normal', label: 'Sans' },
  { value: 'serif', label: 'Serif' },
  { value: 'mono', label: 'Mono' },
  { value: 'handwritten', label: 'Script' },
];

type TaskFilter = 'open' | 'ongoing' | 'overdue' | 'to-me' | 'by-me' | 'done' | 'all';

const TASK_BUILTINS = [
  { key: 'description', label: 'Task Details / Notes' },
  { key: 'followUp', label: 'Follow-Up Condition & Next Date' },
  { key: 'clientMeta', label: 'Client / Phone / Bank Ref' },
  { key: 'lastFollowUp', label: 'Latest Follow-Up Remark' },
  { key: 'attachments', label: 'Attachments' },
];

function invalidateTaskViews() {
  invalidateApiCache('/api/v1/office/board');
  invalidateApiCache('/api/v1/tasks');
  invalidateApiCache('/api/v1/dashboard/overview');
}

function toFollowUpTask(t: BoardTask): FollowUpTaskItem {
  return {
    id: t.id,
    title: t.title,
    description: t.description ?? null,
    priority: t.priority,
    status: t.status,
    due_date: t.dueDate,
    assigned_to: t.toId,
    followUpStage: t.followUpStage,
    nextFollowUpDate: t.nextFollowUpDate ?? null,
    nextFollowUpTime: t.nextFollowUpTime ?? null,
    lastFollowUpAt: t.lastFollowUpAt ?? null,
    contactName: t.contactName,
    contactPhone: t.contactPhone,
    bankName: t.bankName,
    attachments: t.attachments ?? [],
    followUps: t.followUps ?? [],
    followUpCount: t.followUpCount ?? 0,
    attachmentCount: t.attachmentCount ?? 0,
  };
}

/**
 * Home Assigned Tasks & Notes Board:
 * - Clean, structured, simple yet detailed Assigned Tasks workspace (Daily tasks/completed/closings stickies removed).
 * - Every task status and follow-up condition is highlighted (glossing GREEN for Ongoing/In Progress, RED alert for Overdue/Escalated, GOLD for Follow-Up Scheduled).
 * - Companion Notes, Alerts & Alarms card with inline inside-sticky editing for Owners & Office Admin.
 */
export function HomeStickyBoard() {
  const { user, canCustomise, toast } = useOs();
  const { data: board, reload: refresh } = useInstantApi<BoardPayload>('/api/v1/office/board');
  const notes = useOffice<OfficeNote>('notes', 60_000);
  const taskCustom = useCustomRecords('page:home_tasks');

  const [filter, setFilter] = useState<TaskFilter>('open');
  const [searchQ, setSearchQ] = useState('');
  const [composer, setComposer] = useState(false);
  const [assign, setAssign] = useState(false);
  const [activeTask, setActiveTask] = useState<BoardTask | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [pageEditing, setPageEditing] = useState(false);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      setPageEditing(document.documentElement.dataset.bwPageEditing === '1');
    }
    const onEditState = (e: Event) => {
      const detail = (e as CustomEvent<{ editing?: boolean }>).detail;
      setPageEditing(Boolean(detail?.editing));
    };
    window.addEventListener(PAGE_EDIT_STATE_EVENT, onEditState);
    return () => window.removeEventListener(PAGE_EDIT_STATE_EVENT, onEditState);
  }, []);

  const staff = useMemo(
    () => (board?.departments ?? []).flatMap((d) => d.staff.map((s) => ({ id: s.id, name: s.name }))),
    [board],
  );

  const today = dubaiToday();
  const allTasks = board?.tasks ?? [];

  const taskStats = useMemo(() => {
    const open = allTasks.filter((t) => t.status !== 'Done');
    const overdue = open.filter((t) => t.dueDate < today || t.followUpStage === 'Escalated');
    const ongoing = open.filter(
      (t) =>
        t.dueDate >= today &&
        t.followUpStage !== 'Escalated' &&
        (t.status === 'In Progress' || t.followUpStage === 'In Progress' || t.followUpStage === 'Waiting Bank'),
    );
    const followUpDue = open.filter((t) => Boolean(t.nextFollowUpDate));
    const done = allTasks.filter((t) => t.status === 'Done');
    return {
      openCount: open.length,
      overdueCount: overdue.length,
      ongoingCount: ongoing.length,
      followUpDueCount: followUpDue.length,
      doneCount: done.length,
    };
  }, [allTasks, today]);

  const tasks = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return allTasks.filter((t) => {
      const isDone = t.status === 'Done';
      const isOverdue = !isDone && (t.dueDate < today || t.followUpStage === 'Escalated');
      const isOngoing =
        !isDone &&
        !isOverdue &&
        (t.status === 'In Progress' || t.followUpStage === 'In Progress' || t.followUpStage === 'Waiting Bank');

      if (filter === 'open' && isDone) return false;
      if (filter === 'ongoing' && !isOngoing) return false;
      if (filter === 'overdue' && !isOverdue) return false;
      if (filter === 'to-me' && t.toId !== user?.id) return false;
      if (filter === 'by-me' && t.fromId !== user?.id) return false;
      if (filter === 'done' && !isDone) return false;

      if (q) {
        const hay = [
          t.title,
          t.description,
          t.fromName,
          t.toName,
          t.contactName,
          t.contactPhone,
          t.bankName,
          t.followUpStage,
          t.priority,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allTasks, filter, searchQ, today, user?.id]);

  const liveNotes = notes.rows
    .filter((n) => !n.done)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt));

  const toggleTaskDone = async (t: BoardTask) => {
    if (togglingId === t.id) return;
    setTogglingId(t.id);
    const nextStatus = t.status === 'Done' ? 'Todo' : 'Done';
    try {
      const res = await fetch(`/api/v1/tasks/${encodeURIComponent(t.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(d.error || 'Could not update task');
      invalidateTaskViews();
      await refresh();
      toast(nextStatus === 'Done' ? 'Task marked completed' : 'Task reopened');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update task', 'err');
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <section id="assigned-tasks" aria-label="Assigned Tasks and Alerts" className="grid gap-4 xl:grid-cols-12 items-start">
      {/* Neat, Structured, Simple & Detailed Assigned Tasks Box */}
      <div className="xl:col-span-8 rounded-[22px] border border-[var(--bw-line)] bg-[var(--bw-card)] shadow-[var(--bw-shadow-raised)] overflow-hidden">
        {/* Crisp Structured Header */}
        <div className="px-5 py-4 border-b border-[var(--bw-line)] bg-[var(--bw-soft)]/70 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                Assigned Tasks Desk · {board?.date ?? today}
              </span>
              {taskStats.ongoingCount > 0 && (
                <StatusPill label={`${taskStats.ongoingCount} Ongoing`} tone="ongoing" />
              )}
              {taskStats.overdueCount > 0 && (
                <StatusPill label={`${taskStats.overdueCount} Overdue / Alert`} tone="alert" />
              )}
              {taskStats.followUpDueCount > 0 && (
                <StatusPill label={`${taskStats.followUpDueCount} Follow-Up`} tone="followup" />
              )}
            </div>
            <h2 className="m-0 mt-1 font-display text-[18px] font-bold tracking-[-0.02em] text-[var(--bw-ink)]">
              Assigned Tasks (From → To)
            </h2>
            <p className="m-0 mt-0.5 text-[11.5px] text-[var(--bw-muted)]">
              Clear task details, assignee flow, highlighted status &amp; follow-up conditions synced across Home, Dashboard &amp; Mobile.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FormCustomiser form="page:home_tasks" builtIns={TASK_BUILTINS} />
            <Btn small tone="primary" onClick={() => setAssign(true)}>
              <Plus size={14} /> Assign Task
            </Btn>
          </div>
        </div>

        {/* Summary Strip + Filter Bar */}
        <div className="px-5 py-3 border-b border-[var(--bw-line)] bg-[var(--bw-card)] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter assigned tasks">
            {(
              [
                ['open', `Open (${taskStats.openCount})`],
                ['ongoing', `Ongoing (${taskStats.ongoingCount})`],
                ['overdue', `Overdue (${taskStats.overdueCount})`],
                ['to-me', 'To Me'],
                ['by-me', 'By Me'],
                ['done', `Done (${taskStats.doneCount})`],
                ['all', `All (${allTasks.length})`],
              ] as Array<[TaskFilter, string]>
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                aria-pressed={filter === k}
                onClick={() => setFilter(k)}
                className={`rounded-full border px-3 py-1 text-[11.5px] font-bold cursor-pointer transition ${
                  filter === k
                    ? k === 'overdue'
                      ? 'bw-pill-alert-red'
                      : k === 'ongoing'
                        ? 'bw-pill-ongoing'
                        : 'bg-[var(--bw-panel)] text-[#ecd9a2] border-[var(--bw-gold)]/50'
                    : 'border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-56">
            <Search size={13} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search task, staff, client…"
              className="h-8 w-full rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] ps-8 pe-3 text-xs outline-none focus:border-[var(--bw-primary)]"
            />
          </div>
        </div>

        {/* Structured Task List */}
        <div className="p-4 sm:p-5">
          <ul className="m-0 grid max-h-[540px] list-none gap-3 overflow-y-auto p-0 pe-1">
            {tasks.map((t) => (
              <TaskRow
                key={t.id}
                t={t}
                today={today}
                busy={togglingId === t.id}
                taskCustom={taskCustom}
                onToggle={() => void toggleTaskDone(t)}
                onOpenFollowUp={() => setActiveTask(t)}
              />
            ))}
            {board && tasks.length === 0 && (
              <li>
                <Empty>No assigned tasks match this filter. Click &ldquo;Assign Task&rdquo; to create one.</Empty>
              </li>
            )}
          </ul>
        </div>
      </div>

      {/* Companion Notes, Alerts & Alarms Card */}
      <div className="xl:col-span-4 rounded-[22px] border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 sm:p-5 shadow-[var(--bw-shadow-raised)] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--bw-line)]">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
              Office Reminders
            </div>
            <h3 className="m-0 font-display text-[15px] font-bold text-[var(--bw-ink)]">Notes, Alerts &amp; Alarms</h3>
          </div>
          <div className="flex items-center gap-1.5">
            <Btn small tone="primary" onClick={() => setComposer(true)}>
              <BellRing size={13} /> New
            </Btn>
            <Link
              href="/os/office"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--bw-primary)] no-underline hover:border-[var(--bw-primary)]"
            >
              All <ArrowRight size={11} />
            </Link>
          </div>
        </div>
        <div className="grid max-h-[540px] gap-2.5 overflow-y-auto pe-1 sm:grid-cols-2 xl:grid-cols-1">
          {liveNotes.slice(0, 10).map((n) => {
            const canManageNote = n.createdBy === user?.id || canCustomise;
            return (
              <StickyNote
                key={n.id}
                n={n}
                canEdit={canManageNote}
                canDelete={canManageNote}
                highlightEdit={pageEditing && canCustomise}
                onEdit={async (updated) => {
                  await notes.save(updated);
                  toast('Note updated');
                }}
                onDone={() => notes.act(n.id, 'done').catch((e: Error) => toast(e.message, 'err'))}
                onDelete={() => notes.remove(n.id).catch((e: Error) => toast(e.message, 'err'))}
              />
            );
          })}
          {!notes.loading && liveNotes.length === 0 && (
            <Empty>No active reminders. Click &ldquo;New&rdquo; to post a note, alert or alarm.</Empty>
          )}
        </div>
      </div>

      {composer && (
        <Modal title="New note, alert or alarm" onClose={() => setComposer(false)}>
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
          taskCustom={taskCustom}
          onClose={() => setAssign(false)}
          onDone={() => {
            setAssign(false);
            invalidateTaskViews();
            void refresh();
          }}
        />
      )}
      <TaskFollowUpDrawer
        task={activeTask ? toFollowUpTask(activeTask) : null}
        assigneeName={activeTask?.toName}
        onClose={() => setActiveTask(null)}
        onUpdated={async () => {
          invalidateTaskViews();
          await refresh();
        }}
      />
    </section>
  );
}

function TaskRow({
  t,
  today,
  busy,
  taskCustom,
  onToggle,
  onOpenFollowUp,
}: {
  t: BoardTask;
  today: string;
  busy: boolean;
  taskCustom: ReturnType<typeof useCustomRecords>;
  onToggle: () => void;
  onOpenFollowUp: () => void;
}) {
  const done = t.status === 'Done';
  const late = !done && (t.dueDate < today || t.followUpStage === 'Escalated');
  const ongoing =
    !done &&
    !late &&
    (t.status === 'In Progress' ||
      t.followUpStage === 'In Progress' ||
      t.followUpStage === 'Waiting Bank');
  const waitingFollowUp = !done && !late && !ongoing && Boolean(t.nextFollowUpDate || t.followUpStage === 'Waiting Client');

  const attCount = t.attachmentCount ?? t.attachments?.length ?? 0;
  const fuCount = t.followUpCount ?? t.followUps?.length ?? 0;
  const lastFu = Array.isArray(t.followUps) && t.followUps.length > 0 ? t.followUps[0] : null;

  const rowSurfaceClass = done
    ? 'border-[var(--bw-line)] bg-[var(--bw-soft)]/50 opacity-75'
    : late
      ? 'bw-row-alert-red border'
      : ongoing
        ? 'bw-row-ongoing border'
        : waitingFollowUp
          ? 'bw-row-followup border'
          : 'border-[var(--bw-line)] bg-[var(--bw-soft)]/45 hover:bg-[var(--bw-hover)]/70';

  return (
    <li className={`rounded-[16px] border p-3.5 transition space-y-2.5 ${rowSurfaceClass}`}>
      {/* Row 1: Complete Toggle + Task Title + Highlighted Status Badges + Follow-Up CTA */}
      <div className="flex flex-wrap items-start gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={onToggle}
          aria-label={done ? `Reopen ${t.title}` : `Mark ${t.title} done`}
          className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border-0 cursor-pointer transition ${
            done
              ? 'bg-[var(--bw-primary)] text-white'
              : late
                ? 'bg-white text-[#dc2626] ring-2 ring-[#dc2626]/50 hover:bg-[#dc2626] hover:text-white'
                : 'bg-[var(--bw-card)] text-[var(--bw-muted)] shadow-[inset_0_0_0_1.5px_var(--bw-line-strong)] hover:text-[var(--bw-primary)] hover:shadow-[inset_0_0_0_1.5px_var(--bw-primary)]'
          }`}
        >
          {done ? <Check size={14} /> : <span className="size-2 rounded-full bg-current" />}
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-[13.5px] font-bold text-[var(--bw-ink)] leading-snug ${done ? 'line-through text-[var(--bw-muted)]' : ''}`}>
              {t.title}
            </span>
            {late && <StatusPill label={t.followUpStage === 'Escalated' ? 'ESCALATED ALERT' : 'OVERDUE ALERT'} tone="alert" />}
            {ongoing && <StatusPill label={t.followUpStage && t.followUpStage !== 'New' ? t.followUpStage : 'IN PROCESS · ONGOING'} tone="ongoing" />}
            {waitingFollowUp && <StatusPill label={t.followUpStage || 'FOLLOW-UP DUE'} tone="followup" />}
            {done && <StatusPill label="COMPLETED" tone="emerald" />}
          </div>

          {taskCustom.show('description') && t.description && (
            <p className="m-0 text-[12px] text-[var(--bw-body)] leading-relaxed">{t.description}</p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <StatusPill
            label={t.priority}
            tone={t.priority === 'Critical' ? 'alert' : t.priority === 'High' ? 'gold' : 'slate'}
          />
          <button
            type="button"
            onClick={onOpenFollowUp}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-panel)] hover:bg-[var(--bw-primary)] text-[#ecd9a2] hover:text-white px-3 py-1.5 text-[11px] font-bold cursor-pointer transition"
          >
            <MessageSquarePlus size={12} />
            <span>Follow Up</span>
            {fuCount > 0 && <span className="font-mono-num">({fuCount})</span>}
            {attCount > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[#8adbc4]">
                <Paperclip size={10} />
                {attCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Row 2: Clean Structured Metadata Grid (From -> To | Due Date | Follow-Up Condition | Client/Bank) */}
      <div className="ps-10 flex flex-wrap items-center gap-2 text-[11.5px]">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-card)] px-2.5 py-1 text-[var(--bw-body)]">
          <UserCheck size={12} className="text-[var(--bw-primary)]" />
          <span className="text-[var(--bw-muted)]">From</span>
          <b className="text-[var(--bw-ink)]">{t.fromName}</b>
          <span className="text-[var(--bw-primary)] font-bold">→</span>
          <span className="text-[var(--bw-muted)]">To</span>
          <b className="text-[var(--bw-ink)]">{t.toName}</b>
        </span>

        <span
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono-num font-bold ${
            late
              ? 'border-[#f87171] bg-[#fef2f2] text-[#991b1b]'
              : 'border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-body)]'
          }`}
        >
          {late && <AlertTriangle size={11} />}
          Due: {t.dueDate}
        </span>

        {taskCustom.show('followUp') && t.nextFollowUpDate && !done && (
          <span className="inline-flex items-center gap-1 rounded-lg border border-[#fbbf24] bg-[#fffbeb] px-2.5 py-1 font-mono-num font-bold text-[#92400e]">
            <CalendarClock size={11} /> Next Follow-Up: {t.nextFollowUpDate}
            {t.nextFollowUpTime ? ` · ${t.nextFollowUpTime}` : ''}
          </span>
        )}

        {taskCustom.show('clientMeta') && (t.contactName || t.contactPhone || t.bankName) && (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-card)] px-2.5 py-1 text-[var(--bw-body)]">
            {t.contactName && <b className="text-[var(--bw-ink)]">{t.contactName}</b>}
            {t.contactPhone && (
              <span className="inline-flex items-center gap-1 font-mono-num text-[var(--bw-primary)]">
                <PhoneCall size={10} /> {t.contactPhone}
              </span>
            )}
            {t.bankName && (
              <span className="inline-flex items-center gap-1 text-[var(--bw-gold-deep)] font-semibold">
                <Building2 size={10} /> {t.bankName}
              </span>
            )}
          </span>
        )}
      </div>

      {/* Row 3: Latest Follow-Up Remark + Attachments + Custom Fields */}
      {taskCustom.show('lastFollowUp') && lastFu && (
        <div className="ms-10 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)]/90 px-3 py-2 text-[11.5px] text-[var(--bw-body)] flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="font-bold text-[var(--bw-primary-ink)]">Last Follow-Up ({lastFu.channel}):</span>{' '}
            <span className="font-semibold text-[var(--bw-ink)]">{lastFu.outcome}</span>
            {lastFu.note ? ` — ${lastFu.note}` : ''}
          </div>
          {lastFu.nextFollowUpDate && (
            <span className="text-[10.5px] font-mono-num text-[var(--bw-muted)]">Next: {lastFu.nextFollowUpDate}</span>
          )}
        </div>
      )}

      {taskCustom.show('attachments') && Array.isArray(t.attachments) && t.attachments.length > 0 && (
        <div className="ps-10">
          <AttachmentChips attachments={t.attachments} compact />
        </div>
      )}

      <div className="ps-10">
        <ExtraChips c={taskCustom} id={String(t.id)} />
      </div>
    </li>
  );
}

export function StickyNote({
  n,
  onDone,
  onDelete,
  onMoveToBoard,
  onEdit,
  canDelete,
  canEdit,
  highlightEdit,
}: {
  n: OfficeNote;
  onDone: () => void;
  onDelete: () => void;
  onMoveToBoard?: () => void;
  onEdit?: (updated: OfficeNote) => Promise<void>;
  canDelete: boolean;
  canEdit?: boolean;
  highlightEdit?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<OfficeNote>(n);
  const [checkDraft, setCheckDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const allowEdit = Boolean(onEdit && (canEdit ?? canDelete));
  const active = editing ? draft : n;
  const bg = active.customBgHex || NOTE_BG[active.color] || NOTE_BG.yellow;
  const ink = active.customTextHex || '#2b2414';
  const font = STICKY_FONT_CSS[active.fontStyle ?? 'normal'];

  const openEditor = () => {
    setDraft({
      ...n,
      checklist: [...(n.checklist ?? [])],
      tags: [...(n.tags ?? [])],
    });
    setCheckDraft('');
    setTagDraft('');
    setEditing(true);
  };

  const handleSave = async () => {
    if (!onEdit) return;
    setSaving(true);
    try {
      await onEdit({
        ...draft,
        title: draft.title.trim() || n.title || 'Sticky Note',
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <article
      data-bw-sticky-card
      className={`relative rounded-[16px] p-3 shadow-[0_1px_2px_rgb(0_0_0/.06),0_8px_18px_-12px_rgb(0_0_0/.3)] transition ${
        highlightEdit ? 'ring-2 ring-dashed ring-[#d7b158]' : ''
      }`}
      style={{
        background: bg,
        color: ink,
        fontFamily: font,
        fontSize: active.fontSizePx ? `${active.fontSizePx}px` : undefined,
      }}
    >
      <div className="flex items-start gap-2">
        {active.kind !== 'note' && (
          <span className="mt-0.5 rounded-full bg-black/10 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em]">
            {active.kind === 'alarm' ? `⏰ ${(active.alarmAt || '').replace('T', ' ')}${active.repeatDaily ? ' daily' : ''}` : 'Alert'}
          </span>
        )}
        <span className="ms-auto flex gap-1" data-bw-sticky-action>
          {allowEdit && (
            <button
              type="button"
              data-bw-sticky-action
              onClick={() => (editing ? setEditing(false) : openEditor())}
              title="Edit inside this sticky note"
              aria-label={`Edit ${n.title}`}
              className={`inline-flex items-center gap-1 rounded-full border-0 px-2 h-6 text-[10px] font-bold cursor-pointer ${
                editing || highlightEdit
                  ? 'bg-[#070e1a] text-white'
                  : 'bg-white/65 hover:bg-white/95 text-[#2b2414]'
              }`}
            >
              <Edit3 size={10} /> {editing ? 'Close' : 'Edit'}
            </button>
          )}
          {onMoveToBoard && !editing && (
            <button
              type="button"
              data-bw-sticky-action
              onClick={onMoveToBoard}
              title="Pin note"
              aria-label="Pin note"
              className="grid size-6 place-items-center rounded-full border-0 bg-white/60 hover:bg-white/90 text-[#0e6954] cursor-pointer"
            >
              <CheckCircle2 size={12} />
            </button>
          )}
          <button
            type="button"
            data-bw-sticky-action
            onClick={onDone}
            title="Mark done"
            aria-label="Mark done"
            className="grid size-6 place-items-center rounded-full border-0 bg-white/60 text-[#2b2414] cursor-pointer"
          >
            <CheckCircle2 size={13} />
          </button>
          {canDelete && (
            <button
              type="button"
              data-bw-sticky-action
              onClick={onDelete}
              title="Delete"
              aria-label="Delete"
              className="grid size-6 place-items-center rounded-full border-0 bg-white/60 text-[#2b2414] cursor-pointer"
            >
              <Trash2 size={12} />
            </button>
          )}
        </span>
      </div>

      {editing ? (
        <div
          data-bw-sticky-inline-editor
          onMouseDown={(e) => e.stopPropagation()}
          className="mt-2 space-y-2 rounded-xl border border-black/15 bg-white/90 p-2.5 text-[#0c1421]"
        >
          <div className="flex flex-wrap gap-1">
            {(['note', 'alert', 'alarm'] as NoteKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setDraft({ ...draft, kind: k })}
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                  draft.kind === k
                    ? 'border-[#0e6954] bg-[#0e6954] text-white'
                    : 'border-black/15 bg-white text-[#5b6577]'
                }`}
              >
                {k === 'note' ? 'Sticky' : k === 'alert' ? 'Alert' : 'Alarm'}
              </button>
            ))}
          </div>

          <input
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            placeholder="Sticky note title…"
            className="w-full rounded-lg border border-black/15 bg-white px-2 py-1 text-xs font-bold text-[#0c1421] outline-none"
          />
          <textarea
            rows={2}
            value={draft.body}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            placeholder="Write details inside this sticky…"
            className="w-full rounded-lg border border-black/15 bg-white px-2 py-1 text-xs text-[#0c1421] outline-none"
          />

          {draft.kind === 'alarm' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="datetime-local"
                value={draft.alarmAt}
                onChange={(e) => setDraft({ ...draft, alarmAt: e.target.value })}
                className="flex-1 rounded-lg border border-black/15 bg-white px-2 py-1 text-[11px] outline-none"
              />
              <label className="inline-flex items-center gap-1 text-[10.5px] font-semibold">
                <input
                  type="checkbox"
                  checked={draft.repeatDaily}
                  onChange={(e) => setDraft({ ...draft, repeatDaily: e.target.checked })}
                />
                Daily
              </label>
            </div>
          )}

          {/* Colors & Hex */}
          <div className="flex flex-wrap items-center gap-1.5">
            {NOTE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setDraft({ ...draft, color: c, customBgHex: undefined })}
                aria-label={`Color ${c}`}
                className="size-4 rounded-full border-0 cursor-pointer"
                style={{
                  background: NOTE_BG[c],
                  boxShadow:
                    !draft.customBgHex && draft.color === c
                      ? '0 0 0 2px #0e6954'
                      : 'inset 0 0 0 1px rgba(0,0,0,0.18)',
                }}
              />
            ))}
            <label className="inline-flex items-center gap-0.5 text-[9.5px] font-semibold text-[#5b6577]">
              Bg
              <input
                type="color"
                value={draft.customBgHex || bg}
                onChange={(e) => setDraft({ ...draft, customBgHex: e.target.value })}
                className="h-4 w-5 cursor-pointer rounded border border-black/15 p-0"
              />
            </label>
            <label className="inline-flex items-center gap-0.5 text-[9.5px] font-semibold text-[#5b6577]">
              Ink
              <input
                type="color"
                value={draft.customTextHex || '#2b2414'}
                onChange={(e) => setDraft({ ...draft, customTextHex: e.target.value })}
                className="h-4 w-5 cursor-pointer rounded border border-black/15 p-0"
              />
            </label>
          </div>

          {/* Font style & size */}
          <div className="flex flex-wrap items-center gap-1">
            {STICKY_FONT_OPTIONS.map((fo) => (
              <button
                key={fo.value}
                type="button"
                onClick={() => setDraft({ ...draft, fontStyle: fo.value })}
                className={`rounded border px-1.5 py-0.5 text-[9.5px] font-bold cursor-pointer ${
                  (draft.fontStyle ?? 'normal') === fo.value
                    ? 'border-[#0e6954] bg-[#0e6954] text-white'
                    : 'border-black/15 bg-white text-[#2b2414]'
                }`}
              >
                {fo.label}
              </button>
            ))}
            <input
              type="number"
              min={10}
              max={22}
              value={draft.fontSizePx ?? 12}
              onChange={(e) => setDraft({ ...draft, fontSizePx: Number(e.target.value) || 12 })}
              title="Font size (px)"
              className="ms-auto w-12 rounded border border-black/15 bg-white px-1 py-0.5 text-[10px] font-mono"
            />
          </div>

          {/* Tags */}
          <div className="flex flex-wrap items-center gap-1">
            {(draft.tags ?? []).map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-0.5 rounded-full bg-[#0e6954]/10 px-1.5 py-0.5 text-[9.5px] font-bold text-[#0e6954]"
              >
                #{t}
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, tags: (draft.tags ?? []).filter((x) => x !== t) })}
                  className="border-0 bg-transparent p-0 text-current cursor-pointer"
                >
                  <X size={9} />
                </button>
              </span>
            ))}
            <input
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && tagDraft.trim()) {
                  e.preventDefault();
                  setDraft({
                    ...draft,
                    tags: Array.from(new Set([...(draft.tags ?? []), tagDraft.trim().slice(0, 32)])).slice(0, 10),
                  });
                  setTagDraft('');
                }
              }}
              placeholder="+ Tag"
              className="w-20 rounded-full border border-black/15 bg-white px-2 py-0.5 text-[10px] outline-none"
            />
          </div>

          {/* Checklist inside note */}
          <div className="space-y-1">
            {(draft.checklist ?? []).map((item) => (
              <div key={item.id} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={() =>
                    setDraft({
                      ...draft,
                      checklist: (draft.checklist ?? []).map((x) =>
                        x.id === item.id ? { ...x, done: !x.done } : x,
                      ),
                    })
                  }
                />
                <input
                  value={item.text}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      checklist: (draft.checklist ?? []).map((x) =>
                        x.id === item.id ? { ...x, text: e.target.value } : x,
                      ),
                    })
                  }
                  className={`flex-1 rounded border border-black/10 bg-white px-1.5 py-0.5 text-[10.5px] outline-none ${
                    item.done ? 'line-through opacity-60' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      checklist: (draft.checklist ?? []).filter((x) => x.id !== item.id),
                    })
                  }
                  className="border-0 bg-transparent text-[#5b6577] hover:text-red-700 cursor-pointer"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
            <div className="flex items-center gap-1">
              <input
                value={checkDraft}
                onChange={(e) => setCheckDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && checkDraft.trim()) {
                    e.preventDefault();
                    setDraft({
                      ...draft,
                      checklist: [...(draft.checklist ?? []), { id: newId('chk'), text: checkDraft.trim(), done: false }],
                    });
                    setCheckDraft('');
                  }
                }}
                placeholder="+ Checklist item…"
                className="flex-1 rounded border border-black/15 bg-white px-1.5 py-0.5 text-[10.5px] outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (!checkDraft.trim()) return;
                  setDraft({
                    ...draft,
                    checklist: [...(draft.checklist ?? []), { id: newId('chk'), text: checkDraft.trim(), done: false }],
                  });
                  setCheckDraft('');
                }}
                className="rounded border-0 bg-[#0e6954] px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer"
              >
                +
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-1 pt-1 border-t border-black/10">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-full border border-black/15 bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#5b6577] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1 rounded-full border-0 bg-[#0e6954] px-2.5 py-0.5 text-[10.5px] font-bold text-white cursor-pointer disabled:opacity-60"
            >
              <Save size={10} /> {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      ) : (
        <>
          <b className="mt-1 block text-[13.5px] leading-snug">{n.title}</b>
          {(n.tags ?? []).length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {(n.tags ?? []).map((t) => (
                <span key={t} className="rounded-full bg-black/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.04em]">
                  #{t}
                </span>
              ))}
            </div>
          )}
          {n.body && <p className="m-0 mt-1 whitespace-pre-wrap text-[12px] leading-snug opacity-85">{n.body}</p>}
          {(n.checklist ?? []).length > 0 && (
            <ul data-bw-sticky-inline-editor className="m-0 mt-1.5 list-none p-0 space-y-1 text-[11px]">
              {(n.checklist ?? []).map((item) => (
                <li key={item.id} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={item.done}
                    disabled={!allowEdit}
                    onChange={() => {
                      if (!onEdit || !allowEdit) return;
                      void onEdit({
                        ...n,
                        checklist: (n.checklist ?? []).map((x) =>
                          x.id === item.id ? { ...x, done: !x.done } : x,
                        ),
                      });
                    }}
                  />
                  <span className={item.done ? 'line-through opacity-60' : ''}>{item.text}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="m-0 mt-2 text-[10.5px] opacity-65">
            {n.createdByName} → {n.audienceName || n.audience}
          </p>
        </>
      )}
    </article>
  );
}

function AssignTask({
  staff,
  taskCustom,
  onClose,
  onDone,
}: {
  staff: Array<{ id: string; name: string }>;
  taskCustom: ReturnType<typeof useCustomRecords>;
  onClose: () => void;
  onDone: () => void;
}) {
  const { user, toast } = useOs();
  const supervisor = canAssignTaskToOthers(user?.role);
  const [f, setF] = useState({
    title: '',
    assignedTo: user?.id ?? '',
    dueDate: dubaiToday(),
    priority: 'Normal',
    status: 'In Progress',
    followUpStage: 'In Progress',
    nextFollowUpDate: '',
    contactName: '',
    contactPhone: '',
    bankName: '',
    description: '',
  });
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.title.trim()) return toast('Add a task title', 'err');
    setBusy(true);
    try {
      const res = await fetch('/api/v1/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(f),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string; task?: { id: string } };
      if (!res.ok) throw new Error(d.error || 'Could not create task');
      if (d.task?.id) {
        await taskCustom.commitDraft(d.task.id);
        if (files.length > 0) {
          await uploadFilesToScope(files, 'task', d.task.id);
        }
      }
      toast(files.length > 0 ? `Task assigned with ${files.length} file(s)` : 'Task assigned');
      onDone();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create task', 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Assign a Structured Task" onClose={onClose}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label="Task Title *" className="sm:col-span-2">
          <Text value={f.title} onChange={(v) => setF({ ...f, title: v })} maxLength={200} placeholder="e.g. Collect 6M bank statements & submit ENBD pre-approval…" />
        </Field>
        <Field label="Assign To">
          <select
            value={f.assignedTo}
            disabled={!supervisor}
            onChange={(e) => setF({ ...f, assignedTo: e.target.value })}
            className={inputCls}
          >
            {(supervisor ? staff : staff.filter((s) => s.id === user?.id)).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.id === user?.id ? ' (me)' : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Due Date">
          <Text type="date" value={f.dueDate} onChange={(v) => setF({ ...f, dueDate: v })} />
        </Field>
        <Field label="Priority">
          <select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })} className={inputCls}>
            {['Critical', 'High', 'Normal', 'Low'].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </Field>
        <Field label="Follow-Up Condition / Stage">
          <select value={f.followUpStage} onChange={(e) => setF({ ...f, followUpStage: e.target.value })} className={inputCls}>
            <option value="In Progress">In Progress (Ongoing)</option>
            <option value="Callback Scheduled">Callback Scheduled</option>
            <option value="Waiting Client">Waiting Client</option>
            <option value="Waiting Bank">Waiting Bank</option>
            <option value="Escalated">Escalated (Urgent Alert)</option>
            <option value="New">New</option>
          </select>
        </Field>
        <Field label="Client / Ref # (optional)">
          <Text value={f.contactName} onChange={(v) => setF({ ...f, contactName: v })} placeholder="e.g. Tariq Al Mansoori · BW-REF-2026-1001" />
        </Field>
        <Field label="Client Phone / Bank (optional)">
          <Text value={f.contactPhone} onChange={(v) => setF({ ...f, contactPhone: v })} placeholder="+971 50 … or ENBD / ADIB" />
        </Field>
        <Field label="Detailed Instructions / Remarks" className="sm:col-span-2">
          <textarea
            rows={3}
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
            placeholder="Write exact instructions, pending items, or follow-up conditions…"
            className={`${inputCls} h-auto py-2`}
          />
        </Field>
        <div className="sm:col-span-2">
          <ExtraFormFields c={taskCustom} />
        </div>
        <div className="sm:col-span-2">
          <AttachmentPicker files={files} onChange={setFiles} label="Attach files (any format)" compact />
        </div>
        <p className="m-0 text-[11.5px] text-[var(--bw-muted)] sm:col-span-2">
          From <b>{user?.name}</b> → To <b>{staff.find((s) => s.id === f.assignedTo)?.name ?? '—'}</b>
          {!supervisor ? ' (only managers can assign to others)' : ''}
        </p>
        <div className="sm:col-span-2 flex justify-end gap-2">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn type="submit" tone="primary" disabled={busy}>
            <Trophy size={14} /> {busy ? 'Assigning…' : 'Assign Task'}
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
