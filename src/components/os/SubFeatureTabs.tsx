'use client';

import React from 'react';
import type { LucideIcon } from '@/components/ui/icons';

export interface SubFeatureItem<T extends string = string> {
  id: T;
  num: string; // '01', '02', ...
  label: string;
  icon: LucideIcon;
  badge?: string | number;
}

/**
 * Sub-features normally live in the SWKOS-style sidebar and numbered workflow stepper (OsShell + src/lib/os-nav.ts).
 * Pass `visible` for pages whose internal tabs are not mirrored in `os-nav.ts` (e.g. Academy) so every tab stays reachable.
 */
export function SubFeatureTabs<T extends string>({
  sectionTitle,
  items,
  activeId,
  onSelect,
  visible = false,
}: {
  sectionTitle: string;
  items: ReadonlyArray<SubFeatureItem<T>>;
  activeId: T;
  onSelect: (id: T) => void;
  visible?: boolean;
}) {
  if (!visible || !items.length) return null;
  return (
    <div
      role="tablist"
      aria-label={sectionTitle}
      className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-2 no-print"
    >
      {items.map((item) => {
        const active = item.id === activeId;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold border transition cursor-pointer ${
              active
                ? 'bg-[#074637] text-white border-[#d7b158]/50 shadow-xs'
                : 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)] hover:border-[var(--bw-primary)] hover:text-[var(--bw-ink)]'
            }`}
          >
            <span className={`font-mono text-[10px] ${active ? 'text-[#ecd9a2]' : 'text-[var(--bw-muted)]'}`}>{item.num}</span>
            <Icon size={13} />
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                  active ? 'bg-white/20 text-white' : 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)]'
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
