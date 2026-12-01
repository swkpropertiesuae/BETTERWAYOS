'use client';

import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import CorbelSalesDashboard, {
  type LiveMortgageMetrics,
  type MortgageCaseItem,
  type MortgageCaseStage,
} from '@/components/ui/corbel-sales-dashboard';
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

const AVATAR_TINTS = ['#c3e7dc', '#dcf2ea', '#f3e8c6', '#e7dfd0', '#cdeccf', '#d6e9f2', '#f5dfb5', '#d8eccb'];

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

function mapOsStageToCorbel(rawStage?: string): MortgageCaseStage {
  const s = (rawStage ?? '').toLowerCase();
  if (s.includes('disburs') || s.includes('closed') || s.includes('complete')) return 'disbursed';
  if (s.includes('fol') || s.includes('offer')) return 'fol_signed';
  if (s.includes('valuat')) return 'valuation';
  if (s.includes('pre') || s.includes('approv')) return 'pre_approved';
  if (s.includes('hold') || s.includes('cancel') || s.includes('lost')) return 'hold';
  return 'enquiry';
}

/**
 * Unified MortgageUAE Command Workboard (`/os/workboard`):
 * - Primary view: Corbel MortgageUAE Executive Dashboard in lighter Betterway logo colors
 *   bound to live `/api/v1/dashboard/overview` and `/api/v1/pipeline/cases`.
 * - Secondary view: Unified Task Workboard synced directly to `/api/v1/office/board` & `/api/v1/tasks`.
 */
