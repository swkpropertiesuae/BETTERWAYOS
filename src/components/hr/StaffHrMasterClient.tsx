'use client';
/* eslint-disable @next/next/no-html-link-for-pages -- the CSV export link downloads a file, it is not a page */

import { loadHeaderLinePrefs } from '@/lib/workspace/exporters';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Banknote,
  Briefcase,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Clock,
  Download,
  FileBadge2,
  FileText,
  Laptop,
  Lock,
  Mail,
  PhoneCall,
  Plane,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { ResponsiveSidebarDrawer } from '@/components/os/ResponsiveSidebarDrawer';
import { fmtAed, GlossyBlackCard, MetricTile, PageHeader, StaffAvatar, StatusPill } from '@/components/os/UiKit';
import type { UserRole } from '@/lib/domain/types';
import {
  ALL_ROLES,
  getRoleMeta,
  PERMISSION_CATALOG,
  PERMISSION_MODULES,
  type HrDocumentStatus,
  type PermissionKey,
  type StaffComplianceExpiryAlert,
  type StaffHrMasterRecord,
} from '@/lib/hr/staff-master-types';

type EnrichedStaffRow = StaffHrMasterRecord & {
  effectivePermissions: Record<PermissionKey, boolean>;
  grantedPermissionsCount: number;
  totalPermissionsCount: number;
  overrideCount: number;
  expiryAlerts: StaffComplianceExpiryAlert[];
  hasUrgentExpiry: boolean;
  hrDocVerifiedCount: number;
  hrDocApplicableCount: number;
  hrDocCompletionPct: number;
};

interface StaffMasterApiResponse {
  staff: EnrichedStaffRow[];
  canManageHr: boolean;
  canManageRoleAccess: boolean;
  canViewSalaries: boolean;
  summary: {
    totalStaff: number;
    activeStaff: number;
    expiringDocsCount: number;
    avgHrDocCompletionPct: number;
    monthlyGrossPayrollAed: number | null;
    totalEosbLiabilityAed: number | null;
  };
}

type DossierTab = 'identity' | 'immigration' | 'compensation' | 'leaves' | 'documents' | 'assets_log' | 'access';

const inp =
  'w-full h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)] disabled:opacity-60';
const ta =
  'w-full p-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)] disabled:opacity-60';
