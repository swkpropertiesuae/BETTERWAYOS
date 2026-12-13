'use client';

import { loadHeaderLinePrefs } from '@/lib/workspace/exporters';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  History,
  Lock,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Table,
  Users,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { MetricTile, PageHeader, StatusPill } from '@/components/os/UiKit';
import type { UserRole } from '@/lib/domain/types';
import {
  ALL_ROLES,
  getRoleMeta,
  PERMISSION_CATALOG,
  PERMISSION_MODULES,
  type AccessAuditEntry,
  type PermissionKey,
} from '@/lib/hr/staff-master-types';

interface RoleSummaryRow {
  role: UserRole;
  label: string;
  badge: string;
  scopeSummary: string;
  permissions: Record<PermissionKey, boolean>;
  grantedCount: number;
  totalCount: number;
}

interface StaffAccessRow {
  id: string;
  empCode: string;
  fullName: string;
  designation: string;
  department: string;
  role: UserRole;
  employmentStatus: string;
  overrides: Partial<Record<PermissionKey, boolean>>;
  effectivePermissions: Record<PermissionKey, boolean>;
  grantedCount: number;
  totalCount: number;
}

interface RoleAccessApiResponse {
  roles: RoleSummaryRow[];
  rolePermissions: Record<UserRole, Record<PermissionKey, boolean>>;
  staffAccess: StaffAccessRow[];
  auditLog: AccessAuditEntry[];
  canEditRoles: boolean;
  canEditOwnerRole: boolean;
  updatedAt: string;
}

type ChecklistMode = 'by_role' | 'matrix' | 'by_staff' | 'audit';

const OWNER_LOCKED_KEYS = new Set<PermissionKey>([
  'owner.executive_workspace',
  'owner.approve_governance_queues',
  'hr.manage_role_access',
]);

