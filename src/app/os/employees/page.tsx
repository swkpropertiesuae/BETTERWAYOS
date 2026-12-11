'use client';

import { useUrlTab } from '@/lib/use-url-tab';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Banknote,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Contact,
  Download,
  FileBadge2,
  LogOut,
  MapPin,
  MessagesSquare,
  PhoneCall,
  Plane,
  QrCode,
  RefreshCw,
  Trophy,
  Users,
  Wifi,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed, PageHeader, StaffAvatar, StatusPill } from '@/components/os/UiKit';
import { SubFeatureTabs, type SubFeatureItem } from '@/components/os/SubFeatureTabs';
import { AttachmentPicker } from '@/components/os/AttachmentPicker';
import { uploadFilesToScope } from '@/lib/workspace/attachments-types';
import { BETTERWAY_EXTENSIONS, dialViaSip } from '@/lib/sip-store';
import { ExtraFormFields, ExtraTd, ExtraTh, useCustomRecords } from '@/components/office/CustomColumns';
import { FormCustomiser } from '@/components/office/FormCustomiser';
import { FixedQrScanner } from '@/components/os/FixedQrScanner';
import { OFFICIAL_OFFICE_WIFI } from '@/lib/attendance/office-network';

type EmployeesSubTab =
  | 'directory'
  | 'records'
  | 'qr_desk'
  | 'attendance_log'
  | 'leaves'
  | 'visas'
  | 'payroll'
  | 'leaderboard';

const EMPLOYEES_SUB_TABS: ReadonlyArray<SubFeatureItem<EmployeesSubTab>> = [
  { id: 'directory', num: '01', label: 'Team Directory', icon: Contact },
  { id: 'records', num: '02', label: 'Staff & HR Records', icon: Users },
  { id: 'qr_desk', num: '03', label: 'Reception QR Desk', icon: QrCode },
  { id: 'attendance_log', num: '04', label: 'Attendance Log', icon: Clock },
  { id: 'leaves', num: '05', label: 'Leave Requests', icon: Plane },
  { id: 'visas', num: '06', label: 'Visas & Emirates IDs', icon: FileBadge2 },
  { id: 'payroll', num: '07', label: 'Payroll (WPS)', icon: Banknote },
  { id: 'leaderboard', num: '08', label: 'Advisor Leaderboard', icon: Trophy },
];

interface StaffRow {
  id: string;
  emp_code: string;
  name: string;
  name_ar: string;
  email: string;
  phone: string;
  role: string;
  tier: string;
  designation: string;
  department: string;
  avatar_url: string;
  portrait_url: string;
  initials: string;
  specialties: string[];
  monthly_target_aed: number;
}

interface HrPayload {
  staff: StaffRow[];
  compliance: Array<Record<string, unknown>>;
  leaves: Array<Record<string, unknown>>;
  canManageHr: boolean;
}

interface QrTerminalPayload {
  token: string;
  qrDataUrl: string;
  staffBadgeToken?: string;
  staffBadgeQrDataUrl?: string;
  canOperateKiosk?: boolean;
  secondsRemaining: number;
  todayDubai: string;
  branch: Record<string, unknown> | null;
  events: Array<Record<string, unknown>>;
  dailyReports: Array<Record<string, unknown>>;
}

