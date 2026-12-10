'use client';

/**
 * All apps (`/os`) — Fernly-unified Betterway OS launcher with God-Level Module Customisation:
 * - Add unlimited new custom modules inside "All sections" (/os/custom/<slug>)
 * - Rename, edit blurb, recolor tone, pin, hide/show, drag-and-drop reorder, or delete modules
 * - Rename the "All sections" heading itself — saved lifelong in DB across all devices
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Building2,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe,
  GripVertical,
  HelpCircle,
  KanbanSquare,
  Landmark,
  Layers,
  LayoutDashboard,
  MessagesSquare,
  Palette,
  Pin,
  Plus,
  QrCode,
  Receipt,
  Search,
  StickyNoteIcon,
  Table,
  Target,
  Trash2,
  X,
  type LucideIcon,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { SovereignWelcomeBanner } from '@/components/os/SovereignWelcomeBanner';
import { QuickInsideHomeWidget } from '@/components/os/QuickInsideHomeWidget';
import { MobileAppDownloadCard } from '@/components/os/MobileAppDownloadCard';
import { useInstantApi } from '@/lib/client-cache';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { canSee, LAUNCHER_CATEGORIES, launcherApps, type AppTone, type LauncherApp } from '@/lib/os-nav';
import { getRoleHomeGuide } from '@/lib/guide/os-guide-catalog';
import { HomeStickyBoard } from '@/components/office/HomeStickyBoard';
import { HomeExpensePettyCashHub } from '@/components/office/HomeExpensePettyCashHub';
import { TOGGLE_PAGE_EDIT } from '@/components/office/PageSections';
import { Btn, Field, Modal, Text } from '@/components/office/ui';
import type { CustomModuleDef, CustomModulesStore, CustomModuleTone } from '@/lib/office/types';

const TONE: Record<AppTone, string> = {
  navy: 'navy',
  champ: 'gold',
  oasis: 'emerald',
  ocean: 'slate',
  dune: 'rose',
  plum: 'violet',
};

const CUSTOM_ICON_MAP: Record<string, LucideIcon> = {
  Layers,
  Crown,
  FileSpreadsheet,
  Table,
  BarChart3,
  Globe,
  Building2,
  Briefcase,
  KanbanSquare,
  Target,
  Landmark,
  StickyNote: StickyNoteIcon,
};

const TONE_OPTIONS: Array<{ value: CustomModuleTone; label: string }> = [
  { value: 'oasis', label: 'Emerald (Oasis)' },
  { value: 'champ', label: 'Gold (Champagne)' },
  { value: 'navy', label: 'Navy (Institutional)' },
  { value: 'ocean', label: 'Ocean Slate' },
  { value: 'dune', label: 'Warm Rose / Dune' },
  { value: 'plum', label: 'Violet / Plum' },
];

type DisplayApp = LauncherApp & {
  isCustom?: boolean;
  isHidden?: boolean;
  ownerOnly?: boolean;
  customDef?: CustomModuleDef;
};

function greeting() {
  const h = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', hour12: false }).format(new Date()),
  );
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

const CAT_SHORT_LABEL: Record<string, string> = {
  crm: 'Mortgage Flow',
  internal: 'Dashboards & Chat',
  erp: 'Money & Docs',
  hrm: 'Team & HR',
  social: 'Website',
  tools: 'Tools & Settings',
};

export default function OsApplicationsLauncherPage() {
  const { user, setCustomizerOpen, canCustomise, uiConfig, setUiConfig, toast, guideMode, toggleGuideMode } = useOs();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [activeCat, setActiveCat] = useState<string>('all');
  const { data: overview } = useInstantApi<{
    kpis?: {
      todayEnquiriesCount: number;
      checkedInCount: number;
      totalStaffCount: number;
      pendingApprovalsCount: number;
      eibor3m?: number;
      eiborAsOfDate?: string;
    };
  }>('/api/v1/dashboard/overview');
  const k = overview?.kpis;
  const roleGuide = useMemo(() => getRoleHomeGuide(user, uiConfig.hiddenNav), [user, uiConfig.hiddenNav]);
  const hasPipelineAccess = canSee('pipeline', user);

  // God-Level Module Customizer state (loaded from DB across all devices)
  const [modStore, setModStore] = useState<CustomModulesStore>({
    eyebrow: 'Sections',
    heading: 'All sections',
    modules: [],
    overrides: {},
    order: [],
  });
  const [editModules, setEditModules] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingMod, setEditingMod] = useState<DisplayApp | null>(null);

  // Draft form for adding or editing a module
  const [draftLabel, setDraftLabel] = useState('');
  const [draftBlurb, setDraftBlurb] = useState('');
  const [draftTone, setDraftTone] = useState<CustomModuleTone>('oasis');
  const [draftIcon, setDraftIcon] = useState('Layers');
  const [draftOwnerOnly, setDraftOwnerOnly] = useState(false);

  const loadModules = useCallback(async () => {
    try {
      const r = await fetch('/api/v1/office/custom-modules', { cache: 'no-store' });
      if (!r.ok) return;
      const d = (await r.json()) as { store?: CustomModulesStore };
      if (d.store) setModStore(d.store);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadModules();
  }, [loadModules]);

  // Also toggle module editing whenever top-bar "Edit page" is toggled
  useEffect(() => {
    const h = () => canCustomise && setEditModules((v) => !v);
    window.addEventListener(TOGGLE_PAGE_EDIT, h);
    return () => window.removeEventListener(TOGGLE_PAGE_EDIT, h);
  }, [canCustomise]);

  const mutateModules = async (payload: Record<string, unknown>, okMsg?: string) => {
    const r = await fetch('/api/v1/office/custom-modules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const d = (await r.json().catch(() => ({}))) as { error?: string; store?: CustomModulesStore };
    if (!r.ok) {
      toast(d.error || 'Could not update modules', 'err');
      return false;
    }
    if (d.store) setModStore(d.store);
    if (okMsg) toast(okMsg);
    return true;
  };

  // Merge built-in 19 modules (with Owner overrides) + Owner-created Custom Modules
  const apps = useMemo<DisplayApp[]>(() => {
    const showHiddenModules = Boolean(canCustomise && editModules) || user?.role === 'OWNER';
    const builtIns: DisplayApp[] = launcherApps(user, uiConfig.hiddenNav, showHiddenModules).map((a) => {
      const ov = modStore.overrides[a.key];
      const isHidden = Boolean(ov?.hidden) || uiConfig.hiddenNav.includes(`app:${a.key}`);
      return {
        ...a,
        label: ov?.label || a.label,
        blurb: ov?.blurb || a.blurb,
        tone: ov?.tone || a.tone,
        isHidden,
      };
    });

    const customs: DisplayApp[] = (modStore.modules ?? []).map((m) => {
      const ov = modStore.overrides[m.key];
      const Icon = CUSTOM_ICON_MAP[m.iconName] ?? Layers;
      return {
        key: m.key,
        label: ov?.label || m.label,
        blurb: ov?.blurb || m.blurb,
        icon: Icon,
        tone: ov?.tone || m.tone,
        items: [{ label: m.label, to: `/os/custom/${m.slug}`, icon: Icon, desc: m.blurb }],
        landing: `/os/custom/${m.slug}`,
        isCustom: true,
        isHidden: Boolean(ov?.hidden),
        ownerOnly: m.ownerOnly,
        customDef: m,
      };
    });

    const LEGACY_TO_CANONICAL: Record<string, string> = {
      place: 'shabib_corner',
      corner: 'shabib_corner',
      'command-center': 'command',
      'master-log': 'master_log',
      coordinator: 'pipeline',
      crm: 'clients',
      'mortgage-desk': 'mortgage_desk',
      calculators: 'tools',
      accounts: 'finance',
      'website-studio': 'website',
      employees: 'team',
      inside: 'messages',
      'sip-calls': 'phone',
      'field-gps': 'field',
      ai: 'ai_lab',
      utilities: 'tools',
      settings: 'admin',
    };
    const normalizeKey = (k: string) => LEGACY_TO_CANONICAL[k] ?? k;

    const combined = [...builtIns, ...customs].filter((a) => showHiddenModules || !a.isHidden);
    const pinnedSet = new Set((uiConfig.pinnedAppKeys ?? []).map(normalizeKey));
    const customOrder = (modStore.order.length > 0 ? modStore.order : (uiConfig.appOrder ?? [])).map(normalizeKey);
    const orderIdx = new Map<string, number>();
    customOrder.forEach((key, idx) => {
      if (!orderIdx.has(key)) orderIdx.set(key, idx);
    });

    return combined.sort((a, b) => {
      const ap = pinnedSet.has(a.key) ? 0 : 1;
      const bp = pinnedSet.has(b.key) ? 0 : 1;
      if (ap !== bp) return ap - bp;
      const ao = orderIdx.get(a.key) ?? 999;
      const bo = orderIdx.get(b.key) ?? 999;
      return ao - bo;
    });
  }, [user, canCustomise, editModules, uiConfig.hiddenNav, uiConfig.pinnedAppKeys, uiConfig.appOrder, modStore]);

  const pinnedSet = useMemo(() => new Set(uiConfig.pinnedAppKeys ?? []), [uiConfig.pinnedAppKeys]);

  const needle = q.trim().toLowerCase();
  const shown = needle
    ? apps.filter((a) => [a.label, a.blurb, ...a.items.map((i) => i.label)].some((t) => t.toLowerCase().includes(needle)))
    : apps;
  const features = needle
    ? apps
        .flatMap((a) =>
          a.items
            .filter((i) => i.label.toLowerCase().includes(needle) || (i.desc ?? '').toLowerCase().includes(needle))
            .map((i) => ({ ...i, app: a.label })),
        )
        .slice(0, 8)
    : [];
  const first = features[0]?.to ?? shown[0]?.landing;

  const openAddModule = () => {
    setDraftLabel('');
    setDraftBlurb('');
    setDraftTone('oasis');
    setDraftIcon('Layers');
    setDraftOwnerOnly(false);
    setAddModalOpen(true);
  };

  const openEditModule = (a: DisplayApp) => {
    setEditingMod(a);
    setDraftLabel(a.label);
    setDraftBlurb(a.blurb);
    setDraftTone(a.tone);
    setDraftIcon(a.customDef?.iconName ?? 'Layers');
    setDraftOwnerOnly(Boolean(a.ownerOnly));
  };

  const handleDropModule = (targetKey: string) => {
    if (!dragKey || dragKey === targetKey) return;
    const keys = apps.map((a) => a.key);
    const from = keys.indexOf(dragKey);
    const to = keys.indexOf(targetKey);
    if (from < 0 || to < 0) return;
    const [moved] = keys.splice(from, 1);
    keys.splice(to, 0, moved);
    setDragKey(null);
    void mutateModules({ action: 'reorder', order: keys }, 'Module order saved across all devices');
  };

  const toggleHideModule = async (a: DisplayApp) => {
    const nextHidden = !a.isHidden;
    await mutateModules(
      { action: 'override_module', key: a.key, hidden: nextHidden },
      nextHidden ? `Hidden "${a.label}" from staff` : `Restored "${a.label}"`,
    );
    if (!a.isCustom) {
      const navKey = `app:${a.key}`;
      const nextNav = nextHidden
        ? Array.from(new Set([...uiConfig.hiddenNav, navKey]))
        : uiConfig.hiddenNav.filter((x) => x !== navKey);
      setUiConfig({ ...uiConfig, hiddenNav: nextNav });
    }
  };

  const togglePinModule = (key: string) => {
    const exists = pinnedSet.has(key);
    const next = exists ? uiConfig.pinnedAppKeys.filter((k) => k !== key) : [key, ...uiConfig.pinnedAppKeys];
    setUiConfig({ ...uiConfig, pinnedAppKeys: next });
    toast(exists ? 'Unpinned module' : 'Pinned module to top');
  };

  const renameAllSectionsHeader = () => {
    const nextHeading = window.prompt('Custom heading for the modules grid:', modStore.heading || 'All sections');
    if (!nextHeading?.trim()) return;
    const nextEyebrow = window.prompt('Custom eyebrow label:', modStore.eyebrow || 'Sections') ?? modStore.eyebrow;
    void mutateModules({ action: 'rename_header', heading: nextHeading.trim(), eyebrow: nextEyebrow?.trim() }, 'Section title saved');
  };

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 pb-10">
      {/* Main 2-Column Workspace: Left (Welcome Hero + All Sections) · Right Side Box (Today Live Pulse -> Office Reminders -> Assigned Tasks -> Pinned Mortgage Workflow) */}
      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* LEFT MAIN COLUMN: Welcome Hero + All Sections */}
        <div className="lg:col-span-8 space-y-6 min-w-0">
          <SovereignWelcomeBanner
            guideId="home-hero"
            className="flex flex-col justify-between"
            eyebrow="Betterway Mortgages · Dubai OS"
            roleBadge={user?.designation ?? roleGuide.roleLabel}
            title={`${greeting()},`}
            accentText={user?.name?.split(' ')[0] ?? 'team'}
            subtitle={roleGuide.welcomeLine}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleGuideMode}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold cursor-pointer transition ${
                    guideMode
                      ? 'bg-[#d7b158] border-[#d7b158] text-[#070e1a]'
                      : 'bg-white/10 hover:bg-white/18 border-white/20 text-white'
                  }`}
                >
                  <HelpCircle size={13} /> {guideMode ? 'Guide (?) ON' : 'Show ? Guide'}
                </button>
                <Link
                  href={roleGuide.primaryCta.href}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#d7b158]/20 hover:bg-[#d7b158]/30 border border-[#d7b158]/50 px-3.5 py-2 text-xs font-bold text-[#ecd9a2] no-underline transition"
                >
                  {roleGuide.primaryCta.label} <ArrowUpRight size={13} />
                </Link>
              </div>
            }
            metrics={
              hasPipelineAccess
                ? [
                    {
                      label: '3M EIBOR Live',
                      value: `${Number(k?.eibor3m ?? EIBOR_SNAPSHOT.latest.threeMonth).toFixed(4)}%`,
                      sub: k?.eiborAsOfDate ? `CBUAE Fixing · ${k.eiborAsOfDate}` : 'CBUAE Daily Fixing',
                      tone: 'gold',
                      href: user?.isOwner ? '/os/place?tab=rates' : '/os/mortgage-desk?tab=matcher',
                    },
                    {
                      label: 'Today Enquiries',
                      value: k?.todayEnquiriesCount ?? '—',
                      sub: 'Active advisory desk',
                      tone: 'emerald',
                      href: '/os/crm',
                    },
                    {
                      label: 'Team Checked In',
                      value: k ? `${k.checkedInCount}/${k.totalStaffCount}` : '—',
                      sub: 'Oud Metha HQ · QR',
                      tone: 'neutral',
                      href: '/os/employees?tab=qr_desk',
                    },
                    {
                      label: 'Approvals Queue',
                      value: k?.pendingApprovalsCount ?? '—',
                      sub: user?.isOwner ? 'Owner decisions' : 'SLA governance',
                      tone: 'gold',
                      href: user?.isOwner ? '/os/corner?tab=approvals' : '/os/dashboard',
                    },
                  ]
                : [
                    {
                      label: 'Team Checked In',
                      value: k ? `${k.checkedInCount}/${k.totalStaffCount}` : '—',
                      sub: 'Oud Metha HQ · QR',
                      tone: 'emerald',
                      href: '/os/employees?tab=qr_desk',
                    },
                    {
                      label: 'Staff HR Master',
                      value: k?.totalStaffCount ?? 9,
                      sub: 'UAE HR dossiers & visas',
                      tone: 'gold',
                      href: '/os/staff',
                    },
                    {
                      label: 'Role Access List',
                      value: '40 Rules',
                      sub: '7 roles permission checklist',
                      tone: 'neutral',
                      href: '/os/roles-access',
                    },
                    {
                      label: user?.role === 'IT_MARKETING' ? 'Website Studio' : 'Expenses Hub',
                      value: user?.role === 'IT_MARKETING' ? 'Live' : 'Open',
                      sub: user?.role === 'IT_MARKETING' ? 'Rates & hot offers' : 'Petty cash & claims',
                      tone: 'gold',
                      href: user?.role === 'IT_MARKETING' ? '/os/website-studio' : '/os/expenses',
                    },
                  ]
            }
          >
            <form
              className="relative flex items-center gap-2"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                if (first) router.push(first);
              }}
            >
              <div className="relative flex-1 min-w-0">
                <Search
                  size={16}
                  aria-hidden
                  className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-[#516075]"
                />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Type anything to open fast (e.g. DBR, cases, visa, expense, invoice)…"
                  aria-label="Search apps and screens"
                  className="h-11 w-full rounded-full border border-[#d7b158]/35 bg-white ps-11 pe-10 text-[13.5px] text-[#0b1320] outline-none placeholder:text-[#64748b] shadow-[0_8px_24px_-12px_rgba(0,0,0,0.45)] focus:ring-2 focus:ring-[#d7b158]/60"
                />
                {q && (
                  <button
                    type="button"
                    onClick={() => setQ('')}
                    aria-label="Clear search"
                    className="absolute end-2.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-[#f1efe9] text-[#0b1320] cursor-pointer border-0"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </form>

            {features.length > 0 && (
              <ul className="m-0 list-none p-0 grid gap-2 sm:grid-cols-2">
                {features.map((f) => (
                  <li key={f.to}>
                    <Link
                      href={f.to}
                      className="flex items-center gap-3 rounded-[14px] bg-white/8 border border-white/10 px-3.5 py-2.5 text-white no-underline"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#0e6954]/30 border border-[#179373]/40 text-[#8adbc4]">
                        <f.icon size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <b className="block text-[13px] font-semibold text-white truncate">{f.label}</b>
                        <small className="block text-[11px] text-slate-300 truncate">{f.desc ?? f.app}</small>
                      </span>
                      <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-medium text-[#ecd9a2] shrink-0">
                        {f.app}
                      </span>
                      <ArrowUpRight size={14} className="text-[#ecd9a2]/80 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </SovereignWelcomeBanner>

          {/* QUICK BETTERWAY INSIDE — LIVE HIGHLIGHTED TEAM CHAT & INSTANT PUSH RIGHT ON HOME */}
          {!needle && <QuickInsideHomeWidget />}

          {/* START HERE — 4 SIMPLE DAILY ACTIONS TAILORED TO THIS ACCOUNT'S ROLE */}
          {!needle && (
            <section
              aria-label="Start Here Quick Actions"
              data-bw-guide="home-quick-start"
              className="bw-card p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-primary)]">
                    Start Here · {roleGuide.roleLabel}
                  </div>
                  <h2 className="m-0 mt-0.5 font-display text-[17px] font-bold tracking-[-0.02em] text-[var(--bw-ink)]">
                    Your 4 main buttons for today
                  </h2>
                </div>
                <span className="text-[11px] text-[var(--bw-muted)]">
                  Need help on any box? Turn <b>Guide ON</b> at the top.
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {roleGuide.quickActions.map((qa) => (
                  <Link
                    key={qa.step + qa.href}
                    href={qa.href}
                    className="flex items-center gap-3 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/65 hover:border-[var(--bw-primary)] px-3.5 py-3 no-underline transition"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#074637] text-[11px] font-mono font-bold text-[#ecd9a2]">
                      {qa.step}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-[13.5px] font-bold text-[var(--bw-ink)]">
                        {qa.title}
                      </span>
                      <span className="block truncate text-[11.5px] text-[var(--bw-muted)]">{qa.hint}</span>
                    </span>
                    <ArrowRight size={14} className="shrink-0 text-[var(--bw-primary)]" />
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* GET THE MOBILE APP: Google Play listing, with the latest signed APK as a backup */}
          {!needle && <MobileAppDownloadCard />}

          {/* ALL SECTIONS (Clean, Orderly, One After Another) */}
          {shown.length > 0 || editModules ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div>
                    <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--bw-muted)]">
                      {modStore.eyebrow || 'Sections'}
                    </div>
                    <h2 className="m-0 mt-0.5 text-[18px] font-semibold tracking-[-0.025em] text-[var(--bw-ink)]">
                      {needle ? 'Matching sections' : (modStore.heading || 'All sections')}
                    </h2>
                  </div>
                  {canCustomise && editModules && (
                    <button
                      type="button"
                      onClick={renameAllSectionsHeader}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] px-2.5 py-1 text-[11px] font-bold text-[var(--bw-ink)] cursor-pointer hover:border-[var(--bw-primary)]"
                    >
                      <Edit3 size={11} /> Rename heading
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canCustomise && (
                    <>
                      <button
                        type="button"
                        onClick={openAddModule}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--bw-primary)] hover:bg-[var(--bw-primary-hover)] text-white px-3 py-1.5 text-[11.5px] font-bold cursor-pointer border-0"
                      >
                        <Plus size={13} /> Add Module
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditModules((v) => !v)}
                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11.5px] font-bold cursor-pointer ${
                          editModules
                            ? 'bg-[var(--bw-panel)] text-white border-[var(--bw-panel)]'
                            : 'bg-[var(--bw-card)] text-[var(--bw-ink)] border-[var(--bw-line)] hover:border-[var(--bw-primary)]'
                        }`}
                      >
                        <Edit3 size={12} /> {editModules ? 'Done Editing Modules' : 'Edit Modules'}
                      </button>
                    </>
                  )}
                  <span className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--bw-muted)]">
                    {shown.length} {shown.length === 1 ? 'module' : 'modules'}
                  </span>
                </div>
              </div>

              {editModules && canCustomise && (
                <div className="rounded-2xl border border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] px-4 py-2.5 text-xs text-[var(--bw-primary-ink)] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <b>Module Customiser:</b> Drag any module card onto another to reorder, click <b>Pencil</b> to rename/recolor, <b>Eye</b> to hide/show, <b>Pin</b> to pin first, or <b>+ Add Module</b> to create your own persistent workspace with cloud storage.
                  </span>
                </div>
              )}

              {(() => {
                const renderModuleCard = (a: DisplayApp) => {
                  const isPinned = pinnedSet.has(a.key);
                  const cardBody = (
                    <>
                      {editModules && canCustomise && (
                        <span className="relative z-10 text-[var(--bw-muted)] cursor-grab" title="Drag to reorder">
                          <GripVertical size={15} />
                        </span>
                      )}
                      <div className="swk-tone-icon relative z-10 flex size-[42px] shrink-0 items-center justify-center rounded-full">
                        <a.icon size={18} strokeWidth={1.8} />
                      </div>
                      <span className="relative z-10 flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate font-display text-[14px] font-semibold tracking-[-0.015em] text-[var(--bw-ink)]">
                            {a.label}
                          </span>
                          {a.key === 'shabib_corner' && (
                            <span className="rounded-full bg-[var(--bw-gold)] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-[var(--bw-panel)]">
                              Owner
                            </span>
                          )}
                          {a.isCustom && (
                            <span className="rounded-full bg-[var(--bw-primary-tint)] border border-[var(--bw-primary-line)] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-[var(--bw-primary-ink)]">
                              Custom
                            </span>
                          )}
                          {a.isHidden && (
                            <span className="rounded-full bg-[var(--bw-danger-tint)] px-2 py-0.5 text-[9px] font-bold uppercase text-[var(--bw-danger)]">
                              Hidden
                            </span>
                          )}
                          {isPinned && (
                            <Pin size={11} className="shrink-0 text-[var(--bw-primary)]" aria-label="Pinned by Owner" />
                          )}
                        </span>
                        <span className="line-clamp-1 text-[11.5px] text-[var(--bw-muted)]">{a.blurb}</span>
                        {a.items.length > 1 && (
                          <span className="swk-tone-ink mt-0.5 inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em]">
                            <span className="swk-tone-bar inline-block size-[4px] rounded-full" aria-hidden />
                            {a.items.length} screens
                          </span>
                        )}
                      </span>
                    </>
                  );

                  return (
                    <div
                      key={a.key}
                      draggable={editModules && canCustomise}
                      onDragStart={() => setDragKey(a.key)}
                      onDragOver={(e) => {
                        if (editModules && canCustomise) e.preventDefault();
                      }}
                      onDrop={() => editModules && canCustomise && handleDropModule(a.key)}
                      className={`relative ${a.isHidden ? 'opacity-55' : ''}`}
                    >
                      <Link
                        href={a.landing}
                        data-tone={TONE[a.tone]}
                        data-pinned={isPinned ? 'true' : undefined}
                        data-bw-guide={`app:${a.key}`}
                        className="swk-tone swk-tint-card swk-app-card flex h-full items-center gap-3 p-3.5 no-underline"
                      >
                        {cardBody}
                      </Link>

                      {editModules && canCustomise && (
                        <div className="absolute end-2 top-2 z-20 flex items-center gap-1 rounded-full bg-[var(--bw-card)] border border-[var(--bw-line-strong)] p-1 shadow-md">
                          <button
                            type="button"
                            onClick={() => openEditModule(a)}
                            title="Rename / edit module"
                            className="grid size-6 place-items-center rounded-full border-0 bg-transparent hover:bg-[var(--bw-hover)] text-[var(--bw-ink)] cursor-pointer"
                          >
                            <Edit3 size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePinModule(a.key)}
                            title={isPinned ? 'Unpin' : 'Pin to top'}
                            className={`grid size-6 place-items-center rounded-full border-0 bg-transparent hover:bg-[var(--bw-hover)] cursor-pointer ${
                              isPinned ? 'text-[var(--bw-primary)]' : 'text-[var(--bw-muted)]'
                            }`}
                          >
                            <Pin size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleHideModule(a)}
                            title={a.isHidden ? 'Show module' : 'Hide module'}
                            className="grid size-6 place-items-center rounded-full border-0 bg-transparent hover:bg-[var(--bw-hover)] text-[var(--bw-ink)] cursor-pointer"
                          >
                            {a.isHidden ? <EyeOff size={11} className="text-[var(--bw-danger)]" /> : <Eye size={11} />}
                          </button>
                          {a.isCustom && (
                            <button
                              type="button"
                              onClick={() =>
                                window.confirm(`Delete custom module "${a.label}" permanently?`) &&
                                void mutateModules({ action: 'delete_module', key: a.key }, `Deleted "${a.label}"`)
                              }
                              title="Delete custom module permanently"
                              className="grid size-6 place-items-center rounded-full border-0 bg-transparent hover:bg-[var(--bw-danger-tint)] text-[var(--bw-danger)] cursor-pointer"
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                };

                if (needle) {
                  return (
                    <section
                      aria-label="Apps"
                      className="swk-apps-grid grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3"
                    >
                      {shown.map(renderModuleCard)}
                    </section>
                  );
                }

                const byKey = new Map(shown.map((a) => [a.key, a]));
                const assignedKeys = new Set<string>();
                const customOrder = modStore.order.length > 0 ? modStore.order : (uiConfig.appOrder ?? []);
                const hasCustomOrder = customOrder.length > 0;
                const orderIdx = new Map<string, number>(customOrder.map((key, idx) => [key, idx]));

                const categoryBlocks = LAUNCHER_CATEGORIES.map((cat) => {
                  const items = cat.keys
                    .map((key) => byKey.get(key))
                    .filter((x): x is DisplayApp => Boolean(x));
                  items.forEach((x) => assignedKeys.add(x.key));
                  items.sort((a, b) => {
                    const ap = pinnedSet.has(a.key) ? 0 : 1;
                    const bp = pinnedSet.has(b.key) ? 0 : 1;
                    if (ap !== bp) return ap - bp;
                    if (hasCustomOrder) {
                      return (orderIdx.get(a.key) ?? 999) - (orderIdx.get(b.key) ?? 999);
                    }
                    return cat.keys.indexOf(a.key) - cat.keys.indexOf(b.key);
                  });
                  return { ...cat, items };
                }).filter((cat) => cat.items.length > 0);

                const customModules = shown.filter((a) => !assignedKeys.has(a.key));
                const effectiveCat = activeCat === 'all' || categoryBlocks.some((c) => c.id === activeCat) ? activeCat : 'all';
                const visibleCategories =
                  effectiveCat === 'all' ? categoryBlocks : categoryBlocks.filter((c) => c.id === effectiveCat);

                return (
                  <section aria-label="Apps" className="space-y-4">
                    {categoryBlocks.length > 1 && (
                      <div
                        role="tablist"
                        aria-label="Filter workspaces by category"
                        data-bw-guide="home-sections"
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={effectiveCat === 'all'}
                          onClick={() => setActiveCat('all')}
                          className={`rounded-full px-3 py-1.5 text-[11.5px] font-bold cursor-pointer border transition ${
                            effectiveCat === 'all'
                              ? 'bg-[#070e1a] text-[#ecd9a2] border-[#070e1a]'
                              : 'bg-[var(--bw-card)] text-[var(--bw-muted)] border-[var(--bw-line)] hover:text-[var(--bw-ink)]'
                          }`}
                        >
                          All ({shown.length})
                        </button>
                        {categoryBlocks.map((cat) => {
                          const isSel = effectiveCat === cat.id;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              role="tab"
                              aria-selected={isSel}
                              onClick={() => setActiveCat(cat.id)}
                              className={`rounded-full px-3 py-1.5 text-[11.5px] font-bold cursor-pointer border transition ${
                                isSel
                                  ? 'bg-[#0e6954] text-white border-[#0e6954]'
                                  : 'bg-[var(--bw-card)] text-[var(--bw-muted)] border-[var(--bw-line)] hover:text-[var(--bw-ink)]'
                              }`}
                            >
                              {CAT_SHORT_LABEL[cat.id] ?? cat.title} ({cat.items.length})
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {visibleCategories.map((cat) => (
                      <div
                        key={cat.id}
                        data-bw-guide={`cat:${cat.id}`}
                        className="bw-card p-4 sm:p-5"
                      >
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--bw-line)] pb-2.5">
                          <div className="min-w-0">
                            <h3 className="m-0 font-display text-[14.5px] font-bold tracking-[-0.015em] text-[var(--bw-ink)]">
                              {cat.title}
                            </h3>
                            <p className="m-0 mt-0.5 text-[11.5px] text-[var(--bw-muted)]">{cat.subtitle}</p>
                          </div>
                          <span className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--bw-muted)] shrink-0">
                            {cat.items.length} {cat.items.length === 1 ? 'module' : 'modules'}
                          </span>
                        </div>
                        <div className="swk-apps-grid grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                          {cat.items.map(renderModuleCard)}
                        </div>
                      </div>
                    ))}

                    {effectiveCat === 'all' && (customModules.length > 0 || (editModules && canCustomise)) && (
                      <div className="bw-card p-4 sm:p-5">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--bw-line)] pb-2.5">
                          <div className="min-w-0">
                            <h3 className="m-0 font-display text-[14.5px] font-bold tracking-[-0.015em] text-[var(--bw-ink)]">
                              7. Owner Custom Modules
                            </h3>
                            <p className="m-0 mt-0.5 text-[11.5px] text-[var(--bw-muted)]">
                              Your custom workspaces, Excel sheets and reference pages synced lifelong across all devices
                            </p>
                          </div>
                          <span className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--bw-muted)] shrink-0">
                            {customModules.length} custom
                          </span>
                        </div>
                        <div className="swk-apps-grid grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                          {customModules.map(renderModuleCard)}
                          {editModules && canCustomise && (
                            <button
                              type="button"
                              onClick={openAddModule}
                              className="flex min-h-[78px] items-center justify-center gap-2 rounded-[var(--bw-card-radius)] border-2 border-dashed border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] p-4 text-xs font-bold text-[var(--bw-primary-ink)] cursor-pointer"
                            >
                              <Plus size={16} /> Add New Custom Module
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </section>
                );
              })()}
            </div>
          ) : (
            <div className="bw-card p-8 text-center text-sm text-[var(--bw-muted)]">No app or screen matches “{q}”.</div>
          )}
        </div>

        {/* RIGHT SIDE BOX (Exact Order: 1. Today Live Pulse -> 2. Office Reminders -> 3. Assigned Tasks -> 4. Pinned Mortgage Workflow) */}
        <aside aria-label="Today Pulse, Reminders, Tasks and Pinned Workflow" className="lg:col-span-4 space-y-4 min-w-0">
          {/* 1. Today · Live Pulse */}
          <div data-tone="emerald" data-bw-guide="home-live-pulse" className="swk-tone swk-tint-panel relative overflow-hidden p-4 sm:p-5 flex flex-col justify-between gap-4 border border-[var(--bw-line)]">
            <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-[linear-gradient(90deg,var(--bw-primary),var(--bw-gold),var(--bw-panel))]" />
            <div className="flex items-start gap-3">
              <span className="swk-tone-icon grid h-10 w-10 shrink-0 place-items-center rounded-[12px] border border-[var(--bw-primary-line)]">
                <LayoutDashboard size={18} />
              </span>
              <div>
                <div className="swk-tone-ink text-[10.5px] font-bold uppercase tracking-[0.14em] flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-[2px] rounded-full bg-[var(--bw-gold)]" aria-hidden />
                  Today · Live Pulse
                </div>
                <h2 className="m-0 mt-0.5 font-display text-[18px] font-bold tracking-[-0.025em] text-[var(--bw-ink)] leading-snug">
                  At a glance
                </h2>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Enquiries', value: k?.todayEnquiriesCount ?? '—' },
                { label: 'Checked in', value: k ? `${k.checkedInCount}/${k.totalStaffCount}` : '—' },
                { label: 'Approvals', value: k?.pendingApprovalsCount ?? '—' },
              ].map((s) => (
                <div key={s.label} className="swk-tint-row p-2.5 rounded-[14px] border border-[var(--bw-line)]/80">
                  <div className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--bw-muted)]">{s.label}</div>
                  <div suppressHydrationWarning className="mt-1.5 font-display font-mono-num text-[20px] font-bold tabular-nums leading-none swk-tone-ink">
                    {s.value}
                  </div>
                </div>
              ))}
            </div>
            {user?.isOwner && (
              <Link href="/os/corner?tab=approvals" className="swk-tint-row flex items-center gap-3 px-3.5 py-2.5 rounded-[14px] border border-[var(--bw-gold-line)] no-underline">
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-bold text-[var(--bw-ink)]">Owner Decisions</span>
                  <span suppressHydrationWarning className="block truncate text-[11.5px] text-[var(--bw-muted)]">
                    {k?.pendingApprovalsCount ? `${k.pendingApprovalsCount} waiting for you` : 'Nothing waiting'}
                  </span>
                </span>
                <ArrowRight size={14} className="shrink-0 text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]" />
              </Link>
            )}
            <div className="flex flex-wrap gap-1.5 pt-3 border-t border-[var(--bw-line)]">
              <Link href="/os/employees?tab=qr_desk" className="btn outline sm no-underline">
                <QrCode size={14} /> Check in
              </Link>
              <Link href="/os/expenses" className="btn outline sm no-underline">
                <Receipt size={14} /> Expenses
              </Link>
              <Link href="/os/inside" className="btn outline sm no-underline">
                <MessagesSquare size={14} /> Inside
              </Link>
              {canCustomise && (
                <button type="button" onClick={() => setCustomizerOpen(true)} className="btn outline sm">
                  <Palette size={14} /> Customise
                </button>
              )}
            </div>
          </div>

          {/* 2. Office Reminders -> 3. Assigned Tasks */}
          <HomeStickyBoard layout="sidebox" />

          {/* 4. Pinned Mortgage Workflow */}
          <section
            aria-label="Pinned Workflow"
            data-bw-guide="home-pinned-workflow"
            className="bw-card p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--bw-line)]">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary-ink)]">
                  <Pin size={12} className="text-[var(--bw-primary)] shrink-0" />
                  Pinned Mortgage Workflow
                </div>
                <h3 className="m-0 mt-0.5 font-display text-[15px] font-bold text-[var(--bw-ink)]">
                  Step-by-Step Order
                </h3>
              </div>
              <Link href="/os/dashboard" className="text-[11px] font-bold text-[var(--bw-primary-ink)] no-underline hover:underline shrink-0">
                Live Monitor →
              </Link>
            </div>
            <div className="grid gap-2">
              {[
                { step: '01', title: 'Cold Calling', sub: 'Numbers & Remarks', href: '/os/cold-calling' },
                { step: '02', title: 'Follow-Ups', sub: 'Separate Queue', href: '/os/cold-calling/followups' },
                { step: '03', title: 'Leads & Ref #', sub: 'Permanent BW-REF', href: '/os/crm' },
                { step: '04', title: 'Enquiry & Math', sub: 'Eligibility & Fees', href: '/os/mortgage-desk' },
                { step: '05', title: 'Case Login', sub: 'Same Ref # · Portal', href: '/os/coordinator' },
                { step: '06', title: 'Expenses Hub', sub: 'All-Time Reports', href: '/os/expenses' },
              ].map((w) => (
                <Link
                  key={w.step}
                  href={w.href}
                  className="flex items-center justify-between gap-2.5 rounded-[14px] border border-[var(--bw-line)] bg-[var(--bw-soft)]/55 px-3 py-2.5 no-underline"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#074637] text-[10.5px] font-mono font-bold text-[#ecd9a2]">
                      {w.step}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[12.5px] font-bold text-[var(--bw-ink)]">{w.title}</span>
                      <span className="block truncate text-[10.5px] text-[var(--bw-muted)]">{w.sub}</span>
                    </span>
                  </span>
                  <ArrowRight size={13} className="shrink-0 text-[var(--bw-muted)]" />
                </Link>
              ))}
            </div>
          </section>
        </aside>
      </div>

      {/* BOTTOM SECTION: Quick Expense Sheet / Expense Log In */}
      {(!needle || /expense|petty|claim|cash|voucher|report/i.test(needle)) && <HomeExpensePettyCashHub mode="compact" />}

      {/* Add Custom Module Modal */}
      {addModalOpen && (
        <Modal title="Add a New Module to All Sections" onClose={() => setAddModalOpen(false)}>
          <div className="grid gap-3">
            <Field label="Module Name">
              <Text value={draftLabel} onChange={setDraftLabel} maxLength={80} placeholder="e.g. UAE Reference Hub, Private Tracker, Bank Rates Vault…" />
            </Field>
            <Field label="Short Description">
              <Text value={draftBlurb} onChange={setDraftBlurb} maxLength={180} placeholder="What this module stores (sub-pages, Excel sheets, files, dashboards…)" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Card Color Tone">
                <select
                  value={draftTone}
                  onChange={(e) => setDraftTone(e.target.value as CustomModuleTone)}
                  className="h-10 w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-3 text-xs font-semibold"
                >
                  {TONE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Icon">
                <select
                  value={draftIcon}
                  onChange={(e) => setDraftIcon(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-3 text-xs font-semibold"
                >
                  {Object.keys(CUSTOM_ICON_MAP).map((ic) => (
                    <option key={ic} value={ic}>{ic}</option>
                  ))}
                </select>
              </Field>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={draftOwnerOnly} onChange={(e) => setDraftOwnerOnly(e.target.checked)} />
              Owner-only private module (hidden from non-Owner staff)
            </label>
            <p className="m-0 text-[11px] text-[var(--bw-muted)]">
              Creates a full custom page with nested Sub-Pages, Sub-Sections, Excel Sheets, Tables, Dashboards, Templates, Cloud File Storage &amp; Sticky Notes — saved permanently in DB across all devices until deleted.
            </p>
            <div className="flex justify-end gap-2">
              <Btn onClick={() => setAddModalOpen(false)}>Cancel</Btn>
              <Btn
                tone="primary"
                onClick={async () => {
                  if (!draftLabel.trim()) return toast('Enter a module name', 'err');
                  const ok = await mutateModules(
                    {
                      action: 'add_module',
                      label: draftLabel.trim(),
                      blurb: draftBlurb.trim(),
                      tone: draftTone,
                      iconName: draftIcon,
                      ownerOnly: draftOwnerOnly,
                    },
                    `Module "${draftLabel.trim()}" added to All sections!`,
                  );
                  if (ok) setAddModalOpen(false);
                }}
              >
                Create Module
              </Btn>
            </div>
          </div>
        </Modal>
      )}

      {/* Rename / Edit Existing or Custom Module Modal */}
      {editingMod && (
        <Modal title={`Customise Module · ${editingMod.label}`} onClose={() => setEditingMod(null)}>
          <div className="grid gap-3">
            <Field label="Module Name">
              <Text value={draftLabel} onChange={setDraftLabel} maxLength={80} />
            </Field>
            <Field label="Subtitle / Description">
              <Text value={draftBlurb} onChange={setDraftBlurb} maxLength={180} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Card Color Tone">
                <select
                  value={draftTone}
                  onChange={(e) => setDraftTone(e.target.value as CustomModuleTone)}
                  className="h-10 w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-3 text-xs font-semibold"
                >
                  {TONE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </Field>
              {editingMod.isCustom && (
                <Field label="Icon">
                  <select
                    value={draftIcon}
                    onChange={(e) => setDraftIcon(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-3 text-xs font-semibold"
                  >
                    {Object.keys(CUSTOM_ICON_MAP).map((ic) => (
                      <option key={ic} value={ic}>{ic}</option>
                    ))}
                  </select>
                </Field>
              )}
            </div>
            {editingMod.isCustom && (
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input type="checkbox" checked={draftOwnerOnly} onChange={(e) => setDraftOwnerOnly(e.target.checked)} />
                Owner-only private module
              </label>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {!editingMod.isCustom ? (
                <Btn
                  onClick={async () => {
                    const ok = await mutateModules(
                      { action: 'override_module', key: editingMod.key, reset: true },
                      'Restored default module name & style',
                    );
                    if (ok) setEditingMod(null);
                  }}
                >
                  Reset to Default
                </Btn>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Btn onClick={() => setEditingMod(null)}>Cancel</Btn>
                <Btn
                  tone="primary"
                  onClick={async () => {
                    if (!draftLabel.trim()) return toast('Module name cannot be empty', 'err');
                    const payload = editingMod.isCustom
                      ? {
                          action: 'update_module',
                          key: editingMod.key,
                          label: draftLabel.trim(),
                          blurb: draftBlurb.trim(),
                          tone: draftTone,
                          iconName: draftIcon,
                          ownerOnly: draftOwnerOnly,
                        }
                      : {
                          action: 'override_module',
                          key: editingMod.key,
                          label: draftLabel.trim(),
                          blurb: draftBlurb.trim(),
                          tone: draftTone,
                        };
                    const ok = await mutateModules(payload, 'Module updated across all devices');
                    if (ok) setEditingMod(null);
                  }}
                >
                  Save Changes
                </Btn>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
