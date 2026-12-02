'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { defaultPlaybook, normalizeCase, normalizePlaybook, type MortgageCase, type Playbook } from './playbook';

const LS_PLAYBOOK = 'bw.workflow.playbook';
const LS_CASES = 'bw.workflow.cases';

function lsGet<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function lsSet(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked — server copy still applies */
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export type SyncState = 'loading' | 'server' | 'device';

/**
 * Playbook + cases for the workspace. Reads and writes the server; when the server cannot be reached
 * (offline, demo without a database) everything keeps working on this device and the page says so.
 */
export function useWorkflow() {
  const [playbook, setPlaybook] = useState<Playbook>(() => defaultPlaybook());
  const [cases, setCases] = useState<MortgageCase[]>([]);
  const [canEdit, setCanEdit] = useState(true);
  const [sync, setSync] = useState<SyncState>('loading');
  const [error, setError] = useState('');
  const syncRef = useRef<SyncState>('loading');
  syncRef.current = sync;

  const load = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([
        call<{ playbook: Playbook; canEdit: boolean }>('/api/v1/workflow/playbook'),
        call<{ cases: MortgageCase[] }>('/api/v1/workflow/cases'),
      ]);
      setPlaybook(normalizePlaybook(p.playbook));
      setCanEdit(p.canEdit);
      setCases((c.cases ?? []).map((x) => normalizeCase(x)));
      setSync('server');
      setError('');
    } catch (e) {
      setPlaybook(normalizePlaybook(lsGet<unknown>(LS_PLAYBOOK, null)));
      setCases(lsGet<MortgageCase[]>(LS_CASES, []).map((x) => normalizeCase(x)));
      setCanEdit(true);
      setSync('device');
      setError(e instanceof Error ? e.message : 'Server not reachable');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const savePlaybook = useCallback(async (next: Playbook) => {
    setPlaybook(next);
    if (syncRef.current !== 'server') {
      lsSet(LS_PLAYBOOK, next);
      return next;
    }
    const d = await call<{ playbook: Playbook }>('/api/v1/workflow/playbook', { method: 'PUT', body: JSON.stringify({ playbook: next }) });
    const saved = normalizePlaybook(d.playbook);
    setPlaybook(saved);
    return saved;
  }, []);

  const resetPlaybook = useCallback(async () => {
    if (syncRef.current !== 'server') {
      const fresh = defaultPlaybook();
      lsSet(LS_PLAYBOOK, fresh);
      setPlaybook(fresh);
      return fresh;
    }
    const d = await call<{ playbook: Playbook }>('/api/v1/workflow/playbook', { method: 'PUT', body: JSON.stringify({ reset: true }) });
    const fresh = normalizePlaybook(d.playbook);
    setPlaybook(fresh);
    return fresh;
  }, []);

  const saveCase = useCallback(async (c: MortgageCase) => {
    const stamped = { ...c, updatedAt: new Date().toISOString() };
    setCases((rs) => {
      const next = rs.some((r) => r.id === c.id) ? rs.map((r) => (r.id === c.id ? stamped : r)) : [stamped, ...rs];
      if (syncRef.current !== 'server') lsSet(LS_CASES, next);
      return next;
    });
    if (syncRef.current !== 'server') return stamped;
    const d = await call<{ case: MortgageCase }>('/api/v1/workflow/cases', { method: 'POST', body: JSON.stringify({ case: c }) });
    setCases((rs) => rs.map((r) => (r.id === d.case.id ? d.case : r)));
    return d.case;
  }, []);

  const deleteCase = useCallback(async (id: string) => {
    if (syncRef.current === 'server') await call(`/api/v1/workflow/cases?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    setCases((rs) => {
      const next = rs.filter((r) => r.id !== id);
      if (syncRef.current !== 'server') lsSet(LS_CASES, next);
      return next;
    });
  }, []);

  return { playbook, cases, canEdit, sync, error, reload: load, savePlaybook, resetPlaybook, saveCase, deleteCase };
}