const num = (v: string) => Math.max(0, Number(v) || 0);

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function printStaffDossierPdf(s: EnrichedStaffRow) {
  if (typeof window === 'undefined') return;
  const grantedPerms = PERMISSION_CATALOG.filter((p) => s.effectivePermissions[p.key]);
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Staff HR Master Dossier — ${escapeHtml(s.empCode)} ${escapeHtml(s.fullName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #070e1a; margin: 26px; font-size: 11.5px; line-height: 1.45; }
    .hdr { display: flex; justify-content: space-between; border-bottom: 2px solid #042c22; padding-bottom: 12px; margin-bottom: 16px; }
    .brand { font-size: 17px; font-weight: 800; color: #042c22; }
    .sub { font-size: 10.5px; color: #5b6472; }
    .badge { background: #faf5e8; border: 1px solid #d7b158; border-radius: 8px; padding: 8px 12px; text-align: right; }
    h2 { font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.08em; color: #042c22; border-bottom: 1px solid #dde3ea; padding-bottom: 3px; margin: 14px 0 8px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    th, td { border: 1px solid #dde3ea; padding: 5px 8px; text-align: left; }
    th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; width: 22%; }
    .pill { display: inline-block; padding: 2px 6px; border-radius: 10px; background: #edf7f4; color: #042c22; font-weight: 700; font-size: 10px; margin: 2px; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div class="brand">BETTERWAY MORTGAGES LLC · DUBAI — COMPLETE STAFF HR DOSSIER</div>
      <div class="sub">${loadHeaderLinePrefs().showHeaderAddress !== false ? 'Al Nasr Plaza, Oud Metha, Dubai · ' : ''}UAE MOHRE &amp; WPS Compliant Personnel File</div>
    </div>
    <div class="badge">
      <div style="font-family:monospace;font-size:14px;font-weight:800;">${escapeHtml(s.empCode)}</div>
      <div class="sub">${escapeHtml(s.employmentStatus)} · ${escapeHtml(getRoleMeta(s.role).label)}</div>
    </div>
  </div>

  <h2>1. Identity &amp; Employment Profile</h2>
  <table>
    <tr><th>Full Name</th><td>${escapeHtml(s.fullName)} (${escapeHtml(s.nameAr)})</td><th>Designation / Dept</th><td>${escapeHtml(s.designation)} · ${escapeHtml(s.department)}</td></tr>
    <tr><th>Official Email</th><td>${escapeHtml(s.email)}</td><th>Mobile / SIP</th><td>${escapeHtml(s.phone)} · Ext ${escapeHtml(s.sipExtension)}</td></tr>
    <tr><th>Nationality / DOB</th><td>${escapeHtml(s.nationality)} · ${escapeHtml(s.dateOfBirth || '—')}</td><th>Reporting Manager</th><td>${escapeHtml(s.reportingManager)}</td></tr>
    <tr><th>Joining Date</th><td>${escapeHtml(s.joinDate)}</td><th>Contract</th><td>${escapeHtml(s.contractType)} (Expires ${escapeHtml(s.contractExpiryDate)})</td></tr>
    <tr><th>Work Shift</th><td>${escapeHtml(s.workShift)} (Off: ${escapeHtml(s.weeklyOff)})</td><th>Notice Period</th><td>${s.noticePeriodDays} days</td></tr>
  </table>

  <h2>2. UAE Immigration, Visa, Emirates ID &amp; MOHRE</h2>
  <table>
    <tr><th>Passport</th><td>${escapeHtml(s.passportNo)} (Exp: ${escapeHtml(s.passportExpiryDate || '—')})</td><th>Emirates ID</th><td>${escapeHtml(s.emiratesIdNo)} (Exp: ${escapeHtml(s.emiratesIdExpiryDate || '—')})</td></tr>
    <tr><th>UAE Visa</th><td>${escapeHtml(s.visaNumber)} · Sponsor: ${escapeHtml(s.visaSponsor)} (Exp: ${escapeHtml(s.visaExpiryDate || '—')})</td><th>MOHRE Labour Card</th><td>${escapeHtml(s.mohreLabourCardNo)} (Exp: ${escapeHtml(s.labourCardExpiryDate || '—')})</td></tr>
    <tr><th>Medical Insurance</th><td>${escapeHtml(s.medicalInsuranceProvider)} · ${escapeHtml(s.medicalPolicyNo)} (Exp: ${escapeHtml(s.medicalExpiryDate || '—')})</td><th>ILOE / RERA</th><td>ILOE: ${escapeHtml(s.iloeCertNo)} (${escapeHtml(s.iloeExpiryDate || '—')})${s.reraBrokerCardNo ? ` · RERA: ${escapeHtml(s.reraBrokerCardNo)}` : ''}</td></tr>
  </table>

  <h2>3. Compensation, WPS Bank &amp; Leave Balances</h2>
  <table>
    <tr><th>Monthly Salary</th><td>${s.compensationRedacted ? 'Restricted (HR / Owner Only)' : `Basic AED ${Number(s.basicSalaryAed ?? 0).toLocaleString()} + Housing ${Number(s.housingAllowanceAed ?? 0).toLocaleString()} + Transport ${Number(s.transportAllowanceAed ?? 0).toLocaleString()} + Other ${Number((s.phoneAllowanceAed ?? 0) + (s.otherAllowanceAed ?? 0)).toLocaleString()} = Net AED ${Number(s.netSalaryAed ?? 0).toLocaleString()}`}</td><th>EOSB Gratuity</th><td>${s.compensationRedacted ? 'Restricted' : `AED ${Number(s.eosbGratuityAed ?? 0).toLocaleString()}`}</td></tr>
    <tr><th>WPS Bank / IBAN</th><td>${s.compensationRedacted ? 'Restricted' : `${escapeHtml(s.bankName || '—')} · ${escapeHtml(s.iban || '—')} (${escapeHtml(s.wpsRoutingCode || '—')})`}</td><th>Annual Leave</th><td>Quota ${s.annualLeaveQuotaDays}d · Taken ${s.annualLeaveTakenDays}d · Remaining ${s.annualLeaveRemainingDays}d</td></tr>
    <tr><th>Emergency Contact</th><td colspan="3">${escapeHtml(s.emergencyContact.name)} (${escapeHtml(s.emergencyContact.relationship)}) · ${escapeHtml(s.emergencyContact.phone)}</td></tr>
  </table>

  <h2>4. HR Legal &amp; Onboarding Document Checklist (${s.hrDocVerifiedCount}/${s.hrDocApplicableCount} Verified)</h2>
  <table>
    ${s.hrDocuments
      .map(
        (d) =>
          `<tr><th style="width:45%">${escapeHtml(d.name)}</th><td><strong>${escapeHtml(d.status)}</strong>${d.fileName ? ` · ${escapeHtml(d.fileName)}` : ''}${d.verifiedBy ? ` · Verified by ${escapeHtml(d.verifiedBy)}` : ''}</td></tr>`,
      )
      .join('')}
  </table>

  <h2>5. Active Role &amp; Access Permissions (${grantedPerms.length}/${PERMISSION_CATALOG.length})</h2>
  <div>${grantedPerms.map((p) => `<span class="pill">✓ ${escapeHtml(p.label)}</span>`).join('')}</div>
</body>
</html>`;
  const w = window.open('', '_blank', 'width=940,height=780');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 250);
}

export function StaffHrMasterClient() {
  const { toast } = useOs();
  const [data, setData] = useState<StaffMasterApiResponse | null>(null);
  const [roleDefaultsMap, setRoleDefaultsMap] = useState<Record<UserRole, Record<PermissionKey, boolean>> | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [expiryOnly, setExpiryOnly] = useState(false);

  // Add Staff Form
  const [addOpen, setAddOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newStaff, setNewStaff] = useState({
    fullName: '',
    nameAr: '',
    email: '',
    phone: '+971 50 ',
    role: 'ADVISOR' as UserRole,
    designation: 'Mortgage Advisor',
    department: 'Sales & Business Development',
    reportingManager: 'Daniel Xavier',
    nationality: 'UAE Resident',
    joinDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()),
    basicSalaryAed: 10_000,
    housingAllowanceAed: 2_500,
    transportAllowanceAed: 1_200,
    monthlyTargetAed: 12_000_000,
    commissionSplitPct: 40,
    visaSponsor: 'Betterway Mortgages LLC',
    passportNo: '',
    emiratesIdNo: '',
    iban: '',
  });

  const pathname = usePathname() || '/os/staff';
  const router = useRouter();
  const searchParams = useSearchParams();

  // Selected Staff 360° Dossier Drawer / Separate Page mode
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [staffPageMode, setStaffPageMode] = useState(false);
  const [activeTab, setActiveTab] = useState<DossierTab>('identity');
  const [saving, setSaving] = useState(false);

  // Editable draft for selected staff
  const [draft, setDraft] = useState<EnrichedStaffRow | null>(null);
  const [accessDraft, setAccessDraft] = useState<Record<PermissionKey, boolean>>({} as Record<PermissionKey, boolean>);

  // Add Asset / Appraisal / HR Note sub-forms
  const [assetForm, setAssetForm] = useState({
    item: '',
    category: 'Laptop / IT' as 'Laptop / IT' | 'Mobile / SIM' | 'Access Card' | 'Parking / Vehicle' | 'Other',
    serialOrTag: '',
    issuedDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()),
    condition: 'New' as 'Good' | 'New' | 'Needs Service' | 'Returned',
  });
  const [appraisalForm, setAppraisalForm] = useState({
    date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()),
    period: 'FY 2026 Review',
    rating: 'Exceeds Expectations' as 'Exceeds Expectations' | 'Meets Expectations' | 'Developing' | 'Needs Improvement',
    summary: '',
    incrementAed: 0,
  });
  const [hrNoteForm, setHrNoteForm] = useState({
    kind: 'Appreciation' as 'Appreciation' | 'Coaching' | 'Warning' | 'Promotion' | 'General',
    note: '',
  });

  const loadAll = useCallback(async () => {
    try {
      const [sr, rr] = await Promise.all([
        fetch('/api/v1/hr/staff-master', { cache: 'no-store' }),
        fetch('/api/v1/hr/role-access', { cache: 'no-store' }).catch(() => null),
      ]);
      if (sr.ok) {
        const d = (await sr.json()) as StaffMasterApiResponse;
        setData(d);
      }
      if (rr?.ok) {
        const rd = (await rr.json()) as { rolePermissions?: Record<UserRole, Record<PermissionKey, boolean>> };
        if (rd.rolePermissions) setRoleDefaultsMap(rd.rolePermissions);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // URL deep-link support (?staffId=...&tab=...&view=page)
  useEffect(() => {
    const sid = searchParams?.get('staffId');
    const tb = searchParams?.get('tab') as DossierTab | null;
    const qView = searchParams?.get('view');
    if (sid) {
      setSelectedId(sid);
      setStaffPageMode(qView === 'page');
    } else if (qView !== 'page') {
      setStaffPageMode(false);
    }
    if (tb && ['identity', 'immigration', 'compensation', 'leaves', 'documents', 'assets_log', 'access'].includes(tb)) {
      setActiveTab(tb);
    }
  }, [searchParams]);

  const selected = useMemo(
    () => (data?.staff ?? []).find((s) => s.id === selectedId) ?? null,
    [data, selectedId],
  );

  const lastSyncedSelectedKeyRef = useRef<string>('');
  useEffect(() => {
    if (!selected) {
      lastSyncedSelectedKeyRef.current = '';
      setDraft(null);
      return;
    }
    const key = `${selected.id}:${selected.updatedAt ?? ''}`;
    if (key === lastSyncedSelectedKeyRef.current) return;
    lastSyncedSelectedKeyRef.current = key;
    setDraft(selected);
    setAccessDraft({ ...selected.effectivePermissions });
  }, [selected]);

  const departments = useMemo(() => {
    const set = new Set((data?.staff ?? []).map((s) => s.department).filter(Boolean));
    return Array.from(set).sort();
  }, [data]);

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.staff ?? []).filter((s) => {
      if (deptFilter !== 'ALL' && s.department !== deptFilter) return false;
      if (roleFilter !== 'ALL' && s.role !== roleFilter) return false;
      if (statusFilter !== 'ALL' && s.employmentStatus !== statusFilter) return false;
      if (expiryOnly && !s.hasUrgentExpiry) return false;
      if (!q) return true;
      return [
        s.empCode,
        s.fullName,
        s.nameAr,
        s.email,
        s.phone,
        s.designation,
        s.department,
        s.role,
        s.nationality,
        s.passportNo,
        s.emiratesIdNo,
        s.mohreLabourCardNo,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [data, search, deptFilter, roleFilter, statusFilter, expiryOnly]);

  const createStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const r = await fetch('/api/v1/hr/staff-master', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newStaff),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(out.error || 'Could not create staff HR record', 'err');
        return;
      }
      toast(`Onboarded ${out.staff?.fullName} (${out.staff?.empCode}) with full HR dossier & role access defaults!`);
      setAddOpen(false);
      setNewStaff((prev) => ({ ...prev, fullName: '', nameAr: '', email: '', passportNo: '', emiratesIdNo: '', iban: '' }));
      await loadAll();
      if (out.staff?.id) {
        setSelectedId(out.staff.id);
        setActiveTab('identity');
      }
    } finally {
      setCreating(false);
    }
  };

  const patchStaff = async (payload: Record<string, unknown>, okMsg: string): Promise<boolean> => {
    if (!selected) return false;
    setSaving(true);
    try {
      const r = await fetch(`/api/v1/hr/staff-master/${encodeURIComponent(selected.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(out.error || 'Unable to save HR update', 'err');
        return false;
      }
      toast(okMsg);
      await loadAll();
      return true;
    } finally {
      setSaving(false);
    }
  };

  const saveStaffAccessChecklist = async (resetToRoleDefault = false) => {
    if (!selected || !draft) return;
    setSaving(true);
    try {
      const r = await fetch('/api/v1/hr/role-access', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'STAFF',
          staffId: selected.id,
          role: draft.role,
          overrides: accessDraft,
          resetToRoleDefault,
        }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(out.error || 'Could not update staff access checklist', 'err');
        return;
      }
      toast(
        resetToRoleDefault
          ? `Reset ${selected.fullName}'s access checklist to ${getRoleMeta(draft.role).label} role defaults.`
          : `Saved individual Role & Access Checklist for ${selected.fullName}!`,
      );
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const canManageHr = Boolean(data?.canManageHr);
  const canManageAccess = Boolean(data?.canManageRoleAccess);
  const canViewSalaries = Boolean(data?.canViewSalaries);
  const sum = data?.summary;

  const isStaffSeparatePage = Boolean(staffPageMode && selected && draft);
  const closeStaffView = () => {
    setSelectedId(null);
    if (staffPageMode) {
      setStaffPageMode(false);
      router.replace(pathname);
    }
  };

  return (
    <div className="space-y-5">
      {!isStaffSeparatePage && (
      <>
      <PageHeader
        eyebrow="Dedicated Staff Master Directory · Complete UAE HR Dossier · Role & Access Checklist"
        title="Staff Master List &"
        accent="Complete HR Records"
        subtitle="Every staff member's complete UAE HR dossier — identity, contracts, visas, Emirates IDs, MOHRE, medical, ILOE, compensation, WPS bank, EOSB gratuity, leave balances, 14-item legal document checklist, assets, appraisals & individual Role & Access permissions."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/os/roles-access" className="bw-btn bw-btn-gold text-xs min-h-[36px] no-underline">
              <CheckSquare size={14} /> Role &amp; Access Checklist <ArrowRight size={13} />
            </Link>
            {canViewSalaries && (
              <a href="/api/v1/hr/staff-master?format=csv" className="bw-btn bw-btn-outline text-xs min-h-[36px] no-underline">
                <Download size={13} /> Export Full HR CSV
              </a>
            )}
            {canManageHr && (
              <button
                type="button"
                onClick={() => setAddOpen((v) => !v)}
                className="bw-btn bw-btn-obsidian text-xs min-h-[36px]"
              >
                <UserPlus size={14} /> {addOpen ? 'Close Onboarding Form' : 'Onboard New Staff'}
              </button>
            )}
          </div>
        }
      />

      {/* Executive HR KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile
          label="Total Registered Staff"
          value={`${sum?.activeStaff ?? 0} / ${sum?.totalStaff ?? 0}`}
          hint="Active Dubai personnel"
          tone="navy"
        />
        <MetricTile
          label="HR Legal Docs Verified"
          value={`${sum?.avgHrDocCompletionPct ?? 100}%`}
          hint="14-item onboarding & MOHRE pack"
          tone="emerald"
        />
        <MetricTile
          label="Expiry Alerts (<60 Days)"
          value={sum?.expiringDocsCount ?? 0}
          hint="Passport · EID · Visa · Medical · ILOE"
          tone="gold"
        />
        <MetricTile
          label="Monthly Gross Payroll"
          value={sum?.monthlyGrossPayrollAed != null ? fmtAed(sum.monthlyGrossPayrollAed, true) : 'HR / Owner Only'}
          hint={
            sum?.totalEosbLiabilityAed != null
              ? `EOSB Gratuity Accrual ${fmtAed(sum.totalEosbLiabilityAed, true)}`
              : 'Confidential compensation'
          }
          tone="default"
        />
      </div>

      {/* Onboard New Staff Form */}
      {addOpen && canManageHr && (
        <form onSubmit={createStaff} className="bw-card p-5 space-y-4 border-t-2 border-t-[var(--bw-gold)]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--bw-line)]">
            <div>
              <h2 className="font-display text-base font-extrabold text-[var(--bw-ink)] flex items-center gap-2">
                <UserPlus size={16} className="text-[var(--bw-primary)]" /> Onboard New Staff Member (Creates Complete HR Dossier &amp; 14-Doc Checklist)
              </h2>
              <p className="text-xs text-[var(--bw-muted)] m-0">
                Automatically assigns an Employee Code (BW-0XX), SIP extension, role access checklist defaults, and all 14 UAE HR legal document slots.
              </p>
            </div>
            <button type="button" onClick={() => setAddOpen(false)} className="size-8 rounded-full bg-[var(--bw-soft)] flex items-center justify-center cursor-pointer border-0">
              <X size={14} />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="font-bold">Full Legal Name *</span>
              <input required value={newStaff.fullName} onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })} placeholder="Full Name per Passport" className={inp} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Arabic Name</span>
              <input value={newStaff.nameAr} onChange={(e) => setNewStaff({ ...newStaff, nameAr: e.target.value })} placeholder="الاسم بالعربية" className={inp} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Official Betterway Email *</span>
              <input required type="email" value={newStaff.email} onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })} placeholder="name@betterwaymortgages.com" className={inp} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">UAE Mobile / WhatsApp *</span>
              <input required value={newStaff.phone} onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })} placeholder="+971 50 ..." className={inp} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Corporate Role (Access Profile) *</span>
              <select value={newStaff.role} onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value as UserRole })} className={inp}>
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {getRoleMeta(r).label} ({r})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold">Designation *</span>
              <input required value={newStaff.designation} onChange={(e) => setNewStaff({ ...newStaff, designation: e.target.value })} className={inp} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Department *</span>
              <input required value={newStaff.department} onChange={(e) => setNewStaff({ ...newStaff, department: e.target.value })} className={inp} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Reporting Manager</span>
              <input value={newStaff.reportingManager} onChange={(e) => setNewStaff({ ...newStaff, reportingManager: e.target.value })} className={inp} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Joining Date</span>
              <input type="date" value={newStaff.joinDate} onChange={(e) => setNewStaff({ ...newStaff, joinDate: e.target.value })} className={`${inp} font-mono-num`} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Nationality</span>
              <input value={newStaff.nationality} onChange={(e) => setNewStaff({ ...newStaff, nationality: e.target.value })} className={inp} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Passport Number</span>
              <input value={newStaff.passportNo} onChange={(e) => setNewStaff({ ...newStaff, passportNo: e.target.value })} className={`${inp} font-mono-num`} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Emirates ID</span>
              <input value={newStaff.emiratesIdNo} onChange={(e) => setNewStaff({ ...newStaff, emiratesIdNo: e.target.value })} placeholder="784-XXXX-XXXXXXX-X" className={`${inp} font-mono-num`} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Basic Salary (AED)</span>
              <input type="number" value={newStaff.basicSalaryAed} onChange={(e) => setNewStaff({ ...newStaff, basicSalaryAed: num(e.target.value) })} className={`${inp} font-mono-num`} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Housing Allowance (AED)</span>
              <input type="number" value={newStaff.housingAllowanceAed} onChange={(e) => setNewStaff({ ...newStaff, housingAllowanceAed: num(e.target.value) })} className={`${inp} font-mono-num`} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Transport Allowance (AED)</span>
              <input type="number" value={newStaff.transportAllowanceAed} onChange={(e) => setNewStaff({ ...newStaff, transportAllowanceAed: num(e.target.value) })} className={`${inp} font-mono-num`} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">WPS IBAN</span>
              <input value={newStaff.iban} onChange={(e) => setNewStaff({ ...newStaff, iban: e.target.value })} placeholder="AE..." className={`${inp} font-mono-num`} />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--bw-line)]">
            <button type="button" onClick={() => setAddOpen(false)} className="bw-btn bw-btn-outline text-xs">Cancel</button>
            <button type="submit" disabled={creating} className="bw-btn bw-btn-obsidian text-xs px-5">
              <Plus size={14} /> {creating ? 'Creating HR Dossier…' : 'Create Complete Staff HR File'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Bar */}
      <div className="bw-card p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[240px]">
          <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Name, Emp Code (BW-001), Role, Email, Emirates ID, Passport, or MOHRE Card..."
            className={`${inp} ps-9`}
          />
        </div>
        <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className={`${inp} !w-auto min-w-[160px]`}>
          <option value="ALL">All Departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as 'ALL' | UserRole)} className={`${inp} !w-auto min-w-[160px]`}>
          <option value="ALL">All 7 Roles</option>
          {ALL_ROLES.map((r) => (
            <option key={r} value={r}>{getRoleMeta(r).label}</option>
          ))}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${inp} !w-auto min-w-[140px]`}>
          <option value="ALL">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Probation">Probation</option>
          <option value="On Leave">On Leave</option>
          <option value="Notice Period">Notice Period</option>
          <option value="Resigned">Resigned</option>
        </select>
        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--bw-ink)] cursor-pointer px-2">
          <input type="checkbox" checked={expiryOnly} onChange={(e) => setExpiryOnly(e.target.checked)} />
          Expiry Alerts Only
        </label>
      </div>

      {/* Dedicated Master Staff HR Table */}
      <div className="bw-card overflow-x-auto">
        <table className="w-full min-w-[1160px] text-xs">
          <thead>
            <tr className="bg-[var(--bw-panel)] text-white text-[10px] uppercase tracking-wider">
              <th className="py-3 px-4 text-start font-bold">Staff · Emp Code</th>
              <th className="py-3 px-3 text-start font-bold">Role · Dept &amp; Manager</th>
              <th className="py-3 px-3 text-start font-bold">Contact &amp; SIP</th>
              <th className="py-3 px-3 text-start font-bold">Joined · Contract</th>
              <th className="py-3 px-3 text-start font-bold">UAE Visa / EID / Compliance</th>
              <th className="py-3 px-3 text-start font-bold">HR Docs (14)</th>
              <th className="py-3 px-3 text-end font-bold">Net Salary / EOSB</th>
              <th className="py-3 px-3 text-center font-bold">Access Checklist</th>
              <th className="py-3 px-4 text-end font-bold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--bw-line)]">
            {loading ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-[var(--bw-muted)]">Loading Staff HR Master Directory…</td>
              </tr>
            ) : filteredStaff.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-[var(--bw-muted)]">No staff records match your current filter.</td>
              </tr>
            ) : (
              filteredStaff.map((s) => {
                const urgentAlerts = s.expiryAlerts.filter(
                  (a) => a.severity === 'EXPIRED' || a.severity === 'EXPIRING_30D' || a.severity === 'EXPIRING_60D',
                );
                return (
                  <tr key={s.id} className="hover:bg-[var(--bw-soft)]/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <StaffAvatar name={s.fullName} avatarUrl={s.avatarUrl} initials={s.initials} size="sm" />
                        <div>
                          <div className="font-extrabold text-[var(--bw-ink)] flex items-center gap-1.5">
                            {s.fullName}
                            <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[var(--bw-soft)] border border-[var(--bw-line)] text-[var(--bw-primary)]">
                              {s.empCode}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-[var(--bw-muted)]">{s.nameAr} · {s.nationality}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <StatusPill
                        label={getRoleMeta(s.role).label}
                        tone={s.role === 'OWNER' ? 'gold' : s.role === 'OPERATIONS_MANAGER' || s.role === 'TEAM_MANAGER' ? 'navy' : 'ongoing'}
                      />
                      <div className="text-[10.5px] text-[var(--bw-muted)] mt-1">
                        {s.department} · Reports: <strong>{s.reportingManager}</strong>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-mono-num text-[11px] font-semibold text-[var(--bw-ink)]">{s.email}</div>
                      <div className="text-[10.5px] text-[var(--bw-muted)] font-mono-num">{s.phone} · Ext {s.sipExtension}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5">
                        <StatusPill label={s.employmentStatus} tone={s.employmentStatus === 'Active' ? 'emerald' : s.employmentStatus === 'Probation' ? 'gold' : 'alert'} />
                      </div>
                      <div className="text-[10.5px] text-[var(--bw-muted)] font-mono-num mt-1">
                        Joined {s.joinDate} · Leave {s.annualLeaveRemainingDays}d left
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      {urgentAlerts.length > 0 ? (
                        <div className="space-y-1">
                          {urgentAlerts.slice(0, 2).map((al) => (
                            <div key={al.field} className="text-[10.5px] font-bold text-red-700 dark:text-red-300 flex items-center gap-1">
                              <AlertTriangle size={11} /> {al.label}: {al.severity === 'EXPIRED' ? 'EXPIRED' : `${al.daysRemaining}d`}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <StatusPill label="All Statutory Valid" tone="emerald" />
                          <div className="text-[10px] font-mono-num text-[var(--bw-muted)]">
                            Visa Exp: {s.visaExpiryDate || '—'}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-mono-num font-extrabold text-[var(--bw-ink)]">
                        {s.hrDocVerifiedCount} / {s.hrDocApplicableCount} ({s.hrDocCompletionPct}%)
                      </div>
                      <div className="w-24 h-1.5 rounded-full bg-[var(--bw-soft)] overflow-hidden mt-1 border border-[var(--bw-line)]">
                        <div
                          className="h-full bg-[#042c22]"
                          style={{ width: `${s.hrDocCompletionPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-3 text-end font-mono-num">
                      {s.compensationRedacted ? (
                        <span className="text-[10.5px] text-[var(--bw-muted)]">HR / Owner Only</span>
                      ) : (
                        <>
                          <div className="font-extrabold text-[var(--bw-ink)]">
                            {Number(s.netSalaryAed ?? 0) > 0 ? fmtAed(Number(s.netSalaryAed)) : 'Partner Draw'}
                          </div>
                          <div className="text-[10px] text-[var(--bw-primary)]">
                            EOSB: {fmtAed(Number(s.eosbGratuityAed ?? 0))}
                          </div>
                        </>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(s.id);
                          setActiveTab('access');
                        }}
                        className="px-2.5 py-1 rounded-full bg-[var(--bw-soft)] border border-[var(--bw-line-strong)] hover:border-[var(--bw-primary)] text-[11px] font-mono-num font-extrabold text-[var(--bw-ink)] cursor-pointer"
                        title="Open Staff Individual Access Checklist"
                      >
                        {s.grantedPermissionsCount}/{s.totalPermissionsCount}
                        {s.overrideCount > 0 ? ` (${s.overrideCount} custom)` : ''}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(s.id);
                            setActiveTab('identity');
                          }}
                          className="bw-btn bw-btn-obsidian text-[11px] min-h-[30px] px-3 py-1"
                        >
                          Full HR Dossier
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      </>
      )}

      {/* 360° Complete Staff HR Dossier & Individual Role Access Drawer / Separate Page */}
      <ResponsiveSidebarDrawer
        open={Boolean(selected && draft)}
        onClose={closeStaffView}
        mode={isStaffSeparatePage ? 'page' : 'drawer'}
        onSwitchToDrawer={() => {
          setStaffPageMode(false);
          router.replace(pathname);
        }}
        dedicatedHref={
          selected
            ? `${pathname}?staffId=${encodeURIComponent(selected.id)}&tab=${encodeURIComponent(activeTab)}&view=page`
            : undefined
        }
        dedicatedLabel="Separate Page"
        backLabel={isStaffSeparatePage ? 'Back to Staff List' : 'Back'}
        ariaLabel="Staff Complete HR Dossier & Access Checklist"
        maxWidthClass="max-w-4xl"
        zIndexClass="z-[115]"
        eyebrow={
          selected ? (
            <>
              <span className="font-mono-num font-extrabold">{selected.empCode}</span>
              <span>·</span>
              <span>{getRoleMeta(selected.role).label}</span>
              <span>·</span>
              <span>{selected.department}</span>
            </>
          ) : null
        }
        title={selected ? `${selected.fullName} (${selected.nameAr})` : ''}
        headerActions={
          selected ? (
            <button
              type="button"
              onClick={() => printStaffDossierPdf(selected)}
              className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-white px-2.5 h-8 text-[11px] font-bold cursor-pointer shrink-0 transition whitespace-nowrap"
            >
              <Printer size={12} /> <span className="hidden sm:inline">Print PDF</span>
            </button>
          ) : undefined
        }
        subHeader={
          selected && draft ? (
            <div className="px-3.5 sm:px-5 py-2.5 bg-[var(--bw-soft)] border-b border-[var(--bw-line)] flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'identity' as const, label: '1. Identity & Employment', icon: UserCheck },
                  { id: 'immigration' as const, label: '2. Visa, EID & MOHRE', icon: FileBadge2 },
                  { id: 'compensation' as const, label: '3. Salary, WPS & EOSB', icon: Banknote },
                  { id: 'leaves' as const, label: '4. Leave & Shift', icon: Plane },
                  { id: 'documents' as const, label: `5. HR Docs (${selected.hrDocVerifiedCount}/${selected.hrDocApplicableCount})`, icon: ClipboardCheck },
                  { id: 'assets_log' as const, label: '6. Emergency, Assets & Log', icon: Laptop },
                  { id: 'access' as const, label: `7. Access Checklist (${selected.grantedPermissionsCount}/${selected.totalPermissionsCount})`, icon: ShieldCheck },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 cursor-pointer transition ${
                      active
                        ? 'bg-[#070e1a] text-[#ecd9a2] border-[#d7b158]'
                        : 'bg-[var(--bw-card)] text-[var(--bw-body)] border-[var(--bw-line-strong)] hover:border-[var(--bw-primary)]'
                    }`}
                  >
                    <Icon size={12} /> {t.label}
                  </button>
                );
              })}
            </div>
          ) : undefined
        }
      >
        {selected && draft && (
          <div className="p-4 sm:p-5 space-y-4 text-xs">

            {/* ==================== TAB 1: IDENTITY & EMPLOYMENT ==================== */}
            {activeTab === 'identity' && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 space-y-3">
                  <div className="font-extrabold text-sm text-[var(--bw-ink)] flex items-center gap-1.5">
                    <UserCheck size={15} className="text-[var(--bw-primary)]" /> Personal Identity &amp; Contact Information
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    <label className="space-y-1"><span className="font-bold">Full Legal Name</span><input disabled={!canManageHr} value={draft.fullName} onChange={(e) => setDraft({ ...draft, fullName: e.target.value })} className={inp} /></label>
                    <label className="space-y-1"><span className="font-bold">Arabic Name</span><input disabled={!canManageHr} value={draft.nameAr} onChange={(e) => setDraft({ ...draft, nameAr: e.target.value })} className={inp} /></label>
                    <label className="space-y-1"><span className="font-bold">Official Work Email</span><input disabled={!canManageHr} value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Personal Email</span><input disabled={!canManageHr} value={draft.personalEmail} onChange={(e) => setDraft({ ...draft, personalEmail: e.target.value })} className={inp} /></label>
                    <label className="space-y-1"><span className="font-bold">Mobile Phone</span><input disabled={!canManageHr} value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">WhatsApp &amp; SIP Extension</span>
                      <div className="grid grid-cols-3 gap-1.5">
                        <input disabled={!canManageHr} value={draft.whatsapp} onChange={(e) => setDraft({ ...draft, whatsapp: e.target.value })} className={`${inp} col-span-2 font-mono-num`} />
                        <input disabled={!canManageHr} value={draft.sipExtension} onChange={(e) => setDraft({ ...draft, sipExtension: e.target.value })} placeholder="Ext" className={`${inp} font-mono-num`} />
                      </div>
                    </label>
                    <label className="space-y-1"><span className="font-bold">Date of Birth</span><input type="date" disabled={!canManageHr} value={draft.dateOfBirth} onChange={(e) => setDraft({ ...draft, dateOfBirth: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Gender</span>
                      <select disabled={!canManageHr} value={draft.gender} onChange={(e) => setDraft({ ...draft, gender: e.target.value as StaffHrMasterRecord['gender'] })} className={inp}>
                        <option>Male</option><option>Female</option><option>Prefer not to say</option>
                      </select>
                    </label>
                    <label className="space-y-1"><span className="font-bold">Marital Status</span>
                      <select disabled={!canManageHr} value={draft.maritalStatus} onChange={(e) => setDraft({ ...draft, maritalStatus: e.target.value as StaffHrMasterRecord['maritalStatus'] })} className={inp}>
                        <option>Single</option><option>Married</option><option>Other</option>
                      </select>
                    </label>
                    <label className="space-y-1"><span className="font-bold">Nationality</span><input disabled={!canManageHr} value={draft.nationality} onChange={(e) => setDraft({ ...draft, nationality: e.target.value })} className={inp} /></label>
                    <label className="space-y-1"><span className="font-bold">Blood Group</span><input disabled={!canManageHr} value={draft.bloodGroup} onChange={(e) => setDraft({ ...draft, bloodGroup: e.target.value })} placeholder="e.g. O+" className={inp} /></label>
                    <label className="space-y-1 sm:col-span-2 lg:col-span-1"><span className="font-bold">UAE Residential Address</span><input disabled={!canManageHr} value={draft.uaeAddress} onChange={(e) => setDraft({ ...draft, uaeAddress: e.target.value })} className={inp} /></label>
                    <label className="space-y-1 sm:col-span-2 lg:col-span-3"><span className="font-bold">Home Country Permanent Address</span><input disabled={!canManageHr} value={draft.homeCountryAddress} onChange={(e) => setDraft({ ...draft, homeCountryAddress: e.target.value })} className={inp} /></label>
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 space-y-3">
                  <div className="font-extrabold text-sm text-[var(--bw-ink)] flex items-center gap-1.5">
                    <Briefcase size={15} className="text-[var(--bw-primary)]" /> Employment Contract, Reporting &amp; Sales Targets
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    <label className="space-y-1"><span className="font-bold">Corporate Role</span>
                      <select disabled={!canManageAccess} value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value as UserRole })} className={inp}>
                        {ALL_ROLES.map((r) => <option key={r} value={r}>{getRoleMeta(r).label} ({r})</option>)}
                      </select>
                    </label>
                    <label className="space-y-1"><span className="font-bold">Designation</span><input disabled={!canManageHr} value={draft.designation} onChange={(e) => setDraft({ ...draft, designation: e.target.value })} className={inp} /></label>
                    <label className="space-y-1"><span className="font-bold">Department</span><input disabled={!canManageHr} value={draft.department} onChange={(e) => setDraft({ ...draft, department: e.target.value })} className={inp} /></label>
                    <label className="space-y-1"><span className="font-bold">Reporting Manager</span><input disabled={!canManageHr} value={draft.reportingManager} onChange={(e) => setDraft({ ...draft, reportingManager: e.target.value })} className={inp} /></label>
                    <label className="space-y-1"><span className="font-bold">Work Branch</span><input disabled={!canManageHr} value={draft.workBranch} onChange={(e) => setDraft({ ...draft, workBranch: e.target.value })} className={inp} /></label>
                    <label className="space-y-1"><span className="font-bold">Employment Status</span>
                      <select disabled={!canManageHr} value={draft.employmentStatus} onChange={(e) => setDraft({ ...draft, employmentStatus: e.target.value as StaffHrMasterRecord['employmentStatus'] })} className={inp}>
                        <option>Active</option><option>Probation</option><option>On Leave</option><option>Notice Period</option><option>Resigned</option><option>Terminated</option>
                      </select>
                    </label>
                    <label className="space-y-1"><span className="font-bold">Employment Type</span>
                      <select disabled={!canManageHr} value={draft.employmentType} onChange={(e) => setDraft({ ...draft, employmentType: e.target.value as StaffHrMasterRecord['employmentType'] })} className={inp}>
                        <option>Full-Time (MOHRE)</option><option>Partner / Owner</option><option>Commission + Retainer</option><option>Part-Time</option><option>Consultant</option>
                      </select>
                    </label>
                    <label className="space-y-1"><span className="font-bold">Contract Type</span>
                      <select disabled={!canManageHr} value={draft.contractType} onChange={(e) => setDraft({ ...draft, contractType: e.target.value as StaffHrMasterRecord['contractType'] })} className={inp}>
                        <option>MOHRE Limited 2-Year</option><option>Partner / Investor MOA</option><option>Fixed-Term Consultancy</option>
                      </select>
                    </label>
                    <label className="space-y-1"><span className="font-bold">Joining Date</span><input type="date" disabled={!canManageHr} value={draft.joinDate} onChange={(e) => setDraft({ ...draft, joinDate: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Probation End Date</span><input type="date" disabled={!canManageHr} value={draft.probationEndDate} onChange={(e) => setDraft({ ...draft, probationEndDate: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Contract Expiry Date</span><input disabled={!canManageHr} value={draft.contractExpiryDate} onChange={(e) => setDraft({ ...draft, contractExpiryDate: e.target.value })} placeholder="YYYY-MM-DD or Permanent" className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Notice Period (Days)</span><input type="number" disabled={!canManageHr} value={draft.noticePeriodDays} onChange={(e) => setDraft({ ...draft, noticePeriodDays: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Monthly Loan Target (AED)</span><input type="number" disabled={!canManageHr} value={draft.monthlyTargetAed} onChange={(e) => setDraft({ ...draft, monthlyTargetAed: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Commission Split %</span><input type="number" disabled={!canManageHr} value={draft.commissionSplitPct} onChange={(e) => setDraft({ ...draft, commissionSplitPct: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                  </div>

                  {canManageHr && (
                    <div className="flex justify-end pt-2 border-t border-[var(--bw-line)]">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void patchStaff(
                            {
                              profile: {
                                fullName: draft.fullName,
                                nameAr: draft.nameAr,
                                email: draft.email,
                                personalEmail: draft.personalEmail,
                                phone: draft.phone,
                                whatsapp: draft.whatsapp,
                                sipExtension: draft.sipExtension,
                                dateOfBirth: draft.dateOfBirth,
                                gender: draft.gender,
                                maritalStatus: draft.maritalStatus,
                                nationality: draft.nationality,
                                bloodGroup: draft.bloodGroup,
                                uaeAddress: draft.uaeAddress,
                                homeCountryAddress: draft.homeCountryAddress,
                                role: draft.role,
                                designation: draft.designation,
                                department: draft.department,
                                reportingManager: draft.reportingManager,
                                workBranch: draft.workBranch,
                                employmentType: draft.employmentType,
                                employmentStatus: draft.employmentStatus,
                                joinDate: draft.joinDate,
                                probationEndDate: draft.probationEndDate,
                                contractType: draft.contractType,
                                contractExpiryDate: draft.contractExpiryDate,
                                noticePeriodDays: draft.noticePeriodDays,
                                monthlyTargetAed: draft.monthlyTargetAed,
                                commissionSplitPct: draft.commissionSplitPct,
                              },
                            },
                            `Saved identity & employment profile for ${draft.fullName}`,
                          )
                        }
                        className="bw-btn bw-btn-obsidian text-xs"
                      >
                        <Save size={13} /> Save Profile &amp; Employment
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== TAB 2: VISA, EID, PASSPORT & MOHRE ==================== */}
            {activeTab === 'immigration' && (
              <div className="space-y-4">
                {/* Live Statutory Expiry Radar */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {selected.expiryAlerts.map((al) => (
                    <div
                      key={al.field}
                      className={`rounded-xl border p-2.5 ${
                        al.severity === 'EXPIRED'
                          ? 'border-red-400 bg-red-50/80 dark:bg-red-950/35'
                          : al.severity === 'EXPIRING_30D' || al.severity === 'EXPIRING_60D'
                            ? 'border-[#d7b158] bg-[#faf5e8] dark:bg-[rgba(215,177,88,0.16)]'
                            : 'border-[var(--bw-line)] bg-[var(--bw-soft)]/60'
                      }`}
                    >
                      <div className="text-[10px] font-bold uppercase text-[var(--bw-muted)]">{al.label}</div>
                      <div className="font-mono-num font-extrabold text-[var(--bw-ink)] mt-0.5">{al.expiryDate}</div>
                      <div className={`text-[10px] font-bold ${al.severity === 'EXPIRED' ? 'text-red-700 dark:text-red-300' : al.severity === 'VALID' ? 'text-[var(--bw-primary)]' : 'text-[#8a6518] dark:text-[#ecd9a2]'}`}>
                        {al.severity === 'EXPIRED' ? 'EXPIRED' : al.daysRemaining !== null ? `${al.daysRemaining} days left` : al.severity}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 space-y-3">
                  <div className="font-extrabold text-sm text-[var(--bw-ink)] flex items-center gap-1.5">
                    <FileBadge2 size={15} className="text-[var(--bw-primary)]" /> UAE Immigration, Visa, MOHRE, Medical, ILOE &amp; RERA Details
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    <label className="space-y-1"><span className="font-bold">Passport Number</span><input disabled={!canManageHr} value={draft.passportNo} onChange={(e) => setDraft({ ...draft, passportNo: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Passport Issue Date</span><input type="date" disabled={!canManageHr} value={draft.passportIssueDate} onChange={(e) => setDraft({ ...draft, passportIssueDate: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Passport Expiry Date</span><input type="date" disabled={!canManageHr} value={draft.passportExpiryDate} onChange={(e) => setDraft({ ...draft, passportExpiryDate: e.target.value })} className={`${inp} font-mono-num`} /></label>

                    <label className="space-y-1"><span className="font-bold">Emirates ID Number</span><input disabled={!canManageHr} value={draft.emiratesIdNo} onChange={(e) => setDraft({ ...draft, emiratesIdNo: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Emirates ID Issue Date</span><input type="date" disabled={!canManageHr} value={draft.emiratesIdIssueDate} onChange={(e) => setDraft({ ...draft, emiratesIdIssueDate: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Emirates ID Expiry Date</span><input type="date" disabled={!canManageHr} value={draft.emiratesIdExpiryDate} onChange={(e) => setDraft({ ...draft, emiratesIdExpiryDate: e.target.value })} className={`${inp} font-mono-num`} /></label>

                    <label className="space-y-1"><span className="font-bold">UAE Residence Visa No.</span><input disabled={!canManageHr} value={draft.visaNumber} onChange={(e) => setDraft({ ...draft, visaNumber: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">UID Number</span><input disabled={!canManageHr} value={draft.visaUidNo} onChange={(e) => setDraft({ ...draft, visaUidNo: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Visa Sponsor</span><input disabled={!canManageHr} value={draft.visaSponsor} onChange={(e) => setDraft({ ...draft, visaSponsor: e.target.value })} className={inp} /></label>
                    <label className="space-y-1"><span className="font-bold">Visa Expiry Date</span><input type="date" disabled={!canManageHr} value={draft.visaExpiryDate} onChange={(e) => setDraft({ ...draft, visaExpiryDate: e.target.value })} className={`${inp} font-mono-num`} /></label>

                    <label className="space-y-1"><span className="font-bold">MOHRE Labour Card No.</span><input disabled={!canManageHr} value={draft.mohreLabourCardNo} onChange={(e) => setDraft({ ...draft, mohreLabourCardNo: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">MOHRE Contract No.</span><input disabled={!canManageHr} value={draft.mohreContractNo} onChange={(e) => setDraft({ ...draft, mohreContractNo: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Labour Card Expiry</span><input disabled={!canManageHr} value={draft.labourCardExpiryDate} onChange={(e) => setDraft({ ...draft, labourCardExpiryDate: e.target.value })} placeholder="YYYY-MM-DD or Permanent" className={`${inp} font-mono-num`} /></label>

                    <label className="space-y-1"><span className="font-bold">Medical Insurance Provider</span><input disabled={!canManageHr} value={draft.medicalInsuranceProvider} onChange={(e) => setDraft({ ...draft, medicalInsuranceProvider: e.target.value })} className={inp} /></label>
                    <label className="space-y-1"><span className="font-bold">Medical Policy / Card No.</span><input disabled={!canManageHr} value={draft.medicalPolicyNo} onChange={(e) => setDraft({ ...draft, medicalPolicyNo: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Medical Expiry Date</span><input type="date" disabled={!canManageHr} value={draft.medicalExpiryDate} onChange={(e) => setDraft({ ...draft, medicalExpiryDate: e.target.value })} className={`${inp} font-mono-num`} /></label>

                    <label className="space-y-1"><span className="font-bold">ILOE Certificate No.</span><input disabled={!canManageHr} value={draft.iloeCertNo} onChange={(e) => setDraft({ ...draft, iloeCertNo: e.target.value })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">ILOE Expiry Date</span><input disabled={!canManageHr} value={draft.iloeExpiryDate} onChange={(e) => setDraft({ ...draft, iloeExpiryDate: e.target.value })} placeholder="YYYY-MM-DD or N/A" className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">RERA / Broker Card No. &amp; Expiry</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input disabled={!canManageHr} value={draft.reraBrokerCardNo} onChange={(e) => setDraft({ ...draft, reraBrokerCardNo: e.target.value })} placeholder="BRN" className={`${inp} font-mono-num`} />
                        <input type="date" disabled={!canManageHr} value={draft.reraCardExpiryDate} onChange={(e) => setDraft({ ...draft, reraCardExpiryDate: e.target.value })} className={`${inp} font-mono-num`} />
                      </div>
                    </label>
                  </div>
                  {canManageHr && (
                    <div className="flex justify-end pt-2 border-t border-[var(--bw-line)]">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void patchStaff(
                            {
                              immigration: {
                                passportNo: draft.passportNo,
                                passportIssueDate: draft.passportIssueDate,
                                passportExpiryDate: draft.passportExpiryDate,
                                emiratesIdNo: draft.emiratesIdNo,
                                emiratesIdIssueDate: draft.emiratesIdIssueDate,
                                emiratesIdExpiryDate: draft.emiratesIdExpiryDate,
                                visaUidNo: draft.visaUidNo,
                                visaNumber: draft.visaNumber,
                                visaSponsor: draft.visaSponsor,
                                visaExpiryDate: draft.visaExpiryDate,
                                mohreLabourCardNo: draft.mohreLabourCardNo,
                                mohreContractNo: draft.mohreContractNo,
                                labourCardExpiryDate: draft.labourCardExpiryDate,
                                medicalInsuranceProvider: draft.medicalInsuranceProvider,
                                medicalPolicyNo: draft.medicalPolicyNo,
                                medicalExpiryDate: draft.medicalExpiryDate,
                                iloeCertNo: draft.iloeCertNo,
                                iloeExpiryDate: draft.iloeExpiryDate,
                                reraBrokerCardNo: draft.reraBrokerCardNo,
                                reraCardExpiryDate: draft.reraCardExpiryDate,
                              },
                            },
                            `Saved Visa, Emirates ID & MOHRE statutory records for ${draft.fullName}`,
                          )
                        }
                        className="bw-btn bw-btn-obsidian text-xs"
                      >
                        <Save size={13} /> Save Visa, EID &amp; MOHRE
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== TAB 3: SALARY, ALLOWANCES, WPS & EOSB ==================== */}
            {activeTab === 'compensation' && (
              <div className="space-y-4">
                {draft.compensationRedacted ? (
                  <div className="rounded-2xl border border-amber-300 bg-[#faf5e8] p-6 text-center space-y-1">
                    <Lock size={20} className="mx-auto text-[#8a6518]" />
                    <div className="font-extrabold text-sm text-[#7c5812]">Confidential Compensation &amp; WPS Payroll Data</div>
                    <p className="text-xs text-[#7c5812]/90 m-0">
                      Salary breakdown, allowances, IBAN, and EOSB Gratuity are strictly restricted to Owners, HR Manager, and the employee themselves.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="rounded-xl bg-[#070e1a] text-white p-3">
                        <div className="text-[10px] uppercase text-slate-300 font-bold">Gross Monthly Salary</div>
                        <div className="font-mono-num text-base font-extrabold text-[#ecd9a2] mt-0.5">
                          {fmtAed(
                            Number(draft.basicSalaryAed ?? 0) +
                              Number(draft.housingAllowanceAed ?? 0) +
                              Number(draft.transportAllowanceAed ?? 0) +
                              Number(draft.phoneAllowanceAed ?? 0) +
                              Number(draft.otherAllowanceAed ?? 0),
                          )}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line-strong)] p-3">
                        <div className="text-[10px] uppercase text-[var(--bw-muted)] font-bold">Net Payable (WPS)</div>
                        <div className="font-mono-num text-base font-extrabold text-[var(--bw-primary)] mt-0.5">
                          {fmtAed(
                            Math.max(
                              0,
                              Number(draft.basicSalaryAed ?? 0) +
                                Number(draft.housingAllowanceAed ?? 0) +
                                Number(draft.transportAllowanceAed ?? 0) +
                                Number(draft.phoneAllowanceAed ?? 0) +
                                Number(draft.otherAllowanceAed ?? 0) -
                                Number(draft.fixedDeductionsAed ?? 0),
                            ),
                          )}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line-strong)] p-3">
                        <div className="text-[10px] uppercase text-[var(--bw-muted)] font-bold">UAE EOSB Gratuity Accrued</div>
                        <div className="font-mono-num text-base font-extrabold text-[var(--bw-ink)] mt-0.5">
                          {fmtAed(Number(draft.eosbGratuityAed ?? 0))}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line-strong)] p-3">
                        <div className="text-[10px] uppercase text-[var(--bw-muted)] font-bold">Annual Airfare Benefit</div>
                        <div className="font-mono-num text-base font-extrabold text-[var(--bw-ink)] mt-0.5">
                          {fmtAed(Number(draft.annualAirfareAed ?? 0))}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 space-y-3">
                      <div className="font-extrabold text-sm text-[var(--bw-ink)]">Compensation Breakdown &amp; MOHRE WPS Bank Account</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        <label className="space-y-1"><span className="font-bold">Basic Salary (AED)</span><input type="number" disabled={!canViewSalaries} value={draft.basicSalaryAed ?? 0} onChange={(e) => setDraft({ ...draft, basicSalaryAed: num(e.target.value) })} className={`${inp} font-mono-num font-bold`} /></label>
                        <label className="space-y-1"><span className="font-bold">Housing Allowance (AED)</span><input type="number" disabled={!canViewSalaries} value={draft.housingAllowanceAed ?? 0} onChange={(e) => setDraft({ ...draft, housingAllowanceAed: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                        <label className="space-y-1"><span className="font-bold">Transport Allowance (AED)</span><input type="number" disabled={!canViewSalaries} value={draft.transportAllowanceAed ?? 0} onChange={(e) => setDraft({ ...draft, transportAllowanceAed: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                        <label className="space-y-1"><span className="font-bold">Phone / Utility Allowance (AED)</span><input type="number" disabled={!canViewSalaries} value={draft.phoneAllowanceAed ?? 0} onChange={(e) => setDraft({ ...draft, phoneAllowanceAed: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                        <label className="space-y-1"><span className="font-bold">Other Allowance (AED)</span><input type="number" disabled={!canViewSalaries} value={draft.otherAllowanceAed ?? 0} onChange={(e) => setDraft({ ...draft, otherAllowanceAed: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                        <label className="space-y-1"><span className="font-bold">Fixed Monthly Deductions (AED)</span><input type="number" disabled={!canViewSalaries} value={draft.fixedDeductionsAed ?? 0} onChange={(e) => setDraft({ ...draft, fixedDeductionsAed: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                        <label className="space-y-1"><span className="font-bold">Annual Airfare Allowance (AED)</span><input type="number" disabled={!canViewSalaries} value={draft.annualAirfareAed ?? 0} onChange={(e) => setDraft({ ...draft, annualAirfareAed: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                        <label className="space-y-1"><span className="font-bold">Airfare Cycle</span>
                          <select disabled={!canViewSalaries} value={draft.airfareCycle ?? 'Annual'} onChange={(e) => setDraft({ ...draft, airfareCycle: e.target.value as StaffHrMasterRecord['airfareCycle'] })} className={inp}>
                            <option>Annual</option><option>Bi-Annual</option><option>Not Applicable</option>
                          </select>
                        </label>
                        <label className="space-y-1"><span className="font-bold">Payment Mode</span>
                          <select disabled={!canViewSalaries} value={draft.paymentMode ?? 'MOHRE WPS'} onChange={(e) => setDraft({ ...draft, paymentMode: e.target.value as StaffHrMasterRecord['paymentMode'] })} className={inp}>
                            <option>MOHRE WPS</option><option>Owner Draw / Corporate Transfer</option><option>Direct Bank Transfer</option>
                          </select>
                        </label>
                        <label className="space-y-1"><span className="font-bold">UAE Bank Name</span><input disabled={!canViewSalaries} value={draft.bankName ?? ''} onChange={(e) => setDraft({ ...draft, bankName: e.target.value })} className={inp} /></label>
                        <label className="space-y-1"><span className="font-bold">Bank IBAN</span><input disabled={!canViewSalaries} value={draft.iban ?? ''} onChange={(e) => setDraft({ ...draft, iban: e.target.value })} className={`${inp} font-mono-num`} /></label>
                        <label className="space-y-1"><span className="font-bold">WPS 9-Digit Routing Code</span><input disabled={!canViewSalaries} value={draft.wpsRoutingCode ?? ''} onChange={(e) => setDraft({ ...draft, wpsRoutingCode: e.target.value })} className={`${inp} font-mono-num`} /></label>
                      </div>
                      {canViewSalaries && (
                        <div className="flex justify-end pt-2 border-t border-[var(--bw-line)]">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              void patchStaff(
                                {
                                  compensation: {
                                    basicSalaryAed: draft.basicSalaryAed,
                                    housingAllowanceAed: draft.housingAllowanceAed,
                                    transportAllowanceAed: draft.transportAllowanceAed,
                                    phoneAllowanceAed: draft.phoneAllowanceAed,
                                    otherAllowanceAed: draft.otherAllowanceAed,
                                    fixedDeductionsAed: draft.fixedDeductionsAed,
                                    annualAirfareAed: draft.annualAirfareAed,
                                    airfareCycle: draft.airfareCycle,
                                    paymentMode: draft.paymentMode,
                                    bankName: draft.bankName,
                                    iban: draft.iban,
                                    wpsRoutingCode: draft.wpsRoutingCode,
                                  },
                                },
                                `Saved salary, allowances & WPS bank details for ${draft.fullName}`,
                              )
                            }
                            className="bw-btn bw-btn-obsidian text-xs"
                          >
                            <Save size={13} /> Save Salary &amp; WPS Bank
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ==================== TAB 4: LEAVE BALANCES & SHIFT ==================== */}
            {activeTab === 'leaves' && (
              <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)] p-3">
                    <div className="text-[10px] font-bold uppercase text-[var(--bw-muted)]">UAE Annual Quota</div>
                    <div className="font-mono-num text-base font-extrabold">{draft.annualLeaveQuotaDays} Days</div>
                  </div>
                  <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)] p-3">
                    <div className="text-[10px] font-bold uppercase text-[var(--bw-muted)]">Annual Taken</div>
                    <div className="font-mono-num text-base font-extrabold">{draft.annualLeaveTakenDays} Days</div>
                  </div>
                  <div className="rounded-xl bg-[#edf7f4] border border-[#c5e4da] p-3">
                    <div className="text-[10px] font-bold uppercase text-[#0a4a3e]">Remaining Balance</div>
                    <div className="font-mono-num text-base font-extrabold text-[#042c22]">
                      {Math.max(0, draft.annualLeaveQuotaDays - draft.annualLeaveTakenDays)} Days
                    </div>
                  </div>
                  <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)] p-3">
                    <div className="text-[10px] font-bold uppercase text-[var(--bw-muted)]">Sick / Emergency / Unpaid</div>
                    <div className="font-mono-num text-base font-extrabold">
                      {draft.sickLeaveTakenDays} / {draft.emergencyLeaveTakenDays} / {draft.unpaidLeaveTakenDays}d
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="space-y-1"><span className="font-bold">Annual Quota (Days)</span><input type="number" disabled={!canManageHr} value={draft.annualLeaveQuotaDays} onChange={(e) => setDraft({ ...draft, annualLeaveQuotaDays: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                  <label className="space-y-1"><span className="font-bold">Annual Leave Taken</span><input type="number" disabled={!canManageHr} value={draft.annualLeaveTakenDays} onChange={(e) => setDraft({ ...draft, annualLeaveTakenDays: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                  <label className="space-y-1"><span className="font-bold">Sick Leave Taken</span><input type="number" disabled={!canManageHr} value={draft.sickLeaveTakenDays} onChange={(e) => setDraft({ ...draft, sickLeaveTakenDays: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                  <label className="space-y-1"><span className="font-bold">Emergency Leave Taken</span><input type="number" disabled={!canManageHr} value={draft.emergencyLeaveTakenDays} onChange={(e) => setDraft({ ...draft, emergencyLeaveTakenDays: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                  <label className="space-y-1"><span className="font-bold">Unpaid Leave Taken</span><input type="number" disabled={!canManageHr} value={draft.unpaidLeaveTakenDays} onChange={(e) => setDraft({ ...draft, unpaidLeaveTakenDays: num(e.target.value) })} className={`${inp} font-mono-num`} /></label>
                  <label className="space-y-1"><span className="font-bold">Work Shift</span><input disabled={!canManageHr} value={draft.workShift} onChange={(e) => setDraft({ ...draft, workShift: e.target.value })} className={inp} /></label>
                  <label className="space-y-1"><span className="font-bold">Weekly Off Day</span><input disabled={!canManageHr} value={draft.weeklyOff} onChange={(e) => setDraft({ ...draft, weeklyOff: e.target.value })} className={inp} /></label>
                  <label className="space-y-1 sm:col-span-2"><span className="font-bold">Leave History / Remarks</span><input disabled={!canManageHr} value={draft.lastLeaveSummary} onChange={(e) => setDraft({ ...draft, lastLeaveSummary: e.target.value })} className={inp} /></label>
                </div>
                {canManageHr && (
                  <div className="flex justify-end pt-2 border-t border-[var(--bw-line)]">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void patchStaff(
                          {
                            profile: { workShift: draft.workShift, weeklyOff: draft.weeklyOff },
                            leaves: {
                              annualLeaveQuotaDays: draft.annualLeaveQuotaDays,
                              annualLeaveTakenDays: draft.annualLeaveTakenDays,
                              sickLeaveTakenDays: draft.sickLeaveTakenDays,
                              emergencyLeaveTakenDays: draft.emergencyLeaveTakenDays,
                              unpaidLeaveTakenDays: draft.unpaidLeaveTakenDays,
                              lastLeaveSummary: draft.lastLeaveSummary,
                            },
                          },
                          `Saved leave balances & shift schedule for ${draft.fullName}`,
                        )
                      }
                      className="bw-btn bw-btn-obsidian text-xs"
                    >
                      <Save size={13} /> Save Leave &amp; Shift
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ==================== TAB 5: 14-ITEM HR LEGAL & ONBOARDING DOCUMENT CHECKLIST ==================== */}
            {activeTab === 'documents' && (
              <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--bw-line)]">
                  <div>
                    <div className="font-extrabold text-sm text-[var(--bw-ink)] flex items-center gap-1.5">
                      <ClipboardCheck size={15} className="text-[var(--bw-primary)]" /> Complete HR Legal &amp; Onboarding Document Checklist
                    </div>
                    <div className="text-[11px] text-[var(--bw-muted)]">
                      {selected.hrDocVerifiedCount} of {selected.hrDocApplicableCount} applicable legal documents verified ({selected.hrDocCompletionPct}%)
                    </div>
                  </div>
                  <StatusPill label={`${selected.hrDocCompletionPct}% Complete`} tone={selected.hrDocCompletionPct === 100 ? 'emerald' : 'gold'} />
                </div>

                <div className="divide-y divide-[var(--bw-line)]">
                  {selected.hrDocuments.map((doc) => (
                    <div key={doc.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-[var(--bw-ink)]">
                          {doc.name} {doc.mandatory && <span className="text-red-600">*</span>}
                        </div>
                        <div className="text-[10.5px] text-[var(--bw-muted)]">
                          {doc.category}
                          {doc.fileName ? ` · File: ${doc.fileName}` : ''}
                          {doc.verifiedBy ? ` · Verified by ${doc.verifiedBy}` : ''}
                          {doc.notes ? ` · ${doc.notes}` : ''}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusPill
                          label={doc.status}
                          tone={doc.status === 'Verified' ? 'emerald' : doc.status === 'Uploaded' ? 'gold' : doc.status === 'Pending' ? 'alert' : 'slate'}
                        />
                        {canManageHr && (
                          <select
                            value={doc.status}
                            onChange={(e) =>
                              void patchStaff(
                                {
                                  hrDocumentUpdate: {
                                    docId: doc.id,
                                    status: e.target.value as HrDocumentStatus,
                                    fileName: doc.fileName || `${selected.empCode.toLowerCase()}_${doc.key}.pdf`,
                                  },
                                },
                                `Marked "${doc.name}" as ${e.target.value}`,
                              )
                            }
                            className="h-7 px-2 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-[11px] font-bold"
                          >
                            <option value="Verified">Verified</option>
                            <option value="Uploaded">Uploaded</option>
                            <option value="Pending">Pending</option>
                            <option value="Not Applicable">Not Applicable</option>
                          </select>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ==================== TAB 6: EMERGENCY CONTACT, ASSETS, APPRAISALS & HR LOG ==================== */}
            {activeTab === 'assets_log' && (
              <div className="space-y-4">
                {/* Emergency Contact */}
                <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 space-y-3">
                  <div className="font-extrabold text-sm text-[var(--bw-ink)]">Emergency Contact &amp; Next of Kin</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    <label className="space-y-1"><span className="font-bold">Contact Name</span><input disabled={!canManageHr} value={draft.emergencyContact.name} onChange={(e) => setDraft({ ...draft, emergencyContact: { ...draft.emergencyContact, name: e.target.value } })} className={inp} /></label>
                    <label className="space-y-1"><span className="font-bold">Relationship</span><input disabled={!canManageHr} value={draft.emergencyContact.relationship} onChange={(e) => setDraft({ ...draft, emergencyContact: { ...draft.emergencyContact, relationship: e.target.value } })} className={inp} /></label>
                    <label className="space-y-1"><span className="font-bold">Primary Emergency Phone</span><input disabled={!canManageHr} value={draft.emergencyContact.phone} onChange={(e) => setDraft({ ...draft, emergencyContact: { ...draft.emergencyContact, phone: e.target.value } })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1"><span className="font-bold">Alternate Phone</span><input disabled={!canManageHr} value={draft.emergencyContact.alternatePhone} onChange={(e) => setDraft({ ...draft, emergencyContact: { ...draft.emergencyContact, alternatePhone: e.target.value } })} className={`${inp} font-mono-num`} /></label>
                    <label className="space-y-1 sm:col-span-2"><span className="font-bold">Home Country Contact / Note</span><input disabled={!canManageHr} value={draft.emergencyContact.homeCountryContact} onChange={(e) => setDraft({ ...draft, emergencyContact: { ...draft.emergencyContact, homeCountryContact: e.target.value } })} className={inp} /></label>
                  </div>
                  {canManageHr && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => void patchStaff({ emergencyContact: draft.emergencyContact }, 'Emergency contact saved!')}
                        className="bw-btn bw-btn-obsidian text-xs"
                      >
                        <Save size={12} /> Save Emergency Contact
                      </button>
                    </div>
                  )}
                </div>

                {/* Company Assets Issued */}
                <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 space-y-3">
                  <div className="font-extrabold text-sm text-[var(--bw-ink)] flex items-center gap-1.5">
                    <Laptop size={15} className="text-[var(--bw-primary)]" /> Company Assets Issued ({selected.assetsIssued.length})
                  </div>
                  <div className="space-y-2">
                    {selected.assetsIssued.map((a) => (
                      <div key={a.id} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/60 p-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-[var(--bw-ink)]">{a.item} <span className="text-[10.5px] font-mono-num text-[var(--bw-muted)]">({a.serialOrTag})</span></div>
                          <div className="text-[10.5px] text-[var(--bw-muted)]">{a.category} · Issued {a.issuedDate} · Condition: {a.condition}</div>
                        </div>
                        {canManageHr && (
                          <button
                            type="button"
                            onClick={() => void patchStaff({ removeAssetId: a.id }, `Removed asset "${a.item}"`)}
                            className="p-1.5 rounded-lg bg-red-50 text-red-700 hover:bg-red-600 hover:text-white cursor-pointer border-0"
                            title="Remove Asset"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  {canManageHr && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-[var(--bw-line)]">
                      <input value={assetForm.item} onChange={(e) => setAssetForm({ ...assetForm, item: e.target.value })} placeholder="Asset (e.g. iPhone 16 Pro)" className={`${inp} sm:col-span-2`} />
                      <select value={assetForm.category} onChange={(e) => setAssetForm({ ...assetForm, category: e.target.value as typeof assetForm.category })} className={inp}>
                        <option>Laptop / IT</option><option>Mobile / SIM</option><option>Access Card</option><option>Parking / Vehicle</option><option>Other</option>
                      </select>
                      <input value={assetForm.serialOrTag} onChange={(e) => setAssetForm({ ...assetForm, serialOrTag: e.target.value })} placeholder="Serial / Tag" className={`${inp} font-mono-num`} />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!assetForm.item.trim()) return;
                          const ok = await patchStaff({ addAsset: assetForm }, `Issued asset "${assetForm.item}"`);
                          if (ok) setAssetForm((p) => ({ ...p, item: '', serialOrTag: '' }));
                        }}
                        className="bw-btn bw-btn-obsidian text-xs"
                      >
                        <Plus size={12} /> Add Asset
                      </button>
                    </div>
                  )}
                </div>

                {/* Appraisals & HR Notes Log */}
                <div className="grid lg:grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 space-y-3">
                    <div className="font-extrabold text-sm text-[var(--bw-ink)] flex items-center gap-1.5">
                      <Award size={15} className="text-[var(--bw-gold-deep)]" /> Performance Appraisals ({selected.appraisals.length})
                    </div>
                    <div className="space-y-2 max-h-44 overflow-y-auto">
                      {selected.appraisals.map((ap) => (
                        <div key={ap.id} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/60 p-2.5">
                          <div className="flex items-center justify-between text-[10.5px] font-bold">
                            <span>{ap.period} · {ap.rating}</span>
                            <span className="font-mono-num text-[var(--bw-muted)]">{ap.date}</span>
                          </div>
                          <div className="text-[11px] text-[var(--bw-body)] mt-1">{ap.summary}</div>
                          {Number(ap.incrementAed ?? 0) > 0 && (
                            <div className="text-[10.5px] font-bold text-[var(--bw-primary)] mt-0.5">Increment: +{fmtAed(Number(ap.incrementAed))}/mo</div>
                          )}
                        </div>
                      ))}
                    </div>
                    {canManageHr && (
                      <div className="space-y-2 pt-2 border-t border-[var(--bw-line)]">
                        <div className="grid grid-cols-2 gap-2">
                          <input value={appraisalForm.period} onChange={(e) => setAppraisalForm({ ...appraisalForm, period: e.target.value })} placeholder="Period" className={inp} />
                          <select value={appraisalForm.rating} onChange={(e) => setAppraisalForm({ ...appraisalForm, rating: e.target.value as typeof appraisalForm.rating })} className={inp}>
                            <option>Exceeds Expectations</option><option>Meets Expectations</option><option>Developing</option><option>Needs Improvement</option>
                          </select>
                        </div>
                        <input value={appraisalForm.summary} onChange={(e) => setAppraisalForm({ ...appraisalForm, summary: e.target.value })} placeholder="Appraisal summary..." className={inp} />
                        <button
                          type="button"
                          onClick={async () => {
                            if (!appraisalForm.summary.trim()) return;
                            const ok = await patchStaff({ addAppraisal: { ...appraisalForm, reviewer: 'Management / HR' } }, 'Performance appraisal recorded!');
                            if (ok) setAppraisalForm((p) => ({ ...p, summary: '', incrementAed: 0 }));
                          }}
                          className="bw-btn bw-btn-obsidian w-full text-xs"
                        >
                          <Plus size={12} /> Add Performance Appraisal
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 space-y-3">
                    <div className="font-extrabold text-sm text-[var(--bw-ink)] flex items-center gap-1.5">
                      <FileText size={15} className="text-[var(--bw-primary)]" /> HR Notes, Appreciations &amp; Warnings ({selected.hrNotesLog.length})
                    </div>
                    <div className="space-y-2 max-h-44 overflow-y-auto">
                      {selected.hrNotesLog.map((n) => (
                        <div key={n.id} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/60 p-2.5">
                          <div className="flex items-center justify-between text-[10.5px]">
                            <StatusPill label={n.kind} tone={n.kind === 'Warning' ? 'alert' : n.kind === 'Appreciation' || n.kind === 'Promotion' ? 'emerald' : 'navy'} />
                            <span className="font-mono-num text-[var(--bw-muted)]">{n.date} · {n.issuedBy}</span>
                          </div>
                          <div className="text-[11px] text-[var(--bw-body)] mt-1">{n.note}</div>
                        </div>
                      ))}
                    </div>
                    {canManageHr && (
                      <div className="space-y-2 pt-2 border-t border-[var(--bw-line)]">
                        <div className="flex flex-col sm:flex-row gap-2">
                          <select value={hrNoteForm.kind} onChange={(e) => setHrNoteForm({ ...hrNoteForm, kind: e.target.value as typeof hrNoteForm.kind })} className={`${inp} sm:!w-36`}>
                            <option>Appreciation</option><option>Promotion</option><option>Coaching</option><option>Warning</option><option>General</option>
                          </select>
                          <input value={hrNoteForm.note} onChange={(e) => setHrNoteForm({ ...hrNoteForm, note: e.target.value })} placeholder="Add HR log note..." className={`${inp} flex-1`} />
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!hrNoteForm.note.trim()) return;
                            const ok = await patchStaff(
                              { addHrNote: { date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()), kind: hrNoteForm.kind, issuedBy: 'HR / Owner', note: hrNoteForm.note } },
                              'HR note logged!',
                            );
                            if (ok) setHrNoteForm((p) => ({ ...p, note: '' }));
                          }}
                          className="bw-btn bw-btn-obsidian w-full text-xs"
                        >
                          <Plus size={12} /> Record HR Note
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ==================== TAB 7: INDIVIDUAL ROLE & ACCESS CHECKLIST ==================== */}
            {activeTab === 'access' && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#d7b158]/60 bg-[#070e1a] text-white p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#ecd9a2]">
                      Dedicated Staff Access Checklist · Synced With Role Matrix
                    </div>
                    <div className="font-display text-sm font-extrabold mt-0.5">
                      {selected.fullName} — Role: {getRoleMeta(draft.role).label} ({PERMISSION_CATALOG.filter((p) => accessDraft[p.key]).length}/{PERMISSION_CATALOG.length} Granted)
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/os/roles-access?staffId=${encodeURIComponent(selected.id)}`} className="px-3 py-1.5 rounded-full bg-white/10 text-[#ecd9a2] text-[11px] font-bold no-underline">
                      Open Full Matrix →
                    </Link>
                    {canManageAccess && (
                      <>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void saveStaffAccessChecklist(true)}
                          className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border-0"
                        >
                          <RotateCcw size={11} /> Reset to Role Default
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void saveStaffAccessChecklist(false)}
                          className="px-3.5 py-1.5 rounded-full bg-[#d7b158] hover:bg-[#e5c26b] text-[#070e1a] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer border-0"
                        >
                          <Save size={11} /> Save Access Checklist
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  {PERMISSION_MODULES.map((mod) => {
                    const perms = PERMISSION_CATALOG.filter((p) => p.moduleId === mod.id);
                    const grantedInMod = perms.filter((p) => accessDraft[p.key]).length;
                    return (
                      <div key={mod.id} className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 space-y-2.5">
                        <div className="flex items-center justify-between pb-2 border-b border-[var(--bw-line)]">
                          <div>
                            <div className="font-extrabold text-[var(--bw-ink)]">{mod.title}</div>
                            <div className="text-[10.5px] text-[var(--bw-muted)]">{mod.subtitle}</div>
                          </div>
                          <StatusPill label={`${grantedInMod} / ${perms.length}`} tone={grantedInMod === perms.length ? 'emerald' : grantedInMod > 0 ? 'gold' : 'slate'} />
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2">
                          {perms.map((p) => {
                            const checked = Boolean(accessDraft[p.key]);
                            const roleDefault = roleDefaultsMap ? Boolean(roleDefaultsMap[draft.role]?.[p.key]) : checked;
                            const isOverride = checked !== roleDefault;
                            return (
                              <label
                                key={p.key}
                                className={`rounded-xl border p-2.5 flex items-start gap-2.5 cursor-pointer transition ${
                                  checked
                                    ? 'border-[#042c22]/40 bg-[#edf7f4]/60 dark:bg-emerald-950/20'
                                    : 'border-[var(--bw-line)] bg-[var(--bw-soft)]/50'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  disabled={!canManageAccess}
                                  checked={checked}
                                  onChange={(e) => setAccessDraft((prev) => ({ ...prev, [p.key]: e.target.checked }))}
                                  className="mt-0.5 accent-[#042c22]"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="font-bold text-[var(--bw-ink)] flex flex-wrap items-center gap-1">
                                    <span>{p.label}</span>
                                    {isOverride && (
                                      <span className="px-1.5 py-0.5 rounded bg-[#faf5e8] border border-[#d7b158] text-[#8a6518] text-[9.5px] font-extrabold">
                                        {checked ? '+ Custom Grant' : '- Custom Revoke'}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10.5px] text-[var(--bw-muted)] mt-0.5">{p.description}</div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </ResponsiveSidebarDrawer>
    </div>
  );
}
