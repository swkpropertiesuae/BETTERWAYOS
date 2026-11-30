'use client';

import type { LucideIcon } from '@/components/ui/icons';

export interface SubFeatureItem<T extends string = string> {
  id: T;
  num: string; // '01', '02', ...
  label: string;
  icon: LucideIcon;
  badge?: string | number;
}

/**
 * Sub-features now live in the SWKOS-style sidebar and numbered workflow stepper (OsShell + src/lib/os-nav.ts),
 * which open each one through `?tab=`. Pages keep this call so their tab list stays next to the content.
 */
export function SubFeatureTabs<T extends string>(_props: {
  sectionTitle: string;
  items: ReadonlyArray<SubFeatureItem<T>>;
  activeId: T;
  onSelect: (id: T) => void;
}) {
  return null;
}
