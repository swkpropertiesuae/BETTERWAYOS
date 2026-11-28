'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, type LucideIcon } from 'lucide-react';

export interface SubFeatureItem<T extends string = string> {
  id: T;
  num: string; // '01', '02', ...
  label: string;
  icon: LucideIcon;
  badge?: string | number;
}

/**
 * Enterprise Odoo / Zoho Horizontal Numbered Sub-Module Navigation Bar.
 * Crisp structured tabs with solid Oxford Navy active state and Sovereign Brass module index.
 */
export function SubFeatureTabs<T extends string>({
  sectionTitle,
  items,
  activeId,
  onSelect,
}: {
  sectionTitle: string;
  items: ReadonlyArray<SubFeatureItem<T>>;
  activeId: T;
  onSelect: (id: T) => void;
}) {
  const activeItem = items.find((i) => i.id === activeId);
  return (
    <div className="bw-card p-3 space-y-2.5 no-print">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--bw-line)]">
        <div className="flex items-center gap-2.5">
          <Link
            href="/os"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--bw-line)] bg-[var(--bw-soft)] hover:bg-[#0b192c] hover:text-white text-[10.5px] font-bold uppercase tracking-[0.08em] transition"
          >
            <ArrowLeft size={12} /> All Apps
          </Link>
          <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--bw-muted)]">
            {sectionTitle} · {items.length} Sub-Modules
          </span>
        </div>
        {activeItem && (
          <span className="text-[11px] font-mono-num font-semibold text-[#0e5a49] dark:text-[#64c4a8]">
            {activeItem.num} · {activeItem.label}
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer border transition ${
                active
                  ? 'bg-[#0b192c] text-white border-[#c49a45]'
                  : 'bg-[var(--bw-soft)]/70 hover:bg-white dark:bg-[#122642] border-[var(--bw-line)] hover:border-[#0e5a49] text-[var(--bw-ink)]'
              }`}
            >
              <Icon
                size={13}
                className={active ? 'text-[#dfc285]' : 'text-[var(--bw-muted)] group-hover:text-[#0e5a49]'}
              />
              <span className="whitespace-nowrap">{item.label}</span>
              {item.badge !== undefined && item.badge !== '' && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono-num font-bold ${
                    active ? 'bg-[#64c4a8]/20 text-[#64c4a8]' : 'bg-[#0e5a49]/12 text-[#0a3f34] dark:text-[#64c4a8]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num font-bold ${
                  active
                    ? 'bg-[#c49a45]/25 text-[#dfc285]'
                    : 'bg-black/[0.06] dark:bg-white/10 text-[var(--bw-muted)]'
                }`}
              >
                {item.num}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
