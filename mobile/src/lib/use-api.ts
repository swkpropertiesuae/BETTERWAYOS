import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { api, ApiError } from './api';
import { onLive } from './live';

// Stale-while-revalidate memory cache: revisiting a screen paints instantly, then refreshes.
const cache = new Map<string, unknown>();
export const clearApiCache = () => cache.clear();

export function useApi<T>(path: string | null, opts: { pollMs?: number } = {}) {
  const [data, setData] = useState<T | undefined>(() => (path ? (cache.get(path) as T | undefined) : undefined));
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(!data && !!path);
  const [refreshing, setRefreshing] = useState(false);
  const inflight = useRef<AbortController | null>(null);

  const load = useCallback(
    async (mode: 'refresh' | 'silent') => {
      if (!path) return;
      inflight.current?.abort();
      const ctrl = new AbortController();
      inflight.current = ctrl;
      if (mode === 'refresh') setRefreshing(true);
      try {
        const res = await api<T>(path, { signal: ctrl.signal });
        cache.set(path, res);
        setData(res);
        setError(null);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setError(err instanceof ApiError ? err : new ApiError(String(err), 0));
      } finally {
        if (inflight.current === ctrl) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [path],
  );

  useEffect(() => () => inflight.current?.abort(), []);

  // While the screen is in front: load now, poll if asked, refetch when someone else saves something
  // (live "data" ping from the server) and when the app comes back from the background.
  useFocusEffect(
    useCallback(() => {
      void load('silent');
      let debounce: ReturnType<typeof setTimeout> | null = null;
      const soon = () => {
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => void load('silent'), 400);
      };
      const offLive = onLive((e) => {
        if (e.event === 'data') soon();
      });
      const appSub = AppState.addEventListener('change', (next) => {
        if (next === 'active') soon();
      });
      const t = opts.pollMs ? setInterval(() => void load('silent'), opts.pollMs) : null;
      return () => {
        if (t) clearInterval(t);
        if (debounce) clearTimeout(debounce);
        offLive();
        appSub.remove();
      };
    }, [load, opts.pollMs]),
  );

  const mutate = useCallback(
    (updater: (prev: T | undefined) => T | undefined) => {
      setData((prev) => {
        const next = updater(prev);
        if (path && next !== undefined) cache.set(path, next);
        return next;
      });
    },
    [path],
  );

  return { data, error, loading, refreshing, refresh: () => load('refresh'), reload: () => load('silent'), mutate };
}
