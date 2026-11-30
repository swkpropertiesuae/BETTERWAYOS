'use client';

import { useCallback } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/**
 * A page sub-tab kept in `?tab=`, so the SWKOS-style sidebar and workflow stepper (src/lib/os-nav.ts)
 * can open any sub-feature directly. The default tab has no `?tab=` in the URL.
 */
export function useUrlTab<T extends string>(ids: readonly T[], fallback: T): [T, (next: T) => void] {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const q = sp?.get('tab');
  const tab = q && (ids as readonly string[]).includes(q) ? (q as T) : fallback;
  const setTab = useCallback(
    (next: T) => {
      const p = new URLSearchParams(sp?.toString() ?? '');
      if (next === fallback) p.delete('tab');
      else p.set('tab', next);
      const qs = p.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [sp, router, pathname, fallback],
  );
  return [tab, setTab];
}
