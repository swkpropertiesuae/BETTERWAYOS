'use client';

/**
 * Betterway OS shell — the SWKOS shell (`src/web/components/Shell.tsx`) in Next.js:
 * 56px top bar (menu, back, brand, breadcrumb, Dubai clock, search, Customise UI, alerts, Quick Add, account menu),
 * a collapsible sidebar for the open section, a numbered workflow stepper with Prev / Next, and a phone tab bar.
 * Sections, names and order come from src/lib/os-nav.ts.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Edit3,
  ArrowLeft,
  ArrowRight,
  Bell,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  HelpCircle,
  Home,
  KanbanSquare,
  Languages,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  MessagesSquare,
  Moon,
  Palette,
  PhoneCall,
  Plus,
  QrCode,
  Receipt,
  Search,
  Sun,
  Timer,
  UserRound,
  Users,
  Video,
  X,
} from '@/components/ui/icons';
import { useOs } from './OsProvider';
import { GuideOverlayLayer, PageQuickGuideBar } from './GuideOverlay';
import { LogoAmbientBackground } from './LogoAmbientBackground';
import { formatShortDuration, LOCK_OS_EVENT, SCREEN_TIME_UPDATE_EVENT, type LiveScreenTimeState } from './ScreenLockGate';
import { PageSections, TOGGLE_PAGE_EDIT } from '@/components/office/PageSections';
import { StaffAvatar } from './UiKit';
import { getLastInsideUnreadSnapshot, INSIDE_UNREAD_EVENT, type InsideUnreadSnapshot } from './InsideLiveNotifier';
import { onLivePing } from '@/lib/live/client';
import { useInstantApi } from '@/lib/client-cache';
import { QUICK_CREATE, canSee, findNav, hiddenFor, launcherApps, type NavItem, type NavUser } from '@/lib/os-nav';

const START = '/os';
const cls = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');

/** Close a popover when clicking outside it. */
function useClickOutside<T extends HTMLElement>(onOutside: () => void) {
  const ref = useRef<T>(null);
  const onOutsideRef = useRef(onOutside);
  useEffect(() => {
    onOutsideRef.current = onOutside;
  }, [onOutside]);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutsideRef.current();
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  return ref;
}

/** Live Dubai time (Gulf Standard Time). */
function DubaiClock() {
  const [t, setT] = useState<Date | null>(null);
  useEffect(() => {
    setT(new Date());
    const i = setInterval(() => setT(new Date()), 20000);
    return () => clearInterval(i);
  }, []);
  if (!t) return null;
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', hour12: true }).format(t).toUpperCase();
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', day: '2-digit', month: 'short' }).format(t);
  return (
    <span className="swk-chip swk-hide-md" title={`Dubai · ${time} · ${day} (GST, UTC+4)`}>
      <span className="dot" />
      Dubai <b>{time}</b>
      <span className="hidden 2xl:inline text-[var(--bw-muted)]">· {day}</span>
    </span>
  );
}

type Notice = { id: string; title: string; body?: string; href?: string; is_read: boolean };