const inp =
  'w-full h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function printRoleMatrixSheet(data: RoleAccessApiResponse) {
  if (typeof window === 'undefined') return;
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Betterway Mortgages LLC — Role &amp; Access Permission Matrix</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #070e1a; margin: 20px; font-size: 10.5px; }
    .hdr { border-bottom: 2px solid #042c22; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; }
    .brand { font-size: 15px; font-weight: 800; color: #042c22; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #cbd5e1; padding: 4px 6px; }
    th { background: #070e1a; color: #fff; font-size: 9.5px; text-transform: uppercase; }
    .mod { background: #f1f5f9; font-weight: 800; color: #042c22; }
    .yes { text-align: center; color: #042c22; font-weight: 800; }
    .no { text-align: center; color: #94a3b8; }
    @media print { body { margin: 8px; } }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div class="brand">BETTERWAY MORTGAGES LLC · DUBAI — ROLE &amp; ACCESS PERMISSION CHECKLIST MATRIX</div>
      <div>${loadHeaderLinePrefs().showHeaderAddress !== false ? 'Al Nasr Plaza, Oud Metha, Dubai · ' : ''}Generated ${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date())} GST · 7 Corporate Roles × ${PERMISSION_CATALOG.length} Granular Permissions</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="text-align:left;width:36%">Module / Permission</th>
        ${ALL_ROLES.map((r) => `<th>${escapeHtml(getRoleMeta(r).label)}</th>`).join('')}
      </tr>
    </thead>
    <tbody>
      ${PERMISSION_MODULES.map(
        (m) =>
          `<tr><td colspan="${ALL_ROLES.length + 1}" class="mod">${escapeHtml(m.title)}</td></tr>` +
          PERMISSION_CATALOG.filter((p) => p.moduleId === m.id)
            .map(
              (p) =>
                `<tr><td><strong>${escapeHtml(p.label)}</strong></td>${ALL_ROLES.map((r) =>
                  data.rolePermissions[r]?.[p.key] ? `<td class="yes">✓</td>` : `<td class="no">—</td>`,
                ).join('')}</tr>`,
            )
            .join(''),
      ).join('')}
    </tbody>
  </table>
</body>
</html>`;
  const w = window.open('', '_blank', 'width=1060,height=780');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 250);
}

export function RoleAccessChecklistClient() {
  const { toast } = useOs();
  const [data, setData] = useState<RoleAccessApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [mode, setMode] = useState<ChecklistMode>('by_role');
  const [search, setSearch] = useState('');
  const [selectedRole, setSelectedRole] = useState<UserRole>('TEAM_MANAGER');
  const [roleDraft, setRoleDraft] = useState<Record<PermissionKey, boolean>>({} as Record<PermissionKey, boolean>);

  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [staffRoleDraft, setStaffRoleDraft] = useState<UserRole>('ADVISOR');
  const [staffPermDraft, setStaffPermDraft] = useState<Record<PermissionKey, boolean>>({} as Record<PermissionKey, boolean>);

  const loadState = useCallback(async () => {
    try {
      const r = await fetch('/api/v1/hr/role-access', { cache: 'no-store' });
      if (r.ok) {
        const d = (await r.json()) as RoleAccessApiResponse;
        setData(d);
        if (d.staffAccess.length > 0) {
          setSelectedStaffId((prev) => prev || d.staffAccess[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  // Support deep link ?staffId=... or ?role=...
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const sid = sp.get('staffId');
    const rl = sp.get('role') as UserRole | null;
    if (sid) {
      setSelectedStaffId(sid);
      setMode('by_staff');
    } else if (rl && ALL_ROLES.includes(rl)) {
      setSelectedRole(rl);
      setMode('by_role');
    }
  }, []);

  // Sync role draft when selectedRole or server data updates
  useEffect(() => {
    if (!data) return;
    setRoleDraft({ ...(data.rolePermissions[selectedRole] ?? {}) });
  }, [data, selectedRole]);

  const selectedStaff = useMemo(
    () => (data?.staffAccess ?? []).find((s) => s.id === selectedStaffId) ?? null,
    [data, selectedStaffId],
  );

  // Sync staff draft when selectedStaff updates
  useEffect(() => {
    if (!selectedStaff) return;
    setStaffRoleDraft(selectedStaff.role);
    setStaffPermDraft({ ...selectedStaff.effectivePermissions });
  }, [selectedStaff]);

  const canEditCurrentRole = Boolean(
    data?.canEditRoles && (selectedRole !== 'OWNER' || data?.canEditOwnerRole),
  );
  const canEditSelectedStaff = Boolean(
    data?.canEditRoles && (selectedStaff?.role !== 'OWNER' || data?.canEditOwnerRole),
  );

  const saveRoleChecklist = async () => {
    setSaving(true);
    try {
      const r = await fetch('/api/v1/hr/role-access', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'ROLE',
          role: selectedRole,
          permissions: roleDraft,
        }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(out.error || 'Could not save role checklist', 'err');
        return;
      }
      setData(out as RoleAccessApiResponse);
      toast(`Saved Role & Access Checklist for ${getRoleMeta(selectedRole).label}!`);
    } finally {
      setSaving(false);
    }
  };

  const saveStaffChecklist = async (resetToRoleDefault = false) => {
    if (!selectedStaff) return;
    setSaving(true);
    try {
      const r = await fetch('/api/v1/hr/role-access', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'STAFF',
          staffId: selectedStaff.id,
          role: staffRoleDraft,
          overrides: staffPermDraft,
          resetToRoleDefault,
        }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(out.error || 'Could not save staff access checklist', 'err');
        return;
      }
      setData(out as RoleAccessApiResponse);
      toast(
        resetToRoleDefault
          ? `Reset ${selectedStaff.fullName} to ${getRoleMeta(staffRoleDraft).label} role defaults.`
          : `Saved individual Access Checklist for ${selectedStaff.fullName}!`,
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleModuleForRole = (moduleId: string, grant: boolean) => {
    if (!canEditCurrentRole) return;
    setRoleDraft((prev) => {
      const next = { ...prev };
      for (const p of PERMISSION_CATALOG) {
        if (p.moduleId !== moduleId) continue;
        if (selectedRole === 'OWNER' && OWNER_LOCKED_KEYS.has(p.key)) continue;
        next[p.key] = grant;
      }
      return next;
    });
  };

  const q = search.trim().toLowerCase();
  const visibleModules = useMemo(() => {
    return PERMISSION_MODULES.map((m) => ({
      ...m,
      perms: PERMISSION_CATALOG.filter(
        (p) =>
          p.moduleId === m.id &&
          (!q || `${p.label} ${p.description} ${p.key} ${m.title}`.toLowerCase().includes(q)),
      ),
    })).filter((m) => m.perms.length > 0);
  }, [q]);

  const totalOverridesCount = useMemo(
    () => (data?.staffAccess ?? []).reduce((sum, s) => sum + Object.keys(s.overrides ?? {}).length, 0),
    [data],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Dedicated Role & Access Governance · 7 Corporate Roles · 40 Granular Permissions"
        title="Role & Access"
        accent="Permission Checklist"
        subtitle="Dedicated interactive checklist to review and control exactly what every Role and every Staff Member can view, edit, approve, email, or export across Betterway Mortgages OS."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/os/staff" className="bw-btn bw-btn-gold text-xs min-h-[36px] no-underline">
              <Users size={14} /> Dedicated Staff Master List <ArrowRight size={13} />
            </Link>
            {data && (
              <button
                type="button"
                onClick={() => printRoleMatrixSheet(data)}
                className="bw-btn bw-btn-outline text-xs min-h-[36px]"
              >
                <Printer size={13} /> Print Access Matrix PDF
              </button>
            )}
          </div>
        }
      />

      {/* Executive KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile label="Corporate Roles" value={ALL_ROLES.length} hint="Owner to Advisor segregation" tone="navy" />
        <MetricTile label="Checklist Controls" value={PERMISSION_CATALOG.length} hint="Across 8 OS modules" tone="emerald" />
        <MetricTile label="Staff Access Profiles" value={data?.staffAccess.length ?? 9} hint={`${totalOverridesCount} individual override(s)`} tone="gold" />
        <MetricTile
          label="Edit Authority"
          value={data?.canEditRoles ? 'Enabled' : 'Read-Only'}
          hint={data?.canEditOwnerRole ? 'Owner Full Control' : data?.canEditRoles ? 'Admin (Non-Owner Roles)' : 'Owners & Admin manage access'}
          tone="default"
        />
      </div>

      {/* Mode Switcher + Search Bar */}
      <div className="bw-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'by_role' as const, label: '1. Role Access Checklist', icon: CheckSquare },
              { id: 'matrix' as const, label: '2. 7-Role Comparison Matrix', icon: Table },
              { id: 'by_staff' as const, label: '3. Individual Staff Checklist', icon: Users },
              { id: 'audit' as const, label: `4. Access Audit Log (${data?.auditLog.length ?? 0})`, icon: History },
            ] as const
          ).map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer transition ${
                  active
                    ? 'bg-[#070e1a] text-[#ecd9a2] border-[#d7b158]'
                    : 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line-strong)] hover:border-[var(--bw-primary)]'
                }`}
              >
                <Icon size={13} /> {m.label}
              </button>
            );
          })}
        </div>
        <div className="relative min-w-[230px] flex-1 max-w-sm">
          <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter permissions (e.g. Bank Mail, WPS, Salary, Vault)..."
            className={`${inp} ps-9`}
          />
        </div>
      </div>

      {loading ? (
        <div className="bw-card p-10 text-center text-xs text-[var(--bw-muted)]">Loading Role &amp; Access Permission Checklist…</div>
      ) : (
        <>
          {/* ==================== MODE 1: BY ROLE INTERACTIVE CHECKLIST ==================== */}
          {mode === 'by_role' && data && (
            <div className="grid lg:grid-cols-12 gap-5 items-start">
              {/* Role Selector List */}
              <div className="lg:col-span-4 space-y-2">
                {data.roles.map((r) => {
                  const active = selectedRole === r.role;
                  return (
                    <button
                      key={r.role}
                      type="button"
                      onClick={() => setSelectedRole(r.role)}
                      className={`w-full text-start rounded-2xl border p-3.5 cursor-pointer transition ${
                        active
                          ? 'bg-[#070e1a] text-white border-[#d7b158]'
                          : 'bg-[var(--bw-card)] text-[var(--bw-ink)] border-[var(--bw-line)] hover:border-[var(--bw-primary)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-extrabold">{r.label}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-mono-num text-[10.5px] font-extrabold ${
                            active ? 'bg-[#d7b158] text-[#070e1a]' : 'bg-[var(--bw-soft)] text-[var(--bw-primary)]'
                          }`}
                        >
                          {r.grantedCount}/{r.totalCount}
                        </span>
                      </div>
                      <div className={`text-[10.5px] font-bold mt-0.5 ${active ? 'text-[#ecd9a2]' : 'text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]'}`}>
                        {r.role} · {r.badge}
                      </div>
                      <p className={`text-[11px] mt-1 mb-0 leading-relaxed ${active ? 'text-slate-300' : 'text-[var(--bw-muted)]'}`}>
                        {r.scopeSummary}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Role Permission Checklist */}
              <div className="lg:col-span-8 space-y-4">
                <div className="rounded-2xl bg-[#070e1a] text-white p-4 border border-[#d7b158]/50 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#ecd9a2]">
                      Active Checklist · {selectedRole}
                    </div>
                    <h2 className="font-display text-lg font-extrabold m-0">
                      {getRoleMeta(selectedRole).label} ({PERMISSION_CATALOG.filter((p) => roleDraft[p.key]).length}/{PERMISSION_CATALOG.length} Checked)
                    </h2>
                  </div>
                  {canEditCurrentRole ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void saveRoleChecklist()}
                      className="px-4 py-2 rounded-full bg-[#d7b158] hover:bg-[#e5c26b] text-[#070e1a] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer border-0"
                    >
                      <Save size={13} /> {saving ? 'Saving…' : 'Save Role Access Checklist'}
                    </button>
                  ) : (
                    <span className="px-3 py-1 rounded-full bg-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1">
                      <Lock size={12} /> {selectedRole === 'OWNER' ? 'Owner-Only Editable' : 'Read-Only View'}
                    </span>
                  )}
                </div>
                <p role="note" className="m-0 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] leading-relaxed text-amber-900">
                  A person&apos;s <strong>role</strong> decides what they can open, and a role change takes effect on their
                  next click. The ticks below are kept as the office&apos;s record of who should do what; they do not yet
                  switch individual screens on or off.
                </p>

                {visibleModules.map((mod) => {
                  const checkedInMod = mod.perms.filter((p) => roleDraft[p.key]).length;
                  return (
                    <div key={mod.id} className="bw-card p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--bw-line)]">
                        <div>
                          <div className="font-display text-sm font-extrabold text-[var(--bw-ink)]">{mod.title}</div>
                          <div className="text-[11px] text-[var(--bw-muted)]">{mod.subtitle}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusPill label={`${checkedInMod} / ${mod.perms.length}`} tone={checkedInMod === mod.perms.length ? 'emerald' : checkedInMod > 0 ? 'gold' : 'slate'} />
                          {canEditCurrentRole && (
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => toggleModuleForRole(mod.id, true)}
                                className="px-2 py-0.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-[10.5px] font-bold cursor-pointer"
                              >
                                Check All
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleModuleForRole(mod.id, false)}
                                className="px-2 py-0.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-[10.5px] font-bold cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {mod.perms.map((p) => {
                          const checked = Boolean(roleDraft[p.key]);
                          const locked = selectedRole === 'OWNER' && OWNER_LOCKED_KEYS.has(p.key);
                          return (
                            <label
                              key={p.key}
                              className={`rounded-xl border p-3 flex items-start gap-2.5 text-xs transition ${
                                checked
                                  ? 'border-[#042c22]/45 bg-[#edf7f4]/65 dark:bg-emerald-950/20'
                                  : 'border-[var(--bw-line)] bg-[var(--bw-soft)]/50'
                              } ${canEditCurrentRole && !locked ? 'cursor-pointer' : 'cursor-default'}`}
                            >
                              <input
                                type="checkbox"
                                disabled={!canEditCurrentRole || locked}
                                checked={checked}
                                onChange={(e) => setRoleDraft((prev) => ({ ...prev, [p.key]: e.target.checked }))}
                                className="mt-0.5 accent-[#042c22]"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-[var(--bw-ink)] flex flex-wrap items-center gap-1.5">
                                  <span>{p.label}</span>
                                  {p.sensitivity === 'OWNER_CRITICAL' && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#070e1a] text-[#ecd9a2] text-[9px] font-extrabold uppercase">
                                      Critical
                                    </span>
                                  )}
                                  {locked && <Lock size={10} className="text-[var(--bw-gold-deep)]" />}
                                </div>
                                <div className="text-[11px] text-[var(--bw-muted)] mt-0.5 leading-snug">{p.description}</div>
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

          {/* ==================== MODE 2: 7-ROLE SIDE-BY-SIDE MATRIX ==================== */}
          {mode === 'matrix' && data && (
            <div className="bw-card overflow-x-auto">
              <table className="w-full min-w-[1060px] text-xs">
                <thead>
                  <tr className="bg-[var(--bw-panel)] text-white text-[10px] uppercase tracking-wider">
                    <th className="py-3 px-4 text-start w-[34%]">Module &amp; Permission Control</th>
                    {ALL_ROLES.map((r) => (
                      <th key={r} className="py-3 px-2 text-center">
                        <div>{getRoleMeta(r).label.split(' ')[0]}</div>
                        <div className="text-[9px] font-normal text-[#ecd9a2]">{r}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--bw-line)]">
                  {visibleModules.map((mod) => (
                    <React.Fragment key={mod.id}>
                      <tr className="bg-[var(--bw-soft)]">
                        <td colSpan={ALL_ROLES.length + 1} className="py-2 px-4 font-display font-extrabold text-[var(--bw-primary)]">
                          {mod.title}
                        </td>
                      </tr>
                      {mod.perms.map((p) => (
                        <tr key={p.key} className="hover:bg-[var(--bw-soft)]/50">
                          <td className="py-2.5 px-4">
                            <div className="font-bold text-[var(--bw-ink)]">{p.label}</div>
                            <div className="text-[10.5px] text-[var(--bw-muted)]">{p.description}</div>
                          </td>
                          {ALL_ROLES.map((r) => {
                            const allowed = Boolean(data.rolePermissions[r]?.[p.key]);
                            return (
                              <td key={r} className="py-2.5 px-2 text-center">
                                {allowed ? (
                                  <span className="inline-flex size-6 items-center justify-center rounded-full bg-[#edf7f4] border border-[#c5e4da] text-[#042c22]">
                                    <CheckCircle2 size={14} />
                                  </span>
                                ) : (
                                  <span className="text-[var(--bw-muted)]/50 font-bold">—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ==================== MODE 3: INDIVIDUAL STAFF ACCESS CHECKLIST ==================== */}
          {mode === 'by_staff' && data && (
            <div className="grid lg:grid-cols-12 gap-5 items-start">
              {/* Staff Picker */}
              <div className="lg:col-span-4 space-y-2">
                {data.staffAccess.map((st) => {
                  const active = selectedStaffId === st.id;
                  const customCount = Object.keys(st.overrides ?? {}).length;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setSelectedStaffId(st.id)}
                      className={`w-full text-start rounded-2xl border p-3.5 cursor-pointer transition ${
                        active
                          ? 'bg-[#070e1a] text-white border-[#d7b158]'
                          : 'bg-[var(--bw-card)] text-[var(--bw-ink)] border-[var(--bw-line)] hover:border-[var(--bw-primary)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-extrabold">{st.fullName}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-mono-num text-[10.5px] font-extrabold ${
                            active ? 'bg-[#d7b158] text-[#070e1a]' : 'bg-[var(--bw-soft)] text-[var(--bw-primary)]'
                          }`}
                        >
                          {st.grantedCount}/{st.totalCount}
                        </span>
                      </div>
                      <div className={`text-[11px] mt-0.5 ${active ? 'text-[#ecd9a2]' : 'text-[var(--bw-muted)]'}`}>
                        {st.empCode} · {st.designation} · {getRoleMeta(st.role).label}
                      </div>
                      {customCount > 0 && (
                        <div className="text-[10px] font-bold text-amber-400 mt-1">
                          {customCount} Custom Override{customCount === 1 ? '' : 's'} Active
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Staff Individual Checklist */}
              {selectedStaff && (
                <div className="lg:col-span-8 space-y-4">
                  <div className="rounded-2xl bg-[#070e1a] text-white p-4 border border-[#d7b158]/50 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#ecd9a2]">
                          Individual Staff Access Checklist · {selectedStaff.empCode}
                        </div>
                        <h2 className="font-display text-lg font-extrabold m-0">
                          {selectedStaff.fullName} ({PERMISSION_CATALOG.filter((p) => staffPermDraft[p.key]).length}/{PERMISSION_CATALOG.length} Checked)
                        </h2>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/os/staff?staffId=${encodeURIComponent(selectedStaff.id)}`}
                          className="px-3 py-1.5 rounded-full bg-white/10 text-[#ecd9a2] text-[11px] font-bold no-underline"
                        >
                          Open HR Dossier →
                        </Link>
                        {canEditSelectedStaff && (
                          <>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void saveStaffChecklist(true)}
                              className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border-0"
                            >
                              <RotateCcw size={11} /> Reset to Role Default
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void saveStaffChecklist(false)}
                              className="px-4 py-1.5 rounded-full bg-[#d7b158] hover:bg-[#e5c26b] text-[#070e1a] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer border-0"
                            >
                              <Save size={12} /> Save Staff Access
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/15 text-xs">
                      <span className="font-bold text-slate-300">Assigned Base Role:</span>
                      <select
                        disabled={!canEditSelectedStaff}
                        value={staffRoleDraft}
                        onChange={(e) => {
                          const nextR = e.target.value as UserRole;
                          setStaffRoleDraft(nextR);
                          setStaffPermDraft({ ...(data.rolePermissions[nextR] ?? {}) });
                        }}
                        className="h-8 px-3 rounded-lg bg-[#0B2A22] border border-white/25 text-white text-xs font-bold outline-none"
                      >
                        {ALL_ROLES.map((r) => (
                          <option key={r} value={r} className="text-black">
                            {getRoleMeta(r).label} ({r})
                          </option>
                        ))}
                      </select>
                      <span className="text-[11px] text-slate-300">
                        Check or uncheck any item below to grant or restrict access beyond the base role.
                      </span>
                    </div>
                  </div>

                  {visibleModules.map((mod) => {
                    const checkedInMod = mod.perms.filter((p) => staffPermDraft[p.key]).length;
                    return (
                      <div key={mod.id} className="bw-card p-4 space-y-2.5">
                        <div className="flex items-center justify-between pb-2 border-b border-[var(--bw-line)]">
                          <div className="font-display text-sm font-extrabold text-[var(--bw-ink)]">{mod.title}</div>
                          <StatusPill label={`${checkedInMod} / ${mod.perms.length}`} tone={checkedInMod === mod.perms.length ? 'emerald' : checkedInMod > 0 ? 'gold' : 'slate'} />
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2">
                          {mod.perms.map((p) => {
                            const checked = Boolean(staffPermDraft[p.key]);
                            const roleDefault = Boolean(data.rolePermissions[staffRoleDraft]?.[p.key]);
                            const isOverride = checked !== roleDefault;
                            return (
                              <label
                                key={p.key}
                                className={`rounded-xl border p-2.5 flex items-start gap-2.5 text-xs transition ${
                                  checked
                                    ? 'border-[#042c22]/45 bg-[#edf7f4]/65 dark:bg-emerald-950/20'
                                    : 'border-[var(--bw-line)] bg-[var(--bw-soft)]/50'
                                } ${canEditSelectedStaff ? 'cursor-pointer' : 'cursor-default'}`}
                              >
                                <input
                                  type="checkbox"
                                  disabled={!canEditSelectedStaff}
                                  checked={checked}
                                  onChange={(e) => setStaffPermDraft((prev) => ({ ...prev, [p.key]: e.target.checked }))}
                                  className="mt-0.5 accent-[#042c22]"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="font-bold text-[var(--bw-ink)] flex flex-wrap items-center gap-1">
                                    <span>{p.label}</span>
                                    {isOverride && (
                                      <span className="px-1.5 py-0.5 rounded bg-[#faf5e8] border border-[#d7b158] text-[#8a6518] text-[9.5px] font-extrabold">
                                        {checked ? '+ Extra Grant' : '- Restricted'}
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
              )}
            </div>
          )}

          {/* ==================== MODE 4: ACCESS CHANGE AUDIT LOG ==================== */}
          {mode === 'audit' && data && (
            <div className="bw-card p-5 space-y-3">
              <div className="font-display text-sm font-extrabold text-[var(--bw-ink)] flex items-center gap-1.5">
                <ShieldCheck size={15} className="text-[var(--bw-primary)]" /> Immutable Role &amp; Access Governance Audit Trail ({data.auditLog.length})
              </div>
              <div className="divide-y divide-[var(--bw-line)] text-xs">
                {data.auditLog.map((a) => (
                  <div key={a.id} className="py-3 flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusPill label={a.targetType === 'ROLE' ? 'ROLE CHECKLIST' : 'STAFF OVERRIDE'} tone={a.targetType === 'ROLE' ? 'navy' : 'gold'} />
                        <span className="font-extrabold text-[var(--bw-ink)]">{a.targetLabel}</span>
                        <span className="text-[11px] text-[var(--bw-muted)]">by <strong>{a.actorName}</strong></span>
                      </div>
                      <div className="text-[var(--bw-body)]">{a.summary}</div>
                    </div>
                    <span className="font-mono-num text-[11px] text-[var(--bw-muted)]">
                      {new Date(a.at).toLocaleString('en-GB')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
