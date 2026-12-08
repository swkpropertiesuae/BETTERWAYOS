'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  Landmark,
  Scale,
  Search,
  ShieldCheck,
  Target,
  TrendingDown,
  TrendingUp,
} from '@/components/ui/icons';
import { PageHeader, fmtAed, StatusPill } from '@/components/os/UiKit';
import {
  DEMO_MORTGAGE_SCENARIOS,
  DEMO_SANDBOX_PUBLIC_EMAIL,
  getDemoScenarioStats,
  type DemoMortgageScenario,
  type DemoScenarioOutcome,
} from '@/lib/demo/demo-scenarios-catalog';

export default function DemoScenariosPage() {
  const [filter, setFilter] = useState<'ALL' | DemoScenarioOutcome>('ALL');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(DEMO_MORTGAGE_SCENARIOS[0].id);

  const stats = useMemo(() => getDemoScenarioStats(), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DEMO_MORTGAGE_SCENARIOS.filter((s) => {
      if (filter !== 'ALL' && s.outcome !== filter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.nicheCategory.toLowerCase().includes(q) ||
        s.borrowerName.toLowerCase().includes(q) ||
        s.bankName.toLowerCase().includes(q) ||
        s.community.toLowerCase().includes(q) ||
        s.keyLesson.toLowerCase().includes(q)
      );
    });
  }, [filter, query]);

  const active: DemoMortgageScenario =
    DEMO_MORTGAGE_SCENARIOS.find((s) => s.id === selectedId) ?? DEMO_MORTGAGE_SCENARIOS[0];

  const toneForOutcome = (o: DemoScenarioOutcome): 'emerald' | 'gold' | 'red' =>
    o === 'WIN' ? 'emerald' : o === 'IN_PROGRESS_RESCUE' ? 'gold' : 'red';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Complete UAE Mortgage Niche Playbook · Isolated Demo Sandbox · Wins, Rescues & Losses"
        title="Full Niche Scenarios"
        accent="Demo Showcase"
        subtitle="Every real-world Dubai & UAE mortgage situation — Expat 80%, Emirati 85% Islamic, Self-Employed CTO, Non-Resident e-PoA, Buyout 1% Cap, Palm Equity Release, Bank Reverts, DBR Rescues, Valuation Appeals, AECB Declines, and CBUAE Compliance Blocks."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/os/coordinator" className="bw-btn bw-btn-gold text-xs py-2 min-h-[36px] no-underline">
              Open Live Case Desk <ArrowRight size={13} />
            </Link>
            <Link href="/os/academy" className="bw-btn bw-btn-obsidian text-xs py-2 min-h-[36px] no-underline">
              <BookOpen size={13} className="text-[var(--bw-gold-soft)]" /> Self-Learning Academy
            </Link>
          </div>
        }
      />

      {/* Executive KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <div className="bw-card p-4">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">Total Niche Cases</div>
          <div className="font-mono-num text-2xl font-extrabold text-[var(--bw-ink)] mt-1">{stats.totalScenarios}</div>
          <div className="text-[11px] text-[var(--bw-muted)]">End-to-end UAE situations</div>
        </div>
        <div className="bw-card p-4 border-l-4 border-l-[var(--bw-emerald)]">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-emerald)] flex items-center gap-1">
            <TrendingUp size={12} /> Closed Wins
          </div>
          <div className="font-mono-num text-2xl font-extrabold text-[var(--bw-emerald)] mt-1">{stats.winsCount}</div>
          <div className="text-[11px] text-[var(--bw-muted)]">{fmtAed(stats.totalWonVolumeAed, true)} funded</div>
        </div>
        <div className="bw-card p-4 border-l-4 border-l-[var(--bw-gold)]">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-gold-ink)] flex items-center gap-1">
            <Target size={12} /> Rescues &amp; Bank Reverts
          </div>
          <div className="font-mono-num text-2xl font-extrabold text-[var(--bw-gold-ink)] mt-1">{stats.rescuesCount}</div>
          <div className="text-[11px] text-[var(--bw-muted)]">{fmtAed(stats.activePipelineVolumeAed, true)} active</div>
        </div>
        <div className="bw-card p-4 border-l-4 border-l-[var(--bw-danger)]">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-danger)] flex items-center gap-1">
            <TrendingDown size={12} /> Educational Losses
          </div>
          <div className="font-mono-num text-2xl font-extrabold text-[var(--bw-danger)] mt-1">{stats.lossesCount}</div>
          <div className="text-[11px] text-[var(--bw-muted)]">Declines &amp; CBUAE blocks</div>
        </div>
        <div className="bw-glossy-black p-4 text-white col-span-2 lg:col-span-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-gold-soft)] flex items-center gap-1">
            <Award size={12} /> Demo Commission Won
          </div>
          <div className="font-mono-num text-2xl font-extrabold text-white mt-1">{fmtAed(stats.totalCommissionAed, true)}</div>
          <div className="text-[10.5px] text-slate-300 font-mono-num truncate">{DEMO_SANDBOX_PUBLIC_EMAIL}</div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'ALL' as const, label: `All Scenarios (${stats.totalScenarios})` },
            { id: 'WIN' as const, label: `Wins (${stats.winsCount})` },
            { id: 'IN_PROGRESS_RESCUE' as const, label: `Rescues & Reverts (${stats.rescuesCount})` },
            { id: 'LOSS' as const, label: `Losses & Lessons (${stats.lossesCount})` },
          ].map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setFilter(b.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                filter === b.id
                  ? 'bg-[var(--bw-panel)] text-white border-[var(--bw-panel)]'
                  : 'bg-[var(--bw-card)] text-[var(--bw-ink)] border-[var(--bw-line)] hover:border-[var(--bw-gold)]'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search bank, community, CBUAE rule…"
            className="w-full rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] pl-9 pr-3 py-2 text-xs"
          />
        </div>
      </div>

      {/* Split Explorer: Left List + Right Deep-Dive Case Breakdown */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 space-y-2.5 max-h-[760px] overflow-y-auto pr-1">
          {filtered.map((s) => {
            const isSel = s.id === active.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedId(s.id)}
                className={`w-full text-left rounded-2xl border p-4 transition cursor-pointer space-y-2 ${
                  isSel
                    ? 'border-[var(--bw-gold)] bg-[var(--bw-card)] shadow-sm ring-1 ring-[var(--bw-gold)]/40'
                    : 'border-[var(--bw-line)] bg-[var(--bw-card)]/80 hover:border-[var(--bw-primary)]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-[11px] font-bold text-[var(--bw-muted)]">{s.refCode}</span>
                  <StatusPill label={s.outcomeBadge} tone={toneForOutcome(s.outcome)} />
                </div>
                <div className="text-sm font-extrabold text-[var(--bw-ink)] leading-snug">{s.title}</div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--bw-muted)]">
                  <span>{s.borrowerName} · {s.community}</span>
                  <span className="font-mono-num font-bold text-[var(--bw-ink)]">{fmtAed(s.loanAmountAed, true)} ({s.ltvPct}% LTV)</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Deep-Dive Breakdown */}
        <div className="lg:col-span-7 bw-card p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--bw-line)] pb-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-num text-xs font-extrabold text-[var(--bw-primary)]">{active.refCode}</span>
                <StatusPill label={active.outcomeBadge} tone={toneForOutcome(active.outcome)} />
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--bw-soft)] border border-[var(--bw-line)] text-[10.5px] font-semibold">
                  {active.nicheCategory}
                </span>
              </div>
              <h2 className="font-display text-xl font-extrabold text-[var(--bw-ink)]">{active.title}</h2>
              <p className="text-xs text-[var(--bw-muted)]">
                Borrower: <strong>{active.borrowerName}</strong>
                {active.coBorrowerName ? ` + Co-Borrower ${active.coBorrowerName}` : ''} · {active.nationality} · {active.employerOrCompany}
              </p>
            </div>
          </div>

          {/* Financial Numbers Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)] p-3">
              <div className="text-[10px] uppercase font-bold text-[var(--bw-muted)]">Property Value</div>
              <div className="font-mono-num text-sm font-extrabold mt-0.5">{fmtAed(active.propertyValueAed)}</div>
              <div className="text-[10.5px] text-[var(--bw-muted)] truncate">{active.community}</div>
            </div>
            <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)] p-3">
              <div className="text-[10px] uppercase font-bold text-[var(--bw-muted)]">Loan &amp; LTV</div>
              <div className="font-mono-num text-sm font-extrabold mt-0.5">{fmtAed(active.loanAmountAed)}</div>
              <div className="text-[10.5px] text-[var(--bw-emerald)] font-bold">{active.ltvPct}% LTV · {active.tenureYears} yrs</div>
            </div>
            <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)] p-3">
              <div className="text-[10px] uppercase font-bold text-[var(--bw-muted)]">Stressed DBR</div>
              <div className="font-mono-num text-sm font-extrabold mt-0.5">
                {active.dbrBeforePct !== active.dbrAfterPct
                  ? `${active.dbrBeforePct}% → ${active.dbrAfterPct}%`
                  : `${active.dbrAfterPct}%`}
              </div>
              <div className="text-[10.5px] text-[var(--bw-muted)]">Cap: 50.0% CBUAE</div>
            </div>
            <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)] p-3">
              <div className="text-[10px] uppercase font-bold text-[var(--bw-muted)]">Bank &amp; Commission</div>
              <div className="font-bold text-sm mt-0.5 truncate">{active.bankName}</div>
              <div className="text-[10.5px] font-mono-num text-[var(--bw-gold-ink)] font-bold">
                {active.commissionAed > 0 ? `Fee ${fmtAed(active.commissionAed)}` : 'No Payout (Loss)'}
              </div>
            </div>
          </div>

          {/* Story Breakdown */}
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-[var(--bw-line)] p-4 space-y-1">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--bw-muted)] flex items-center gap-1.5">
                <Building2 size={13} /> 1. The Situation (What Happened)
              </div>
              <p className="text-[13px] leading-relaxed text-[var(--bw-ink)]">{active.whatHappened}</p>
            </div>

            <div className="rounded-xl border border-[var(--bw-primary-line)]/40 bg-[var(--bw-primary-tint)]/55 p-4 space-y-1">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--bw-primary-ink)] flex items-center gap-1.5">
                <CheckCircle2 size={13} /> 2. How Betterway Handled It
              </div>
              <p className="text-[13px] leading-relaxed text-[var(--bw-ink)]">{active.howBetterwayHandledIt}</p>
            </div>

            {active.bankRevertDocs && active.bankRevertDocs.length > 0 && (
              <div className="rounded-xl border border-[var(--bw-warning-line)]/40 bg-[var(--bw-warning)]/10 p-4 space-y-1.5">
                <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--bw-warning)] flex items-center gap-1.5">
                  <AlertTriangle size={13} /> Bank Revert Additional Documents Requested
                </div>
                <ul className="list-disc pl-5 space-y-1 text-[12.5px]">
                  {active.bankRevertDocs.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </div>
            )}

            {active.cancellationReason && (
              <div className="rounded-xl border border-[var(--bw-danger-line)]/40 bg-[var(--bw-danger-tint)] p-4 space-y-1">
                <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--bw-danger)] flex items-center gap-1.5">
                  <AlertTriangle size={13} /> Official Decline / Cancellation Reason
                </div>
                <p className="text-[12.5px] font-semibold text-[var(--bw-danger)]">{active.cancellationReason}</p>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold)]/10 p-4 space-y-1">
                <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--bw-gold-ink)] flex items-center gap-1.5">
                  <ShieldCheck size={13} /> Key Advisor Takeaway
                </div>
                <p className="text-[12.5px] leading-relaxed text-[var(--bw-ink)]">{active.keyLesson}</p>
              </div>
              <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 space-y-1">
                <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--bw-muted)] flex items-center gap-1.5">
                  <Scale size={13} /> 2026 CBUAE / Bank Rule Applied
                </div>
                <p className="text-[12.5px] leading-relaxed text-[var(--bw-ink)]">{active.cbuaeRuleApplied}</p>
              </div>
            </div>
          </div>

          {/* Quick Jump Footer */}
          <div className="pt-3 border-t border-[var(--bw-line)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--bw-muted)] inline-flex items-center gap-1.5">
              <Landmark size={13} /> Assigned Advisor: <strong>{active.advisorName}</strong> · Product: <strong>{active.productRateLabel}</strong>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/os/crm" className="bw-btn bw-btn-outline text-xs py-1.5 px-3 no-underline">View in Leads</Link>
              <Link href="/os/pipeline" className="bw-btn bw-btn-outline text-xs py-1.5 px-3 no-underline">View in Pipeline</Link>
              <Link href="/os/calculators" className="bw-btn bw-btn-primary text-xs py-1.5 px-3 no-underline">Run in Calculator</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
