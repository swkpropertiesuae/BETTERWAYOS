'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CalendarClock,
  CheckCircle2,
  Download,
  FileLock2,
  FileText,
  LayoutGrid,
  MapPin,
  MessageSquarePlus,
  Paperclip,
  Plus,
  UserCheck,
  UserPlus,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { SovereignWelcomeBanner } from '@/components/os/SovereignWelcomeBanner';
import { fmtAed, GlossyBlackCard, MetricTile, ShineLink, StaffAvatar, StatusPill, WalletLoanCard } from '@/components/os/UiKit';
import { AttachmentChips, AttachmentPicker } from '@/components/os/AttachmentPicker';
import { TaskFollowUpDrawer, type FollowUpTaskItem } from '@/components/os/TaskFollowUpDrawer';
import { uploadFilesToScope } from '@/lib/workspace/attachments-types';
import { invalidateApiCache, useInstantApi } from '@/lib/client-cache';
import { canAssignTaskToOthers } from '@/lib/tasks/unified';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';

const EMPTY_DASHBOARD = {
  todayDubai: '',
  visibilityScope: 'CREATOR_ONLY' as 'OWNER_ALL_COMPANY' | 'CREATOR_ONLY',
  kpis: {
    loanBookAed: 0,
    expectedDsaAed: 0,
    todayEnquiriesCount: 0,
    todayNewLeadsCount: 0,
    todayQualifiedEnquiriesCount: 0,
    todayCaseLoginsCount: 0,
    totalCaseLoginsCount: 0,
    activatedPortalsCount: 0,
    totalLeadsCount: 0,
    activeCasesCount: 0,
    checkedInCount: 0,
    totalStaffCount: 9,
    eibor3m: EIBOR_SNAPSHOT.latest.threeMonth,
  },
  lifecycleSummary: {
    totalLeads: 0,
    todayLeads: 0,
    totalEnquiries: 0,
    todayEnquiries: 0,
    totalClientsLogins: 0,
    todayClientsLogins: 0,
    caseLoginsLoanVolumeAed: 0,
    activatedPortalsCount: 0,
  },
  dayByDayLedger: [] as Array<{
    date: string;
    dayLabel: string;
    isToday: boolean;
    newLeads: number;
    enquiries: number;
    caseLogins: number;
    preApprovals: number;
    valuations: number;
    folSigned: number;
    developerNoc: number;
    disbursed: number;
    commissions: number;
    loggedVolumeAed: number;
  }>,
  ownerCreatorBreakdown: [] as Array<{
    userId: string;
    name: string;
    role: string;
    leadsCount: number;
    enquiriesCount: number;
    caseLoginsCount: number;
    todayLoginsCount: number;
    preApprovalCount: number;
    disbursedCount: number;
    loanVolumeAed: number;
    portalsActivated: number;
  }>,
  criticalAlerts: [] as any[],
  stageCounts: [] as any[],
  myTasks: [] as any[],
  teamTaskSummary: [] as any[],
  assignedClients: [] as any[],
  user: null as any,
};

