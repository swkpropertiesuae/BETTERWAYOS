'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useLiveRates } from '@/lib/rates/use-live-rates';

export function LiveBankMarquee({ compact = false }: { compact?: boolean }) {
  const { snapshot, banks } = useLiveRates();

  const items = useMemo(() => {
    const bankItems = banks
      .flatMap((b) => {
        const stl = b.profiles.STL;
        if (!stl || stl.fixedRatePct == null) return [];
        const years = stl.fixedMonths ? `${stl.fixedMonths / 12}y fixed` : 'fixed';
        const followOn = stl.liveFollowOnRatePct != null ? ` · var ${stl.liveFollowOnRatePct.toFixed(2)}%` : '';
        return [
          {
            name: b.name,
            value: `${stl.fixedRatePct.toFixed(2)}% (${years}${followOn})`,
            sortKey: stl.fixedRatePct,
          },
        ];
      })
      .sort((a, b) => a.sortKey - b.sortKey)
      .map(({ name, value }) => ({ name, value }));

    if (compact) return bankItems;

    const e = snapshot.eibor;
    const facts = [
      { name: '3M EIBOR', value: `${e.threeMonth.toFixed(4)}%` },
      { name: '1M EIBOR', value: `${e.oneMonth.toFixed(4)}%` },
      { name: '6M EIBOR', value: `${e.sixMonth.toFixed(4)}%` },
      { name: '1Y EIBOR', value: `${e.oneYear.toFixed(4)}%` },
      { name: 'CBUAE Base Rate', value: `${e.baseRatePct.toFixed(2)}%` },
      { name: 'Max LTV Expat (≤ AED 5M)', value: '80%' },
      { name: 'Max LTV National (≤ AED 5M)', value: '85%' },
      { name: 'Max DBR', value: '50%' },
      { name: 'Max Tenure', value: '25 years' },
      { name: 'DLD Transfer', value: '4% + AED 580' },
      { name: 'Mortgage Registration', value: '0.25% + AED 290' },
      { name: 'Early Settlement Cap', value: '1% or AED 10,000 + VAT' },
    ];
    return [...facts.slice(0, 5), ...bankItems, ...facts.slice(5)];
  }, [banks, compact, snapshot.eibor]);

  return (
    <section
      className="w-full rounded-[var(--bw-card-radius,10px)] overflow-hidden border border-[var(--bw-line)] bg-[var(--bw-card,white)] text-[var(--bw-ink)] no-print"
      aria-label="Live UAE mortgage rates and CBUAE EIBOR"
    >
      <div className="flex items-center">
        <div className="shrink-0 px-3.5 py-2 text-[11px] font-semibold text-[var(--bw-primary-ink)] border-e border-[var(--bw-line)] flex items-center gap-1.5">
          <span>Live Rates</span>
          <span className="font-mono-num text-[10px] text-[var(--bw-muted)]">
            {snapshot.eibor.asOfDate} · v{snapshot.version}
          </span>
        </div>
        <div className="flex-1 overflow-hidden py-2">
          <div className="bw-ticker-track items-center gap-6 px-3" style={{ animationDuration: '110s' }}>
            {[...items, ...items].map((it, i) => (
              <span key={`${it.name}-${i}`} className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap">
                <span className="text-[var(--bw-muted)]">{it.name}</span>
                <span className="font-mono-num font-semibold">{it.value}</span>
              </span>
            ))}
          </div>
        </div>
        <Link
          href="/os/mortgage-desk?tab=matcher"
          title={`Live Snapshot v${snapshot.version} · CBUAE EIBOR ${snapshot.eibor.asOfDate}`}
          className="hidden md:inline-flex shrink-0 px-3.5 py-2 text-[11px] font-semibold text-[var(--bw-primary)] hover:underline border-s border-[var(--bw-line)]"
        >
          Live Desk →
        </Link>
      </div>
    </section>
  );
}
