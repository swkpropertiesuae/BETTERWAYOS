'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLiveRefresh } from '@/lib/live/client';
import { EMPTY_LAYOUT, type FormLayout, type FormLayouts, type OfficeCollection } from './types';

async function json<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/** Load, save, delete and act on one office collection. */
export function useOffice<T extends { id: string }>(collection: OfficeCollection, pollMs = 0) {
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      const d = await json<{ rows: T[] }>(await fetch(`/api/v1/office/${collection}`, { cache: 'no-store' }));
      setRows(d.rows ?? []);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load');
    } finally {
      setLoading(false);
    }
  }, [collection]);

  useEffect(() => {
    void reload();
    if (!pollMs) return;
    const t = setInterval(() => void reload(), pollMs);
    return () => clearInterval(t);
  }, [reload, pollMs]);

  useLiveRefresh(reload, ['office']);

  const save = useCallback(
    async (record: T) => {
      const d = await json<{ record: T }>(
        await fetch(`/api/v1/office/${collection}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ record }),
        }),
      );
      setRows((rs) => {
        const i = rs.findIndex((r) => r.id === d.record.id);
        return i >= 0 ? rs.map((r) => (r.id === d.record.id ? d.record : r)) : [d.record, ...rs];
      });
      return d.record;
    },
    [collection],
  );

  const remove = useCallback(
    async (id: string) => {
      await json(await fetch(`/api/v1/office/${collection}?id=${encodeURIComponent(id)}`, { method: 'DELETE' }));
      setRows((rs) => rs.filter((r) => r.id !== id));
    },
    [collection],
  );

  const act = useCallback(
    async (id: string, action: 'acknowledge' | 'dismiss' | 'done', extra: { response?: string; day?: string } = {}) => {
      const d = await json<{ record: T }>(
        await fetch(`/api/v1/office/${collection}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, action, ...extra }),
        }),
      );
      setRows((rs) => rs.map((r) => (r.id === id ? d.record : r)));
      return d.record;
    },
    [collection],
  );

  return { rows, loading, error, reload, save, remove, act };
}

let layoutCache: FormLayouts | null = null;
const layoutSubs = new Set<(l: FormLayouts) => void>();

/** Owner-defined extra fields / hidden fields for a form. */
export function useFormLayout(form: string) {
  const [all, setAll] = useState<FormLayouts>(layoutCache ?? {});
  useEffect(() => {
    layoutSubs.add(setAll);
    if (!layoutCache) {
      fetch('/api/v1/office/layouts', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : { layouts: {} }))
        .then((d: { layouts?: FormLayouts }) => {
          layoutCache = d.layouts ?? {};
          layoutSubs.forEach((s) => s(layoutCache!));
        })
        .catch(() => undefined);
    }
    return () => {
      layoutSubs.delete(setAll);
    };
  }, []);

  const layout: FormLayout = all[form] ?? EMPTY_LAYOUT;

  const saveLayout = useCallback(
    async (next: FormLayout) => {
      const d = await json<{ layouts: FormLayouts }>(
        await fetch('/api/v1/office/layouts', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ form, layout: next }),
        }),
      );
      layoutCache = d.layouts;
      layoutSubs.forEach((s) => s(layoutCache!));
    },
    [form],
  );

  const isHidden = useCallback((key: string) => layout.hidden.includes(key), [layout]);
  return { layout, saveLayout, isHidden };
}

/** Print only the element with this id (the rest of the OS is hidden by the print stylesheet). */
export function printElement(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('bw-print-area');
  document.body.classList.add('bw-printing');
  const done = () => {
    document.body.classList.remove('bw-printing');
    el.classList.remove('bw-print-area');
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  window.print();
}

export function fmtMoney(n: number, currency = 'AED'): string {
  const v = Number.isFinite(n) ? n : 0;
  return `${currency} ${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