export default function DashboardPage() {
  const { user, toast } = useOs();
  const { data: liveData, reload } = useInstantApi<any>('/api/v1/dashboard/overview');
  const data = liveData ?? EMPTY_DASHBOARD;

  const [ledgerWindow, setLedgerWindow] = useState<'today' | '7d' | '14d'>('7d');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<'Critical' | 'High' | 'Normal'>('High');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskDueDate, setTaskDueDate] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()));
  const [taskFiles, setTaskFiles] = useState<File[]>([]);
  const [taskBusy, setTaskBusy] = useState(false);
  const [activeFollowUpTask, setActiveFollowUpTask] = useState<FollowUpTaskItem | null>(null);
  const [selectedBoardMemberId, setSelectedBoardMemberId] = useState<string | null>(null);

  useEffect(() => {
    if (!taskAssignee && (liveData?.user?.id || user?.id)) {
      setTaskAssignee(liveData?.user?.id || user?.id || '');
    }
  }, [liveData, user, taskAssignee]);

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setTaskBusy(true);
    try {
      const r = await fetch('/api/v1/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: taskTitle,
          priority: taskPriority,
          dueDate: taskDueDate,
          assignedTo: taskAssignee || user?.id,
        }),
      });
      const out = await r.json().catch(() => ({}));
      if (r.ok) {
        if (taskFiles.length > 0 && out.task?.id) {
          await uploadFilesToScope(taskFiles, 'task', out.task.id).catch(() => null);
        }
        toast(taskFiles.length > 0 ? `Task added with ${taskFiles.length} attachment(s)!` : 'Task added!');
        setTaskTitle('');
        setTaskFiles([]);
        invalidateApiCache('/api/v1/office/board');
        invalidateApiCache('/api/v1/tasks');
        invalidateApiCache('/api/v1/dashboard/overview');
        await reload();
      } else {
        toast(out.error || 'Unable to add task', 'err');
      }
    } finally {
      setTaskBusy(false);
    }
  };

  const toggleDone = async (task: any) => {
    const next = task.status === 'Done' ? 'Todo' : 'Done';
    await fetch(`/api/v1/tasks/${task.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    invalidateApiCache('/api/v1/office/board');
    invalidateApiCache('/api/v1/tasks');
    invalidateApiCache('/api/v1/dashboard/overview');
    await reload();
  };

  const firstName = user?.name?.split(' ')[0];
  const lc = data.lifecycleSummary ?? EMPTY_DASHBOARD.lifecycleSummary;
  const allLedgerRows = data.dayByDayLedger ?? [];
  const visibleLedgerRows =
    ledgerWindow === 'today' ? allLedgerRows.slice(0, 1) : ledgerWindow === '7d' ? allLedgerRows.slice(0, 7) : allLedgerRows;
  const ledgerTotals = visibleLedgerRows.reduce(
    (acc: any, r: any) => ({
      newLeads: acc.newLeads + r.newLeads,
      enquiries: acc.enquiries + r.enquiries,
      caseLogins: acc.caseLogins + r.caseLogins,
      preApprovals: acc.preApprovals + r.preApprovals,
      valuations: acc.valuations + r.valuations,
      folSigned: acc.folSigned + r.folSigned,
      developerNoc: acc.developerNoc + r.developerNoc,
      disbursed: acc.disbursed + r.disbursed,
      commissions: acc.commissions + r.commissions,
      loggedVolumeAed: acc.loggedVolumeAed + r.loggedVolumeAed,
    }),
    { newLeads: 0, enquiries: 0, caseLogins: 0, preApprovals: 0, valuations: 0, folSigned: 0, developerNoc: 0, disbursed: 0, commissions: 0, loggedVolumeAed: 0 },
  );

  return (
    <div className="space-y-6">
      {/* 21st.dev Brand-Matched Sovereign Executive Welcome Hero Card */}
      <SovereignWelcomeBanner
        eyebrow={
          user?.isOwner
            ? 'Owner Global Command · Day-by-Day'
            : 'Personal Creator Desk · Creator-Isolated'
        }
        roleBadge={user?.designation ?? 'Betterway Dubai'}
        title={user?.isOwner ? 'Executive Mortgage Command' : 'Your Daily Mortgage'}
        accentText={user?.isOwner ? 'Dashboard' : 'Desk'}
        subtitle={
          <>
            {firstName ? `Welcome back, ${firstName}. ` : ''}Live command across{' '}
            <strong className="text-white">1. Leads → 2. Enquiry (Calc &amp; DBR) → 3. Client (Case Login)</strong> with day-by-day pipeline progression &amp; Client Portal status.
          </>
        }
        metrics={[
          {
            label: 'Active Loan Book',
            value: fmtAed(data.kpis?.loanBookAed ?? 0, true),
            sub: `Expected DSA ${fmtAed(data.kpis?.expectedDsaAed ?? 0, true)}`,
            tone: 'gold',
            href: '/os/pipeline',
          },
          {
            label: 'Client Case Logins',
            value: lc.totalClientsLogins,
            sub: `+${lc.todayClientsLogins} logged today · ${lc.activatedPortalsCount} portals`,
            tone: 'emerald',
            href: '/os/coordinator',
          },
          {
            label: 'Leads & Enquiries',
            value: `${lc.totalLeads} / ${lc.totalEnquiries}`,
            sub: `+${lc.todayLeads} leads · +${lc.todayEnquiries} enquiries today`,
            tone: 'neutral',
            href: '/os/crm',
          },
          {
            label: '3M EIBOR Benchmark',
            value: `${Number(data.kpis?.eibor3m ?? EIBOR_SNAPSHOT.latest.threeMonth).toFixed(3)}%`,
            sub: `Team ${data.kpis?.checkedInCount ?? 0}/${data.kpis?.totalStaffCount ?? 9} checked in`,
            tone: 'gold',
            href: '/os/mortgage-desk',
          },
        ]}
        actions={
          <>
            <a
              href="/api/v1/utilities/master-backup-excel"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 px-3.5 py-2 text-xs font-bold text-white no-underline transition"
            >
              <Download size={13} className="text-[#8adbc4]" /> Export Excel
            </a>
            <ShineLink href="/os/coordinator" variant="gold">
              Create Case Login
            </ShineLink>
            <ShineLink href="/os/mortgage-desk" variant="emerald">
              24-Bank &amp; Proposals
            </ShineLink>
            {user?.isOwner && (
              <Link
                href="/os/executive"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#d7b158]/20 hover:bg-[#d7b158]/30 border border-[#d7b158]/50 px-3.5 py-2 text-xs font-bold text-[#ecd9a2] no-underline transition"
              >
                {user.executiveAppTitle || "Warda's Place"} <ArrowRight size={13} />
              </Link>
            )}
          </>
        }
      />

      {/* 3-Stage Betterway Mortgage Lifecycle Architecture Strip (1. Leads -> 2. Enquiry -> 3. Client) */}
      <section className="grid md:grid-cols-3 gap-3.5" aria-label="Mortgage lifecycle funnel">
        <Link href="/os/crm" className="bw-card p-5 border-t-[3px] border-t-[var(--bw-panel)] hover:-translate-y-0.5 transition no-underline space-y-2.5 group">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--bw-muted)]">
              <span className="grid size-5 place-items-center rounded-md bg-[var(--bw-panel)] text-[#ecd9a2] font-mono-num text-[10px]">01</span>
              Inbound Capture
            </span>
            <StatusPill label={`+${lc.todayLeads} Today`} tone="navy" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-[19px] font-bold tracking-[-0.025em] text-[var(--bw-ink)] group-hover:text-[var(--bw-primary)] transition-colors">1. Leads</h2>
            <span className="font-display font-mono-num text-[26px] font-bold text-[var(--bw-ink)]">{lc.totalLeads}</span>
          </div>
          <p className="text-[12px] text-[var(--bw-muted)] leading-relaxed">All incoming customer prospects across Website, Portals, WhatsApp &amp; Referrals.</p>
        </Link>

        <Link href="/os/mortgage-desk?tab=matcher" className="bw-card p-5 border-t-[3px] border-t-[var(--bw-gold)] hover:-translate-y-0.5 transition no-underline space-y-2.5 group">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
              <span className="grid size-5 place-items-center rounded-md bg-[#faf5e8] border border-[#e6d6aa] text-[#8a6518] font-mono-num text-[10px]">02</span>
              Advisory &amp; Structuring
            </span>
            <StatusPill label={`+${lc.todayEnquiries} Today`} tone="gold" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-[19px] font-bold tracking-[-0.025em] text-[var(--bw-ink)] group-hover:text-[var(--bw-gold-deep)] transition-colors">2. Enquiry</h2>
            <span className="font-display font-mono-num text-[26px] font-bold text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">{lc.totalEnquiries}</span>
          </div>
          <p className="text-[12px] text-[var(--bw-muted)] leading-relaxed">Interested leads in CBUAE DBR, Self-Employed CTO &amp; 3-bank product proposals.</p>
        </Link>

        <Link href="/os/coordinator" className="bw-card p-5 border-t-[3px] border-t-[var(--bw-primary)] hover:-translate-y-0.5 transition no-underline space-y-2.5 group">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
              <span className="grid size-5 place-items-center rounded-md bg-[#edf7f4] border border-[#c5e4da] text-[#0e6954] font-mono-num text-[10px]">03</span>
              Main Target Application
            </span>
            <StatusPill label={`+${lc.todayClientsLogins} Logins Today`} tone="emerald" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-[19px] font-bold tracking-[-0.025em] text-[var(--bw-ink)] group-hover:text-[var(--bw-primary)] transition-colors">3. Client (Case Logins)</h2>
            <span className="font-display font-mono-num text-[26px] font-bold text-[var(--bw-primary)]">{lc.totalClientsLogins}</span>
          </div>
          <p className="text-[12px] text-[var(--bw-muted)] leading-relaxed">
            Active bank applications with Co-Borrower parity · {lc.activatedPortalsCount} Client Portals active.
          </p>
        </Link>
      </section>

      {/* 4-Column Sovereign Institutional KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5" aria-label="Key mortgage numbers">
        <MetricTile
          label="Active Loan Book"
          value={fmtAed(data.kpis.loanBookAed, true)}
          hint={`${data.kpis.activeCasesCount} active client files`}
          tone="navy"
        />
        <MetricTile
          label="Expected Bank DSA"
          value={fmtAed(data.kpis.expectedDsaAed, true)}
          hint="Corporate bank payouts"
          tone="emerald"
        />
        <MetricTile
          label="Today's Case Logins"
          value={data.kpis.todayCaseLoginsCount ?? lc.todayClientsLogins}
          hint={`${data.kpis.todayNewLeadsCount ?? data.kpis.todayEnquiriesCount} new leads today`}
          tone="gold"
        />
        <MetricTile
          label="3M CBUAE EIBOR"
          value={`${Number(data.kpis.eibor3m || EIBOR_SNAPSHOT.latest.threeMonth).toFixed(3)}%`}
          hint="Live UAE benchmark"
        />
      </section>

      {/* OWNER & EXECUTIVE DAY-BY-DAY STRUCTURED OPERATIONS MATRIX */}
      <section className="bw-card overflow-hidden" aria-label="Day-by-day mortgage operations ledger">
        <div className="px-5 py-4 bg-[linear-gradient(166deg,rgba(255,255,255,0.10),transparent_46%),linear-gradient(135deg,#042c22_0%,#074637_50%,#0b5c48_100%)] text-white border-b border-[#d7b158]/35 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#ecd9a2]">
              {user?.isOwner ? 'Owner Day-by-Day Executive Ledger (All Company)' : 'My Day-by-Day Activity Ledger (Creator Scope)'}
            </div>
            <h2 className="font-display text-base font-extrabold text-white mt-0.5">
              Exact Day-by-Day Leads, Enquiries, Case Logins &amp; Stage Progression
            </h2>
          </div>
          <div className="inline-flex rounded-full bg-white/10 p-0.5 border border-white/15 text-[11px] font-bold">
            {(
              [
                ['today', 'Today'],
                ['7d', 'Last 7 Days'],
                ['14d', 'Last 14 Days'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setLedgerWindow(k)}
                className={`px-3 py-1 rounded-full cursor-pointer transition ${
                  ledgerWindow === k ? 'bg-[#d7b158] text-[#042c22]' : 'text-emerald-50 hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-xs">
            <thead>
              <tr className="bg-[var(--bw-soft)] text-[10px] uppercase tracking-wider text-[var(--bw-muted)] border-b border-[var(--bw-line)]">
                <th className="py-2.5 px-4 text-start font-bold">Dubai Date (GST)</th>
                <th className="py-2.5 px-3 text-center font-bold">1. New Leads</th>
                <th className="py-2.5 px-3 text-center font-bold">2. Enquiries</th>
                <th className="py-2.5 px-3 text-center font-bold text-[var(--bw-primary)]">3. Case Logins</th>
                <th className="py-2.5 px-3 text-center font-bold">Pre-Approval</th>
                <th className="py-2.5 px-3 text-center font-bold">Valuation</th>
                <th className="py-2.5 px-3 text-center font-bold">FOL</th>
                <th className="py-2.5 px-3 text-center font-bold">Dev NOC</th>
                <th className="py-2.5 px-3 text-center font-bold">Disbursed</th>
                <th className="py-2.5 px-3 text-center font-bold">Commission</th>
                <th className="py-2.5 px-4 text-end font-bold">Logged Volume</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--bw-line)] font-mono-num">
              {visibleLedgerRows.map((row: any) => (
                <tr key={row.date} className={row.isToday ? 'bg-[#faf5e8]/75 dark:bg-[var(--bw-gold-tint)] font-bold' : 'hover:bg-[var(--bw-soft)]/70'}>
                  <td className="py-2.5 px-4 font-sans">
                    <span className="font-bold text-[var(--bw-ink)]">{row.dayLabel}</span>{' '}
                    <span className="text-[10.5px] font-mono-num text-[var(--bw-muted)]">({row.date})</span>
                    {row.isToday && (
                      <span className="ms-2 px-2 py-0.5 rounded-full bg-[#063d30] text-[#ecd9a2] text-[9px] font-extrabold uppercase">
                        Today
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center">{row.newLeads}</td>
                  <td className="py-2.5 px-3 text-center text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)] font-bold">{row.enquiries}</td>
                  <td className="py-2.5 px-3 text-center text-[var(--bw-primary)] font-extrabold">{row.caseLogins}</td>
                  <td className="py-2.5 px-3 text-center">{row.preApprovals}</td>
                  <td className="py-2.5 px-3 text-center">{row.valuations}</td>
                  <td className="py-2.5 px-3 text-center">{row.folSigned}</td>
                  <td className="py-2.5 px-3 text-center">{row.developerNoc}</td>
                  <td className="py-2.5 px-3 text-center text-[var(--bw-primary)] font-bold">{row.disbursed}</td>
                  <td className="py-2.5 px-3 text-center">{row.commissions}</td>
                  <td className="py-2.5 px-4 text-end font-bold text-[var(--bw-ink)]">{fmtAed(row.loggedVolumeAed, true)}</td>
                </tr>
              ))}
              <tr className="bg-[var(--bw-panel)] text-white font-bold">
                <td className="py-2.5 px-4 font-sans text-[#ecd9a2]">Window Total ({visibleLedgerRows.length} day{visibleLedgerRows.length === 1 ? '' : 's'})</td>
                <td className="py-2.5 px-3 text-center">{ledgerTotals.newLeads}</td>
                <td className="py-2.5 px-3 text-center text-[#ecd9a2]">{ledgerTotals.enquiries}</td>
                <td className="py-2.5 px-3 text-center text-[#8adbc4]">{ledgerTotals.caseLogins}</td>
                <td className="py-2.5 px-3 text-center">{ledgerTotals.preApprovals}</td>
                <td className="py-2.5 px-3 text-center">{ledgerTotals.valuations}</td>
                <td className="py-2.5 px-3 text-center">{ledgerTotals.folSigned}</td>
                <td className="py-2.5 px-3 text-center">{ledgerTotals.developerNoc}</td>
                <td className="py-2.5 px-3 text-center text-[#8adbc4]">{ledgerTotals.disbursed}</td>
                <td className="py-2.5 px-3 text-center">{ledgerTotals.commissions}</td>
                <td className="py-2.5 px-4 text-end text-[#ecd9a2]">{fmtAed(ledgerTotals.loggedVolumeAed, true)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* OWNER-ONLY CREATOR ATTRIBUTION MATRIX (Every Staff Member's Isolated Portfolio) */}
      {user?.isOwner && (data.ownerCreatorBreakdown?.length ?? 0) > 0 && (
        <section className="bw-card overflow-hidden" aria-label="Owner staff creator breakdown">
          <div className="px-5 py-3.5 border-b border-[var(--bw-line)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bw-soft)]">
            <div>
              <h2 className="font-display text-sm font-extrabold text-[var(--bw-ink)]">
                Owner Desk: Staff-by-Staff Leads, Enquiries &amp; Client Case Logins
              </h2>
              <p className="text-[11px] text-[var(--bw-muted)]">
                Each Sales Advisor &amp; Coordinator sees only their own Clients/Logins; Owners (Warda &amp; Shabib) monitor every creator in real time.
              </p>
            </div>
            <Link href="/os/coordinator" className="text-xs font-extrabold text-[var(--bw-primary)] hover:underline inline-flex items-center gap-1">
              Inspect All Logins <ArrowRight size={13} />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-xs">
              <thead>
                <tr className="border-b border-[var(--bw-line)] text-[10px] uppercase tracking-wider text-[var(--bw-muted)]">
                  <th className="py-2.5 px-4 text-start font-bold">Creator / Advisor</th>
                  <th className="py-2.5 px-3 text-center font-bold">Leads</th>
                  <th className="py-2.5 px-3 text-center font-bold">Enquiries</th>
                  <th className="py-2.5 px-3 text-center font-bold">Client Case Logins</th>
                  <th className="py-2.5 px-3 text-center font-bold">Today Logins</th>
                  <th className="py-2.5 px-3 text-center font-bold">Pre-Approvals</th>
                  <th className="py-2.5 px-3 text-center font-bold">Disbursed</th>
                  <th className="py-2.5 px-3 text-center font-bold">Active Portals</th>
                  <th className="py-2.5 px-4 text-end font-bold">Loan Volume</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bw-line)] font-mono-num">
                {data.ownerCreatorBreakdown.map((m: any) => (
                  <tr key={m.userId} className="hover:bg-[var(--bw-soft)]/70">
                    <td className="py-2.5 px-4 font-sans">
                      <div className="font-bold text-[var(--bw-ink)]">{m.name}</div>
                      <div className="text-[10.5px] text-[var(--bw-muted)]">{m.role}</div>
                    </td>
                    <td className="py-2.5 px-3 text-center">{m.leadsCount}</td>
                    <td className="py-2.5 px-3 text-center">{m.enquiriesCount}</td>
                    <td className="py-2.5 px-3 text-center font-extrabold text-[var(--bw-primary)]">{m.caseLoginsCount}</td>
                    <td className="py-2.5 px-3 text-center">{m.todayLoginsCount}</td>
                    <td className="py-2.5 px-3 text-center">{m.preApprovalCount}</td>
                    <td className="py-2.5 px-3 text-center">{m.disbursedCount}</td>
                    <td className="py-2.5 px-3 text-center">{m.portalsActivated}</td>
                    <td className="py-2.5 px-4 text-end font-bold text-[var(--bw-ink)]">{fmtAed(m.loanVolumeAed, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Collapsible Needs Attention Disclosure */}
      {data.criticalAlerts?.length > 0 && (
        <details className="bw-disclosure" open>
          <summary>
            <span>Needs Attention Right Now</span>
            <span className="ms-auto px-2.5 py-0.5 rounded-full bg-[var(--bw-danger-tint)] text-[var(--bw-danger)] border border-[var(--bw-danger-line)] text-xs font-extrabold">
              {data.criticalAlerts.length}
            </span>
          </summary>
          <div className="grid md:grid-cols-2 border-t border-[var(--bw-line)] divide-y md:divide-y-0 md:divide-x divide-[var(--bw-line)]">
            {data.criticalAlerts.slice(0, 6).map((a: any) => (
              <div key={a.id} className="flex items-start gap-3 px-5 py-3.5 hover:bg-[var(--bw-hover)] text-xs">
                <AlertTriangle size={16} className="text-[var(--bw-danger)] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[var(--bw-ink)]">{a.title}</div>
                  <div className="text-[var(--bw-muted)] mt-0.5">{a.body}</div>
                </div>
              </div>
            ))}
          </div>
        </details>
      )}

      {/* 3-Column Overview: Sovereign Midnight Navy Portfolio + 12-Step Pipeline + Sovereign Loan Card */}
      <section className="grid lg:grid-cols-12 gap-5 items-start" aria-label="Mortgage wallet overview">
        <GlossyBlackCard className="lg:col-span-4 p-6 space-y-5" accent="gold">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-extrabold text-white">Mortgage Portfolio Summary</h2>
            <img src="/brand/betterway-icon.svg" alt="" aria-hidden className="size-8 object-contain" />
          </div>
          <dl className="divide-y divide-white/10">
            <div className="pb-4">
              <dt className="text-xs text-slate-400">Total Active Financed Volume</dt>
              <dd className="font-display text-3xl font-extrabold font-mono-num tracking-[-0.03em] text-white mt-1">
                {fmtAed(data.kpis.loanBookAed, true)}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-2 text-xs">
              <dt className="text-slate-300">Expected Bank DSA</dt>
              <dd className="font-display text-base font-extrabold font-mono-num text-[var(--bw-primary-bright)]">
                {fmtAed(data.kpis.expectedDsaAed, true)}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-2 text-xs">
              <dt className="text-slate-300">Active Mortgage Cases</dt>
              <dd className="font-display text-base font-extrabold font-mono-num text-white">{data.kpis.activeCasesCount}</dd>
            </div>
            <div className="pt-3 flex items-center justify-between gap-2 text-xs">
              <dt className="text-slate-300">Team Checked In Today</dt>
              <dd className="font-display text-base font-extrabold font-mono-num text-[var(--bw-gold-soft)]">
                {data.kpis.checkedInCount ?? 0} / {data.kpis.totalStaffCount ?? 9}
              </dd>
            </div>
          </dl>
        </GlossyBlackCard>

        <div className="lg:col-span-4 bw-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--bw-line)] flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-extrabold text-[var(--bw-ink)]">12-Step Mortgage Pipeline</h2>
              <p className="text-[11px] text-[var(--bw-muted)]">From 01 Enquiry to 12 Client Care</p>
            </div>
            <Link href="/os/pipeline" className="text-xs font-extrabold text-[var(--bw-primary)] hover:underline inline-flex items-center gap-1">
              Open <ArrowRight size={13} />
            </Link>
          </div>
          <div className="p-4 grid grid-cols-2 gap-2 max-h-[300px] overflow-y-auto">
            {(data.stageCounts ?? []).map((s: any) => (
              <Link
                key={s.code}
                href="/os/pipeline"
                className="p-3 rounded-xl bg-[var(--bw-soft)] hover:bg-[var(--bw-panel)] hover:text-white border border-[var(--bw-line)] hover:border-[var(--bw-primary-mid)]/50 transition group"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-[var(--bw-muted)] group-hover:text-slate-300">Step {s.order}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[var(--bw-panel)] group-hover:bg-[var(--bw-primary-mid)] text-[var(--bw-primary-bright)] group-hover:text-[var(--bw-panel)] font-mono-num font-extrabold">
                    {s.count}
                  </span>
                </div>
                <div className="text-xs font-extrabold mt-1 truncate">{s.label}</div>
              </Link>
            ))}
          </div>
        </div>

        <aside className="lg:col-span-4 space-y-4">
          <WalletLoanCard
            label="Bank DSA Commission Wallet"
            amount={fmtAed(data.kpis.expectedDsaAed, true)}
            subLabel="Corporate Bank Payouts · AED 0 Client Broker Fee"
            footerLeft="Betterway Mortgages LLC"
            footerHref={user?.isOwner ? '/os/executive?tab=commissions' : '/os/accounts'}
            footerLinkLabel="Open Ledger"
          />
          <section className="bw-card p-5 space-y-3">
            <h2 className="font-display text-sm font-extrabold text-[var(--bw-ink)]">Quick Shortcuts</h2>
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'New Lead', href: '/os/crm', icon: UserPlus },
                { label: 'Mortgage Desk', href: '/os/mortgage-desk', icon: Calculator },
                { label: 'Client Vault', href: '/os/vault', icon: FileLock2 },
                { label: 'Excel & Forms', href: '/os/utilities', icon: FileText },
                { label: 'Field GPS', href: '/os/field-gps', icon: MapPin },
                { label: 'All Apps', href: '/os', icon: LayoutGrid },
              ].map((s) => {
                const Icon = s.icon;
                return (
                  <Link
                    key={s.href}
                    href={s.href}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--bw-soft)] hover:bg-[var(--bw-panel)] text-[var(--bw-ink)] hover:text-[var(--bw-primary-bright)] border border-[var(--bw-line)] hover:border-[var(--bw-primary-mid)]/50 text-xs font-bold transition"
                  >
                    <Icon size={13} /> {s.label}
                  </Link>
                );
              })}
            </div>
          </section>
        </aside>
      </section>

      {/* Tasks Today + Team Task Board */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bw-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-extrabold">
                {selectedBoardMemberId
                  ? `${(data.teamTaskSummary ?? []).find((m: any) => m.userId === selectedBoardMemberId)?.name || 'Staff'}'s Tasks`
                  : `My Tasks Today (${(data.myTasks ?? []).filter((t: any) => t.status !== 'Done').length} open)`}
              </h3>
              <p className="text-[11px] text-[var(--bw-muted)]">Attach documents &amp; click Follow Up on any task for step-by-step tracking.</p>
            </div>
            {selectedBoardMemberId && (
              <button
                type="button"
                onClick={() => setSelectedBoardMemberId(null)}
                className="text-[11px] font-bold text-[var(--bw-primary)] hover:underline cursor-pointer"
              >
                Show My Tasks
              </button>
            )}
          </div>
          <form onSubmit={addTask} className="space-y-2.5">
            <div className="flex flex-wrap gap-2">
              <input
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Write a quick follow-up or bank RM task..."
                className="flex-1 min-w-[180px] h-10 px-3.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs outline-none focus:border-[var(--bw-primary)]"
              />
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as any)}
                className="h-10 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs font-semibold"
              >
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Normal">Normal</option>
              </select>
              <input
                type="date"
                value={taskDueDate}
                onChange={(e) => setTaskDueDate(e.target.value)}
                className="h-10 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs font-mono-num"
                title="Due date"
              />
              {canAssignTaskToOthers(user?.role) && (
                <select
                  value={taskAssignee}
                  onChange={(e) => setTaskAssignee(e.target.value)}
                  className="h-10 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs font-semibold"
                >
                  {(data.teamTaskSummary ?? []).map((m: any) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </select>
              )}
              <button type="submit" disabled={taskBusy} className="bw-btn bw-btn-obsidian text-xs">
                <Plus size={14} /> {taskBusy ? 'Saving...' : 'Add'}
              </button>
            </div>
            <AttachmentPicker
              files={taskFiles}
              onChange={setTaskFiles}
              label="Attach files to task (any format)"
              compact
            />
          </form>

          <div className="space-y-2.5 max-h-96 overflow-y-auto pe-1">
            {((selectedBoardMemberId
              ? (data.teamTasks ?? []).filter((t: any) => t.assigned_to === selectedBoardMemberId)
              : data.myTasks) ?? []).length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--bw-muted)]">No tasks assigned yet today.</div>
            ) : (
              ((selectedBoardMemberId
                ? (data.teamTasks ?? []).filter((t: any) => t.assigned_to === selectedBoardMemberId)
                : data.myTasks) ?? []).map((t: any) => {
                const lastFu = Array.isArray(t.followUps) && t.followUps.length > 0 ? t.followUps[0] : null;
                return (
                  <div key={t.id} className="p-3.5 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/70 space-y-2 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <button type="button" onClick={() => void toggleDone(t)} className="flex items-start gap-2.5 text-start cursor-pointer min-w-0 flex-1">
                        <CheckCircle2 size={17} className={`mt-0.5 shrink-0 ${t.status === 'Done' ? 'text-[var(--bw-primary)]' : 'text-[var(--bw-muted)]'}`} />
                        <div className="min-w-0">
                          <div className={t.status === 'Done' ? 'line-through text-[var(--bw-muted)]' : 'font-bold text-[var(--bw-ink)]'}>
                            {t.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10.5px] text-[var(--bw-muted)]">
                            {t.fromName && t.toName && (
                              <span>
                                <strong className="text-[var(--bw-body)]">{t.fromName}</strong> → <strong className="text-[var(--bw-body)]">{t.toName}</strong>
                              </span>
                            )}
                            {t.due_date && <span className="font-mono-num">· Due {t.due_date}</span>}
                            {t.followUpStage && t.followUpStage !== 'New' && (
                              <StatusPill
                                label={t.followUpStage}
                                tone={t.followUpStage === 'Done' ? 'emerald' : t.followUpStage === 'Escalated' ? 'red' : t.followUpStage === 'Waiting Client' ? 'gold' : 'navy'}
                              />
                            )}
                            {t.nextFollowUpDate && t.status !== 'Done' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] font-bold font-mono-num">
                                <CalendarClock size={10} /> Next: {t.nextFollowUpDate}{t.nextFollowUpTime ? ` ${t.nextFollowUpTime}` : ''}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <StatusPill label={t.priority} tone={t.priority === 'Critical' ? 'red' : t.priority === 'High' ? 'gold' : 'slate'} />
                        <button
                          type="button"
                          onClick={() => setActiveFollowUpTask(t)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--bw-panel)] hover:bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] text-[11px] font-bold cursor-pointer transition"
                        >
                          <MessageSquarePlus size={12} />
                          Follow Up{t.followUpCount > 0 ? ` (${t.followUpCount})` : ''}
                          {t.attachmentCount > 0 && (
                            <span className="inline-flex items-center gap-0.5 ms-0.5 text-[var(--bw-primary-bright)]">
                              <Paperclip size={10} />{t.attachmentCount}
                            </span>
                          )}
                        </button>
                      </div>
                    </div>

                    {lastFu && (
                      <div className="ps-6 text-[11px] text-[var(--bw-muted)] truncate">
                        <strong className="text-[var(--bw-ink)]">Last ({lastFu.channel}):</strong> {lastFu.outcome} — {lastFu.note}
                      </div>
                    )}

                    {Array.isArray(t.attachments) && t.attachments.length > 0 && (
                      <div className="ps-6">
                        <AttachmentChips attachments={t.attachments} compact />
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-6 bw-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-extrabold">Team Task Board</h3>
            <span className="text-[11px] text-[var(--bw-muted)]">Click a team member to inspect &amp; follow up</span>
          </div>
          <div className="divide-y divide-[var(--bw-line)]">
            {(data.teamTaskSummary ?? []).map((m: any) => (
              <button
                key={m.userId}
                type="button"
                onClick={() => setSelectedBoardMemberId(selectedBoardMemberId === m.userId ? null : m.userId)}
                className={`w-full py-2.5 px-2 -mx-2 rounded-xl flex items-center justify-between text-xs text-start transition cursor-pointer ${
                  selectedBoardMemberId === m.userId ? 'bg-[var(--bw-primary-tint)] dark:bg-[var(--bw-primary-tint)]' : 'hover:bg-[var(--bw-hover)]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <StaffAvatar name={m.name} avatarUrl={m.avatarUrl} initials={m.initials} size="sm" />
                  <div>
                    <div className="font-extrabold text-[var(--bw-ink)]">{m.name}</div>
                    <div className="text-[11px] text-[var(--bw-muted)]">{m.designation}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {m.criticalCount > 0 && <StatusPill label={`${m.criticalCount} Urgent`} tone="red" />}
                  <StatusPill label={`${m.openCount} Open`} tone="blue" />
                  <StatusPill label={`${m.doneCount} Done`} tone="emerald" />
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      <TaskFollowUpDrawer
        task={activeFollowUpTask}
        assigneeName={
          activeFollowUpTask
            ? (data.teamTaskSummary ?? []).find((m: any) => m.userId === activeFollowUpTask.assigned_to)?.name || user?.name
            : undefined
        }
        onClose={() => setActiveFollowUpTask(null)}
        onUpdated={async () => {
          invalidateApiCache('/api/v1/office/board');
          invalidateApiCache('/api/v1/tasks');
          invalidateApiCache('/api/v1/dashboard/overview');
          await reload();
        }}
      />

      {/* Assigned Clients Table */}
      <section className="bw-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--bw-line)] flex items-center justify-between">
          <h3 className="font-display text-sm font-extrabold flex items-center gap-2">
            <UserCheck size={16} className="text-[var(--bw-primary)]" /> Assigned Clients &amp; Referrals
          </h3>
          <Link href="/os/crm" className="text-xs font-extrabold text-[var(--bw-primary)] hover:underline">
            Open All Leads →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[680px]">
            <thead>
              <tr className="bg-[var(--bw-soft)] border-b border-[var(--bw-line)] text-[11px] font-bold text-[var(--bw-muted)]">
                <th className="py-3 px-4 text-start">Case Ref</th>
                <th className="py-3 px-4 text-start">Client Name</th>
                <th className="py-3 px-4 text-start">Phone (PDPL)</th>
                <th className="py-3 px-4 text-start">Source / Partner</th>
                <th className="py-3 px-4 text-end">Property Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--bw-line)]">
              {(data.assignedClients ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[var(--bw-muted)]">
                    No assigned clients yet. Log a new enquiry in Leads &amp; Vault.
                  </td>
                </tr>
              ) : (
                data.assignedClients.map((c: any) => (
                  <tr key={c.id} className="hover:bg-[var(--bw-hover)]">
                    <td className="py-3.5 px-4 font-mono-num font-extrabold text-[var(--bw-primary)]">{c.referenceCode}</td>
                    <td className="py-3.5 px-4 font-bold text-[var(--bw-ink)]">{c.contactName}</td>
                    <td className="py-3.5 px-4 font-mono-num text-[var(--bw-body)]">{c.phoneDisplay}</td>
                    <td className="py-3.5 px-4 text-[var(--bw-body)]">{c.sourceChannel} · {c.referrerName}</td>
                    <td className="py-3.5 px-4 text-end font-mono-num font-extrabold text-[var(--bw-ink)]">
                      {fmtAed(c.propertyPriceAed, true)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
