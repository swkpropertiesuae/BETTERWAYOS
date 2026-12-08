'use client';

import { RealtimeClient } from '@supabase/supabase-js';
import { useEffect } from 'react';
import { emitLivePing, type LivePing } from '@/lib/live/client';

/** Opens the live connection for the signed-in user; renders nothing. Without Realtime the screens just poll. */
export function LiveBridge({ userId }: { userId: string | null }) {
  useEffect(() => {
    if (!userId) return;
    let client: RealtimeClient | null = null;
    let cancelled = false;
    const connect = async () => {
      try {
        const res = await fetch('/api/v1/live', { cache: 'no-store' });
        if (!res.ok) return;
        const cfg = (await res.json()) as { enabled: boolean; url?: string; anonKey?: string; topic?: string; dataTopic?: string };
        if (cancelled || !cfg.enabled || !cfg.url || !cfg.anonKey || !cfg.topic) return;
        client?.disconnect();
        client = new RealtimeClient(`${cfg.url.replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey: cfg.anonKey } });
        const deliver = (msg: { event: string; payload?: unknown }) =>
          emitLivePing({ ...((msg.payload ?? {}) as Record<string, string>), event: msg.event } as LivePing);
        client.channel(cfg.topic).on('broadcast', { event: '*' }, deliver).subscribe();
        if (cfg.dataTopic) client.channel(cfg.dataTopic).on('broadcast', { event: 'data' }, deliver).subscribe();
      } catch {
        /* polling carries on */
      }
    };
    void connect();

    const onWake = () => {
      if (document.visibilityState === 'visible') {
        emitLivePing({ event: 'chat' });
        if (!client || !client.isConnected()) {
          void connect();
        }
      }
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('online', onWake);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', onWake);
      client?.disconnect();
    };
  }, [userId]);
  return null;
}