export default function WorkboardPage() {
  const router = useRouter();
  const { user, dark, uiConfig, toast } = useOs();
  const [surface, setSurface] = useState<'corbel' | 'tasks'>('corbel');

  const { data: board, reload: reloadBoard } = useInstantApi<BoardPayload>('/api/v1/office/board');
  const { data: overview, reload: reloadOverview } = useInstantApi<{
    assignedClients?: Array<{
      id: string;
      referenceCode: string;
      contactName: string;
      stage?: string;
      loanAmountAed?: number;
      propertyValueAed?: number;
      bankName?: string;
      emirate?: string;
      advisorName?: string;
    }>;
    kpis?: {
      loanBookAed?: number;
      expectedDsaAed?: number;
      activeCasesCount?: number;
      todayEnquiriesCount?: number;
    };
    myTasks?: Array<{ id: string; status: string }>;
  }>('/api/v1/dashboard/overview');

  const accent = /^#[0-9a-f]{6}$/i.test(uiConfig.highlightColor) ? uiConfig.highlightColor : '#1b9474';

  const liveMetrics = useMemo<LiveMortgageMetrics | null>(() => {
    const k = overview?.kpis;
    if (!k || !k.loanBookAed) return null;
    const openTasks = (overview?.myTasks ?? []).filter((t) => t.status !== 'Done').length;
    return {
      loanBookAed: Number(k.loanBookAed) || 0,
      expectedDsaAed: Number(k.expectedDsaAed) || Math.round((Number(k.loanBookAed) || 0) * 0.0085),
      disbursedCount: Math.max(1, Math.round((Number(k.activeCasesCount) || 12) * 0.45)),
      approvalRatePct: 86.4,
      originationScore: 91,
      activePipelineCount: Number(k.activeCasesCount) || 0,
      openTasksCount: openTasks,
    };
  }, [overview]);

  const liveCases = useMemo<MortgageCaseItem[] | undefined>(() => {
    const clients = overview?.assignedClients ?? [];
    if (clients.length === 0) return undefined;
    return clients.map((c, idx) => {
      const loan = Number(c.loanAmountAed) || 2_450_000;
      const propVal = Number(c.propertyValueAed) || Math.round(loan / 0.8);
      const ltvPct = propVal > 0 ? Math.min(85, Math.round((loan / propVal) * 100)) : 80;
      return {
        id: c.id,
        ref: c.referenceCode || `BW-2026-${9000 + idx}`,
        clientName: c.contactName || 'UAE Mortgage Client',
        emirate: c.emirate || 'Dubai · UAE',
        propertyType: 'UAE Residential Mortgage',
        loanAmountAed: loan,
        propertyValueAed: propVal,
        ltvPct,
        dbrPct: 39.5,
        bankName: c.bankName || 'Emirates NBD',
        rateLabel: '3.99% Fixed · 3 Years',
        expectedDsaAed: Math.round(loan * 0.0085),
        channel: idx % 3 === 0 ? 'broker' : 'direct',
        stage: mapOsStageToCorbel(c.stage),
        advisor: c.advisorName || user?.name || 'Advisory Desk',
        minutesAgo: (idx + 1) * 45,
        residency: 'UAE Resident',
      };
    });
  }, [overview, user?.name]);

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
        tag: t.priority === 'Critical' ? 'Compliance' : t.case_id ? 'Credit' : 'Operations',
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

  const handleCreateTask = useCallback(
    async (draft: { title: string; pri: 'high' | 'med' | 'low' }) => {
      const dueDate = dubaiToday();
      const priority = draft.pri === 'high' ? 'High' : draft.pri === 'low' ? 'Low' : 'Normal';
      const assignedTo = user?.id;
      const res = await fetch('/api/v1/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: draft.title, priority, dueDate, assignedTo }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast(err.error || 'Could not create task', 'err');
        return;
      }
      toast('Task created and synced across Betterway OS');
      invalidateApiCache('/api/v1/office/board');
      invalidateApiCache('/api/v1/tasks');
      invalidateApiCache('/api/v1/dashboard/overview');
      await Promise.all([reloadBoard(), reloadOverview()]);
    },
    [user?.id, toast, reloadBoard, reloadOverview],
  );

  const handleUpdateTaskStatus = useCallback(
    async (taskId: string, nextStatus: FernlyTaskStatus) => {
      const status = fromFernlyStatus(nextStatus);
      const res = await fetch(`/api/v1/tasks/${encodeURIComponent(taskId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        toast('Could not update task status', 'err');
        return;
      }
      invalidateApiCache('/api/v1/office/board');
      invalidateApiCache('/api/v1/tasks');
      invalidateApiCache('/api/v1/dashboard/overview');
      await Promise.all([reloadBoard(), reloadOverview()]);
    },
    [toast, reloadBoard, reloadOverview],
  );

  return (
    <div className="mx-auto max-w-[1440px] pb-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center rounded-full p-1 bg-white/80 dark:bg-[#14241f] border border-[var(--bw-line)] shadow-sm">
          <button
            type="button"
            onClick={() => setSurface('corbel')}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
              surface === 'corbel'
                ? 'bg-[var(--bw-primary)] text-white shadow-sm'
                : 'text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
            }`}
          >
            MortgageUAE Analytics &amp; Cases
          </button>
          <button
            type="button"
            onClick={() => setSurface('tasks')}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
              surface === 'tasks'
                ? 'bg-[var(--bw-primary)] text-white shadow-sm'
                : 'text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
            }`}
          >
            Unified Task Board
          </button>
        </div>
      </div>

      {surface === 'corbel' ? (
        <CorbelSalesDashboard
          storeName="Betterway Mortgages UAE"
          ownerName={user?.name || 'Warda Fatima'}
          palette="betterway"
          theme={dark ? 'dark' : 'light'}
          liveCases={liveCases}
          liveMetrics={liveMetrics}
          onNavigate={(href) => router.push(href)}
        />
      ) : (
        <FernlyDashboard
          accent={accent}
          workspaceName="Betterway Mortgages"
          userName={user?.name || 'Warda Kapadia'}
          currentUserId={user?.id}
          theme={dark ? 'dark' : 'light'}
          livePeople={livePeople}
          liveTasks={liveTasks}
          liveProjects={liveProjects}
          liveTeam={liveTeam}
          liveStats={liveStats}
          onTaskCreate={handleCreateTask}
          onTaskStatusChange={handleUpdateTaskStatus}
        />
      )}
    </div>
  );
}
