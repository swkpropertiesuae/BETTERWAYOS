'use client';

import React from 'react';
import Link from 'next/link';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { PROPOSAL_BANKS, PROPOSAL_RATES_SOURCE } from '@/lib/domain/proposal-rates';

// Figures checked 30 Nov 2026: EIBOR and base rate (centralbank.ae), LTV / DBR / tenure (CBUAE mortgage
// regulations), early settlement cap (CBUAE Regulation 29/2011 Appendix 2), DLD fees (dubailand.gov.ae).
const FACTS = [
  { label: '1M EIBOR', value: `${EIBOR_SNAPSHOT.latest.oneMonth.toFixed(3)}%` },
  { label: '3M EIBOR', value: `${EIBOR_SNAPSHOT.latest.threeMonth.toFixed(3)}%` },
  { label: '6M EIBOR', value: `${EIBOR_SNAPSHOT.latest.sixMonth.toFixed(3)}%` },
  { label: 'CBUAE base rate', value: `${EIBOR_SNAPSHOT.baseRatePct.toFixed(2)}%` },
  { label: 'Max LTV expat (≤ AED 5M)', value: '80%' },
  { label: 'Max LTV national (≤ AED 5M)', value: '85%' },
  { label: 'Max DBR', value: '50%' },
  { label: 'Max tenure', value: '25 years' },
  { label: 'DLD transfer', value: '4% + AED 580' },
  { label: 'Mortgage registration', value: '0.25% + AED 290' },
  { label: 'Early settlement cap', value: '1% or AED 10,000 + VAT' },
];

const BANK_RATES = PROPOSAL_BANKS.flatMap((b) => {
  const rate = b.profiles.STL?.fixedRatePct;
  return rate != null ? [{ name: b.name, value: `${rate.toFixed(2)}% (${(b.profiles.STL?.fixedMonths ?? 0) / 12}y fixed)` }] : [];
}).sort((a, b) => parseFloat(a.value) - parseFloat(b.value));

export function LiveBankMarquee({ compact = false }: { compact?: boolean }) {
  const items = compact ? BANK_RATES : [...BANK_RATES, ...FACTS.map((f) => ({ name: f.label, value: f.value }))];
  return (
    <section
      className="w-full rounded-[var(--bw-card-radius,10px)] overflow-hidden border border-[var(--bw-line)] bg-[var(--bw-card,white)] text-[var(--bw-ink)] no-print"
      aria-label="UAE mortgage rates and rules"
    >
      <div className="flex items-center">
        <div className="shrink-0 px-3.5 py-2 text-[11px] font-semibold text-[var(--bw-muted)] border-e border-[var(--bw-line)]">
          Salaried rates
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
          href="/os/mortgage-desk?tab=proposal"
          title={`${PROPOSAL_RATES_SOURCE}; EIBOR ${EIBOR_SNAPSHOT.asOfDate}`}
          className="hidden md:inline-flex shrink-0 px-3.5 py-2 text-[11px] font-semibold text-[var(--bw-primary)] hover:underline border-s border-[var(--bw-line)]"
        >
          Proposal →
        </Link>
      </div>
    </section>
  );
}