function NotificationBell({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Notice[]>([]);
  const ref = useClickOutside<HTMLDivElement>(() => setOpen(false));

  const refreshNotices = useCallback(() => {
    if (!enabled) return;
    fetch('/api/v1/notifications', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.notifications && setRows(d.notifications))
      .catch(() => {});
  }, [enabled]);

  useEffect(() => {
    refreshNotices();
  }, [refreshNotices, pathname]);

  useEffect(() => {
    if (!enabled) return;
    const offLive = onLivePing((p) => {
      if (p.event === 'chat' || p.event === 'data') refreshNotices();
    });
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshNotices();
    }, 8_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') refreshNotices();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      offLive();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [enabled, refreshNotices]);

  const unread = rows.filter((n) => !n.is_read).length;
  const readAll = async () => {
    try {
      await fetch('/api/v1/notifications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ markAllRead: true }) });
      setRows((p) => p.map((n) => ({ ...n, is_read: true })));
    } catch {
      /* ignore */
    }
  };
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="swk-tbtn"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) refreshNotices();
        }}
        aria-label={`Notifications, ${unread} unread`}
      >
        <Bell size={17} />
        {unread > 0 && <span className="count">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="swk-menu swk-menu-notice">
          <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--bw-line)] bg-[#070e1a] text-white shrink-0">
            <Bell size={15} className="text-[#d7b158] shrink-0" />
            <b className="font-display text-[14px] text-white truncate">Corporate Alerts &amp; Briefings</b>
            <div className="flex-1" />
            {unread > 0 && (
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-full bg-[#0e6954] hover:bg-[#179373] text-white px-2.5 py-1 text-[11px] font-bold border-0 cursor-pointer shrink-0 transition"
                onClick={() => void readAll()}
              >
                <Check size={12} /> Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close notifications"
              className="grid size-7 place-items-center rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
            >
              <X size={13} />
            </button>
          </div>
          <div className="flex-1 min-h-0 max-h-[60dvh] overflow-y-auto overscroll-contain">
            {!rows.length ? (
              <div className="p-8 text-center text-[var(--bw-muted)] text-sm">You&apos;re all caught up.</div>
            ) : (
              rows.slice(0, 30).map((n) => (
                <button
                  type="button"
                  key={n.id}
                  className={cls(
                    'w-full text-start px-4 py-3 border-0 border-b border-[var(--bw-line)] bg-transparent cursor-pointer hover:bg-[var(--bw-soft)] transition',
                    !n.is_read && 'bg-[var(--bw-primary-tint)] border-s-4 border-s-[var(--bw-primary)]',
                  )}
                  onClick={() => {
                    setOpen(false);
                    if (n.href) router.push(n.href);
                  }}
                >
                  <div className="flex gap-2.5 items-start">
                    {!n.is_read && <span className="w-2.5 h-2.5 rounded-full bg-[var(--bw-primary)] dark:bg-[var(--bw-gold)] mt-1 flex-none" />}
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-bold text-[var(--bw-ink)] break-words">{n.title}</div>
                      {n.body && <div className="text-xs text-[var(--bw-body)] line-clamp-3 mt-0.5 leading-relaxed break-words">{n.body}</div>}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function InsideTopButton({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  const [unread, setUnread] = useState<number>(() => getLastInsideUnreadSnapshot().totalUnread);

  useEffect(() => {
    if (!enabled) return;
    const onUnread = (e: Event) => {
      const detail = (e as CustomEvent<InsideUnreadSnapshot>).detail;
      if (detail) setUnread(detail.totalUnread);
    };
    window.addEventListener(INSIDE_UNREAD_EVENT, onUnread);
    return () => window.removeEventListener(INSIDE_UNREAD_EVENT, onUnread);
  }, [enabled]);

  const active = Boolean(pathname?.startsWith('/inside'));
  return (
    <Link
      href="/inside"
      className={cls(
        'swk-tbtn relative !w-auto !flex items-center px-2.5 gap-1.5 no-underline transition',
        unread > 0
          ? '!bg-[#0E6954] !text-white !border-[#D7B158] shadow-sm'
          : active
            ? '!bg-[#070E1A] !text-[#ECD9A2] !border-[#D7B158]/60'
            : '!border-[#0E6954]/40 hover:!border-[#0E6954]',
      )}
      title={unread > 0 ? `Betterway Inside (${unread} unread)` : 'Betterway Inside · Team Chat'}
      aria-label={unread > 0 ? `Betterway Inside, ${unread} unread messages` : 'Betterway Inside'}
    >
      <MessagesSquare size={16} className={unread > 0 ? 'text-[#ECD9A2]' : 'text-[#0E6954] dark:text-[#8adbc4]'} />
      <span className="hidden md:inline text-[12px] font-bold">Inside</span>
      {unread > 0 && (
        <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#D7B158] text-[#070E1A] text-[10px] font-extrabold leading-none">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}

function QuickCreate({ items }: { items: typeof QUICK_CREATE }) {
  const [open, setOpen] = useState(false);
  const ref = useClickOutside<HTMLDivElement>(() => setOpen(false));
  if (!items.length) return null;
  return (
    <div className="relative" ref={ref}>
      <button type="button" className="swk-create" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Quick Add">
        <Plus size={16} />
        <span className="swk-hide-sm">Quick Add</span>
        <ChevronDown size={14} className="opacity-75 swk-hide-sm" />
      </button>
      {open && (
        <div role="menu" className="swk-menu">
          {items.map((i) => (
            <Link key={i.to} role="menuitem" href={i.to} onClick={() => setOpen(false)}>
              <span className="ic">
                <i.icon size={16} />
              </span>
              <span>
                <b className="font-semibold text-[var(--bw-ink)]">{i.label}</b>
                <small>{i.desc}</small>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

type LivePulseSummary = {
  ongoingLeadsCount: number;
  cancelledLostCount: number;
  openTasksCount: number;
  activeLoginsCount: number;
  pendingApprovalsCount: number;
};

/**
 * Floating Workspace Navigator Popup replacing the docked left sidebar throughout Betterway OS.
 * Displays live highlighted results ("What is going on now"), the active dedicated page,
 * all grouped dedicated pages in the open section, and instant switching to every OS workspace.
 * Fits cleanly inside 100dvh with an always-visible Back button and link to the Dedicated Sidebar Page.
 */
function WorkspaceNavigatorPopup({
  open,
  onClose,
  sectionKey,
  sectionLabel,
  pageTitle,
  items,
  activeTo,
  numbered,
  user,
  hiddenNavList,
  pulse,
}: {
  open: boolean;
  onClose: () => void;
  sectionKey?: string;
  sectionLabel: string;
  pageTitle: string;
  items: NavItem[];
  activeTo: string;
  numbered: boolean;
  user: NavUser;
  hiddenNavList: readonly string[];
  pulse: LivePulseSummary;
}) {
  const [filterQ, setFilterQ] = useState('');
  const allSections = useMemo(() => launcherApps(user, hiddenNavList), [user, hiddenNavList]);

  if (!open) return null;

  const hasGroups = items.some((i) => Boolean(i.group));
  const groupedSections: Array<{ groupLabel: string; entries: Array<{ item: NavItem; idx: number }> }> = [];
  if (items.length > 0) {
    if (hasGroups) {
      items.forEach((item, idx) => {
        const g = item.group || sectionLabel;
        const existing = groupedSections.find((s) => s.groupLabel === g);
        if (existing) existing.entries.push({ item, idx });
        else groupedSections.push({ groupLabel: g, entries: [{ item, idx }] });
      });
    } else {
      groupedSections.push({ groupLabel: sectionLabel, entries: items.map((item, idx) => ({ item, idx })) });
    }
  }

  const needle = filterQ.trim().toLowerCase();
  const filteredApps = needle
    ? allSections.filter((a) =>
        [a.label, a.blurb, ...a.items.map((x) => `${x.label} ${x.desc ?? ''}`)].join(' ').toLowerCase().includes(needle),
      )
    : allSections;

  const dedicatedSidebarHref = sectionKey ? `/os/sidebar?section=${encodeURIComponent(sectionKey)}` : '/os/sidebar';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workspace Navigator & Live Activity Popup"
      className="fixed inset-0 z-[105] bg-[#070e1a]/55 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4 overflow-hidden no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:rounded-[24px] border border-[var(--bw-gold)]/55 bg-[var(--bw-card)] shadow-[0_28px_72px_-18px_rgba(4,24,18,0.65)] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Highlighted Live Status Banner ("What Is Going On Now") — Always Pinned */}
        <div
          className="shrink-0 p-4 sm:p-5 bg-[linear-gradient(135deg,#042c22_0%,#074637_52%,#0b5c48_100%)] text-white border-b border-[#d7b158]/40 space-y-3.5"
          style={{ paddingTop: 'calc(1rem + env(safe-area-inset-top, 0px))' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onClose}
                aria-label="Back and close workspace navigator"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/12 hover:bg-white/22 px-3 h-8 text-xs font-bold text-white cursor-pointer shrink-0 transition"
              >
                <ArrowLeft size={13} /> Back
              </button>
              <img src="/brand/betterway-icon.svg" alt="" className="size-8 object-contain shrink-0 hidden sm:block" />
              <div className="min-w-0">
                <div className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#ecd9a2] truncate">
                  Live Workspace Popup · Currently Open Dedicated Page
                </div>
                <div className="font-display text-base sm:text-lg font-extrabold text-white truncate">
                  {sectionLabel} — <span className="text-[#ecd9a2]">{pageTitle}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Link
                href={dedicatedSidebarHref}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#d7b158]/50 bg-[#d7b158]/20 hover:bg-[#d7b158]/30 px-3 h-8 text-xs font-bold text-[#ecd9a2] no-underline transition"
              >
                <LayoutGrid size={12} /> <span className="hidden sm:inline">Dedicated Sidebar</span>
              </Link>
              <Link
                href={START}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 px-3 h-8 text-xs font-bold text-white no-underline transition"
              >
                Home
              </Link>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close workspace popup"
                className="grid size-8 place-items-center rounded-full border border-white/25 bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Highlighted Live Results Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <Link
              href="/os/dashboard"
              onClick={onClose}
              className="bw-shine-green rounded-2xl px-3.5 py-2 no-underline block"
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-100">
                <span>Ongoing / In Process</span>
                <CheckCircle2 size={13} />
              </div>
              <div className="font-display font-mono-num text-lg sm:text-xl font-extrabold text-white mt-0.5">
                {pulse.ongoingLeadsCount}
              </div>
              <div className="text-[10.5px] text-emerald-50/90">Highlighted green leads →</div>
            </Link>

            <Link
              href="/os/dashboard"
              onClick={onClose}
              className={cls(
                'rounded-2xl px-3.5 py-2 no-underline block',
                pulse.cancelledLostCount > 0
                  ? 'bw-shine-red'
                  : 'border border-white/15 bg-white/10 text-white',
              )}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-extrabold uppercase tracking-wider text-red-100">
                <span>Cancelled / Lost</span>
                <AlertTriangle size={13} />
              </div>
              <div className="font-display font-mono-num text-lg sm:text-xl font-extrabold text-white mt-0.5">
                {pulse.cancelledLostCount}
              </div>
              <div className="text-[10.5px] text-red-50/90">
                {pulse.cancelledLostCount > 0 ? 'Red alerts with reasons →' : 'No red alerts right now'}
              </div>
            </Link>

            <Link
              href="/os/coordinator"
              onClick={onClose}
              className="rounded-2xl border border-[#d7b158]/45 bg-white/10 px-3.5 py-2 no-underline block"
            >
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#ecd9a2]">Case Logins</div>
              <div className="font-display font-mono-num text-lg sm:text-xl font-extrabold text-white mt-0.5">
                {pulse.activeLoginsCount}
              </div>
              <div className="text-[10.5px] text-emerald-100/85">Active client applications →</div>
            </Link>

            <Link
              href="/os#assigned-tasks"
              onClick={onClose}
              className="rounded-2xl border border-white/15 bg-white/10 px-3.5 py-2 no-underline block"
            >
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#ecd9a2]">Assigned Tasks</div>
              <div className="font-display font-mono-num text-lg sm:text-xl font-extrabold text-white mt-0.5">
                {pulse.openTasksCount}
              </div>
              <div className="text-[10.5px] text-emerald-100/85">Open follow-ups &amp; actions →</div>
            </Link>
          </div>
        </div>

        {/* Fit-to-Screen Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
          {groupedSections.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-primary)]">
                  Dedicated Pages in {sectionLabel}
                </span>
                <span className="text-[11px] text-[var(--bw-muted)]">Click any page to open full-width</span>
              </div>
              {groupedSections.map((sec) => (
                <div key={sec.groupLabel} className="swk-sidebar-group space-y-2">
                  {hasGroups && (
                    <div className="swk-sidebar-group-label !px-1">
                      <span>{sec.groupLabel}</span>
                    </div>
                  )}
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {sec.entries.map(({ item: i, idx }) => {
                      const active = i.to === activeTo;
                      return (
                        <Link
                          key={i.to}
                          href={i.to}
                          onClick={onClose}
                          aria-current={active ? 'page' : undefined}
                          className={cls(
                            'flex items-start gap-2.5 rounded-2xl border p-3 no-underline',
                            active
                              ? 'bw-pill-ongoing border-[#34d399]'
                              : 'border-[var(--bw-line)] bg-[var(--bw-soft)]/70',
                          )}
                        >
                          <span
                            className={cls(
                              'grid size-8 shrink-0 place-items-center rounded-xl',
                              active ? 'bg-white/20 text-white' : 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary)]',
                            )}
                          >
                            <i.icon size={15} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-1.5">
                              <b className={cls('text-xs font-bold truncate', active ? 'text-white' : 'text-[var(--bw-ink)]')}>
                                {i.label}
                              </b>
                              {active ? (
                                <span className="rounded-full bg-white/25 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-white">
                                  Live
                                </span>
                              ) : numbered && !hasGroups ? (
                                <span className="font-mono text-[10px] font-bold text-[var(--bw-muted)]">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                              ) : null}
                            </span>
                            {i.desc && (
                              <span className={cls('block text-[11px] line-clamp-1 mt-0.5', active ? 'text-emerald-50/90' : 'text-[var(--bw-muted)]')}>
                                {i.desc}
                              </span>
                            )}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Switch to Any Dedicated Page Across Betterway OS */}
          <div className="pt-4 border-t border-[var(--bw-line)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-muted)]">
                Jump to Any Dedicated Page (Workflow Pinned)
              </span>
              <div className="relative w-full sm:w-64">
                <Search size={13} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
                <input
                  value={filterQ}
                  onChange={(e) => setFilterQ(e.target.value)}
                  placeholder="Filter pages…"
                  className="h-8 w-full rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] ps-8 pe-3 text-xs outline-none focus:border-[var(--bw-primary)]"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {filteredApps.map((app) => {
                const isCurSection = app.label === sectionLabel;
                return (
                  <Link
                    key={app.key}
                    href={app.landing}
                    onClick={onClose}
                    className={cls(
                      'flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold no-underline',
                      isCurSection
                        ? 'border-[var(--bw-primary)] bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)]'
                        : 'border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-ink)]',
                    )}
                  >
                    <app.icon size={14} className="shrink-0 text-[var(--bw-primary)]" />
                    <span className="truncate">{app.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Steps of the open section one after another, with Previous / Next. */
function WorkflowStepper({ label, items, activeTo }: { label: string; items: NavItem[]; activeTo: string }) {
  const router = useRouter();
  const activeRef = useRef<HTMLAnchorElement | null>(null);
  const idx = items.findIndex((i) => i.to === activeTo);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
  }, [activeTo]);
  const prev = idx > 0 ? items[idx - 1] : null;
  const next = idx >= 0 && idx < items.length - 1 ? items[idx + 1] : null;
  return (
    <div className="swk-workflow-bar no-print" role="region" aria-label={`${label} workflow steps`} data-bw-guide="workflow-stepper">
      <div className="swk-workflow-steps">
        {items.map((step, n) => {
          const active = n === idx;
          return (
            <Link
              key={step.to}
              ref={active ? activeRef : undefined}
              href={step.to}
              className={cls('swk-wf-pill', active && 'active')}
              aria-current={active ? 'step' : undefined}
              title={step.desc || step.label}
            >
              <span className="swk-wf-num">{n + 1}</span>
              <span>{step.label}</span>
            </Link>
          );
        })}
      </div>
      <div className="swk-wf-nav">
        <button type="button" className="btn outline sm" disabled={!prev} onClick={() => prev && router.push(prev.to)} title={prev ? `Previous: ${prev.label}` : 'First step'}>
          <ChevronLeft size={14} /> Prev
        </button>
        <button type="button" className="btn green sm" disabled={!next} onClick={() => next && router.push(next.to)} title={next ? `Next: ${next.label}` : 'Final step'}>
          {next ? `Next: ${next.label}` : 'Final step'} <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}

function SearchPalette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Array<{ type: string; title: string; subtitle: string; href: string }>>([]);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const run = async (v: string) => {
    setQ(v);
    abortRef.current?.abort();
    if (v.trim().length < 2) {
      abortRef.current = null;
      setRes([]);
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const r = await fetch(`/api/v1/utilities/search?q=${encodeURIComponent(v)}`, { signal: ctrl.signal });
      if (r.ok && !ctrl.signal.aborted) {
        setRes((await r.json()).results ?? []);
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
  };
  return (
    <div className="fixed inset-0 z-[115] bg-black/45 backdrop-blur-sm flex items-start justify-center pt-14 sm:pt-20 px-3 sm:px-4 no-print" onClick={onClose}>
      <div className="w-full max-w-xl bw-card shadow-[var(--bw-shadow-floating)] overflow-hidden max-h-[calc(100dvh-5rem)] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--bw-glass-rim)]">
          <Search size={16} className="text-[var(--bw-primary)]" />
          <input
            autoFocus
            value={q}
            onChange={(e) => void run(e.target.value)}
            placeholder="Search clients, cases, banks, RMs, developers…"
            className="flex-1 bg-transparent outline-none text-sm text-[var(--bw-ink)]"
          />
          <button type="button" onClick={onClose} className="swk-tbtn" aria-label="Close search">
            <X size={15} />
          </button>
        </div>
        <div className="max-h-80 overflow-y-auto divide-y divide-[var(--bw-line)]">
          {!res.length ? (
            <div className="p-6 text-center text-xs text-[var(--bw-muted)]">Type at least 2 characters to search Betterway OS.</div>
          ) : (
            res.map((r, i) => (
              <Link key={`${r.href}-${i}`} href={r.href} onClick={onClose} className="flex items-center justify-between px-4 py-2.5 hover:bg-[var(--bw-hover)] text-xs">
                <div>
                  <div className="font-semibold text-[var(--bw-ink)]">{r.title}</div>
                  <div className="text-[var(--bw-muted)]">{r.subtitle}</div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] dark:text-[#8fe2c6] text-[10px] font-bold uppercase tracking-wide">{r.type}</span>
              </Link>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function OsShell({ children }: { children: React.ReactNode }) {
  const { user, dark, toggleDark, toggleRtl, logout, setCustomizerOpen, canCustomise, uiConfig, guideMode, toggleGuideMode } = useOs();
  const pathname = usePathname() || START;
  const sp = useSearchParams();
  const router = useRouter();
  const search = sp?.toString() ? `?${sp.toString()}` : '';

  const [palette, setPalette] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [navPopupOpen, setNavPopupOpen] = useState(false);
  const [screenTimeSec, setScreenTimeSec] = useState(0);
  const userRef = useClickOutside<HTMLDivElement>(() => setUserMenu(false));

  const { data: overviewData } = useInstantApi<{
    kpis?: {
      totalCaseLoginsCount?: number;
      pendingApprovalsCount?: number;
      ongoingLeadsCount?: number;
      cancelledLostLeadsCount?: number;
    };
    myTasks?: Array<{ status?: string }>;
  }>(user ? '/api/v1/dashboard/overview' : null);

  const pulse: LivePulseSummary = useMemo(
    () => ({
      ongoingLeadsCount: overviewData?.kpis?.ongoingLeadsCount ?? 0,
      cancelledLostCount: overviewData?.kpis?.cancelledLostLeadsCount ?? 0,
      openTasksCount: (overviewData?.myTasks ?? []).filter((t) => t.status !== 'Done').length,
      activeLoginsCount: overviewData?.kpis?.totalCaseLoginsCount ?? 0,
      pendingApprovalsCount: overviewData?.kpis?.pendingApprovalsCount ?? 0,
    }),
    [overviewData],
  );

  useEffect(() => {
    const onSt = (e: Event) => {
      const detail = (e as CustomEvent<LiveScreenTimeState>).detail;
      if (detail && typeof detail.activeSeconds === 'number') {
        setScreenTimeSec(detail.activeSeconds);
      }
    };
    window.addEventListener(SCREEN_TIME_UPDATE_EVENT, onSt);
    return () => window.removeEventListener(SCREEN_TIME_UPDATE_EVENT, onSt);
  }, []);

  useEffect(() => setNavPopupOpen(false), [pathname, search]);
  useEffect(() => {
    const onOpenPopup = () => setNavPopupOpen(true);
    window.addEventListener('bw:open-workspace-popup', onOpenPopup);
    return () => window.removeEventListener('bw:open-workspace-popup', onOpenPopup);
  }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette(true);
      }
      if (e.key === 'Escape') {
        setPalette(false);
        setNavPopupOpen(false);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const isHome = pathname === START;
  const isSidebarPage = pathname === '/os/sidebar';
  const here = isHome || isSidebarPage ? null : findNav(pathname, search);
  const hiddenNav = useMemo(() => hiddenFor(user, uiConfig.hiddenNav), [user, uiConfig.hiddenNav]);
  const isBlockedByOwner = useMemo(() => {
    if (!user || user.role === 'OWNER' || isHome || !here) return false;
    const full = `${pathname}${search}`;
    return hiddenNav.has(`app:${here.section.key}`) || hiddenNav.has(here.item.to) || hiddenNav.has(pathname) || hiddenNav.has(full);
  }, [user, isHome, here, hiddenNav, pathname, search]);
  const items = useMemo(() => (here ? here.section.items.filter((i) => canSee(i.access, user) && !hiddenNav.has(i.to)) : []), [here, user, hiddenNav]);
  const showSectionNav = !!here && items.length > 1 && !isBlockedByOwner;
  const isChat = pathname.startsWith('/os/inside');
  const isOwnerWorkspace = here?.section.key === 'shabib_corner';
  const pageTitle = isHome ? 'All sections' : isSidebarPage ? 'Dedicated Sidebar' : here?.item.label ?? 'Betterway OS';
  const sectionLabel = isHome || isSidebarPage ? 'Betterway OS' : here?.section.label ?? 'Workspace';
  const quick = QUICK_CREATE.filter((i) => canSee(i.access, user) && !hiddenNav.has(i.to));
  const isOwner = Boolean(user?.isOwner);
  const ownerHome = isOwner ? '/os/place' : '/os/dashboard';
  const showTopPopupTrigger = (!isHome && !isSidebarPage) || Boolean(uiConfig.showLiveWorkspacePopup);

  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push(START);
  };

  const tabs = [
    { key: 'home', label: 'Home', to: START, icon: LayoutGrid, active: isHome, appKey: '', access: undefined },
    { key: 'owner', label: isOwner ? 'Owner' : 'Dashboard', to: ownerHome, icon: isOwner ? Crown : Home, active: pathname === ownerHome, appKey: isOwner ? 'shabib_corner' : 'dashboard', access: undefined },
    { key: 'deals', label: 'Deals', to: '/os/pipeline', icon: KanbanSquare, active: pathname.startsWith('/os/pipeline'), appKey: 'pipeline', access: 'pipeline' as const },
    { key: 'desk', label: 'Desk', to: '/os/mortgage-desk', icon: Calculator, active: pathname.startsWith('/os/mortgage-desk'), appKey: 'mortgage_desk', access: 'pipeline' as const },
    { key: 'expenses', label: 'Expenses', to: '/os/expenses', icon: Receipt, active: pathname.startsWith('/os/expenses'), appKey: 'expenses', access: undefined },
  ].filter((t) => (!t.access || canSee(t.access, user)) && (!t.appKey || (!hiddenNav.has(`app:${t.appKey}`) && !hiddenNav.has(t.to))));

  return (
    <div className="swk-app h-[100dvh] overflow-hidden text-[var(--bw-ink)]">
      <LogoAmbientBackground variant="os" enabled={uiConfig.ambientMotion !== false} />
      <div className="swk-main-col">
        <header className="swk-top no-print">
          {/* Live Status & Dedicated Page Navigator Popup Button (hidden on Home by default; toggleable in Customise UI) */}
          {showTopPopupTrigger && (
            <button
              type="button"
              className="bw-nav-popup-trigger"
              onClick={() => setNavPopupOpen((o) => !o)}
              aria-label="Open Workspace Navigator & Live Activity Popup"
              aria-expanded={navPopupOpen}
              title="Open Dedicated Pages & Live Status Popup"
            >
              <Menu size={15} />
              <span className="hidden sm:inline max-w-[130px] truncate">{here ? here.section.label : 'Pages & Live'}</span>
              {pulse.ongoingLeadsCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#10b981] px-1.5 py-0.5 font-mono-num text-[10px] font-extrabold text-white shadow-xs">
                  {pulse.ongoingLeadsCount}
                </span>
              )}
              {pulse.cancelledLostCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#dc2626] px-1.5 py-0.5 font-mono-num text-[10px] font-extrabold text-white shadow-xs">
                  !{pulse.cancelledLostCount}
                </span>
              )}
            </button>
          )}

          {!isHome && (
            <button type="button" className="btn outline sm shrink-0 swk-back-btn" onClick={goBack} aria-label="Back to the previous page">
              <ArrowLeft size={15} /> <span className="swk-hide-sm">Back</span>
            </button>
          )}
          <Link href={START} className="swk-top-brand" aria-label="Betterway Mortgages OS, start page">
            <img
              className="word"
              src={dark ? '/brand/betterway-logo-horizontal-dark-transparent.svg' : '/brand/betterway-logo-horizontal-light-transparent.svg'}
              alt="Betterway Mortgages"
            />
          </Link>
          <div className="swk-top-title">
            <div className="crumb">
              <Link href={START} className="hidden 2xl:inline shrink-0">Betterway OS</Link>
              {here && (
                <>
                  <ChevronRight size={12} className="hidden 2xl:inline shrink-0" />
                  <button
                    type="button"
                    onClick={() => setNavPopupOpen(true)}
                    className="truncate border-0 bg-transparent p-0 text-inherit cursor-pointer hover:text-[var(--bw-primary)] font-semibold"
                  >
                    {here.section.label}
                  </button>
                  <ChevronRight size={12} className="shrink-0" />
                </>
              )}
              {!here && <ChevronRight size={12} className="hidden 2xl:inline shrink-0" />}
              <b className="truncate">{pageTitle}</b>
            </div>
          </div>
          <div className="flex-1 min-w-[4px] lg:hidden" />
          <DubaiClock />
          <button
            type="button"
            className="swk-tbtn swk-hide-md !w-auto !flex items-center px-2.5 gap-1.5"
            onClick={() => window.dispatchEvent(new Event(LOCK_OS_EVENT))}
            title="Today's active OS screen time — click to lock screen & require QR unlock"
            aria-label="Lock Betterway OS screen"
          >
            <Timer size={14} className="text-[var(--bw-primary)]" />
            <span className="font-mono-num text-[11.5px] font-bold">{formatShortDuration(screenTimeSec)}</span>
            <Lock size={12} className="opacity-70" />
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={guideMode}
            data-bw-guide-toggle="1"
            className="bw-guide-toggle"
            onClick={toggleGuideMode}
            title={
              guideMode
                ? 'Visual Guide ON — click any ? badge to see what a box does & its visual usage. Click to turn OFF.'
                : 'Turn ON Visual Guide — shows a ? button on every section & box explaining what it is and how to use it.'
            }
            aria-label={guideMode ? 'Turn Visual Guide off' : 'Turn Visual Guide on'}
          >
            <HelpCircle size={15} className={guideMode ? 'text-[#d7b158]' : 'text-[#0e6954]'} />
            <span className="hidden sm:inline">Guide</span>
            <span className="bw-guide-switch-track" aria-hidden>
              <span className="bw-guide-switch-knob" />
            </span>
            <span className={`bw-guide-status-lbl text-[10px] font-extrabold uppercase tracking-wide ${guideMode ? 'text-[#ecd9a2]' : 'text-[var(--bw-muted)]'}`}>
              {guideMode ? 'ON' : 'OFF'}
            </span>
          </button>
          <button type="button" className="swk-search-pill" onClick={() => setPalette(true)} aria-label="Search (Ctrl K)">
            <Search size={15} />
            <span className="swk-hide-sm">Search OS…</span>
            <kbd>Ctrl K</kbd>
          </button>
          {canCustomise && (
            <button type="button" className="swk-tbtn swk-hide-sm !w-auto !flex items-center px-2.5 gap-1.5" onClick={() => setCustomizerOpen(true)} title="Customise UI Studio (Owner & Admin) — 200+ themes, 21st.dev effects, colors, fonts, cards, buttons, tables & stickies">
              <Palette size={16} />
              <span className="hidden xl:inline text-[12px] font-semibold">Customise UI</span>
            </button>
          )}
          {canCustomise && (
            <button type="button" className="swk-tbtn swk-hide-sm !w-auto !flex items-center px-2.5 gap-1.5" onClick={() => window.dispatchEvent(new Event(TOGGLE_PAGE_EDIT))} title="Edit UI (Owner & Admin) — click any text, card, section, sticky note, or item inside sticky notes to edit live">
              <Edit3 size={16} />
              <span className="hidden xl:inline text-[12px] font-semibold">Edit UI</span>
            </button>
          )}
          <button type="button" className="swk-tbtn swk-hide-sm" onClick={toggleDark} title={dark ? 'Switch to light mode' : 'Switch to dark mode'} aria-label="Toggle theme">
            {dark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <Link href="/os/meetings" className="swk-tbtn swk-hide-sm" title="Video Calls & Team Meetings (In-House, Meet & Zoom)" aria-label="Video Calls & Team Meetings">
            <Video size={17} />
          </Link>
          <InsideTopButton enabled={!!user} />
          <NotificationBell enabled={!!user} />
          <span className="hidden md:inline-flex">
            <QuickCreate items={quick} />
          </span>
          <div className="relative" ref={userRef}>
            <button type="button" className="swk-avatar cursor-pointer" onClick={() => setUserMenu((o) => !o)} aria-label="Account menu" aria-expanded={userMenu}>
              {user ? <StaffAvatar name={user.name} avatarUrl={user.avatarUrl} initials={user.initials} size="sm" /> : <UserRound size={18} />}
            </button>
            {userMenu && (
              <div className="swk-menu" style={{ minWidth: 260 }}>
                <div className="px-3 py-2.5">
                  <div className="font-semibold text-[var(--bw-ink)] text-[14px] truncate">{user?.name}</div>
                  <div className="text-xs text-[var(--bw-muted)] truncate">{user?.email}</div>
                </div>
                <div className="sep" />
                <button type="button" className="item" onClick={() => { setUserMenu(false); toggleGuideMode(); }}>
                  <span className="ic"><HelpCircle size={16} /></span>Visual Guide (?) — {guideMode ? 'Turn OFF' : 'Turn ON'}
                </button>
                <Link href="/os/sidebar" onClick={() => setUserMenu(false)}>
                  <span className="ic"><LayoutGrid size={16} /></span>Dedicated Sidebar Page
                </Link>
                <button type="button" className="item" onClick={() => { setUserMenu(false); window.dispatchEvent(new Event(LOCK_OS_EVENT)); }}>
                  <span className="ic"><Lock size={16} /></span>Lock OS (QR Unlock · {formatShortDuration(screenTimeSec)})
                </button>
                <Link href="/os/expenses" onClick={() => setUserMenu(false)}>
                  <span className="ic"><Receipt size={16} /></span>Expenses &amp; All-Time Reports
                </Link>
                <Link href="/os/meetings" onClick={() => setUserMenu(false)}>
                  <span className="ic"><Video size={16} /></span>Video &amp; Team Meetings
                </Link>
                <Link href="/os/employees?tab=qr_desk" onClick={() => setUserMenu(false)}>
                  <span className="ic"><QrCode size={16} /></span>Office check-in &amp; Screen time
                </Link>
                <Link href="/inside?view=phone" onClick={() => setUserMenu(false)}>
                  <span className="ic"><PhoneCall size={16} /></span>Betterway Inside (chat &amp; calls)
                </Link>
                <Link href="/os/employees" onClick={() => setUserMenu(false)}>
                  <span className="ic"><Users size={16} /></span>Team directory
                </Link>
                <button type="button" className="item" onClick={() => { setUserMenu(false); toggleRtl(); }}>
                  <span className="ic"><Languages size={16} /></span>English / Arabic
                </button>
                <button type="button" className="item" onClick={() => { setUserMenu(false); toggleDark(); }}>
                  <span className="ic">{dark ? <Sun size={16} /> : <Moon size={16} />}</span>{dark ? 'Light mode' : 'Dark mode'}
                </button>
                {canCustomise && (
                  <button type="button" className="item" onClick={() => { setUserMenu(false); setCustomizerOpen(true); }}>
                    <span className="ic"><Palette size={16} /></span>Customise UI (Colours, Fonts &amp; Live Popup)
                  </button>
                )}
                {canCustomise && (
                  <button type="button" className="item" onClick={() => { setUserMenu(false); window.dispatchEvent(new Event(TOGGLE_PAGE_EDIT)); }}>
                    <span className="ic"><Edit3 size={16} /></span>Edit this page (Ultimate Customizer)
                  </button>
                )}
                <Link href={START} onClick={() => setUserMenu(false)}>
                  <span className="ic"><LayoutGrid size={16} /></span>All sections
                </Link>
                <div className="sep" />
                <button type="button" className="item" onClick={() => void logout()}>
                  <span className="ic"><LogOut size={16} /></span>Sign out
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Full-Width Dedicated Page Body (Zero Fixed Left Sidebar) */}
        <div className="swk-body">
          <main className="swk-main" id="main">
            <GuideOverlayLayer>
              {showSectionNav && here && !isChat && !isOwnerWorkspace && <WorkflowStepper label={here.section.label} items={items} activeTo={here.item.to} />}
              {showSectionNav && here && isOwnerWorkspace && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--bw-gold-line)] bg-[var(--bw-card)] px-4 py-2.5 shadow-xs no-print">
                  <div className="flex items-center gap-2 text-xs">
                    <Crown size={15} className="text-[var(--bw-gold-deep)]" />
                    <span className="font-bold text-[var(--bw-ink)]">Owner Dedicated Page:</span>
                    <span className="bw-pill-ongoing rounded-full border px-2.5 py-0.5 text-[11px] font-bold">{pageTitle}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href="/os/sidebar?section=shabib_corner"
                      className="bw-btn bw-btn-outline text-xs min-h-[32px] px-3 py-1 no-underline"
                    >
                      Dedicated Sidebar
                    </Link>
                    <button
                      type="button"
                      onClick={() => setNavPopupOpen(true)}
                      className="bw-btn bw-btn-obsidian text-xs min-h-[32px] px-3 py-1"
                    >
                      <LayoutGrid size={13} /> Switch Owner Page ({items.length})
                    </button>
                  </div>
                </div>
              )}
              <div className="w-full max-w-[1380px] mx-auto">
                {user?.isDemoAccount && (
                  <div className="mb-3 rounded-2xl border border-[var(--bw-gold-line)] bg-[#070E1A] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-[var(--bw-gold)] text-[#070E1A] font-extrabold text-[10px] uppercase tracking-wider">
                        Demo Sandbox
                      </span>
                      <span>
                        Exploring <strong>16 UAE Mortgage Scenarios</strong> (Wins, Rescues, Bank Reverts &amp; Losses) — 100% isolated from live staff records.
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link href="/os/demo-scenarios" className="px-3 py-1 rounded-lg bg-white/12 hover:bg-white/20 text-[var(--bw-gold-soft)] font-bold no-underline">
                        Open All 16 Scenarios →
                      </Link>
                      <button
                        type="button"
                        onClick={() => void logout()}
                        className="px-3 py-1 rounded-lg bg-[var(--bw-primary)] hover:bg-[var(--bw-primary-hover)] text-white font-bold cursor-pointer"
                      >
                        Switch to Live Staff Login
                      </button>
                    </div>
                  </div>
                )}
                <PageQuickGuideBar hidden={isHome || isChat || isBlockedByOwner} />
                {isBlockedByOwner ? (
                  <div className="bw-card mx-auto mt-10 max-w-lg p-8 text-center space-y-4">
                    <div className="mx-auto grid size-12 place-items-center rounded-full bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)]">
                      <Crown size={22} />
                    </div>
                    <h2 className="m-0 font-display text-xl font-semibold text-[var(--bw-ink)]">Hidden by Owner</h2>
                    <p className="m-0 text-sm text-[var(--bw-muted)]">
                      This workspace section is currently turned off in the Owner&apos;s navigation controls. Contact Warda Kapadia or Shabib Siraj if you need access.
                    </p>
                    <Link href={START} className="bw-btn bw-btn-primary inline-flex no-underline">
                      Return to Home
                    </Link>
                  </div>
                ) : (
                  <PageSections>{children}</PageSections>
                )}
              </div>
            </GuideOverlayLayer>
          </main>
        </div>
      </div>

      <nav className="swk-tabbar no-print" aria-label="Main screens">
        <div className="swk-tabbar-inner" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
          {tabs.map((t) => (
            <Link key={t.key} href={t.to} className={cls('swk-tabbar-item', t.active && 'active')} aria-current={t.active ? 'page' : undefined}>
              {t.active && <span className="swk-tabbar-pill" />}
              <span className="swk-tabbar-icon">
                <t.icon size={20} />
              </span>
              <span className="swk-tabbar-label">{t.label}</span>
            </Link>
          ))}
        </div>
      </nav>

      <WorkspaceNavigatorPopup
        open={navPopupOpen}
        onClose={() => setNavPopupOpen(false)}
        sectionKey={here?.section.key}
        sectionLabel={sectionLabel}
        pageTitle={pageTitle}
        items={items}
        activeTo={here?.item.to ?? START}
        numbered={!isChat && !isOwnerWorkspace && items.length >= 3}
        user={user}
        hiddenNavList={uiConfig.hiddenNav}
        pulse={pulse}
      />

      {palette && <SearchPalette onClose={() => setPalette(false)} />}
    </div>
  );
}
