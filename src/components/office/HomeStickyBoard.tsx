'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  Edit3,
  EyeOff,
  GripVertical,
  MessageSquarePlus,
  Paperclip,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Trophy,
  X,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { AttachmentChips, AttachmentPicker } from '@/components/os/AttachmentPicker';
import { TaskFollowUpDrawer, type FollowUpTaskItem } from '@/components/os/TaskFollowUpDrawer';
import { invalidateApiCache, useInstantApi } from '@/lib/client-cache';
import { fmtMoney, useFormLayout, useOffice } from '@/lib/office/client';
import {
  NOTE_COLORS,
  dubaiToday,
  newId,
  type BoardPayload,
  type BoardTask,
  type DeptStickyOverride,
  type NoteKind,
  type OfficeNote,
  type PinnedStickyBoardItem,
  type StickyBoardState,
  type StickyFontStyle,
} from '@/lib/office/types';
import { canAssignTaskToOthers } from '@/lib/tasks/unified';
import { uploadFilesToScope } from '@/lib/workspace/attachments-types';
import { ExtraTd, ExtraTh, useCustomRecords } from './CustomColumns';
import { FormCustomiser } from './FormCustomiser';
import { NOTE_BG, NoteComposer } from './NoteComposer';
import { PAGE_EDIT_STATE_EVENT, STICKY_BOARD_UPDATED } from './PageSections';
import { Btn, Empty, Field, Modal, Text, inputCls } from './ui';

const DEPT_BG = ['#fdf3c4', '#d9f0de', '#dbe7fb'];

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

const BOARD_COLUMNS = [
  { key: 'dailyTasks', label: 'Daily tasks' },
  { key: 'completedToday', label: 'Completed' },
  { key: 'openOverdue', label: 'Overdue' },
  { key: 'closingsToday', label: 'Closings today' },
  { key: 'closingsMonth', label: 'Closings (month)' },
  { key: 'closingsMonthAmount', label: 'Closed amount (month)' },
] as const;

type TaskFilter = 'open' | 'to-me' | 'by-me' | 'all' | 'done';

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
 * Home screen board: a sticky note per department (daily tasks, completed tasks and closings for every staff member),
 * unified tasks shown as "from → to" with live toggle, follow-up drawer & all-format attachments,
 * and the team's sticky notes, alerts and alarms.
 * Owners and Office Admin can edit EVERY sticky note and everything INSIDE every sticky note directly.
 */
