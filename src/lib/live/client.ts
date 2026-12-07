'use client';

import { useEffect, useRef } from 'react';

/*
 * Browser side of the live pings (see lib/live/broadcast.ts). LiveBridge (mounted once in OsProvider) listens on the
 * user's private topic and the shared staff topic and re-emits each ping as a window event. Screens call
 * useLiveRefresh(reload) to refetch when someone else saves something.
 */
export type LivePing = { event: 'chat' | 'typing' | 'receipt' | 'call' | 'data'; areas?: string; channel?: string; callId?: string };
const EVENT = 'bw:live';

export function emitLivePing(ping: LivePing): void {
  window.dispatchEvent(new CustomEvent<LivePing>(EVENT, { detail: ping }));
}

export function onLivePing(handler: (ping: LivePing) => void): () => void {
  const l = (e: Event) => handler((e as CustomEvent<LivePing>).detail);
  window.addEventListener(EVENT, l);
  return () => window.removeEventListener(EVENT, l);
}

/**
 * Calls `reload` shortly after a "data changed" ping (optionally only for some areas), and when a hidden tab
 * becomes visible again after missing pings. Bursts of saves collapse into one refetch.
 */
export function useLiveRefresh(reload: () => unknown, areas?: string[]): void {
  const ref = useRef(reload);
  useEffect(() => {
    ref.current = reload;
  });
  const areaKey = areas?.join(',') ?? '';
  useEffect(() => {
    const wanted = areaKey ? new Set(areaKey.split(',')) : null;
    let timer: number | null = null;
    let missed = false;
    const run = () => {
      if (document.visibilityState !== 'visible') {
        missed = true;
        return;
      }
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => void ref.current(), 500);
    };
    const off = onLivePing((p) => {
      if (p.event !== 'data') return;
      if (wanted && !(p.areas ?? '').split(',').some((a) => wanted.has(a))) return;
      run();
    });
    const onVisible = () => {
      if (document.visibilityState === 'visible' && missed) {
        missed = false;
        run();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      off();
      document.removeEventListener('visibilitychange', onVisible);
      if (timer) window.clearTimeout(timer);
    };
  }, [areaKey]);
}
