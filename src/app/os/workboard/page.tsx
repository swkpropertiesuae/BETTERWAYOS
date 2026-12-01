'use client';

import { useCallback, useMemo } from 'react';
import FernlyDashboard, {
  type FernlyMember,
  type FernlyPerson,
  type FernlyProject,
  type FernlyTask,
  type FernlyTaskStatus,
} from '@/components/ui/fernly-project-dashboard';
import { useOs } from '@/components/os/OsProvider';
import { invalidateApiCache, useInstantApi } from '@/lib/client-cache';
import { dubaiToday, type BoardPayload, type BoardTask } from '@/lib/office/types';

const AVATAR_TINTS = ['#f4c9b4', '#f6c6c2', '#cdeccf', '#cfd6f7', '#f5dfb5', '#e5d3f5', '#c9ebf0', '#fde2c4', '#d8eccb'];

function daysFromToday(isoDate?: string | null): number {
  if (!isoDate) return 0;
  const todayStr = dubaiToday();
  const a = new Date(`${todayStr}T12:00:00Z`).getTime();
  const b = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

function toFernlyStatus(t: BoardTask): FernlyTaskStatus {
  if (t.status === 'Done' || t.followUpStage === 'Done') return 'done';
  if (t.followUpStage === 'Waiting Client' || t.followUpStage === 'Waiting Bank' || t.followUpStage === 'Escalated') return 'review';
  if (t.status === 'In Progress' || t.followUpStage === 'In Progress') return 'progress';
  return 'todo';
}

function fromFernlyStatus(s: FernlyTaskStatus): 'Todo' | 'In Progress' | 'Done' {
  if (s === 'done') return 'Done';
  if (s === 'progress' || s === 'review') return 'In Progress';
  return 'Todo';
}

/**
 * Fernly Project Workspace (`/os/workboard`) wired directly to Betterway OS's unified tasks,
 * team, active mortgage cases, and Owner theme accent.
 */
export default function WorkboardPage() {
  const { user, dark, uiConfig, toast } = useOs();
  const { data: board, reload: reloadBoard } = useInstantApi<BoardPayload>('/api/v1/office/board');
  const { data: overview, reload: reloadOverview } = useInstantApi<{
    assignedClients?: Array<{ id: string; referenceCode: string; contactName: string; stage?: string }>;
    kpis?: { activeCasesCount?: number };
  }>('/api/v1/dashboard/overview');

  const accent = /^#[0-9a-f]{6}$/i.test(uiConfig.highlightColor) ? uiConfig.highlightColor : '#1d7347';

  const livePeople = useMemo<FernlyPerson[] | undefined>(() => {
    if (!board?.departments) return undefined;
    const allStaff = board.departments.flatMap((d) => d.staff);
    if (allStaff.length === 0) return undefined;
    return allStaff.map((s, i) => ({
      id: s.id,
      name: s.name,
      tint: AVATAR_TINTS[i % AVATAR_TINTS.length],
    }));
  }, [board]);

  const liveTasks = useMemo<FernlyTask[] | undefined>(() => {
    if (!board?.tasks) return undefined;
    return board.tasks.map((t) => {
      const status = toFernlyStatus(t);
      const pri = t.priority === 'Critical' || t.priority === 'High' ? 'high' : t.priority === 'Low' ? 'low' : 'med';
      const who = Array.from(new Set([t.toId, t.fromId].filter(Boolean)));
      return {
        id: t.id,
        title: `${t.title}`,
        tag: t.priority === 'Critical' ? 'QA' : t.case_id ? 'Backend' : 'Marketing',
        pri,
        status,
        due: daysFromToday(t.dueDate),
        who: who.length > 0 ? who : [user?.id ?? 'tm'],
        prog: status === 'done' ? 1 : status === 'review' ? 0.8 : status === 'progress' ? 0.45 : 0,
        notes: (t.followUpCount ?? 0) + (t.attachmentCount ?? 0),
      };
    });
  }, [board, user?.id]);

  const liveTeam = useMemo<FernlyMember[] | undefined>(() => {
    if (!board?.departments) return undefined;
    const allStaff = board.departments.flatMap((d) => d.staff);
    if (allStaff.length === 0) return undefined;
    return allStaff.slice(0, 6).map((s, i) => ({
      id: s.id,
      name: s.name,
      tint: AVATAR_TINTS[i % AVATAR_TINTS.length],
      task: `${s.dailyTasks} open · ${s.completedToday} done · ${s.closingsMonth} closings/mo`,
      state: s.openOverdue > 0 ? 'pend' : s.dailyTasks > 0 ? 'prog' : 'done',
    }));
  }, [board]);

  const liveProjects = useMemo<FernlyProject[] | undefined>(() => {
    const clients = overview?.assignedClients ?? [];
    if (clients.length === 0) return undefined;
    const picos: FernlyProject['pico'][] = ['api', 'flow', 'dash', 'speed', 'qa'];
    return clients.slice(0, 8).map((c, i) => ({
      id: c.id,
      name: `${c.referenceCode} · ${c.contactName}`,
      due: Math.max(1, (i + 1) * 3),
      pico: picos[i % picos.length],
    }));
  }, [overview]);

  const liveStats = useMemo(() => {
    if (!liveTasks) return undefined;
    const ended = liveTasks.filter((t) => t.status === 'done').length;
    const running = liveTasks.filter((t) => t.status === 'progress' || t.status === 'review').length;
    const pending = liveTasks.filter((t) => t.status === 'todo').length;
    return {
      total: liveTasks.length,
      ended,
      running,
      pending,
    };
  }, [liveTasks]);

  const handleStatusChange = useCallback(
    async (taskId: string, nextStatus: FernlyTaskStatus) => {
      try {
        const res = await fetch(`/api/v1/tasks/${encodeURIComponent(taskId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: fromFernlyStatus(nextStatus) }),
        });
        if (!res.ok) {
          const d = (await res.json().catch(() => ({}))) as { error?: string };
          toast(d.error || 'Could not move task', 'err');
        }
        invalidateApiCache('/api/v1/office/board');
        invalidateApiCache('/api/v1/tasks');
        invalidateApiCache('/api/v1/dashboard/overview');
        void reloadBoard();
        void reloadOverview();
      } catch {
        toast('Could not reach task server', 'err');
      }
    },
    [reloadBoard, reloadOverview, toast],
  );

  const handleTaskCreate = useCallback(
    async (draft: { title: string; pri: 'high' | 'med' | 'low' }) => {
      try {
        const priority = draft.pri === 'high' ? 'High' : draft.pri === 'low' ? 'Low' : 'Normal';
        const res = await fetch('/api/v1/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: draft.title,
            priority,
            dueDate: dubaiToday(),
            assignedTo: user?.id,
          }),
        });
        if (!res.ok) {
          const d = (await res.json().catch(() => ({}))) as { error?: string };
          toast(d.error || 'Could not save task', 'err');
        }
        invalidateApiCache('/api/v1/office/board');
        invalidateApiCache('/api/v1/tasks');
        invalidateApiCache('/api/v1/dashboard/overview');
        void reloadBoard();
        void reloadOverview();
      } catch {
        toast('Could not save task', 'err');
      }
    },
    [reloadBoard, reloadOverview, toast, user?.id],
  );

  return (
    <div className="bw-fernly-host -mx-2 sm:mx-0 overflow-hidden rounded-[26px]">
      <FernlyDashboard
        accent={accent}
        workspaceName="Betterway"
        userName={user?.name ?? 'Betterway team'}
        theme={dark ? 'dark' : 'light'}
        currentUserId={user?.id}
        livePeople={livePeople}
        liveTasks={liveTasks}
        liveProjects={liveProjects}
        liveTeam={liveTeam}
        liveStats={liveStats}
        onTaskStatusChange={handleStatusChange}
        onTaskCreate={handleTaskCreate}
      />
    </div>
  );
}
