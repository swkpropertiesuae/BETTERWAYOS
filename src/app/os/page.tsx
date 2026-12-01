'use client';

/**
 * All apps (`/os`) — Fernly-unified Betterway OS launcher:
 * Hero greeting + search panel, Today's live snapshot, HomeStickyBoard (unified tasks & sticky notes),
 * and Owner-ordered/pinned module cards from src/lib/os-nav.ts.
 */
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpRight,
  KanbanSquare,
  LayoutDashboard,
  MessagesSquare,
  Palette,
  Pin,
  QrCode,
  Search,
  X,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { useInstantApi } from '@/lib/client-cache';
import { launcherApps, type AppTone } from '@/lib/os-nav';
import { HomeStickyBoard } from '@/components/office/HomeStickyBoard';

const TONE: Record<AppTone, string> = {
  navy: 'navy',
  champ: 'gold',
  oasis: 'emerald',
  ocean: 'slate',
  dune: 'rose',
  plum: 'violet',
};

function greeting() {
  const h = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', hour12: false }).format(new Date()),
  );
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function OsApplicationsLauncherPage() {
  const { user, setCustomizerOpen, canCustomise, uiConfig } = useOs();
  const router = useRouter();
  const [q, setQ] = useState('');
  const { data: overview } = useInstantApi<{
    kpis?: { todayEnquiriesCount: number; checkedInCount: number; totalStaffCount: number; pendingApprovalsCount: number };
  }>('/api/v1/dashboard/overview');
  const k = overview?.kpis;

  // Enforce Owner hiddenNav + apply Owner's pinnedAppKeys and appOrder consistently
  const apps = useMemo(() => {
    const visible = launcherApps(user, uiConfig.hiddenNav);
    const pinnedSet = new Set(uiConfig.pinnedAppKeys ?? []);
    const orderIdx = new Map<string, number>((uiConfig.appOrder ?? []).map((key, idx) => [key, idx]));
    return [...visible].sort((a, b) => {
      const ap = pinnedSet.has(a.key) ? 0 : 1;
      const bp = pinnedSet.has(b.key) ? 0 : 1;
      if (ap !== bp) return ap - bp;
      const ao = orderIdx.get(a.key) ?? 999;
      const bo = orderIdx.get(b.key) ?? 999;
      return ao - bo;
    });
  }, [user, uiConfig.hiddenNav, uiConfig.pinnedAppKeys, uiConfig.appOrder]);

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

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 pb-10">
      <section className="grid gap-4 lg:grid-cols-12 items-stretch">
        {/* Fernly Hero Greeting & Universal Search Panel */}
        <div className="bw-glossy-black lg:col-span-8 flex flex-col justify-between gap-5 p-6 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/12 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#cde8d8]">
                <span className="size-1.5 rounded-full bg-[#6ee7a8]" /> Betterway Mortgages · Dubai
              </span>
              <h1 className="mt-3.5 m-0 font-display text-[26px] sm:text-[32px] font-semibold tracking-[-0.035em] text-white leading-[1.08]">
                {greeting()}, {user?.name?.split(' ')[0] ?? 'team'}
              </h1>
              <p className="mt-1.5 mb-0 text-[13.5px] text-white/75 leading-relaxed">
                Pick a workspace, manage today&apos;s assigned tasks, or search for any screen.
              </p>
            </div>
            <Link
              href="/os/workboard"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/14 hover:bg-white/22 px-3.5 py-2 text-xs font-semibold text-white no-underline transition"
            >
              <KanbanSquare size={14} /> Workboard <ArrowUpRight size={13} />
            </Link>
          </div>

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
                className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]"
              />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search apps and screens…"
                aria-label="Search apps and screens"
                className="h-11 w-full rounded-full border border-white/15 bg-[var(--bw-card)] ps-11 pe-10 text-[13.5px] text-[var(--bw-ink)] outline-none placeholder:text-[var(--bw-muted)] focus:ring-2 focus:ring-white/40"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ('')}
                  aria-label="Clear search"
                  className="absolute end-2.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--bw-soft)] text-[var(--bw-ink)] cursor-pointer border-0"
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
                    className="group flex items-center gap-3 rounded-[16px] bg-white/10 hover:bg-white/18 px-3.5 py-2.5 text-white no-underline transition"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white">
                      <f.icon size={16} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <b className="block text-[13.5px] font-semibold text-white truncate">{f.label}</b>
                      <small className="block text-[11.5px] text-white/70 truncate">{f.desc ?? f.app}</small>
                    </span>
                    <span className="rounded-full bg-white/14 px-2.5 py-0.5 text-[10px] font-medium text-white/90 shrink-0">
                      {f.app}
                    </span>
                    <ArrowUpRight size={14} className="text-white/70 shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Today At A Glance Fernly Card */}
        <div data-tone="emerald" className="swk-tone swk-tint-panel lg:col-span-4 p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="swk-tone-icon grid h-10 w-10 shrink-0 place-items-center rounded-full">
              <LayoutDashboard size={18} />
            </span>
            <div>
              <div className="swk-tone-ink text-[10.5px] font-semibold uppercase tracking-[0.1em]">Today</div>
              <h2 className="m-0 mt-0.5 text-[18px] font-semibold tracking-[-0.02em] text-[var(--bw-ink)] leading-snug">
                At a glance
              </h2>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { label: 'Enquiries', value: k?.todayEnquiriesCount ?? '—' },
              { label: 'Checked in', value: k ? `${k.checkedInCount}/${k.totalStaffCount}` : '—' },
              { label: 'Approvals', value: k?.pendingApprovalsCount ?? '—' },
            ].map((s) => (
              <div key={s.label} className="swk-tint-row p-3 rounded-[16px]">
                <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--bw-muted)]">{s.label}</div>
                <div className="mt-1 font-mono text-[20px] font-semibold tabular-nums leading-none swk-tone-ink">
                  {s.value}
                </div>
              </div>
            ))}
          </div>
          {user?.isOwner && (
            <Link href="/os/corner?tab=approvals" className="swk-tint-row flex items-center gap-3 px-3.5 py-2.5 rounded-[16px] no-underline">
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-semibold text-[var(--bw-ink)]">Owner Decisions</span>
                <span className="block truncate text-[11.5px] text-[var(--bw-muted)]">
                  {k?.pendingApprovalsCount ? `${k.pendingApprovalsCount} waiting for you` : 'Nothing waiting'}
                </span>
              </span>
              <ArrowRight size={14} className="shrink-0 text-[var(--bw-ink)]" />
            </Link>
          )}
          <div className="flex flex-wrap gap-1.5 pt-3 border-t border-[var(--bw-line)]">
            <Link href="/os/employees?tab=qr_desk" className="btn outline sm no-underline">
              <QrCode size={14} /> Check in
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
      </section>

      {!needle && <HomeStickyBoard />}

      {shown.length > 0 ? (
        <div>
          <div className="mb-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[var(--bw-muted)]">Sections</div>
              <h2 className="m-0 mt-0.5 text-[18px] font-semibold tracking-[-0.025em] text-[var(--bw-ink)]">
                {needle ? 'Matching sections' : 'All sections'}
              </h2>
            </div>
            <span className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--bw-muted)]">
              {shown.length} {shown.length === 1 ? 'module' : 'modules'}
            </span>
          </div>
          <section
            aria-label="Apps"
            className="swk-apps-grid grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
          >
            {shown.map((a) => {
              const isPinned = pinnedSet.has(a.key);
              return (
                <Link
                  key={a.key}
                  href={a.landing}
                  data-tone={TONE[a.tone]}
                  className="swk-tone swk-tint-card swk-app-card flex h-full items-center gap-3.5 p-4 no-underline"
                >
                  <div className="swk-tone-icon relative z-10 flex size-[44px] shrink-0 items-center justify-center rounded-full">
                    <a.icon size={19} strokeWidth={1.8} />
                  </div>
                  <span className="relative z-10 flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate font-display text-[14.5px] font-semibold tracking-[-0.015em] text-[var(--bw-ink)]">
                        {a.label}
                      </span>
                      {a.key === 'shabib_corner' && (
                        <span className="rounded-full bg-[var(--bw-gold)] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-[var(--bw-panel)]">
                          Owner
                        </span>
                      )}
                      {isPinned && (
                        <Pin size={11} className="shrink-0 text-[var(--bw-primary)]" aria-label="Pinned by Owner" />
                      )}
                    </span>
                    <span className="line-clamp-1 text-[12px] text-[var(--bw-muted)]">{a.blurb}</span>
                    {a.items.length > 1 && (
                      <span className="swk-tone-ink mt-0.5 inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em]">
                        <span className="swk-tone-bar inline-block size-[4px] rounded-full" aria-hidden />
                        {a.items.length} screens
                      </span>
                    )}
                  </span>
                </Link>
              );
            })}
          </section>
        </div>
      ) : (
        <div className="bw-card p-8 text-center text-sm text-[var(--bw-muted)]">No app or screen matches “{q}”.</div>
      )}
    </div>
  );
}
