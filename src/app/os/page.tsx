'use client';

/**
 * All apps (`/os`) — the SWKOS launcher (`/home`, src/web/pages/Launcher.tsx) for Betterway:
 * greeting + search panel, today's numbers, then one card per section from src/lib/os-nav.ts.
 */
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ArrowUpRight, LayoutDashboard, MessagesSquare, Palette, QrCode, Search, X } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { useInstantApi } from '@/lib/client-cache';
import { launcherApps, type AppTone } from '@/lib/os-nav';
import { HomeStickyBoard } from '@/components/office/HomeStickyBoard';

const TONE: Record<AppTone, string> = { navy: 'navy', champ: 'gold', oasis: 'emerald', ocean: 'slate', dune: 'rose', plum: 'violet' };

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', hour12: false }).format(new Date()));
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

  const apps = useMemo(() => launcherApps(user, uiConfig.hiddenNav), [user, uiConfig.hiddenNav]);
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? apps.filter((a) => [a.label, a.blurb, ...a.items.map((i) => i.label)].some((t) => t.toLowerCase().includes(needle)))
    : apps;
  const features = needle
    ? apps.flatMap((a) => a.items.filter((i) => i.label.toLowerCase().includes(needle) || (i.desc ?? '').toLowerCase().includes(needle)).map((i) => ({ ...i, app: a.label }))).slice(0, 8)
    : [];
  const first = features[0]?.to ?? shown[0]?.landing;

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 pb-10">
      <section className="grid gap-4 lg:grid-cols-12 items-stretch">
        <div data-tone="navy" className="swk-tone swk-tint-panel lg:col-span-8 flex flex-col justify-between gap-4 p-5 sm:p-6">
          <div className="min-w-0">
            <span className="swk-tone-ink text-[10.5px] font-semibold uppercase tracking-[0.1em]">Betterway Mortgages · Dubai</span>
            <h1 className="mt-3 m-0 font-display text-[24px] sm:text-[30px] font-semibold tracking-[-0.03em] text-[var(--bw-ink)] leading-[1.1]">
              {greeting()}, {user?.name?.split(' ')[0] ?? 'team'}
            </h1>
            <p className="mt-1.5 mb-0 text-[13.5px] text-[var(--bw-muted)] leading-relaxed">Pick an app, or search for any screen.</p>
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
              <Search size={16} aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search apps and screens…"
                aria-label="Search apps and screens"
                className="h-10 w-full rounded-[7px] border border-[var(--bw-line-strong)] bg-[var(--bw-card)] ps-10 pe-10 text-[13.5px] text-[var(--bw-ink)] outline-none placeholder:text-[var(--bw-muted)] focus:border-[var(--bw-panel)]"
              />
              {q && (
                <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="absolute end-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded bg-[var(--bw-soft)] text-[var(--bw-ink)] cursor-pointer border-0">
                  <X size={13} />
                </button>
              )}
            </div>
          </form>
          {features.length > 0 && (
            <ul className="m-0 list-none p-0 grid gap-1.5 sm:grid-cols-2">
              {features.map((f) => (
                <li key={f.to}>
                  <Link href={f.to} className="swk-tint-row group flex items-center gap-3 px-3 py-2 no-underline">
                    <span className="swk-tone-icon flex size-9 shrink-0 items-center justify-center rounded-[9px]">
                      <f.icon size={16} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <b className="block text-[13.5px] font-semibold text-[var(--bw-ink)] truncate">{f.label}</b>
                      <small className="block text-[12px] text-[var(--bw-muted)] truncate">{f.desc ?? f.app}</small>
                    </span>
                    <span className="swk-tone-chip rounded px-2 py-0.5 text-[10.5px] font-medium shrink-0">{f.app}</span>
                    <ArrowUpRight size={14} className="text-[var(--bw-muted)] shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div data-tone="gold" className="swk-tone swk-tint-panel lg:col-span-4 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="swk-tone-icon grid h-9 w-9 shrink-0 place-items-center rounded-[9px]">
              <LayoutDashboard size={17} />
            </span>
            <div>
              <div className="swk-tone-ink text-[10.5px] font-semibold uppercase tracking-[0.1em]">Today</div>
              <h2 className="m-0 mt-0.5 text-[17px] font-semibold tracking-[-0.02em] text-[var(--bw-ink)] leading-snug">At a glance</h2>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { label: 'Enquiries', value: k?.todayEnquiriesCount ?? '—' },
              { label: 'Checked in', value: k ? `${k.checkedInCount}/${k.totalStaffCount}` : '—' },
              { label: 'Approvals', value: k?.pendingApprovalsCount ?? '—' },
            ].map((s) => (
              <div key={s.label} className="swk-tint-row p-3">
                <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--bw-muted)]">{s.label}</div>
                <div className="mt-1 font-mono text-[20px] font-semibold tabular-nums leading-none swk-tone-ink">{s.value}</div>
              </div>
            ))}
          </div>
          {user?.isOwner && (
            <Link href="/os/corner?tab=approvals" className="swk-tint-row flex items-center gap-3 px-3 py-2.5 no-underline">
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-semibold text-[var(--bw-ink)]">Decisions</span>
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
              <h2 className="m-0 mt-0.5 text-[17px] font-semibold tracking-[-0.02em] text-[var(--bw-ink)]">{needle ? 'Matching sections' : 'All sections'}</h2>
            </div>
            <span className="rounded-[6px] border border-[var(--bw-line)] bg-[var(--bw-card)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--bw-muted)]">
              {shown.length} {shown.length === 1 ? 'module' : 'modules'}
            </span>
          </div>
          <section aria-label="Apps" className="swk-apps-grid grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {shown.map((a) => (
              <Link
                key={a.key}
                href={a.landing}
                data-tone={TONE[a.tone]}
                className="swk-tone swk-tint-card swk-app-card flex h-full items-center gap-3.5 p-3.5 no-underline"
              >
                <div className="swk-tone-icon relative z-10 flex size-[42px] shrink-0 items-center justify-center rounded-[9px]">
                  <a.icon size={19} strokeWidth={1.8} />
                </div>
                <span className="relative z-10 flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate font-display text-[14.5px] font-semibold tracking-[-0.015em] text-[var(--bw-ink)]">{a.label}</span>
                    {a.key === 'shabib_corner' && (
                      <span className="rounded bg-[var(--bw-gold)] px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-[var(--bw-panel)]">Owner</span>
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
            ))}
          </section>
        </div>
      ) : (
        <div className="bw-card p-8 text-center text-sm text-[var(--bw-muted)]">No app or screen matches “{q}”.</div>
      )}
    </div>
  );
}
