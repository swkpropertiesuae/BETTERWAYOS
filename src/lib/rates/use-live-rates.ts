'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  EXTRA_PANEL_BANK_RATES,
  getDefaultLiveRatesSnapshot,
  resolveLiveBankMatrix,
  type LiveRatesSnapshot,
  type PendingRateDraft,
  type RatesAutoSyncConfig,
  type ResolvedLiveBank,
} from '@/lib/domain/live-rates';

export interface LiveRatesPayload {
  snapshot: LiveRatesSnapshot;
  history: LiveRatesSnapshot[];
  banks: ResolvedLiveBank[];
  extraBanks: typeof EXTRA_PANEL_BANK_RATES;
  autoSyncConfig?: RatesAutoSyncConfig;
  pendingDrafts?: PendingRateDraft[];
}

const DEFAULT_SNAPSHOT = getDefaultLiveRatesSnapshot();
const DEFAULT_PAYLOAD: LiveRatesPayload = {
  snapshot: DEFAULT_SNAPSHOT,
  history: [DEFAULT_SNAPSHOT],
  banks: resolveLiveBankMatrix([], DEFAULT_SNAPSHOT.eibor),
  extraBanks: EXTRA_PANEL_BANK_RATES,
};

let cachedPayload: LiveRatesPayload | null = null;
let inflightPromise: Promise<LiveRatesPayload> | null = null;

export const LIVE_RATES_UPDATED_EVENT = 'bw:live-rates-updated';

export function broadcastLiveRatesUpdate(next: LiveRatesPayload) {
  cachedPayload = next;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LIVE_RATES_UPDATED_EVENT, { detail: next }));
  }
}

async function fetchLiveRatesOnce(force = false): Promise<LiveRatesPayload> {
  if (!force && cachedPayload) return cachedPayload;
  if (!force && inflightPromise) return inflightPromise;

  inflightPromise = fetch('/api/v1/rates/live', { cache: 'no-store' })
    .then(async (r) => {
      if (!r.ok) return cachedPayload ?? DEFAULT_PAYLOAD;
      const d = (await r.json()) as Partial<LiveRatesPayload>;
      if (!d.snapshot) return cachedPayload ?? DEFAULT_PAYLOAD;
      const next: LiveRatesPayload = {
        snapshot: d.snapshot,
        history: Array.isArray(d.history) && d.history.length > 0 ? d.history : [d.snapshot],
        banks:
          Array.isArray(d.banks) && d.banks.length > 0
            ? d.banks
            : resolveLiveBankMatrix(d.snapshot.bankOverrides, d.snapshot.eibor),
        extraBanks: EXTRA_PANEL_BANK_RATES,
        autoSyncConfig: d.autoSyncConfig,
        pendingDrafts: Array.isArray(d.pendingDrafts) ? d.pendingDrafts : [],
      };
      cachedPayload = next;
      return next;
    })
    .catch(() => cachedPayload ?? DEFAULT_PAYLOAD)
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}

/**
 * Shared live-rates React hook for LiveBankMarquee, ProposalStudioTab, Calculators, Home, and LiveMarketRatesTab.
 * Instantly syncs across every mounted component whenever any live rate snapshot is published.
 */
export function useLiveRates() {
  const [payload, setPayload] = useState<LiveRatesPayload>(() => cachedPayload ?? DEFAULT_PAYLOAD);
  const [loaded, setLoaded] = useState<boolean>(() => Boolean(cachedPayload));

  const reload = useCallback(async (force = true) => {
    const next = await fetchLiveRatesOnce(force);
    setPayload(next);
    setLoaded(true);
    return next;
  }, []);

  useEffect(() => {
    let active = true;
    void fetchLiveRatesOnce(false).then((next) => {
      if (active) {
        setPayload(next);
        setLoaded(true);
      }
    });

    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<LiveRatesPayload>).detail;
      if (detail?.snapshot) {
        setPayload(detail);
        setLoaded(true);
      }
    };
    window.addEventListener(LIVE_RATES_UPDATED_EVENT, onUpdated);
    return () => {
      active = false;
      window.removeEventListener(LIVE_RATES_UPDATED_EVENT, onUpdated);
    };
  }, []);

  return {
    ...payload,
    loaded,
    reload,
    applyUpdate: (next: LiveRatesPayload) => {
      setPayload(next);
      setLoaded(true);
      broadcastLiveRatesUpdate(next);
    },
  };
}
