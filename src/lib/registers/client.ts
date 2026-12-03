'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_REGISTERS, normalizeSchema, resolveSchema, seedRows, type RegRow, type RegisterSchema } from './types';

type Sync = 'loading' | 'server' | 'device';

function lsGet<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function lsSet(key: string, v: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* full or blocked */
  }
}
const LS_SCHEMAS = 'bw.reg.schemas';
const lsRows = (id: string) => `bw.reg.rows.${id}`;

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}

/** Offline schemas: built-ins overlaid with anything saved on this device. */
function deviceSchemas(): RegisterSchema[] {
  const stored = lsGet<Record<string, RegisterSchema>>(LS_SCHEMAS, {});
  const ids = [...new Set([...DEFAULT_REGISTERS.map((r) => r.id), ...Object.keys(stored)])];
  return ids.map((id) => resolveSchema(id, stored[id])).filter((s): s is RegisterSchema => Boolean(s));
}

export function useRegisterList() {
  const [registers, setRegisters] = useState<RegisterSchema[]>([]);
  const [canDesign, setCanDesign] = useState(false);
  const [sync, setSync] = useState<Sync>('loading');
  const reload = useCallback(async () => {
    try {
      const d = await call<{ registers: RegisterSchema[]; canDesign: boolean }>('/api/v1/workflow/registers');
      setRegisters(d.registers);
      setCanDesign(d.canDesign);
      setSync('server');
    } catch {
      setRegisters(deviceSchemas());
      setCanDesign(true);
      setSync('device');
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { registers, canDesign, sync, reload };
}

/** One register: schema + rows, with save / delete for both. Works offline on this device. */
export function useRegister(id: string) {
  const [schema, setSchema] = useState<RegisterSchema | null>(null);
  const [rows, setRows] = useState<RegRow[]>([]);
  const [canDesign, setCanDesign] = useState(false);
  const [sync, setSync] = useState<Sync>('loading');
  const [error, setError] = useState('');
  const syncRef = useRef<Sync>('loading');
  syncRef.current = sync;

  const load = useCallback(async () => {
    if (!id) {
      setSync('server');
      return;
    }
    try {
      const d = await call<{ schema: RegisterSchema; rows: RegRow[]; canDesign: boolean }>(`/api/v1/workflow/registers?id=${encodeURIComponent(id)}`);
      setSchema(d.schema);
      setRows(d.rows);
      setCanDesign(d.canDesign);
      setSync('server');
      setError('');
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 403 || status === 404) {
        setError(e instanceof Error ? e.message : 'Not available');
        setSync('server');
        return;
      }
      const s = deviceSchemas().find((x) => x.id === id) ?? null;
      setSchema(s);
      setRows(s ? lsGet<RegRow[] | null>(lsRows(id), null) ?? seedRows(s) : []);
      setCanDesign(true);
      setSync('device');
    }
  }, [id]);

  useEffect(() => {
    setSync('loading');
    void load();
  }, [load]);

  const saveSchema = useCallback(
    async (next: RegisterSchema) => {
      const clean = normalizeSchema(next);
      if (!clean) throw new Error('Invalid register');
      setSchema(clean);
      if (syncRef.current !== 'server') {
        lsSet(LS_SCHEMAS, { ...lsGet<Record<string, RegisterSchema>>(LS_SCHEMAS, {}), [clean.id]: clean });
        return clean;
      }
      const d = await call<{ schema: RegisterSchema }>('/api/v1/workflow/registers', { method: 'POST', body: JSON.stringify({ schema: clean }) });
      setSchema(d.schema);
      return d.schema;
    },
    [],
  );

  const saveRow = useCallback(
    async (row: RegRow) => {
      setRows((rs) => {
        const next = rs.some((r) => r.id === row.id) ? rs.map((r) => (r.id === row.id ? row : r)) : [...rs, row];
        if (syncRef.current !== 'server') lsSet(lsRows(id), next);
        return next;
      });
      if (syncRef.current !== 'server') return row;
      const d = await call<{ row: RegRow }>('/api/v1/workflow/registers', { method: 'POST', body: JSON.stringify({ id, row }) });
      setRows((rs) => rs.map((r) => (r.id === d.row.id ? d.row : r)));
      return d.row;
    },
    [id],
  );

  const deleteRow = useCallback(
    async (rowId: string) => {
      if (syncRef.current === 'server') await call(`/api/v1/workflow/registers?id=${encodeURIComponent(id)}&row=${encodeURIComponent(rowId)}`, { method: 'DELETE' });
      setRows((rs) => {
        const next = rs.filter((r) => r.id !== rowId);
        if (syncRef.current !== 'server') lsSet(lsRows(id), next);
        return next;
      });
    },
    [id],
  );

  return { schema, rows, canDesign, sync, error, reload: load, saveSchema, saveRow, deleteRow };
}

export async function deleteRegisterRemote(id: string, online: boolean) {
  if (online) await call(`/api/v1/workflow/registers?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  else {
    const stored = lsGet<Record<string, RegisterSchema>>(LS_SCHEMAS, {});
    delete stored[id];
    lsSet(LS_SCHEMAS, stored);
    try {
      window.localStorage.removeItem(lsRows(id));
    } catch {
      /* ignore */
    }
  }
}

export async function createRegisterRemote(schema: RegisterSchema, online: boolean) {
  if (online) return (await call<{ schema: RegisterSchema }>('/api/v1/workflow/registers', { method: 'POST', body: JSON.stringify({ schema }) })).schema;
  lsSet(LS_SCHEMAS, { ...lsGet<Record<string, RegisterSchema>>(LS_SCHEMAS, {}), [schema.id]: schema });
  return schema;
}
