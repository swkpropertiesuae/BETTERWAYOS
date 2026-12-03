'use client';

/**
 * Betterway OS shell — the SWKOS shell (`src/web/components/Shell.tsx`) in Next.js:
 * 56px top bar (menu, back, brand, breadcrumb, Dubai clock, search, Customise UI, alerts, Quick Add, account menu),
 * a collapsible sidebar for the open section, a numbered workflow stepper with Prev / Next, and a phone tab bar.
 * Sections, names and order come from src/lib/os-nav.ts.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Edit3,
  ArrowLeft,
  ArrowRight,
  Bell,
  Calculator,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crown,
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
  PanelLeft,
  PhoneCall,
  Plus,
  QrCode,
  Search,
  Sun,
  Timer,
  UserRound,
  Users,
  Video,
  X,
} from '@/components/ui/icons';
import { useOs } from './OsProvider';
import { LogoAmbientBackground } from './LogoAmbientBackground';
import { formatShortDuration, LOCK_OS_EVENT, SCREEN_TIME_UPDATE_EVENT, type LiveScreenTimeState } from './ScreenLockGate';
import { PageSections, TOGGLE_PAGE_EDIT } from '@/components/office/PageSections';
import { StaffAvatar } from './UiKit';
import { QUICK_CREATE, canSee, findNav, hiddenFor, type NavItem } from '@/lib/os-nav';

const START = '/os';
const cls = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');

/** Close a popover when clicking outside it. */
function useClickOutside<T extends HTMLElement>(onOutside: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutside();
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [onOutside]);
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
  useEffect(() => {
    if (!enabled) return;
    fetch('/api/v1/notifications')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.notifications && setRows(d.notifications))
      .catch(() => {});
  }, [enabled, pathname]);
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
      <button type="button" className="swk-tbtn" onClick={() => setOpen((o) => !o)} aria-label={`Notifications, ${unread} unread`}>
        <Bell size={17} />
        {unread > 0 && <span className="count">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="swk-menu" style={{ width: 372, padding: 0, overflow: 'hidden' }}>
          <div className="flex items-center px-4 py-3 border-b border-[var(--bw-line)] bg-[var(--bw-soft)]">
            <b className="font-display text-[14.5px] text-[var(--bw-ink)]">Notifications</b>
            <div className="flex-1" />
            {unread > 0 && (
              <button type="button" className="btn ghost sm" onClick={() => void readAll()}>
                <Check size={14} /> Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-auto">
            {!rows.length ? (
              <div className="p-8 text-center text-[var(--bw-muted)] text-sm">You&apos;re all caught up.</div>
            ) : (
              rows.slice(0, 30).map((n) => (
                <button
                  type="button"
                  key={n.id}
                  className={cls('w-full text-start px-4 py-3 border-0 border-b border-[var(--bw-line)] bg-transparent cursor-pointer hover:bg-[var(--bw-soft)]', !n.is_read && 'bg-[var(--bw-primary-tint)]')}
                  onClick={() => {
                    setOpen(false);
                    if (n.href) router.push(n.href);
                  }}
                >
                  <div className="flex gap-2.5 items-start">
                    {!n.is_read && <span className="w-2 h-2 rounded-full bg-[var(--bw-panel)] dark:bg-[var(--bw-gold-soft)] mt-1.5 flex-none" />}
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[var(--bw-ink)]">{n.title}</div>
                      {n.body && <div className="text-xs text-[var(--bw-muted)] line-clamp-2 mt-0.5">{n.body}</div>}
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

/** Collapsible sidebar for the open section, grouped cleanly when items have section groups. */
function AppSidebar({
  label,
  items,
  activeTo,
  collapsed,
  numbered,
  onToggle,
  onClose,
}: {
  label: string;
  numbered: boolean;
  items: NavItem[];
  activeTo: string;
  collapsed: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const hasGroups = items.some((i) => Boolean(i.group));
  const groupedSections: Array<{ groupLabel: string; entries: Array<{ item: NavItem; idx: number }> }> = [];
  if (hasGroups) {
    items.forEach((item, idx) => {
      const g = item.group || label;
      const existing = groupedSections.find((s) => s.groupLabel === g);
      if (existing) existing.entries.push({ item, idx });
      else groupedSections.push({ groupLabel: g, entries: [{ item, idx }] });
    });
  } else {
    groupedSections.push({ groupLabel: label, entries: items.map((item, idx) => ({ item, idx })) });
  }

  return (
    <aside className={cls('swk-app-sidebar no-print', collapsed && 'is-collapsed')}>
      <nav className="swk-sidebar-nav" aria-label={`${label} pages`}>
        <div className="flex items-center justify-between gap-2 pb-2 mb-1 border-b border-[var(--bw-line)] lg:hidden">
          <Link href={START} onClick={onClose} className="inline-flex items-center gap-2 no-underline">
            <img src="/brand/betterway-icon.svg" alt="" className="size-8 object-contain" />
            <span className="font-display font-bold text-sm text-[var(--bw-ink)]">Betterway OS</span>
          </Link>
          <button type="button" onClick={onClose} aria-label="Close navigation" className="swk-sidebar-collapse-btn">
            <X size={15} />
          </button>
        </div>
        <div className="swk-sidebar-head">
          <Link href={START} onClick={onClose} className="swk-sidebar-back" title="All apps">
            <ArrowLeft size={14} />
            <span className="swk-sidebar-link-tx">All sections</span>
          </Link>
          <button type="button" onClick={onToggle} className="swk-sidebar-collapse-btn swk-hide-md" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            <PanelLeft size={15} />
          </button>
        </div>
        {groupedSections.map((sec) => (
          <div key={sec.groupLabel} className="swk-sidebar-group">
            <div className="swk-sidebar-group-label">
              <span className="swk-sidebar-link-tx">{sec.groupLabel}</span>
            </div>
            {sec.entries.map(({ item: i, idx }) => {
              const active = i.to === activeTo;
              return (
                <Link
                  key={i.to}
                  href={i.to}
                  onClick={onClose}
                  title={i.desc ? `${i.label} — ${i.desc}` : i.label}
                  className={cls('swk-sidebar-link', active && 'active')}
                  aria-current={active ? 'page' : undefined}
                >
                  <i.icon size={16} strokeWidth={1.9} />
                  <span className="swk-sidebar-link-tx">{i.label}</span>
                  {numbered && !hasGroups && <span className="swk-sidebar-step-badge">{String(idx + 1).padStart(2, '0')}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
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
    <div className="swk-workflow-bar no-print" role="region" aria-label={`${label} workflow steps`}>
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
  const run = async (v: string) => {
    setQ(v);
    if (v.trim().length < 2) return setRes([]);
    try {
      const r = await fetch(`/api/v1/utilities/search?q=${encodeURIComponent(v)}`);
      if (r.ok) setRes((await r.json()).results ?? []);
    } catch {
      /* ignore */
    }
  };
  return (
    <div className="fixed inset-0 z-[60] bg-black/35 backdrop-blur-sm flex items-start justify-center pt-20 px-4 no-print" onClick={onClose}>
      <div className="w-full max-w-xl bw-card shadow-[var(--bw-shadow-floating)] overflow-hidden" onClick={(e) => e.stopPropagation()}>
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
  const { user, dark, toggleDark, toggleRtl, logout, setCustomizerOpen, canCustomise, uiConfig } = useOs();
  const pathname = usePathname() || START;
  const sp = useSearchParams();
  const router = useRouter();
  const search = sp?.toString() ? `?${sp.toString()}` : '';

  const [palette, setPalette] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [screenTimeSec, setScreenTimeSec] = useState(0);
  const userRef = useClickOutside<HTMLDivElement>(() => setUserMenu(false));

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

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem('bw.sidebar.collapsed') === '1');
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => setDrawer(false), [pathname, search]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette(true);
      }
      if (e.key === 'Escape') {
        setPalette(false);
        setDrawer(false);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const toggleSidebar = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem('bw.sidebar.collapsed', c ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !c;
    });

  const isHome = pathname === START;
  const here = isHome ? null : findNav(pathname, search);
  const hiddenNav = useMemo(() => hiddenFor(user, uiConfig.hiddenNav), [user, uiConfig.hiddenNav]);
  const isBlockedByOwner = useMemo(() => {
    if (!user || user.role === 'OWNER' || isHome || !here) return false;
    const full = `${pathname}${search}`;
    return hiddenNav.has(`app:${here.section.key}`) || hiddenNav.has(here.item.to) || hiddenNav.has(pathname) || hiddenNav.has(full);
  }, [user, isHome, here, hiddenNav, pathname, search]);
  const items = useMemo(() => (here ? here.section.items.filter((i) => canSee(i.access, user) && !hiddenNav.has(i.to)) : []), [here, user, hiddenNav]);
  const showSidebar = !!here && items.length > 1 && !isBlockedByOwner;
  // Inside is a chat; Owner uses one single unified sectioned sidebar with zero duplicate top tab bar.
  const isChat = pathname.startsWith('/os/inside');
  const isOwnerWorkspace = here?.section.key === 'shabib_corner';
  const pageTitle = isHome ? 'All sections' : here?.item.label ?? 'Betterway OS';
  const quick = QUICK_CREATE.filter((i) => canSee(i.access, user) && !hiddenNav.has(i.to));
  const isOwner = Boolean(user?.isOwner);
  const ownerHome = isOwner ? '/os/place' : '/os/dashboard';

  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push(START);
  };

  const tabs = [
    { key: 'home', label: 'Home', to: START, icon: LayoutGrid, active: isHome, appKey: '' },
    { key: 'owner', label: isOwner ? 'Owner' : 'Dashboard', to: ownerHome, icon: isOwner ? Crown : Home, active: pathname === ownerHome, appKey: isOwner ? 'shabib_corner' : 'dashboard' },
    { key: 'deals', label: 'Deals', to: '/os/pipeline', icon: KanbanSquare, active: pathname.startsWith('/os/pipeline'), appKey: 'pipeline' },
    { key: 'desk', label: 'Desk', to: '/os/mortgage-desk', icon: Calculator, active: pathname.startsWith('/os/mortgage-desk'), appKey: 'mortgage_desk' },
    { key: 'inside', label: 'Inside', to: '/os/inside', icon: MessagesSquare, active: pathname.startsWith('/os/inside'), appKey: 'messages' },
  ].filter((t) => !t.appKey || (!hiddenNav.has(`app:${t.appKey}`) && !hiddenNav.has(t.to)));

  return (
    <div className="swk-app h-[100dvh] overflow-hidden text-[var(--bw-ink)]">
      <LogoAmbientBackground variant="os" enabled={uiConfig.ambientMotion !== false} />
      <div className="swk-main-col">
        <header className="swk-top no-print">
          {showSidebar && (
            <button type="button" className="swk-menu-btn" onClick={() => setDrawer((d) => !d)} aria-label="Open menu" aria-expanded={drawer}>
              <Menu size={18} />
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
              style={{ height: 32 }}
              src={dark ? '/brand/betterway-logo-horizontal-dark-transparent.svg' : '/brand/betterway-logo-horizontal-light-transparent.svg'}
              alt="Betterway Mortgages"
            />
          </Link>
          <div className="swk-top-title">
            <div className="crumb">
              <Link href={START} className={here ? 'hidden 2xl:inline' : ''}>Betterway OS</Link>
              {here && (
                <>
                  <ChevronRight size={12} className="hidden 2xl:inline shrink-0" />
                  <span className="truncate">{here.section.label}</span>
                </>
              )}
              <ChevronRight size={12} className="shrink-0" />
              <b className="truncate">{pageTitle}</b>
            </div>
          </div>
          <div className="hidden md:block flex-1 min-w-[4px]" />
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
          <Link href="/os/inside" className="swk-tbtn swk-hide-sm" title="Betterway Inside" aria-label="Betterway Inside">
            <MessagesSquare size={17} />
          </Link>
          <NotificationBell enabled={!!user} />
          <span className="hidden sm:inline-flex">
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
                <button type="button" className="item" onClick={() => { setUserMenu(false); window.dispatchEvent(new Event(LOCK_OS_EVENT)); }}>
                  <span className="ic"><Lock size={16} /></span>Lock OS (QR Unlock · {formatShortDuration(screenTimeSec)})
                </button>
                <Link href="/os/meetings" onClick={() => setUserMenu(false)}>
                  <span className="ic"><Video size={16} /></span>Video &amp; Team Meetings
                </Link>
                <Link href="/os/employees?tab=qr_desk" onClick={() => setUserMenu(false)}>
                  <span className="ic"><QrCode size={16} /></span>Office check-in &amp; Screen time
                </Link>
                <Link href="/os/sip-calls" onClick={() => setUserMenu(false)}>
                  <span className="ic"><PhoneCall size={16} /></span>Betterway Phone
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
                    <span className="ic"><Palette size={16} /></span>Customise UI (Colours, Fonts &amp; Pins)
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

        <div className={cls('swk-body', drawer && 'sb-open', showSidebar && 'has-sidebar', showSidebar && isOwnerWorkspace && 'is-owner-sidebar', showSidebar && collapsed && 'is-collapsed')}>
          {drawer && <div className="swk-sb-scrim" onClick={() => setDrawer(false)} />}
          {showSidebar && here && (
            <AppSidebar label={here.section.label} items={items} activeTo={here.item.to} collapsed={collapsed} numbered={!isChat && !isOwnerWorkspace && items.length >= 3} onToggle={toggleSidebar} onClose={() => setDrawer(false)} />
          )}
          <main className="swk-main" id="main">
            {showSidebar && here && !isChat && !isOwnerWorkspace && <WorkflowStepper label={here.section.label} items={items} activeTo={here.item.to} />}
            <div className="w-full max-w-[1360px] mx-auto">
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

      {palette && <SearchPalette onClose={() => setPalette(false)} />}
    </div>
  );
}