export function HomeStickyBoard() {
  const { user, canCustomise, toast } = useOs();
  const { data: board, reload: refresh } = useInstantApi<BoardPayload>('/api/v1/office/board');
  const notes = useOffice<OfficeNote>('notes', 60_000);
  const { isHidden } = useFormLayout('board');
  const boardExtras = useCustomRecords('board');
  const [filter, setFilter] = useState<TaskFilter>('open');
  const [composer, setComposer] = useState(false);
  const [assign, setAssign] = useState(false);
  const [activeTask, setActiveTask] = useState<BoardTask | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [pinnedBoard, setPinnedBoard] = useState<PinnedStickyBoardItem[]>([]);
  const [slotOrder, setSlotOrder] = useState<string[]>(['dept:sales', 'dept:operations', 'dept:support']);
  const [hiddenDepts, setHiddenDepts] = useState<string[]>([]);
  const [deptOverrides, setDeptOverrides] = useState<Record<string, DeptStickyOverride>>({});
  const [dragSlotId, setDragSlotId] = useState<string | null>(null);
  const [dragOfficeNote, setDragOfficeNote] = useState<OfficeNote | null>(null);
  const [dropHoverId, setDropHoverId] = useState<string | null>(null);
  const [pageEditing, setPageEditing] = useState(false);

  // Full inline editor state for Department Sticky Notes (Sales, Operations, Support)
  const [editingDeptKey, setEditingDeptKey] = useState<string | null>(null);
  const [deptDraft, setDeptDraft] = useState<DeptStickyOverride | null>(null);
  const [deptCheckDraft, setDeptCheckDraft] = useState('');
  const [deptTagDraft, setDeptTagDraft] = useState('');

  // Full inline editor state for Pinned Board Sticky Notes
  const [editingPinnedId, setEditingPinnedId] = useState<string | null>(null);
  const [pinnedDraft, setPinnedDraft] = useState<PinnedStickyBoardItem | null>(null);
  const [pinnedCheckDraft, setPinnedCheckDraft] = useState('');
  const [pinnedTagDraft, setPinnedTagDraft] = useState('');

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

  const applyBoardState = useCallback((d: { items?: PinnedStickyBoardItem[]; state?: StickyBoardState }) => {
    if (d.state) {
      setPinnedBoard(Array.isArray(d.state.items) ? d.state.items : []);
      setSlotOrder(Array.isArray(d.state.slotOrder) && d.state.slotOrder.length > 0 ? d.state.slotOrder : ['dept:sales', 'dept:operations', 'dept:support']);
      setHiddenDepts(Array.isArray(d.state.hiddenDepts) ? d.state.hiddenDepts : []);
      setDeptOverrides(d.state.deptOverrides && typeof d.state.deptOverrides === 'object' ? d.state.deptOverrides : {});
    } else if (Array.isArray(d.items)) {
      setPinnedBoard(d.items);
    }
  }, []);

  const loadPinnedBoard = useCallback(async () => {
    try {
      const r = await fetch('/api/v1/office/sticky-board', { cache: 'no-store' });
      if (!r.ok) return;
      const d = (await r.json()) as { items?: PinnedStickyBoardItem[]; state?: StickyBoardState };
      applyBoardState(d);
    } catch {
      /* ignore */
    }
  }, [applyBoardState]);

  useEffect(() => {
    void loadPinnedBoard();
    const onUpd = () => void loadPinnedBoard();
    window.addEventListener(STICKY_BOARD_UPDATED, onUpd);
    return () => window.removeEventListener(STICKY_BOARD_UPDATED, onUpd);
  }, [loadPinnedBoard]);

  const moveOfficeNoteToBoard = async (n: OfficeNote, opts?: { replaceDeptKey?: string; insertBeforeSlotId?: string }) => {
    const res = await fetch('/api/v1/office/sticky-board', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: opts?.replaceDeptKey ? 'replace_dept' : 'upsert',
        deptKey: opts?.replaceDeptKey,
        insertBeforeSlotId: opts?.insertBeforeSlotId,
        item: {
          id: `pin_office_${n.id}`,
          sourcePage: '/os',
          sourceOfficeNoteId: n.id,
          title: n.title,
          body: n.body,
          color: n.color,
          customBgHex: n.customBgHex,
          customTextHex: n.customTextHex,
          fontStyle: n.fontStyle,
          fontSizePx: n.fontSizePx,
          checklist: n.checklist,
          tags: n.tags,
        },
      }),
    }).catch(() => null);
    if (res?.ok) {
      const d = (await res.json()) as { items?: PinnedStickyBoardItem[]; state?: StickyBoardState };
      applyBoardState(d);
      toast(opts?.replaceDeptKey ? 'Replaced slot with your sticky note!' : 'Pasted sticky note onto the board!');
    } else {
      toast('Could not move sticky note', 'err');
    }
  };

  const saveDeptOverride = async (deptKey: string, override: DeptStickyOverride) => {
    const res = await fetch('/api/v1/office/sticky-board', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update_dept', deptKey, override }),
    }).catch(() => null);
    if (res?.ok) {
      const d = (await res.json()) as { items?: PinnedStickyBoardItem[]; state?: StickyBoardState };
      applyBoardState(d);
      toast('Department sticky note saved');
      return true;
    }
    const errBody = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : {};
    toast(errBody.error || `Could not save department sticky (${res?.status ?? 'network'})`, 'err');
    return false;
  };

  const resetDeptOverride = async (deptKey: string) => {
    const res = await fetch('/api/v1/office/sticky-board', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reset_dept', deptKey }),
    }).catch(() => null);
    if (res?.ok) {
      const d = (await res.json()) as { items?: PinnedStickyBoardItem[]; state?: StickyBoardState };
      applyBoardState(d);
      setEditingDeptKey(null);
      setDeptDraft(null);
      toast('Department sticky restored to default');
    }
  };

  const savePinnedSticky = async (item: PinnedStickyBoardItem) => {
    const res = await fetch('/api/v1/office/sticky-board', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'upsert', item }),
    }).catch(() => null);
    if (res?.ok) {
      const d = (await res.json()) as { items?: PinnedStickyBoardItem[]; state?: StickyBoardState };
      applyBoardState(d);
      toast('Sticky note updated');
      return true;
    }
    const errBody = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : {};
    toast(errBody.error || `Could not save sticky note (${res?.status ?? 'network'})`, 'err');
    return false;
  };

  const removePinnedFromBoard = async (id: string) => {
    const res = await fetch('/api/v1/office/sticky-board', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'remove', id }),
    }).catch(() => null);
    if (res?.ok) {
      const d = (await res.json()) as { items?: PinnedStickyBoardItem[]; state?: StickyBoardState };
      applyBoardState(d);
      if (editingPinnedId === id) {
        setEditingPinnedId(null);
        setPinnedDraft(null);
      }
      toast('Removed sticky note from board');
    }
  };

  const saveSlotOrder = async (nextOrder: string[]) => {
    setSlotOrder(nextOrder);
    const res = await fetch('/api/v1/office/sticky-board', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reorder_slots', slotOrder: nextOrder }),
    }).catch(() => null);
    if (res?.ok) {
      const d = (await res.json()) as { items?: PinnedStickyBoardItem[]; state?: StickyBoardState };
      applyBoardState(d);
    }
  };

  const moveSlot = (slotId: string, dir: -1 | 1) => {
    const copy = [...slotOrder];
    const idx = copy.indexOf(slotId);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= copy.length) return;
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    void saveSlotOrder(copy);
  };

  const toggleDeptSlot = async (deptKey: string) => {
    const res = await fetch('/api/v1/office/sticky-board', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_dept', deptKey }),
    }).catch(() => null);
    if (res?.ok) {
      const d = (await res.json()) as { items?: PinnedStickyBoardItem[]; state?: StickyBoardState };
      applyBoardState(d);
      toast('Updated board sticky slots');
    }
  };

  const restoreDeptSlots = async () => {
    const res = await fetch('/api/v1/office/sticky-board', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'restore_depts' }),
    }).catch(() => null);
    if (res?.ok) {
      const d = (await res.json()) as { items?: PinnedStickyBoardItem[]; state?: StickyBoardState };
      applyBoardState(d);
      toast('Restored all 3 department sticky notes');
    }
  };

  const handleDropOnSlot = (targetSlotId: string, replaceIfDept = false) => {
    setDropHoverId(null);
    if (dragOfficeNote) {
      const dragged = dragOfficeNote;
      setDragOfficeNote(null);
      if (replaceIfDept && targetSlotId.startsWith('dept:')) {
        void moveOfficeNoteToBoard(dragged, { replaceDeptKey: targetSlotId.slice(5) });
      } else {
        void moveOfficeNoteToBoard(dragged, { insertBeforeSlotId: targetSlotId });
      }
      return;
    }
    if (!dragSlotId || dragSlotId === targetSlotId) return;
    const copy = [...slotOrder];
    if (!copy.includes(dragSlotId)) copy.push(dragSlotId);
    if (!copy.includes(targetSlotId)) copy.push(targetSlotId);
    const from = copy.indexOf(dragSlotId);
    const to = copy.indexOf(targetSlotId);
    if (from < 0 || to < 0) return;
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    setDragSlotId(null);
    void saveSlotOrder(copy);
    toast('Sticky board position saved across all devices');
  };

  const staff = useMemo(
    () => (board?.departments ?? []).flatMap((d) => d.staff.map((s) => ({ id: s.id, name: s.name }))),
    [board],
  );
  const cols = BOARD_COLUMNS.filter(
    (c) => !isHidden(c.key) && (c.key !== 'closingsMonthAmount' || user?.role === 'OWNER' || user?.role === 'OFFICE_ADMIN'),
  );

  const tasks = (board?.tasks ?? []).filter((t) => {
    if (filter === 'to-me') return t.toId === user?.id;
    if (filter === 'by-me') return t.fromId === user?.id;
    if (filter === 'open') return t.status !== 'Done';
    if (filter === 'done') return t.status === 'Done';
    return true;
  });

  const live = notes.rows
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
      toast(nextStatus === 'Done' ? 'Task completed' : 'Task reopened');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update task', 'err');
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <section aria-label="Today's board" className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--bw-muted)]">
            Home board · {board?.date ?? dubaiToday()}
          </div>
          <h2 className="m-0 mt-0.5 text-[20px] font-semibold tracking-[-0.03em] text-[var(--bw-ink)]">
            Daily tasks, completed &amp; total closings
          </h2>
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

      {/* Unified Drag-and-Drop Sticky Notes Board (drag any sticky to reorder, swap, or edit everything inside!) */}
      {pageEditing && canCustomise && (
        <div
          data-bw-sticky-inline-editor
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#d7b158]/50 bg-[#fdf8e8] px-3.5 py-2 text-xs text-[#2b2414]"
        >
          <span className="font-semibold">
            Edit UI Active on Sticky Board — click the <b>Edit</b> pencil on any sticky note to edit its heading, KPI labels, colors, font, tags &amp; checklist inside the sticky.
          </span>
          <button
            type="button"
            data-bw-sticky-action
            onClick={() => setComposer(true)}
            className="inline-flex items-center gap-1 rounded-full bg-[#0e6954] px-3 py-1 text-[11px] font-bold text-white border-0 cursor-pointer"
          >
            <Plus size={12} /> Add Sticky Note
          </button>
        </div>
      )}
      {hiddenDepts.length > 0 && canCustomise && (
        <div
          data-bw-sticky-inline-editor
          className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3.5 py-2 text-xs"
        >
          <span className="text-[var(--bw-muted)]">{hiddenDepts.length} department sticky note slot(s) hidden or replaced.</span>
          <Btn small onClick={() => void restoreDeptSlots()}>
            <RotateCcw size={12} /> Restore all 3 department stickies
          </Btn>
        </div>
      )}
      <div
        onDragOver={(e) => {
          if (dragOfficeNote || dragSlotId) e.preventDefault();
        }}
        onDrop={(e) => {
          if (dragOfficeNote && e.target === e.currentTarget) {
            const dragged = dragOfficeNote;
            setDragOfficeNote(null);
            setDropHoverId(null);
            void moveOfficeNoteToBoard(dragged);
          }
        }}
        className={`grid gap-4 lg:grid-cols-3 rounded-[24px] transition ${
          dragOfficeNote ? 'ring-2 ring-dashed ring-[#0e6954] p-2 bg-[#0e6954]/5' : ''
        }`}
      >
        {(() => {
          const deptByKey = new Map((board?.departments ?? []).map((d, i) => [d.key, { d, i }]));
          const itemById = new Map(pinnedBoard.map((p) => [p.id, p]));
          const orderedIds = Array.from(
            new Set([
              ...slotOrder,
              ...(board?.departments ?? []).map((d) => `dept:${d.key}`),
              ...pinnedBoard.map((p) => p.id),
            ]),
          );

          return orderedIds.map((slotId, visualIdx) => {
            if (slotId.startsWith('dept:')) {
              const dk = slotId.slice(5);
              if (hiddenDepts.includes(dk)) return null;
              const entry = deptByKey.get(dk);
              if (!entry) return null;
              const { d, i } = entry;
              const ov = deptOverrides[dk] ?? {};
              const isEditingThisDept = editingDeptKey === dk && deptDraft !== null;
              const activeOv = isEditingThisDept ? deptDraft : ov;
              const resolvedBg =
                activeOv.customBgHex ||
                (activeOv.color ? NOTE_BG[activeOv.color] : undefined) ||
                DEPT_BG[i % DEPT_BG.length];
              const resolvedInk = activeOv.customTextHex || '#2b2414';
              const resolvedFont = STICKY_FONT_CSS[activeOv.fontStyle ?? 'normal'];
              const headingLabel = activeOv.label?.trim() || d.label;
              const kpiLabels: [string, string, string] = [
                activeOv.kpiLabels?.[0] || 'Daily',
                activeOv.kpiLabels?.[1] || 'Done',
                activeOv.kpiLabels?.[2] || 'Closings',
              ];
              const checklist = activeOv.checklist ?? [];
              const tags = activeOv.tags ?? [];

              const openDeptEditor = () => {
                setEditingPinnedId(null);
                setPinnedDraft(null);
                setEditingDeptKey(dk);
                setDeptCheckDraft('');
                setDeptTagDraft('');
                setDeptDraft({
                  label: ov.label ?? d.label,
                  subtitle: ov.subtitle ?? '',
                  color: ov.color,
                  customBgHex: ov.customBgHex,
                  customTextHex: ov.customTextHex,
                  fontStyle: ov.fontStyle ?? 'normal',
                  kpiLabels: [kpiLabels[0], kpiLabels[1], kpiLabels[2]],
                  checklist: [...(ov.checklist ?? [])],
                  tags: [...(ov.tags ?? [])],
                });
              };

              return (
                <article
                  key={slotId}
                  data-bw-sticky-card
                  draggable={!isEditingThisDept}
                  onDragStart={() => {
                    if (!isEditingThisDept) setDragSlotId(slotId);
                  }}
                  onDragEnd={() => {
                    setDragSlotId(null);
                    setDropHoverId(null);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropHoverId(slotId);
                  }}
                  onDragLeave={() => setDropHoverId((cur) => (cur === slotId ? null : cur))}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleDropOnSlot(slotId, e.shiftKey);
                  }}
                  className={`relative rounded-[20px] p-4 shadow-[0_1px_2px_rgb(0_0_0/.05),0_12px_24px_-14px_rgb(0_0_0/.25)] transition ${
                    dropHoverId === slotId ? 'ring-2 ring-[#0e6954] scale-[1.01]' : ''
                  } ${pageEditing && canCustomise ? 'ring-2 ring-dashed ring-[#d7b158]' : ''}`}
                  style={{
                    background: resolvedBg,
                    color: resolvedInk,
                    fontFamily: resolvedFont,
                    transform: isEditingThisDept ? 'none' : `rotate(${[-0.5, 0.35, -0.25][visualIdx % 3]}deg)`,
                  }}
                >
                  <span
                    aria-hidden
                    data-bw-sticky-tape
                    className="absolute -top-2 left-1/2 h-4 w-16 -translate-x-1/2 rounded-sm bg-white/60 shadow-sm"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="m-0 text-[15px] font-bold tracking-[-0.01em] flex items-center gap-1.5 min-w-0">
                      <span className="cursor-grab opacity-55 hover:opacity-100 shrink-0" title="Drag to reorder or swap sticky note">
                        <GripVertical size={13} />
                      </span>
                      <span className="truncate">{headingLabel}</span>
                    </h3>
                    {canCustomise && (
                      <div className="flex items-center gap-1 shrink-0 no-print" data-bw-sticky-action>
                        <button
                          type="button"
                          data-bw-sticky-action
                          onClick={() => (isEditingThisDept ? (setEditingDeptKey(null), setDeptDraft(null)) : openDeptEditor())}
                          title="Edit inside this department sticky note"
                          aria-label={`Edit ${headingLabel} sticky note`}
                          className={`inline-flex items-center gap-1 rounded-full border-0 px-2 h-6 text-[10px] font-bold cursor-pointer transition ${
                            isEditingThisDept || pageEditing
                              ? 'bg-[#070e1a] text-white'
                              : 'bg-white/65 hover:bg-white/95 text-[#2b2414]'
                          }`}
                        >
                          <Edit3 size={10} /> {isEditingThisDept ? 'Close' : 'Edit'}
                        </button>
                        <button
                          type="button"
                          data-bw-sticky-action
                          onClick={() => moveSlot(slotId, -1)}
                          title="Move left"
                          className="grid size-6 place-items-center rounded-full border-0 bg-white/55 hover:bg-white/85 text-[#2b2414] cursor-pointer"
                        >
                          <ArrowLeft size={10} />
                        </button>
                        <button
                          type="button"
                          data-bw-sticky-action
                          onClick={() => moveSlot(slotId, 1)}
                          title="Move right"
                          className="grid size-6 place-items-center rounded-full border-0 bg-white/55 hover:bg-white/85 text-[#2b2414] cursor-pointer"
                        >
                          <ArrowRight size={10} />
                        </button>
                        <button
                          type="button"
                          data-bw-sticky-action
                          onClick={() => void toggleDeptSlot(dk)}
                          title="Hide / replace this sticky slot"
                          className="grid size-6 place-items-center rounded-full border-0 bg-white/55 hover:bg-white/85 text-[#2b2414] cursor-pointer"
                        >
                          <EyeOff size={10} />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Inline Inside-Sticky Editor for Department Sticky */}
                  {isEditingThisDept && deptDraft && (
                    <div
                      data-bw-sticky-inline-editor
                      className="mt-2.5 space-y-2.5 rounded-2xl border border-black/15 bg-white/85 p-3 text-[#0c1421] shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#0e6954]">
                          Edit Inside Sticky Note
                        </span>
                        <button
                          type="button"
                          onClick={() => void resetDeptOverride(dk)}
                          className="inline-flex items-center gap-1 rounded-full border border-black/15 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#5b6577] hover:text-[#0c1421] cursor-pointer"
                        >
                          <RotateCcw size={10} /> Reset
                        </button>
                      </div>

                      <div className="grid gap-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#5b6577]">
                          Sticky Heading
                          <input
                            value={deptDraft.label ?? ''}
                            onChange={(e) => setDeptDraft({ ...deptDraft, label: e.target.value })}
                            placeholder={d.label}
                            className="mt-0.5 w-full rounded-lg border border-black/15 bg-white px-2 py-1 text-xs font-semibold text-[#0c1421] outline-none"
                          />
                        </label>
                        <label className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#5b6577]">
                          Subtitle / Notice Inside Sticky
                          <textarea
                            rows={2}
                            value={deptDraft.subtitle ?? ''}
                            onChange={(e) => setDeptDraft({ ...deptDraft, subtitle: e.target.value })}
                            placeholder="Add a daily note, target, or reminder inside this sticky…"
                            className="mt-0.5 w-full rounded-lg border border-black/15 bg-white px-2 py-1 text-xs text-[#0c1421] outline-none"
                          />
                        </label>
                      </div>

                      {/* KPI Labels */}
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#5b6577] mb-1">
                          KPI Box Labels
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {([0, 1, 2] as const).map((idx) => (
                            <input
                              key={idx}
                              value={deptDraft.kpiLabels?.[idx] ?? kpiLabels[idx]}
                              onChange={(e) => {
                                const next: [string, string, string] = [
                                  deptDraft.kpiLabels?.[0] ?? kpiLabels[0],
                                  deptDraft.kpiLabels?.[1] ?? kpiLabels[1],
                                  deptDraft.kpiLabels?.[2] ?? kpiLabels[2],
                                ];
                                next[idx] = e.target.value;
                                setDeptDraft({ ...deptDraft, kpiLabels: next });
                              }}
                              className="w-full rounded-lg border border-black/15 bg-white px-2 py-1 text-[11px] font-semibold text-[#0c1421] outline-none"
                            />
                          ))}
                        </div>
                      </div>

                      {/* Colors & Font Style */}
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1">
                          {NOTE_COLORS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setDeptDraft({ ...deptDraft, color: c, customBgHex: undefined })}
                              aria-label={`Sticky color ${c}`}
                              className="size-5 rounded-full border-0 cursor-pointer"
                              style={{
                                background: NOTE_BG[c],
                                boxShadow:
                                  !deptDraft.customBgHex && deptDraft.color === c
                                    ? '0 0 0 2px #0e6954'
                                    : 'inset 0 0 0 1px rgba(0,0,0,0.18)',
                              }}
                            />
                          ))}
                        </div>
                        <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#5b6577]">
                          Bg
                          <input
                            type="color"
                            value={deptDraft.customBgHex || resolvedBg}
                            onChange={(e) => setDeptDraft({ ...deptDraft, customBgHex: e.target.value })}
                            className="h-5 w-6 cursor-pointer rounded border border-black/15 p-0"
                          />
                        </label>
                        <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#5b6577]">
                          Ink
                          <input
                            type="color"
                            value={deptDraft.customTextHex || '#2b2414'}
                            onChange={(e) => setDeptDraft({ ...deptDraft, customTextHex: e.target.value })}
                            className="h-5 w-6 cursor-pointer rounded border border-black/15 p-0"
                          />
                        </label>
                        <div className="flex items-center gap-1 ms-auto">
                          {STICKY_FONT_OPTIONS.map((fo) => (
                            <button
                              key={fo.value}
                              type="button"
                              onClick={() => setDeptDraft({ ...deptDraft, fontStyle: fo.value })}
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                                (deptDraft.fontStyle ?? 'normal') === fo.value
                                  ? 'border-[#0e6954] bg-[#0e6954] text-white'
                                  : 'border-black/15 bg-white text-[#2b2414]'
                              }`}
                            >
                              {fo.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Tags Inside Sticky */}
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#5b6577] mb-1">
                          Tags
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {(deptDraft.tags ?? []).map((t) => (
                            <span
                              key={t}
                              className="inline-flex items-center gap-1 rounded-full bg-[#0e6954]/10 px-2 py-0.5 text-[10px] font-bold text-[#0e6954]"
                            >
                              #{t}
                              <button
                                type="button"
                                onClick={() => setDeptDraft({ ...deptDraft, tags: (deptDraft.tags ?? []).filter((x) => x !== t) })}
                                className="border-0 bg-transparent p-0 text-current cursor-pointer"
                              >
                                <X size={10} />
                              </button>
                            </span>
                          ))}
                          <input
                            value={deptTagDraft}
                            onChange={(e) => setDeptTagDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && deptTagDraft.trim()) {
                                e.preventDefault();
                                const clean = deptTagDraft.trim().slice(0, 32);
                                setDeptDraft({
                                  ...deptDraft,
                                  tags: Array.from(new Set([...(deptDraft.tags ?? []), clean])).slice(0, 10),
                                });
                                setDeptTagDraft('');
                              }
                            }}
                            placeholder="+ Add tag (Enter)"
                            className="w-28 rounded-full border border-black/15 bg-white px-2 py-0.5 text-[10.5px] outline-none"
                          />
                        </div>
                      </div>

                      {/* Checklist Inside Department Sticky */}
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#5b6577] mb-1">
                          Checklist Inside Sticky
                        </div>
                        <div className="space-y-1">
                          {(deptDraft.checklist ?? []).map((item) => (
                            <div key={item.id} className="flex items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={item.done}
                                onChange={() =>
                                  setDeptDraft({
                                    ...deptDraft,
                                    checklist: (deptDraft.checklist ?? []).map((x) =>
                                      x.id === item.id ? { ...x, done: !x.done } : x,
                                    ),
                                  })
                                }
                              />
                              <input
                                value={item.text}
                                onChange={(e) =>
                                  setDeptDraft({
                                    ...deptDraft,
                                    checklist: (deptDraft.checklist ?? []).map((x) =>
                                      x.id === item.id ? { ...x, text: e.target.value } : x,
                                    ),
                                  })
                                }
                                className={`flex-1 rounded border border-black/10 bg-white px-1.5 py-0.5 text-[11px] outline-none ${
                                  item.done ? 'line-through opacity-60' : ''
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setDeptDraft({
                                    ...deptDraft,
                                    checklist: (deptDraft.checklist ?? []).filter((x) => x.id !== item.id),
                                  })
                                }
                                className="border-0 bg-transparent text-[#5b6577] hover:text-red-700 cursor-pointer"
                              >
                                <X size={11} />
                              </button>
                            </div>
                          ))}
                          <div className="flex items-center gap-1.5">
                            <input
                              value={deptCheckDraft}
                              onChange={(e) => setDeptCheckDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && deptCheckDraft.trim()) {
                                  e.preventDefault();
                                  setDeptDraft({
                                    ...deptDraft,
                                    checklist: [
                                      ...(deptDraft.checklist ?? []),
                                      { id: newId('chk'), text: deptCheckDraft.trim(), done: false },
                                    ],
                                  });
                                  setDeptCheckDraft('');
                                }
                              }}
                              placeholder="New checklist item…"
                              className="flex-1 rounded-lg border border-black/15 bg-white px-2 py-1 text-[11px] outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!deptCheckDraft.trim()) return;
                                setDeptDraft({
                                  ...deptDraft,
                                  checklist: [
                                    ...(deptDraft.checklist ?? []),
                                    { id: newId('chk'), text: deptCheckDraft.trim(), done: false },
                                  ],
                                });
                                setDeptCheckDraft('');
                              }}
                              className="rounded-lg border-0 bg-[#0e6954] px-2.5 py-1 text-[10.5px] font-bold text-white cursor-pointer"
                            >
                              + Add
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-black/10">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDeptKey(null);
                            setDeptDraft(null);
                          }}
                          className="rounded-full border border-black/15 bg-white px-3 py-1 text-[11px] font-semibold text-[#5b6577] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await saveDeptOverride(dk, deptDraft);
                            if (ok) {
                              setEditingDeptKey(null);
                              setDeptDraft(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-full border-0 bg-[#0e6954] px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
                        >
                          <Save size={11} /> Save Sticky
                        </button>
                      </div>
                    </div>
                  )}

                  {activeOv.subtitle && !isEditingThisDept && (
                    <p className="m-0 mt-1.5 whitespace-pre-wrap text-[11.5px] leading-snug opacity-85">
                      {activeOv.subtitle}
                    </p>
                  )}

                  {tags.length > 0 && !isEditingThisDept && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {tags.map((t) => (
                        <span
                          key={t}
                          className="rounded-full bg-black/10 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.05em]"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                    {[
                      { l: kpiLabels[0], v: d.totals.dailyTasks },
                      { l: kpiLabels[1], v: d.totals.completedToday },
                      { l: kpiLabels[2], v: `${d.totals.closingsToday}/${d.totals.closingsMonth}` },
                    ].map((x, idx) => (
                      <div key={idx} className="rounded-2xl bg-white/60 px-2 py-1.5">
                        <div className="text-[10px] font-semibold uppercase tracking-[0.06em] opacity-70">{x.l}</div>
                        <div className="font-mono text-[18px] font-bold leading-tight">{x.v}</div>
                      </div>
                    ))}
                  </div>

                  {checklist.length > 0 && !isEditingThisDept && (
                    <ul
                      data-bw-sticky-inline-editor
                      className="m-0 mt-2.5 list-none rounded-2xl bg-white/55 p-2 space-y-1 text-[11.5px]"
                    >
                      {checklist.map((item) => (
                        <li key={item.id} className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={item.done}
                            disabled={!canCustomise}
                            onChange={() => {
                              if (!canCustomise) return;
                              const nextChecklist = checklist.map((x) =>
                                x.id === item.id ? { ...x, done: !x.done } : x,
                              );
                              void saveDeptOverride(dk, { ...ov, checklist: nextChecklist });
                            }}
                          />
                          <span className={item.done ? 'line-through opacity-60' : ''}>{item.text}</span>
                        </li>
                      ))}
                    </ul>
                  )}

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
                          <ExtraTh c={boardExtras} className="px-1 py-1 text-right font-semibold whitespace-nowrap" />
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
                              <td
                                key={c.key}
                                className={`px-1 py-1.5 text-right font-mono ${c.key === 'openOverdue' && s.openOverdue ? 'font-bold text-[#a3261e]' : ''}`}
                              >
                                {c.key === 'closingsMonthAmount'
                                  ? s.closingsMonthAmount
                                    ? fmtMoney(s.closingsMonthAmount).replace('.00', '')
                                    : '—'
                                  : s[c.key]}
                              </td>
                            ))}
                            <ExtraTd c={boardExtras} id={s.id} className="px-1 py-1.5 text-right font-mono" />
                          </tr>
                        ))}
                        {d.staff.length === 0 && (
                          <tr>
                            <td colSpan={cols.length + 1 + boardExtras.layout.fields.length} className="py-2 opacity-70">
                              No staff in this department.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </article>
              );
            }

            const p = itemById.get(slotId);
            if (!p) return null;
            const isEditingThisPinned = editingPinnedId === p.id && pinnedDraft !== null;
            const activeP = isEditingThisPinned ? pinnedDraft : p;
            const pBg = activeP.customBgHex || NOTE_BG[activeP.color] || NOTE_BG.yellow;
            const pInk = activeP.customTextHex || '#2b2414';
            const pFont = STICKY_FONT_CSS[activeP.fontStyle ?? 'normal'];

            const openPinnedEditor = () => {
              setEditingDeptKey(null);
              setDeptDraft(null);
              setEditingPinnedId(p.id);
              setPinnedCheckDraft('');
              setPinnedTagDraft('');
              setPinnedDraft({
                ...p,
                checklist: [...(p.checklist ?? [])],
                tags: [...(p.tags ?? [])],
              });
            };

            return (
              <article
                key={p.id}
                data-bw-sticky-card
                draggable={!isEditingThisPinned}
                onDragStart={() => {
                  if (!isEditingThisPinned) setDragSlotId(p.id);
                }}
                onDragEnd={() => {
                  setDragSlotId(null);
                  setDropHoverId(null);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropHoverId(p.id);
                }}
                onDragLeave={() => setDropHoverId((cur) => (cur === p.id ? null : cur))}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleDropOnSlot(p.id, false);
                }}
                className={`relative rounded-[20px] p-4 shadow-[0_1px_2px_rgb(0_0_0/.05),0_12px_24px_-14px_rgb(0_0_0/.25)] flex flex-col justify-between gap-2 transition ${
                  dropHoverId === p.id ? 'ring-2 ring-[#0e6954] scale-[1.01]' : ''
                } ${pageEditing && canCustomise ? 'ring-2 ring-dashed ring-[#d7b158]' : ''}`}
                style={{
                  background: pBg,
                  color: pInk,
                  fontFamily: pFont,
                  fontSize: activeP.fontSizePx ? `${activeP.fontSizePx}px` : undefined,
                  transform: isEditingThisPinned ? 'none' : `rotate(${[0.4, -0.35, 0.25][visualIdx % 3]}deg)`,
                }}
              >
                <span
                  aria-hidden
                  data-bw-sticky-tape
                  className="absolute -top-2 left-1/2 h-4 w-16 -translate-x-1/2 rounded-sm bg-white/60 shadow-sm"
                />
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/10 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.06em] cursor-grab">
                        <GripVertical size={10} /> Draggable Sticky
                      </span>
                      {!isEditingThisPinned && (
                        <h3 className="m-0 mt-1 text-[15px] font-bold tracking-[-0.01em] leading-snug">{p.title}</h3>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0 no-print" data-bw-sticky-action>
                      {canCustomise && (
                        <button
                          type="button"
                          data-bw-sticky-action
                          onClick={() => (isEditingThisPinned ? (setEditingPinnedId(null), setPinnedDraft(null)) : openPinnedEditor())}
                          title="Edit inside this sticky note"
                          aria-label={`Edit ${p.title}`}
                          className={`inline-flex items-center gap-1 rounded-full border-0 px-2 h-6 text-[10px] font-bold cursor-pointer ${
                            isEditingThisPinned || pageEditing
                              ? 'bg-[#070e1a] text-white'
                              : 'bg-white/65 hover:bg-white/95 text-[#2b2414]'
                          }`}
                        >
                          <Edit3 size={10} /> {isEditingThisPinned ? 'Close' : 'Edit'}
                        </button>
                      )}
                      <button
                        type="button"
                        data-bw-sticky-action
                        onClick={() => moveSlot(p.id, -1)}
                        title="Move left"
                        aria-label="Move sticky note left"
                        className="grid size-6 place-items-center rounded-full border-0 bg-white/60 hover:bg-white/90 text-[#2b2414] cursor-pointer"
                      >
                        <ArrowLeft size={11} />
                      </button>
                      <button
                        type="button"
                        data-bw-sticky-action
                        onClick={() => moveSlot(p.id, 1)}
                        title="Move right"
                        aria-label="Move sticky note right"
                        className="grid size-6 place-items-center rounded-full border-0 bg-white/60 hover:bg-white/90 text-[#2b2414] cursor-pointer"
                      >
                        <ArrowRight size={11} />
                      </button>
                      {canCustomise && (
                        <button
                          type="button"
                          data-bw-sticky-action
                          onClick={() => void removePinnedFromBoard(p.id)}
                          title="Unpin from sticky board"
                          aria-label="Unpin from sticky board"
                          className="grid size-6 place-items-center rounded-full border-0 bg-white/60 hover:bg-white/90 text-[#2b2414] cursor-pointer"
                        >
                          <PinOff size={11} />
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditingThisPinned && pinnedDraft ? (
                    <div
                      data-bw-sticky-inline-editor
                      className="mt-2 space-y-2 rounded-2xl border border-black/15 bg-white/85 p-3 text-[#0c1421] shadow-sm"
                    >
                      <input
                        value={pinnedDraft.title}
                        onChange={(e) => setPinnedDraft({ ...pinnedDraft, title: e.target.value })}
                        placeholder="Sticky title…"
                        className="w-full rounded-lg border border-black/15 bg-white px-2 py-1 text-xs font-bold text-[#0c1421] outline-none"
                      />
                      <textarea
                        rows={3}
                        value={pinnedDraft.body}
                        onChange={(e) => setPinnedDraft({ ...pinnedDraft, body: e.target.value })}
                        placeholder="Write notes inside this sticky…"
                        className="w-full rounded-lg border border-black/15 bg-white px-2 py-1.5 text-xs text-[#0c1421] outline-none"
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        {NOTE_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setPinnedDraft({ ...pinnedDraft, color: c, customBgHex: undefined })}
                            aria-label={`Color ${c}`}
                            className="size-5 rounded-full border-0 cursor-pointer"
                            style={{
                              background: NOTE_BG[c],
                              boxShadow:
                                !pinnedDraft.customBgHex && pinnedDraft.color === c
                                  ? '0 0 0 2px #0e6954'
                                  : 'inset 0 0 0 1px rgba(0,0,0,0.18)',
                            }}
                          />
                        ))}
                        <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#5b6577]">
                          Bg
                          <input
                            type="color"
                            value={pinnedDraft.customBgHex || pBg}
                            onChange={(e) => setPinnedDraft({ ...pinnedDraft, customBgHex: e.target.value })}
                            className="h-5 w-6 cursor-pointer rounded border border-black/15 p-0"
                          />
                        </label>
                        <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#5b6577]">
                          Ink
                          <input
                            type="color"
                            value={pinnedDraft.customTextHex || '#2b2414'}
                            onChange={(e) => setPinnedDraft({ ...pinnedDraft, customTextHex: e.target.value })}
                            className="h-5 w-6 cursor-pointer rounded border border-black/15 p-0"
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {STICKY_FONT_OPTIONS.map((fo) => (
                          <button
                            key={fo.value}
                            type="button"
                            onClick={() => setPinnedDraft({ ...pinnedDraft, fontStyle: fo.value })}
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                              (pinnedDraft.fontStyle ?? 'normal') === fo.value
                                ? 'border-[#0e6954] bg-[#0e6954] text-white'
                                : 'border-black/15 bg-white text-[#2b2414]'
                            }`}
                          >
                            {fo.label}
                          </button>
                        ))}
                        <label className="ms-auto inline-flex items-center gap-1 text-[10px] font-semibold text-[#5b6577]">
                          Size
                          <input
                            type="number"
                            min={10}
                            max={24}
                            value={pinnedDraft.fontSizePx ?? 13}
                            onChange={(e) => setPinnedDraft({ ...pinnedDraft, fontSizePx: Number(e.target.value) || 13 })}
                            className="w-12 rounded border border-black/15 bg-white px-1 py-0.5 text-[10.5px] font-mono"
                          />
                        </label>
                      </div>

                      {/* Tags */}
                      <div className="flex flex-wrap items-center gap-1">
                        {(pinnedDraft.tags ?? []).map((t) => (
                          <span
                            key={t}
                            className="inline-flex items-center gap-1 rounded-full bg-[#0e6954]/10 px-2 py-0.5 text-[10px] font-bold text-[#0e6954]"
                          >
                            #{t}
                            <button
                              type="button"
                              onClick={() => setPinnedDraft({ ...pinnedDraft, tags: (pinnedDraft.tags ?? []).filter((x) => x !== t) })}
                              className="border-0 bg-transparent p-0 text-current cursor-pointer"
                            >
                              <X size={10} />
                            </button>
                          </span>
                        ))}
                        <input
                          value={pinnedTagDraft}
                          onChange={(e) => setPinnedTagDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && pinnedTagDraft.trim()) {
                              e.preventDefault();
                              setPinnedDraft({
                                ...pinnedDraft,
                                tags: Array.from(new Set([...(pinnedDraft.tags ?? []), pinnedTagDraft.trim().slice(0, 32)])).slice(0, 10),
                              });
                              setPinnedTagDraft('');
                            }
                          }}
                          placeholder="+ Tag (Enter)"
                          className="w-24 rounded-full border border-black/15 bg-white px-2 py-0.5 text-[10px] outline-none"
                        />
                      </div>

                      {/* Checklist items */}
                      <div className="space-y-1">
                        {(pinnedDraft.checklist ?? []).map((item) => (
                          <div key={item.id} className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={item.done}
                              onChange={() =>
                                setPinnedDraft({
                                  ...pinnedDraft,
                                  checklist: (pinnedDraft.checklist ?? []).map((x) =>
                                    x.id === item.id ? { ...x, done: !x.done } : x,
                                  ),
                                })
                              }
                            />
                            <input
                              value={item.text}
                              onChange={(e) =>
                                setPinnedDraft({
                                  ...pinnedDraft,
                                  checklist: (pinnedDraft.checklist ?? []).map((x) =>
                                    x.id === item.id ? { ...x, text: e.target.value } : x,
                                  ),
                                })
                              }
                              className={`flex-1 rounded border border-black/10 bg-white px-1.5 py-0.5 text-[11px] outline-none ${
                                item.done ? 'line-through opacity-60' : ''
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setPinnedDraft({
                                  ...pinnedDraft,
                                  checklist: (pinnedDraft.checklist ?? []).filter((x) => x.id !== item.id),
                                })
                              }
                              className="border-0 bg-transparent text-[#5b6577] hover:text-red-700 cursor-pointer"
                            >
                              <X size={11} />
                            </button>
                          </div>
                        ))}
                        <div className="flex items-center gap-1">
                          <input
                            value={pinnedCheckDraft}
                            onChange={(e) => setPinnedCheckDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && pinnedCheckDraft.trim()) {
                                e.preventDefault();
                                setPinnedDraft({
                                  ...pinnedDraft,
                                  checklist: [
                                    ...(pinnedDraft.checklist ?? []),
                                    { id: newId('chk'), text: pinnedCheckDraft.trim(), done: false },
                                  ],
                                });
                                setPinnedCheckDraft('');
                              }
                            }}
                            placeholder="Add checklist item…"
                            className="flex-1 rounded-lg border border-black/15 bg-white px-2 py-1 text-[11px] outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!pinnedCheckDraft.trim()) return;
                              setPinnedDraft({
                                ...pinnedDraft,
                                checklist: [
                                  ...(pinnedDraft.checklist ?? []),
                                  { id: newId('chk'), text: pinnedCheckDraft.trim(), done: false },
                                ],
                              });
                              setPinnedCheckDraft('');
                            }}
                            className="rounded-lg border-0 bg-[#0e6954] px-2 py-1 text-[10.5px] font-bold text-white cursor-pointer"
                          >
                            + Add
                          </button>
                        </div>
                      </div>

                      <div className="flex justify-end gap-1.5 pt-1 border-t border-black/10">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPinnedId(null);
                            setPinnedDraft(null);
                          }}
                          className="rounded-full border border-black/15 bg-white px-3 py-1 text-[11px] font-semibold text-[#5b6577] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await savePinnedSticky({
                              ...pinnedDraft,
                              title: pinnedDraft.title.trim() || 'Sticky Note',
                            });
                            if (ok) {
                              setEditingPinnedId(null);
                              setPinnedDraft(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-full border-0 bg-[#0e6954] px-3 py-1 text-[11px] font-bold text-white cursor-pointer"
                        >
                          <Save size={11} /> Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {(p.tags ?? []).length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {(p.tags ?? []).map((t) => (
                            <span
                              key={t}
                              className="rounded-full bg-black/10 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.05em]"
                            >
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}
                      {p.body && <p className="m-0 mt-2 whitespace-pre-wrap text-[12.5px] leading-relaxed opacity-90">{p.body}</p>}
                      {(p.checklist ?? []).length > 0 && (
                        <ul data-bw-sticky-inline-editor className="m-0 mt-2.5 list-none p-0 space-y-1 text-[12px]">
                          {(p.checklist ?? []).map((item) => (
                            <li key={item.id} className="flex items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={item.done}
                                disabled={!canCustomise}
                                onChange={() => {
                                  if (!canCustomise) return;
                                  void savePinnedSticky({
                                    ...p,
                                    checklist: (p.checklist ?? []).map((x) =>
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
                    </>
                  )}
                </div>
                <div className="pt-2 border-t border-black/10 text-[10.5px] opacity-65 flex items-center justify-between">
                  <span>From {p.sourcePage}</span>
                  <span>Drag anywhere · Saved in DB</span>
                </div>
              </article>
            );
          });
        })()}
        {!board && [0, 1, 2].map((i) => <div key={i} className="h-48 animate-pulse rounded-[20px]" style={{ background: DEPT_BG[i] }} />)}
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        {/* Unified Tasks from -> to */}
        <div className="xl:col-span-3 rounded-[var(--bw-card-radius)] border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 sm:p-5 shadow-[var(--bw-shadow-raised)]">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="m-0 text-[15px] font-semibold text-[var(--bw-ink)]">Tasks · assigned from → to</h3>
              <p className="m-0 mt-0.5 text-[11px] text-[var(--bw-muted)]">
                Synced across Home, Dashboard &amp; Mobile. Click check to complete or open Follow Up &amp; Files.
              </p>
            </div>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filter tasks">
              {(
                [
                  ['open', 'Open'],
                  ['to-me', 'To me'],
                  ['by-me', 'By me'],
                  ['done', 'Done'],
                  ['all', 'All'],
                ] as Array<[TaskFilter, string]>
              ).map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={filter === k}
                  onClick={() => setFilter(k)}
                  className={`rounded-full border-0 px-3 py-1 text-[12px] font-semibold cursor-pointer transition ${
                    filter === k
                      ? 'bg-[var(--bw-primary)] text-white shadow-xs'
                      : 'bg-[var(--bw-soft)] text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <ul className="m-0 grid max-h-[460px] list-none gap-2.5 overflow-y-auto p-0 pe-1">
            {tasks.map((t) => (
              <TaskRow
                key={t.id}
                t={t}
                busy={togglingId === t.id}
                onToggle={() => void toggleTaskDone(t)}
                onOpenFollowUp={() => setActiveTask(t)}
              />
            ))}
            {board && tasks.length === 0 && (
              <li>
                <Empty>No tasks here.</Empty>
              </li>
            )}
          </ul>
        </div>

        {/* Sticky notes, alerts, alarms */}
        <div className="xl:col-span-2 rounded-[var(--bw-card-radius)] border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 sm:p-5 shadow-[var(--bw-shadow-raised)]">
          <div className="mb-3.5 flex items-center justify-between gap-2">
            <h3 className="m-0 text-[15px] font-semibold text-[var(--bw-ink)]">Sticky notes, alerts &amp; alarms</h3>
            <Link href="/os/office" className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--bw-primary)] no-underline hover:underline">
              All <ArrowRight size={13} />
            </Link>
          </div>
          <div className="grid max-h-[460px] gap-2.5 overflow-y-auto pe-1 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            {live.slice(0, 12).map((n) => {
              const canManageNote = n.createdBy === user?.id || canCustomise;
              return (
                <div
                  key={n.id}
                  draggable
                  onDragStart={() => setDragOfficeNote(n)}
                  onDragEnd={() => {
                    setDragOfficeNote(null);
                    setDropHoverId(null);
                  }}
                  title="Drag this sticky note onto the 3-sticky-note board above (hold Shift while dropping on a dept card to replace it)"
                  className="cursor-grab active:cursor-grabbing"
                >
                  <StickyNote
                    n={n}
                    canEdit={canManageNote}
                    canDelete={canManageNote}
                    highlightEdit={pageEditing && canCustomise}
                    onEdit={async (updated) => {
                      await notes.save(updated);
                      toast('Sticky note updated');
                    }}
                    onMoveToBoard={() => void moveOfficeNoteToBoard(n)}
                    onDone={() => notes.act(n.id, 'done').catch((e: Error) => toast(e.message, 'err'))}
                    onDelete={() => notes.remove(n.id).catch((e: Error) => toast(e.message, 'err'))}
                  />
                </div>
              );
            })}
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
  busy,
  onToggle,
  onOpenFollowUp,
}: {
  t: BoardTask;
  busy: boolean;
  onToggle: () => void;
  onOpenFollowUp: () => void;
}) {
  const done = t.status === 'Done';
  const late = !done && t.dueDate < dubaiToday();
  const attCount = t.attachmentCount ?? t.attachments?.length ?? 0;
  const fuCount = t.followUpCount ?? t.followUps?.length ?? 0;

  return (
    <li
      className={`rounded-[16px] px-3.5 py-2.5 bg-[var(--bw-soft)]/50 shadow-[inset_0_0_0_1px_var(--bw-line)] transition hover:bg-[var(--bw-hover)] space-y-2 ${
        done ? 'opacity-75' : ''
      }`}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={onToggle}
          aria-label={done ? `Reopen ${t.title}` : `Mark ${t.title} done`}
          className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border-0 cursor-pointer transition ${
            done
              ? 'bg-[var(--bw-primary)] text-white'
              : 'bg-[var(--bw-card)] text-[var(--bw-muted)] shadow-[inset_0_0_0_1.5px_var(--bw-line-strong)] hover:text-[var(--bw-primary)] hover:shadow-[inset_0_0_0_1.5px_var(--bw-primary)]'
          }`}
        >
          {done ? <Check size={14} /> : <span className="size-2 rounded-full bg-current" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className={`text-[13px] font-semibold text-[var(--bw-ink)] leading-snug ${done ? 'line-through text-[var(--bw-muted)]' : ''}`}>
            {t.title}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-[var(--bw-muted)]">
            <span>
              <b className="font-semibold text-[var(--bw-body)]">{t.fromName}</b> →{' '}
              <b className="font-semibold text-[var(--bw-body)]">{t.toName}</b>
            </span>
            <span>·</span>
            <span className="font-mono-num">due {t.dueDate}</span>
            {t.followUpStage && t.followUpStage !== 'New' && (
              <span className="rounded-full bg-[var(--bw-primary-tint)] px-2 py-0.5 text-[10px] font-bold text-[var(--bw-primary-ink)]">
                {t.followUpStage}
              </span>
            )}
            {t.nextFollowUpDate && !done && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bw-gold-tint)] px-2 py-0.5 text-[10px] font-bold font-mono-num text-[var(--bw-gold-deep)]">
                <CalendarClock size={10} /> {t.nextFollowUpDate}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
              late
                ? 'bg-[var(--bw-danger-tint)] text-[var(--bw-danger)]'
                : t.priority === 'Critical' || t.priority === 'High'
                  ? 'bg-[var(--bw-warning-tint)] text-[var(--bw-warning)]'
                  : 'bg-[var(--bw-card)] text-[var(--bw-muted)] border border-[var(--bw-line)]'
            }`}
          >
            {late ? 'Overdue' : done ? 'Done' : t.priority}
          </span>

          <button
            type="button"
            onClick={onOpenFollowUp}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] hover:bg-[var(--bw-panel)] hover:text-white hover:border-[var(--bw-panel)] px-2.5 py-1 text-[11px] font-semibold text-[var(--bw-ink)] cursor-pointer transition"
          >
            <MessageSquarePlus size={12} />
            <span className="hidden sm:inline">Follow Up</span>
            {fuCount > 0 && <span className="font-mono-num">({fuCount})</span>}
            {attCount > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[var(--bw-primary)]">
                <Paperclip size={10} />
                {attCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {Array.isArray(t.attachments) && t.attachments.length > 0 && (
        <div className="ps-10">
          <AttachmentChips attachments={t.attachments} compact />
        </div>
      )}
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
              title="Move to 3-sticky-note board"
              aria-label="Move to 3-sticky-note board"
              className="grid size-6 place-items-center rounded-full border-0 bg-white/60 hover:bg-white/90 text-[#0e6954] cursor-pointer"
            >
              <Pin size={12} />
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
  onClose,
  onDone,
}: {
  staff: Array<{ id: string; name: string }>;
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
      if (files.length > 0 && d.task?.id) {
        await uploadFilesToScope(files, 'task', d.task.id);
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
    <Modal title="Assign a task" onClose={onClose}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label="Task" className="sm:col-span-2">
          <Text value={f.title} onChange={(v) => setF({ ...f, title: v })} maxLength={200} />
        </Field>
        <Field label="Assign to">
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
          <textarea
            rows={2}
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
            className={`${inputCls} h-auto py-2`}
          />
        </Field>
        <div className="sm:col-span-2">
          <AttachmentPicker files={files} onChange={setFiles} label="Attach files (any format)" compact />
        </div>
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