export default function EmployeesPage() {
  const { user, toast } = useOs();
  const [tab, setTab] = useUrlTab<EmployeesSubTab>(EMPLOYEES_SUB_TABS.map((t) => t.id), 'directory');
  const [hr, setHr] = useState<HrPayload | null>(null);
  const [qr, setQr] = useState<QrTerminalPayload | null>(null);
  const [screenTime, setScreenTime] = useState<{
    dateDubai: string;
    canViewTeam: boolean;
    teamToday: Array<{
      userId: string;
      userName: string;
      designation: string;
      activeSeconds: number;
      unlockCount: number;
      qrScanCount: number;
      currentlyLocked: boolean;
      checkInAt: string | null;
      lastSeenAt: string;
    }>;
  } | null>(null);
  const [countdown, setCountdown] = useState(20);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const staffC = useCustomRecords('page:hr_staff');
  const leaveC = useCustomRecords('page:hr_leaves');
  const visaC = useCustomRecords('page:hr_visas');
  const [dailyCloseFiles, setDailyCloseFiles] = useState<File[]>([]);
  const [leaveFiles, setLeaveFiles] = useState<File[]>([]);

  // Daily Close form
  const [callsMade, setCallsMade] = useState('18');
  const [enquiriesLogged, setEnquiriesLogged] = useState('5');
  const [casesProgressed, setCasesProgressed] = useState('3');
  const [summaryToday, setSummaryToday] = useState('Submitted 2 pre-approval packs & followed up on Dubai Hills valuation.');
  const [planTomorrow, setPlanTomorrow] = useState('Collect final payslips and book bank valuation for Oud Metha desk.');

  // Leave form
  const [leaveType, setLeaveType] = useState('Annual Leave');
  const [fromDate, setFromDate] = useState('2026-12-10');
  const [toDate, setToDate] = useState('2026-12-14');
  const [days, setDays] = useState('5');
  const [leaveReason, setLeaveReason] = useState('Family travel');

  const loadHr = useCallback(async () => {
    const r = await fetch('/api/v1/hr', { cache: 'no-store' });
    if (r.ok) setHr(await r.json());
  }, []);

  const loadScreenTime = useCallback(async () => {
    const r = await fetch('/api/v1/attendance/screen-time', { cache: 'no-store' }).catch(() => null);
    if (r?.ok) setScreenTime(await r.json());
  }, []);

  const loadQr = useCallback(async () => {
    try {
      const r = await fetch('/api/v1/attendance/qr-terminal', { cache: 'no-store' });
      if (r.ok) {
        const j = (await r.json()) as QrTerminalPayload;
        setQr(j);
        setCountdown(j.secondsRemaining || 20);
      } else {
        setCountdown(10);
      }
    } catch {
      setCountdown(10);
    }
  }, []);

  useEffect(() => {
    void loadHr();
    void loadQr();
    void loadScreenTime();
  }, [loadHr, loadQr, loadScreenTime]);

  useEffect(() => {
    const t = setInterval(() => setCountdown((prev) => (prev <= 1 ? 0 : prev - 1)), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (countdown === 0) void loadQr();
  }, [countdown, loadQr]);

  async function doQrCheckIn() {
    if (!qr?.token) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      let latitude: number | undefined;
      let longitude: number | undefined;
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        try {
          const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 6000 }),
          );
          latitude = Number(pos.coords.latitude.toFixed(6));
          longitude = Number(pos.coords.longitude.toFixed(6));
        } catch {
          if (qr.branch?.geofence_lock_enabled) {
            throw new Error('Location permission is required to verify Al Nasr Plaza Oud Metha GPS geofence.');
          }
        }
      }
      const r = await fetch('/api/v1/attendance/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qrToken: qr.token, latitude, longitude }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'QR Check-In failed');
      setNotice(`Checked in at Oud Metha Reception (${j.dubaiTimeStr}) & posted Check-In card to Betterway Inside #attendance-checkin!`);
      await loadQr();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Check-in failed');
    } finally {
      setBusy(false);
    }
  }

  async function submitDailyClose(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch('/api/v1/attendance/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'daily_close',
          callsMade: Number(callsMade),
          enquiriesLogged: Number(enquiriesLogged),
          casesProgressed: Number(casesProgressed),
          summaryToday,
          planTomorrow,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Daily Close failed');
      if (dailyCloseFiles.length > 0) {
        await uploadFilesToScope(dailyCloseFiles, 'daily-close', `${user?.id || 'staff'}-${Date.now()}`).catch(() => null);
      }
      setDailyCloseFiles([]);
      setNotice('Mandatory Daily Close Report submitted. Shift Check-Out is now unlocked.');
      await loadQr();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function doCheckOut() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch('/api/v1/attendance/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'checkout' }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Check-out blocked');
      setNotice(`Shift Checked Out cleanly at ${j.dubaiTimeStr}.`);
      await loadQr();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function submitLeave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch('/api/v1/hr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leaveType, fromDate, toDate, days: Number(days), reason: leaveReason }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Leave failed');
      await leaveC.commitDraft(j.leave?.id);
      if (leaveFiles.length > 0) {
        await uploadFilesToScope(leaveFiles, 'hr-leave', String(j.leave?.id || `lv-${Date.now()}`)).catch(() => null);
      }
      setLeaveFiles([]);
      setNotice('Leave request submitted for Owner / HR Manager approval.');
      await loadHr();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function decideLeave(leaveId: string, decision: 'Approved' | 'Rejected') {
    setError('');
    setNotice('');
    try {
      const r = await fetch('/api/v1/hr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'decide_leave', leaveId, decision }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const msg = j.error || 'Could not update leave request';
        setError(msg);
        toast(msg, 'err');
        return;
      }
      setNotice(`Leave request marked ${decision}.`);
      toast(`Leave request marked ${decision}.`);
      await loadHr();
    } catch {
      const msg = 'Network error updating leave request';
      setError(msg);
      toast(msg, 'err');
    }
  }

  const [wpsMonth, setWpsMonth] = useState('');
  useEffect(() => {
    setWpsMonth(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()).slice(0, 7));
  }, []);
  const activeWpsMonth = qr?.todayDubai?.slice(0, 7) || wpsMonth;

  const canExportMasterExcel = user?.role === 'OWNER' || user?.role === 'OFFICE_ADMIN';
  const leadership = (hr?.staff ?? []).filter((s) => s.role === 'OWNER');
  const teamMembers = (hr?.staff ?? []).filter((s) => s.role !== 'OWNER');
  const leaderboard = [...(hr?.staff ?? [])]
    .filter((s) => Number(s.monthly_target_aed) > 0)
    .sort((a, b) => Number(b.monthly_target_aed) - Number(a.monthly_target_aed));

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Team · Oud Metha 20s QR Attendance · Leave · Visas/EIDs · MOHRE WPS · Leaderboard"
        title="Employees &"
        accent="Live Attendance"
        subtitle="Full 8-module people & attendance suite for Betterway Mortgages LLC in Al Nasr Plaza, Oud Metha, Dubai."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/os/staff" className="bw-btn bw-btn-gold text-xs py-2 min-h-[36px] no-underline">
              <ClipboardCheck size={13} /> Dedicated Staff List &amp; Full HR
            </Link>
            <Link href="/os/roles-access" className="bw-btn bw-btn-outline text-xs py-2 min-h-[36px] no-underline">
              <Users size={13} /> Role &amp; Access Checklist
            </Link>
            <Link href="/os/inside" className="bw-btn bw-btn-obsidian text-xs py-2 min-h-[36px] no-underline">
              <MessagesSquare size={13} className="text-[var(--bw-primary-bright)]" /> Open #attendance-checkin
            </Link>
          </div>
        }
      />

      <SubFeatureTabs sectionTitle="Employees" items={EMPLOYEES_SUB_TABS} activeId={tab} onSelect={setTab} />

      {error && <div className="rounded-xl border border-[var(--bw-danger-line)]/40 bg-[var(--bw-danger-tint)] p-3 text-xs font-semibold text-[var(--bw-danger)]">{error}</div>}
      {notice && (
        <div className="rounded-xl border border-[var(--bw-primary-line)]/35 bg-[var(--bw-primary-tint)] p-3 text-xs font-semibold text-[var(--bw-primary-ink)] flex items-center gap-2">
          <CheckCircle2 size={14} /> {notice}
        </div>
      )}

      {/* 01 TEAM DIRECTORY */}
      {tab === 'directory' && (
        <div className="space-y-6">
          <div>
            <h2 className="text-xs font-extrabold uppercase tracking-[0.16em] text-[var(--bw-muted)] mb-3">
              Executive Leadership — Identical 100% Owner Authority
            </h2>
            <div className="grid md:grid-cols-2 gap-4">
              {leadership.map((m) => {
                const ext = BETTERWAY_EXTENSIONS.find((e) => e.userId === m.id);
                return (
                  <div key={m.id} className="bw-glossy-black overflow-hidden grid sm:grid-cols-5">
                    <div className="sm:col-span-2 bg-black/30">
                      <img src={m.portrait_url || m.avatar_url} alt={m.name} className="w-full h-56 sm:h-full object-cover object-top" />
                    </div>
                    <div className="sm:col-span-3 p-5 flex flex-col justify-between space-y-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[var(--bw-gold)]/20 text-[var(--bw-gold-soft)] border border-[var(--bw-gold)]/40">
                            {m.designation}
                          </span>
                          <span className="text-xs text-[var(--bw-gold-soft)] font-medium">{m.name_ar}</span>
                        </div>
                        <div className="font-display text-xl font-extrabold text-white">{m.name}</div>
                        <div className="text-xs text-[var(--bw-primary-bright)] font-mono-num">{m.emp_code} · {ext ? `SIP Ext ${ext.ext}` : 'Co-Owner'}</div>
                        <div className="flex flex-wrap gap-1.5 pt-2">
                          {(m.specialties ?? []).slice(0, 3).map((sp) => (
                            <span key={sp} className="px-2 py-0.5 rounded-lg bg-white/10 text-[10.5px] text-slate-200">{sp}</span>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/12">
                        {ext && (
                          <button
                            type="button"
                            onClick={() => {
                              dialViaSip({ number: `Ext ${ext.ext}`, name: m.name, category: 'Internal Ext', direction: 'INTERNAL' });
                              toast(`Calling ${m.name} on Ext ${ext.ext}`);
                            }}
                            className="px-3 py-1 rounded-full bg-[var(--bw-primary)] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <PhoneCall size={11} /> Call Ext {ext.ext}
                          </button>
                        )}
                        <Link href={`/os/inside?dm=${encodeURIComponent(m.id)}`} className="px-3 py-1 rounded-full bg-white/12 text-[var(--bw-gold-soft)] text-[11px] font-bold inline-flex items-center gap-1">
                          <MessagesSquare size={11} /> Message
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h2 className="text-xs font-extrabold uppercase tracking-[0.16em] text-[var(--bw-muted)] mb-3">
              Betterway Dubai Team — Managers, HR, IT &amp; Mortgage Advisors
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {teamMembers.map((m) => {
                const ext = BETTERWAY_EXTENSIONS.find((e) => e.userId === m.id);
                return (
                  <div key={m.id} className="bw-card overflow-hidden flex flex-col">
                    <div className="relative h-60 bg-slate-900 overflow-hidden">
                      <img src={m.portrait_url || m.avatar_url} alt={m.name} className="w-full h-full object-cover object-top" />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-4 text-white">
                        <div className="text-base font-extrabold">{m.name}</div>
                        <div className="text-xs text-[var(--bw-gold-soft)] font-semibold">{m.designation}</div>
                      </div>
                      <div className="absolute top-3 left-3"><StatusPill label={m.department} tone="navy" /></div>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-xs">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-mono-num font-bold text-[var(--bw-primary)]">{m.emp_code}</span>
                          {ext && <span className="font-mono-num text-[11px] font-bold text-[var(--bw-muted)]">Ext {ext.ext}</span>}
                        </div>
                        <div className="text-[var(--bw-muted)]">{m.email}</div>
                      </div>
                      <div className="flex items-center gap-2 pt-2 border-t border-[var(--bw-line)]">
                        {ext && (
                          <button
                            type="button"
                            onClick={() => dialViaSip({ number: `Ext ${ext.ext}`, name: m.name, category: 'Internal Ext', direction: 'INTERNAL' })}
                            className="flex-1 py-1.5 rounded-full bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <PhoneCall size={11} /> SIP Ext {ext.ext}
                          </button>
                        )}
                        <Link href={`/os/inside?dm=${encodeURIComponent(m.id)}`} className="flex-1 py-1.5 rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] font-bold inline-flex items-center justify-center gap-1">
                          <MessagesSquare size={11} /> Inside DM
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 02 STAFF & HR RECORDS */}
      {tab === 'records' && (
        <div className="bw-card p-5 space-y-4 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">Employee Legal Docs &amp; Full HR Salary Ledger (CRM Excel Standard)</h3>
              <p className="text-xs text-[var(--bw-muted)]">Joining Date, Labour Contract, NOC, Undertaking, Basic, Home Allowance, Transport, Other, Deduction, Airfare &amp; Leave Salary.</p>
            </div>
            <span className="ms-auto">
              <FormCustomiser
                form="page:hr_staff"
                builtIns={[
                  { key: 'join', label: 'Joining date' },
                  { key: 'docs', label: 'Labour · NOC · Undertaking' },
                  { key: 'basic', label: 'Basic' },
                  { key: 'allow', label: 'Allowances' },
                  { key: 'other', label: 'WPS Routing' },
                  { key: 'total', label: 'Total salary' },
                  { key: 'airfare', label: 'EOSB Gratuity' },
                ]}
              />
            </span>
            {canExportMasterExcel && (
              <a href="/api/v1/utilities/master-backup-excel" className="bw-btn bw-btn-obsidian text-xs py-1.5 min-h-[34px]">
                <Download size={13} className="text-[var(--bw-primary-bright)]" /> Export HR Excel
              </a>
            )}
          </div>
          <table className="w-full text-[11.5px] min-w-[1060px]">
            <thead>
              <tr className="bg-[var(--bw-panel)] text-white text-[10px] uppercase tracking-wider">
                <th className="py-2.5 px-3 text-start">Employee &amp; Designation</th>
                {staffC.show('join') && <th className="py-2.5 px-2.5 text-start">Joining Date</th>}
                {staffC.show('docs') && <th className="py-2.5 px-2.5 text-center">Labour · NOC · Undertaking</th>}
                {staffC.show('basic') && <th className="py-2.5 px-2.5 text-end">Basic</th>}
                {staffC.show('allow') && <th className="py-2.5 px-2.5 text-end">Allowances</th>}
                {staffC.show('other') && <th className="py-2.5 px-2.5 text-end">WPS Routing</th>}
                {staffC.show('total') && <th className="py-2.5 px-2.5 text-end">Total Salary</th>}
                {staffC.show('airfare') && <th className="py-2.5 px-2.5 text-end">EOSB Gratuity</th>}
                <ExtraTh c={staffC} className="py-2.5 px-2.5 text-start" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--bw-line)]">
              {(hr?.staff ?? []).map((s) => {
                const comp = (hr?.compliance ?? []).find((c) => String(c.user_id) === s.id);
                const basic = comp?.basic_salary_aed !== undefined ? Number(comp.basic_salary_aed) : null;
                const allowances = comp?.allowances_aed !== undefined ? Number(comp.allowances_aed) : null;
                const eosb = comp?.eosb_gratuity_aed !== undefined ? Number(comp.eosb_gratuity_aed) : null;
                const total = basic !== null && allowances !== null ? basic + allowances : null;
                return (
                  <tr key={s.id} className="hover:bg-[var(--bw-hover)]">
                    <td className="py-2.5 px-3">
                      <div className="font-bold">{s.name}</div>
                      <div className="text-[10.5px] text-[var(--bw-muted)]">{s.designation} · {s.emp_code}</div>
                    </td>
                    {staffC.show('join') && <td className="py-2.5 px-2.5 font-mono-num">{comp?.join_date ? String(comp.join_date) : '—'}</td>}
                    {staffC.show('docs') && <td className="py-2.5 px-2.5 text-center">
                      <StatusPill label={comp?.mohre_labour_card ? `MOHRE ${String(comp.mohre_labour_card)}` : 'On File'} tone="emerald" />
                    </td>}
                    {staffC.show('basic') && <td className="py-2.5 px-2.5 text-end font-mono-num">{basic !== null ? fmtAed(basic) : 'Restricted'}</td>}
                    {staffC.show('allow') && <td className="py-2.5 px-2.5 text-end font-mono-num">{allowances !== null ? fmtAed(allowances) : 'Restricted'}</td>}
                    {staffC.show('other') && <td className="py-2.5 px-2.5 text-end font-mono-num">{comp?.wps_routing_code ? String(comp.wps_routing_code) : '—'}</td>}
                    {staffC.show('total') && <td className="py-2.5 px-2.5 text-end font-mono-num font-extrabold text-[var(--bw-emerald)]">{total !== null ? fmtAed(total) : 'HR / Owner Only'}</td>}
                    {staffC.show('airfare') && <td className="py-2.5 px-2.5 text-end font-mono-num text-[var(--bw-muted)]">{eosb !== null ? `EOSB ${fmtAed(eosb)}` : '—'}</td>}
                    <ExtraTd c={staffC} id={s.id} className="py-2.5 px-2.5" />
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 03 RECEPTION QR DESK */}
      {tab === 'qr_desk' && (
        <div className="space-y-5">
          <div className="grid lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5 bw-glossy-black p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <QrCode size={16} className="text-[var(--bw-gold-soft)]" />
                  <h2 className="font-display text-sm font-extrabold text-white">Oud Metha Reception QR</h2>
                </div>
                <span className="font-mono-num text-xs px-2.5 py-0.5 rounded-full bg-[var(--bw-primary-bright)]/15 text-[var(--bw-primary-bright)] border border-[var(--bw-primary-bright)]/35">
                  Rotates in {countdown}s
                </span>
              </div>
              <div className="bg-white rounded-2xl p-4 flex items-center justify-center">
                {qr?.qrDataUrl ? <img src={qr.qrDataUrl} alt="Oud Metha Office Rotating QR" className="w-52 h-52" /> : <div className="w-52 h-52 flex items-center justify-center text-slate-400 text-xs">Loading QR…</div>}
              </div>
              <div className="text-[11px] text-slate-300 space-y-1">
                <div className="flex items-center gap-1.5"><MapPin size={12} className="text-[var(--bw-gold-soft)]" /> Office 603, Umm Hurair 2 / Oud Metha, Dubai</div>
                <div className="flex items-center gap-1.5"><Wifi size={12} className="text-[var(--bw-primary-bright)]" /> Locked Wi-Fi: <strong>{String(qr?.branch?.wifi_ssid || OFFICIAL_OFFICE_WIFI.ssid)}</strong> ({OFFICIAL_OFFICE_WIFI.lanCidr}) · Geofence {String(qr?.branch?.geofence_radius_m || OFFICIAL_OFFICE_WIFI.geofenceRadiusM)}m</div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" disabled={busy} onClick={doQrCheckIn} className="bw-btn bw-btn-primary text-xs py-2.5">1-Click QR Check-In</button>
                <button type="button" onClick={() => void loadQr()} className="rounded-full bg-white/10 hover:bg-white/20 text-white py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
                  <RefreshCw size={12} /> Refresh
                </button>
              </div>
              <div className="pt-2 border-t border-white/12 flex flex-wrap gap-2">
                <Link href="/os/qr-scanner" className="flex-1 text-center rounded-xl bg-[var(--bw-gold)] text-[#070E1A] py-2 text-[11px] font-extrabold no-underline">
                  Open Full-Screen Kiosk →
                </Link>
                <Link href="/os/inside" className="flex-1 text-center rounded-xl bg-white/10 text-white py-2 text-[11px] font-bold no-underline">
                  #attendance-checkin
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <FixedQrScanner
                canOperateKiosk={Boolean(qr?.canOperateKiosk)}
                defaultMode={qr?.canOperateKiosk ? 'kiosk_badge_scan' : 'self_qr'}
                onVerified={(res) => {
                  setNotice(`Verified ${res.staffName} at ${res.dubaiTimeStr}`);
                  void loadQr();
                }}
              />
              {qr?.staffBadgeQrDataUrl && (
                <div className="bw-card p-4 flex items-center gap-4 text-xs">
                  <div className="bg-white rounded-xl p-1.5 border border-[var(--bw-line)] shrink-0">
                    <img src={qr.staffBadgeQrDataUrl} alt="Personal Staff Badge QR" className="w-20 h-20" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-gold-ink)]">Personal Reception Badge QR</div>
                    <div className="font-extrabold text-sm">{user?.name} ({user?.empCode})</div>
                    <p className="text-[11px] text-[var(--bw-muted)]">
                      Show this signed QR badge at the fixed Oud Metha Reception Kiosk or USB scanner for instant attendance verification.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 04 ATTENDANCE LOG */}
      {tab === 'attendance_log' && (
        <div className="space-y-5">
          {/* OS Screen Time & QR Unlock Usage Analytics */}
          <div className="bw-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="m-0 text-sm font-extrabold flex items-center gap-1.5">
                  <Clock size={15} className="text-[var(--bw-primary)]" /> OS Screen Time &amp; QR Unlock Usage ({screenTime?.dateDubai || qr?.todayDubai})
                </h3>
                <p className="m-0 text-[11px] text-[var(--bw-muted)]">
                  Automatically tracked from QR Check-In, every OS unlock, and active foreground workspace time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadScreenTime()}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 py-1 text-[11px] font-bold cursor-pointer"
              >
                <RefreshCw size={11} /> Refresh
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="text-left text-[var(--bw-muted)] border-b border-[var(--bw-line)]">
                    <th className="py-2 pr-3">Staff</th>
                    <th className="py-2 pr-3">Active Screen Time</th>
                    <th className="py-2 pr-3">Unlocks</th>
                    <th className="py-2 pr-3">QR Scans</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(screenTime?.teamToday ?? []).map((row) => {
                    const hrs = Math.floor(row.activeSeconds / 3600);
                    const mins = Math.floor((row.activeSeconds % 3600) / 60);
                    const dur = hrs > 0 ? `${hrs}h ${String(mins).padStart(2, '0')}m` : `${mins}m ${row.activeSeconds % 60}s`;
                    return (
                      <tr key={row.userId} className="border-b border-[var(--bw-line)]/60">
                        <td className="py-2 pr-3">
                          <div className="font-bold">{row.userName}</div>
                          <div className="text-[10.5px] text-[var(--bw-muted)]">{row.designation}</div>
                        </td>
                        <td className="py-2 pr-3 font-mono-num font-extrabold text-[var(--bw-primary)]">{dur}</td>
                        <td className="py-2 pr-3 font-mono-num">{row.unlockCount}</td>
                        <td className="py-2 pr-3 font-mono-num">{row.qrScanCount}</td>
                        <td className="py-2">
                          <StatusPill label={row.currentlyLocked ? 'Locked' : 'Active'} tone={row.currentlyLocked ? 'gold' : 'emerald'} />
                        </td>
                      </tr>
                    );
                  })}
                  {(screenTime?.teamToday.length ?? 0) === 0 && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-[var(--bw-muted)]">
                        Screen-time sessions will appear here after check-in or unlock.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bw-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold">Today&apos;s Live Attendance Feed ({qr?.todayDubai})</h3>
              <button type="button" disabled={busy} onClick={doCheckOut} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-warning-line)]/40 bg-[var(--bw-warning)]/10 text-[var(--bw-warning)] px-3 py-1.5 text-xs font-bold cursor-pointer">
                <LogOut size={13} /> Shift Check-Out
              </button>
            </div>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {(qr?.events ?? []).map((ev) => {
                const u = ev.users as { name?: string; avatar_url?: string } | null;
                return (
                  <div key={String(ev.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--bw-line)] px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2.5">
                      <StaffAvatar name={u?.name || String(ev.emp_code)} avatarUrl={u?.avatar_url} initials={String(ev.emp_code).slice(-2)} size="sm" />
                      <div>
                        <div className="font-bold">{u?.name || String(ev.emp_code)}</div>
                        <div className="text-[11px] text-[var(--bw-muted)]">{String(ev.note || ev.source)}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusPill label={String(ev.event_kind)} tone={String(ev.event_kind) === 'CHECK_IN' ? 'emerald' : 'navy'} />
                      <span className="font-mono-num font-bold text-[11px]">{String(ev.dubai_time_str)}</span>
                    </div>
                  </div>
                );
              })}
              {(qr?.events.length ?? 0) === 0 && <div className="py-8 text-center text-xs text-[var(--bw-muted)]">No check-ins recorded yet today.</div>}
            </div>
          </div>

          <form onSubmit={submitDailyClose} className="lg:col-span-5 bw-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold flex items-center gap-1.5"><ClipboardCheck size={15} className="text-[var(--bw-primary)]" /> Mandatory Daily Close</h3>
              <StatusPill label="Before Check-Out" tone="gold" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div><label className="text-[10px] font-bold uppercase text-[var(--bw-muted)]">Calls</label><input type="number" value={callsMade} onChange={(e) => setCallsMade(e.target.value)} className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-2.5 py-1.5" /></div>
              <div><label className="text-[10px] font-bold uppercase text-[var(--bw-muted)]">Enquiries</label><input type="number" value={enquiriesLogged} onChange={(e) => setEnquiriesLogged(e.target.value)} className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-2.5 py-1.5" /></div>
              <div><label className="text-[10px] font-bold uppercase text-[var(--bw-muted)]">Progressed</label><input type="number" value={casesProgressed} onChange={(e) => setCasesProgressed(e.target.value)} className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-2.5 py-1.5" /></div>
            </div>
            <textarea rows={2} value={summaryToday} onChange={(e) => setSummaryToday(e.target.value)} className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] p-2.5 text-xs" required />
            <textarea rows={2} value={planTomorrow} onChange={(e) => setPlanTomorrow(e.target.value)} className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] p-2.5 text-xs" required />
            <AttachmentPicker files={dailyCloseFiles} onChange={setDailyCloseFiles} label="Attach EOD Report Proof / Call Sheet" compact />
            <button disabled={busy} className="bw-btn bw-btn-obsidian w-full text-xs">Submit Daily Close &amp; Unlock Check-Out</button>
          </form>
        </div>
        </div>
      )}

      {/* 05 LEAVE REQUESTS */}
      {tab === 'leaves' && (
        <div className="grid lg:grid-cols-3 gap-5">
          <form onSubmit={submitLeave} className="bw-card p-5 space-y-3">
            <h3 className="text-sm font-extrabold flex items-center gap-2">Apply for UAE MOHRE Leave
              <span className="ms-auto">
                <FormCustomiser form="page:hr_leaves" builtIns={[{ key: 'days', label: 'Days' }, { key: 'reason', label: 'Reason' }, { key: 'attachments', label: 'Attachments' }, { key: 'dates', label: 'Dates column' }]} />
              </span>
            </h3>
            <select value={leaveType} onChange={(e) => setLeaveType(e.target.value)} className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-3 py-2 text-xs">
              <option value="Annual Leave">Annual Leave (UAE 30-day statutory)</option>
              <option value="Medical Leave">Medical Leave</option>
              <option value="Off Day">Off / Unpaid Leave</option>
              <option value="Emergency Leave">Emergency Leave</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-2.5 py-2 text-xs" />
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-2.5 py-2 text-xs" />
            </div>
            {leaveC.show('days') && <input type="number" value={days} onChange={(e) => setDays(e.target.value)} placeholder="Days" className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-3 py-2 text-xs" />}
            {leaveC.show('reason') && <input value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} placeholder="Reason" className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-3 py-2 text-xs" />}
            <ExtraFormFields c={leaveC} />
            {leaveC.show('attachments') && <AttachmentPicker files={leaveFiles} onChange={setLeaveFiles} label="Attach Medical Note / Flight Ticket / Proof" compact />}
            <button disabled={busy} className="bw-btn bw-btn-obsidian w-full text-xs">Submit Leave Request</button>
          </form>

          <div className="lg:col-span-2 bw-card p-5 overflow-x-auto space-y-3">
            <h3 className="text-sm font-extrabold">Leave Requests ({hr?.leaves.length ?? 0})</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[var(--bw-muted)] border-b border-[var(--bw-line)]">
                  <th className="py-2 pr-3">Employee</th>
                  <th className="py-2 pr-3">Type</th>
                  {leaveC.show('dates') && <th className="py-2 pr-3">Dates</th>}
                  <th className="py-2 pr-3">Status</th>
                  <ExtraTh c={leaveC} className="py-2 pr-3" />
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {(hr?.leaves ?? []).map((lv) => {
                  const u = lv.users as { name?: string } | null;
                  return (
                    <tr key={String(lv.id)} className="border-b border-[var(--bw-line)]/60">
                      <td className="py-2 pr-3 font-semibold">{u?.name || String(lv.user_id)}</td>
                      <td className="py-2 pr-3">{String(lv.leave_type)} ({String(lv.days)}d)</td>
                      {leaveC.show('dates') && <td className="py-2 pr-3 font-mono-num text-[11px]">{String(lv.from_date)} → {String(lv.to_date)}</td>}
                      <td className="py-2 pr-3"><StatusPill label={String(lv.status)} tone={String(lv.status) === 'Approved' ? 'emerald' : String(lv.status) === 'Rejected' ? 'red' : 'gold'} /></td>
                      <ExtraTd c={leaveC} id={String(lv.id)} className="py-2 pr-3" />
                      <td className="py-2">
                        {(user?.role === 'OWNER' || user?.role === 'HR_MANAGER') && String(lv.status) === 'Pending' && (
                          <div className="flex gap-1.5">
                            <button type="button" onClick={() => void decideLeave(String(lv.id), 'Approved')} className="px-2 py-0.5 rounded-lg bg-[var(--bw-primary)] text-white text-[10px] font-bold cursor-pointer">Approve</button>
                            <button type="button" onClick={() => void decideLeave(String(lv.id), 'Rejected')} className="px-2 py-0.5 rounded-lg bg-[var(--bw-danger)] text-white text-[10px] font-bold cursor-pointer">Reject</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 06 VISAS & EMIRATES IDS */}
      {tab === 'visas' && (() => {
        const complianceRows = hr?.compliance ?? [];
        const expiringCount = complianceRows.filter((comp) => {
          const visaExp = comp.visa_expiry ? String(comp.visa_expiry) : '';
          const eidExp = comp.emirates_id_expiry ? String(comp.emirates_id_expiry) : '';
          return [visaExp, eidExp].some((d) => {
            const ms = Date.parse(d);
            return Number.isFinite(ms) && ms - Date.now() < 60 * 86_400_000;
          });
        }).length;
        return (
        <div className="bw-card p-5 space-y-4 overflow-x-auto text-xs">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-extrabold">UAE Visas, Emirates IDs &amp; Passport Renewal Radar</h3>
              <p className="text-[11px] text-[var(--bw-muted)]">Automated 60-day expiry warnings for GDRFA Dubai residence visas and Emirates IDs.</p>
            </div>
            <span className="flex items-center gap-2">
              <FormCustomiser form="page:hr_visas" builtIns={[{ key: 'eid', label: 'Emirates ID' }, { key: 'visa', label: 'Residence visa no.' }, { key: 'validity', label: 'Validity' }]} />
              <StatusPill
                label={
                  complianceRows.length === 0
                    ? 'No Records'
                    : expiringCount > 0
                      ? `${expiringCount} Renew <60d`
                      : '100% Valid'
                }
                tone={complianceRows.length === 0 ? 'slate' : expiringCount > 0 ? 'gold' : 'emerald'}
              />
            </span>
          </div>
          <table className="w-full min-w-[780px]">
            <thead>
              <tr className="bg-[var(--bw-panel)] text-white text-[10px] uppercase">
                <th className="py-2.5 px-3 text-start">Employee</th>
                {visaC.show('eid') && <th className="py-2.5 px-3 text-start">Emirates ID</th>}
                {visaC.show('visa') && <th className="py-2.5 px-3 text-start">Residence Visa / MOHRE Card</th>}
                {visaC.show('validity') && <th className="py-2.5 px-3 text-start">Validity</th>}
                <th className="py-2.5 px-3 text-start">Status</th>
                <ExtraTh c={visaC} className="py-2.5 px-3 text-start" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--bw-line)]">
              {complianceRows.map((comp) => {
                const staffMatch = (hr?.staff ?? []).find((s) => s.id === String(comp.user_id));
                const visaExp = comp.visa_expiry ? String(comp.visa_expiry) : '—';
                const eidExp = comp.emirates_id_expiry ? String(comp.emirates_id_expiry) : '—';
                const expSoon = [visaExp, eidExp].some((d) => {
                  const ms = Date.parse(d);
                  return Number.isFinite(ms) && ms - Date.now() < 60 * 86_400_000;
                });
                return (
                  <tr key={String(comp.user_id)}>
                    <td className="py-2.5 px-3 font-bold">
                      {staffMatch?.name || String(comp.user_id)}{' '}
                      <span className="text-[var(--bw-muted)] font-normal">({staffMatch?.emp_code || 'Staff'})</span>
                    </td>
                    {visaC.show('eid') && <td className="py-2.5 px-3 font-mono-num">{comp.emirates_id_no ? String(comp.emirates_id_no) : 'On File'}</td>}
                    {visaC.show('visa') && (
                      <td className="py-2.5 px-3 font-mono-num">
                        {comp.visa_number
                          ? String(comp.visa_number)
                          : comp.mohre_labour_card
                            ? String(comp.mohre_labour_card)
                            : 'On File'}
                      </td>
                    )}
                    {visaC.show('validity') && <td className="py-2.5 px-3 font-mono-num">EID: {eidExp} · Visa: {visaExp}</td>}
                    <td className="py-2.5 px-3">
                      <StatusPill label={expSoon ? 'Renew <60d' : 'Active'} tone={expSoon ? 'gold' : 'emerald'} />
                    </td>
                    <ExtraTd c={visaC} id={String(comp.user_id)} className="py-2.5 px-3" />
                  </tr>
                );
              })}
              {complianceRows.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[var(--bw-muted)]">
                    No HR compliance records accessible for this account.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        );
      })()}

      {/* 07 PAYROLL (WPS) */}
      {tab === 'payroll' && (
        <div className="bw-card p-6 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-extrabold">UAE MOHRE Wage Protection System (WPS .SIF Payroll)</h2>
              <p className="text-[11px] text-[var(--bw-muted)]">Generates Central Bank compliant EDR + SCR fixed-format `.SIF` file for corporate bank upload.</p>
            </div>
            {hr?.canManageHr && (
              <a href={`/api/v1/hr${activeWpsMonth ? `?wpsPeriod=${encodeURIComponent(activeWpsMonth)}` : '?wpsPeriod=current'}`} className="bw-btn bw-btn-obsidian text-xs">
                <Download size={14} className="text-[var(--bw-primary-bright)]" /> Download MOHRE WPS .SIF{activeWpsMonth ? ` (${activeWpsMonth})` : ''}
              </a>
            )}
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)]"><div className="text-[10px] uppercase text-[var(--bw-muted)] font-bold">Pay Period</div><div className="font-mono-num text-lg font-extrabold" suppressHydrationWarning>{activeWpsMonth || '—'}</div></div>
            <div className="p-4 rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)]"><div className="text-[10px] uppercase text-[var(--bw-muted)] font-bold">Active Payroll Seats</div><div className="font-mono-num text-lg font-extrabold">{hr?.staff.length ?? 0} Staff</div></div>
            <div className="p-4 rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)]"><div className="text-[10px] uppercase text-[var(--bw-muted)] font-bold">WPS Compliance</div><div className="font-mono-num text-lg font-extrabold text-[var(--bw-primary)]">MOHRE Ready</div></div>
          </div>
        </div>
      )}

      {/* 08 ADVISOR LEADERBOARD */}
      {tab === 'leaderboard' && (
        <div className="bw-card p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-extrabold flex items-center gap-1.5">
                <Trophy size={15} className="text-[var(--bw-gold)]" /> Betterway Mortgage Advisor Leaderboard
              </h2>
              <p className="text-[11px] text-[var(--bw-muted)]">Monthly mortgage volume targets, pre-approval speed &amp; closing performance across Dubai desks.</p>
            </div>
            <StatusPill label="Live 2026 Targets" tone="gold" />
          </div>
          <div className="space-y-2.5">
            {leaderboard.map((adv, rank) => (
              <div key={adv.id} className="p-4 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className={`size-8 rounded-full flex items-center justify-center font-mono-num font-extrabold text-xs ${rank === 0 ? 'bg-[var(--bw-gold)] text-[var(--bw-ink)]' : 'bg-[var(--bw-panel)] text-[var(--bw-primary-bright)]'}`}>
                    #{rank + 1}
                  </span>
                  <StaffAvatar name={adv.name} avatarUrl={adv.avatar_url} initials={adv.initials} size="sm" />
                  <div>
                    <div className="font-extrabold text-sm">{adv.name}</div>
                    <div className="text-[11px] text-[var(--bw-muted)]">{adv.designation} · {adv.department}</div>
                  </div>
                </div>
                <div className="text-end font-mono-num">
                  <div className="text-[10px] text-[var(--bw-muted)] uppercase">Monthly Loan Target</div>
                  <div className="font-extrabold text-sm text-[var(--bw-primary)]">{fmtAed(adv.monthly_target_aed, true)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
