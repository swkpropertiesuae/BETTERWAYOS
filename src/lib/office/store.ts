import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SessionUser } from '@/lib/domain/types';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  ADMIN_ROLES,
  SUPERVISOR_ROLES,
  deriveCommissionStatus,
  type AgentCommission,
  type OfficeCollection,
  type OfficeNote,
  type WarningRecord,
} from './types';

/*
 * One `app_settings` row per record: `office:<collection>:<id>`. Saves on different records never collide.
 * The older one-array-per-collection row (`office:<collection>`) is still read and is moved into per-record
 * rows on the next write to that collection.
 */
const MAX_RECORDS = 5000;
const legacyKey = (c: OfficeCollection) => `office:${c}`;
const recKey = (c: OfficeCollection, id: string) => `office:${c}:${id}`;
const ID_RE = /^[\w.:-]{1,80}$/;
const likeEscape = (v: string) => v.replace(/[\\%_]/g, (ch) => `\\${ch}`);

const LOCAL_SETTINGS_PATH = path.join(os.tmpdir(), 'betterway-os-office-settings-dev.json');
let localSettingsMem: Record<string, unknown> | null = null;

function isOfflineDevFallbackError(err: unknown): boolean {
  return (
    process.env.NODE_ENV !== 'production' &&
    process.env.NEXT_PUBLIC_DEMO_MODE === 'true' &&
    err instanceof Error &&
    err.message.includes('NEXT_PUBLIC_SUPABASE_URL is required')
  );
}

function readLocalSettingsMap(): Record<string, unknown> {
  try {
    if (fs.existsSync(LOCAL_SETTINGS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_SETTINGS_PATH, 'utf8')) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        localSettingsMem = parsed;
        return localSettingsMem;
      }
    }
  } catch {
    /* ignore */
  }
  return localSettingsMem ?? {};
}

function writeLocalSettingsMap(map: Record<string, unknown>): void {
  localSettingsMem = map;
  try {
    fs.writeFileSync(LOCAL_SETTINGS_PATH, JSON.stringify(map), 'utf8');
  } catch {
    /* ignore */
  }
}

export async function readSetting<T>(key: string, fallback: T): Promise<T> {
  try {
    const db = await getSupabaseAdmin();
    const { data, error } = await db.from('app_settings').select('value').eq('key', key).maybeSingle();
    if (error) throw new Error(error.message);
    return (data?.value as T | undefined) ?? fallback;
  } catch (err) {
    if (isOfflineDevFallbackError(err)) {
      const map = readLocalSettingsMap();
      return (map[key] as T | undefined) ?? fallback;
    }
    throw err;
  }
}

export async function writeSetting(key: string, value: unknown, updatedBy: string): Promise<void> {
  try {
    const db = await getSupabaseAdmin();
    const { error } = await db
      .from('app_settings')
      .upsert({ key, value, updated_by: updatedBy, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) throw new Error(error.message);
  } catch (err) {
    if (isOfflineDevFallbackError(err)) {
      const map = readLocalSettingsMap();
      map[key] = value;
      writeLocalSettingsMap(map);
      return;
    }
    throw err;
  }
}

export async function deleteSetting(key: string): Promise<void> {
  try {
    const db = await getSupabaseAdmin();
    const { error } = await db.from('app_settings').delete().eq('key', key);
    if (error) throw new Error(error.message);
  } catch (err) {
    if (isOfflineDevFallbackError(err)) {
      const map = readLocalSettingsMap();
      delete map[key];
      writeLocalSettingsMap(map);
      return;
    }
    throw err;
  }
}

/** Every app_settings row whose key starts with `prefix`, as { restOfKey: value }. */
export async function listSettings<T>(prefix: string, limit = MAX_RECORDS): Promise<Record<string, T>> {
  try {
    const db = await getSupabaseAdmin();
    const { data, error } = await db.from('app_settings').select('key,value').like('key', `${likeEscape(prefix)}%`).limit(limit);
    if (error) throw new Error(error.message);
    return Object.fromEntries((data ?? []).map((r: { key: string; value: unknown }) => [String(r.key).slice(prefix.length), r.value as T]));
  } catch (err) {
    if (isOfflineDevFallbackError(err)) {
      const map = readLocalSettingsMap();
      return Object.fromEntries(
        Object.entries(map)
          .filter(([k]) => k.startsWith(prefix))
          .slice(0, limit)
          .map(([k, v]) => [k.slice(prefix.length), v as T]),
      );
    }
    throw err;
  }
}

type AnyRecord = { id: string } & Record<string, unknown>;

async function readLegacy(c: OfficeCollection): Promise<AnyRecord[]> {
  const rows = await readSetting<unknown>(legacyKey(c), []);
  return Array.isArray(rows) ? (rows as AnyRecord[]) : [];
}

export async function readCollection<T extends AnyRecord>(c: OfficeCollection): Promise<T[]> {
  const [legacy, rows] = await Promise.all([readLegacy(c), listSettings<AnyRecord>(`office:${c}:`)]);
  const byId = new Map<string, AnyRecord>(legacy.map((r) => [r.id, r]));
  for (const r of Object.values(rows)) if (r?.id) byId.set(r.id, r);
  return [...byId.values()].sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))) as T[];
}

async function readRecord(c: OfficeCollection, id: string): Promise<AnyRecord | null> {
  const row = await readSetting<AnyRecord | null>(recKey(c, id), null);
  if (row) return row;
  return (await readLegacy(c)).find((r) => r.id === id) ?? null;
}

/** Move the old one-array row into per-record rows (rows already saved win), then drop it. */
async function migrateLegacy(c: OfficeCollection, by: string): Promise<void> {
  const legacy = await readLegacy(c);
  if (legacy.length === 0) return;
  const existing = await listSettings<AnyRecord>(`office:${c}:`);
  for (const r of legacy) if (r?.id && ID_RE.test(r.id) && !existing[r.id]) await writeSetting(recKey(c, r.id), r, by);
  await deleteSetting(legacyKey(c));
}

const isAdmin = (u: SessionUser) => ADMIN_ROLES.has(u.role);
const isOwner = (u: SessionUser) => u.role === 'OWNER';

/** Which records of a collection this user may see. */
export function canRead(c: OfficeCollection, u: SessionUser, row: AnyRecord): boolean {
  switch (c) {
    case 'invoices':
      return isAdmin(u);
    case 'commissions':
      return isAdmin(u) || (row as unknown as AgentCommission).agentUserId === u.id;
    case 'warnings':
      return isOwner(u) || u.role === 'HR_MANAGER' || (row as unknown as WarningRecord).employeeId === u.id;
    case 'notes': {
      const n = row as unknown as OfficeNote;
      return n.audience === 'all' || n.createdBy === u.id || n.audience === u.id || (n.audience === 'me' && n.createdBy === u.id);
    }
  }
}

/** May this user create / replace / delete records in the collection? */
export function canWrite(c: OfficeCollection, u: SessionUser, existing: AnyRecord | null, incoming?: AnyRecord): boolean {
  switch (c) {
    case 'invoices':
    case 'commissions':
      return isAdmin(u);
    case 'warnings':
      return isOwner(u);
    case 'notes': {
      if (existing && (existing as unknown as OfficeNote).createdBy !== u.id && !isAdmin(u)) return false;
      const aud = (incoming as unknown as OfficeNote | undefined)?.audience;
      if (aud && aud !== 'me' && aud !== u.id && !SUPERVISOR_ROLES.has(u.role)) return false;
      return true;
    }
  }
}

const clip = (v: unknown, n = 4000) => String(v ?? '').slice(0, n);

/** Server-owned fields: never trust the client for authorship or timestamps. */
function stamp(c: OfficeCollection, u: SessionUser, incoming: AnyRecord, existing: AnyRecord | null): AnyRecord {
  const now = new Date().toISOString();
  const base: AnyRecord = { ...incoming, id: clip(incoming.id, 80), updatedAt: now, createdAt: existing?.createdAt ?? now };
  if (c === 'warnings') {
    return {
      ...base,
      issuedBy: (existing?.issuedBy as string) ?? u.id,
      issuedByName: (existing?.issuedByName as string) ?? u.name,
      // the acknowledgement belongs to the employee; the Owner cannot fake it
      acknowledged: Boolean(existing?.acknowledged),
      acknowledgedAt: (existing?.acknowledgedAt as string) ?? '',
      employeeResponse: (existing?.employeeResponse as string) ?? '',
    };
  }
  if (c === 'notes') {
    return {
      ...base,
      createdBy: (existing?.createdBy as string) ?? u.id,
      createdByName: (existing?.createdByName as string) ?? u.name,
      dismissedBy: Array.isArray(existing?.dismissedBy) ? existing!.dismissedBy : [],
    };
  }
  if (c === 'commissions') {
    const rec = { ...base, createdBy: (existing?.createdBy as string) ?? u.id } as unknown as AgentCommission;
    return { ...rec, status: deriveCommissionStatus(rec) } as unknown as AnyRecord;
  }
  return { ...base, createdBy: (existing?.createdBy as string) ?? u.id };
}

export async function listFor(c: OfficeCollection, u: SessionUser): Promise<AnyRecord[]> {
  const rows = await readCollection<AnyRecord>(c);
  return rows.filter((r) => canRead(c, u, r));
}

export async function upsertRecord(c: OfficeCollection, u: SessionUser, incoming: AnyRecord): Promise<AnyRecord> {
  if (!incoming || typeof incoming !== 'object' || !incoming.id) throw new Error('BAD_REQUEST: record with an id is required');
  if (!ID_RE.test(String(incoming.id))) throw new Error('BAD_REQUEST: invalid record id');
  if (JSON.stringify(incoming).length > 200_000) throw new Error('BAD_REQUEST: record is too large');
  await migrateLegacy(c, u.id);
  const existing = await readRecord(c, String(incoming.id));
  if (!canWrite(c, u, existing, incoming)) throw new Error('FORBIDDEN: you cannot change this record');
  const rec = stamp(c, u, incoming, existing);
  await writeSetting(recKey(c, rec.id), rec, u.id);
  return rec;
}

export async function deleteRecord(c: OfficeCollection, u: SessionUser, id: string): Promise<void> {
  if (!ID_RE.test(id)) throw new Error('BAD_REQUEST: invalid record id');
  await migrateLegacy(c, u.id);
  const existing = await readRecord(c, id);
  if (!existing) return;
  if (!canWrite(c, u, existing)) throw new Error('FORBIDDEN: you cannot delete this record');
  await deleteSetting(recKey(c, id));
}

/** Narrow actions a reader may take on a record they do not own. */
export async function actOnRecord(
  c: OfficeCollection,
  u: SessionUser,
  id: string,
  action: 'acknowledge' | 'dismiss' | 'done',
  payload: { response?: string; day?: string },
): Promise<AnyRecord> {
  if (!ID_RE.test(id)) throw new Error('BAD_REQUEST: invalid record id');
  await migrateLegacy(c, u.id);
  const row = await readRecord(c, id);
  if (!row) throw new Error('NOT_FOUND: record not found');
  if (!canRead(c, u, row)) throw new Error('FORBIDDEN: not yours');
  const now = new Date().toISOString();
  let next: AnyRecord;

  if (c === 'warnings' && action === 'acknowledge') {
    if ((row as unknown as WarningRecord).employeeId !== u.id) throw new Error('FORBIDDEN: only the employee can acknowledge');
    next = { ...row, acknowledged: true, acknowledgedAt: now, employeeResponse: clip(payload.response, 4000), updatedAt: now };
  } else if (c === 'notes' && action === 'dismiss') {
    const tag = payload.day && /^\d{4}-\d{2}-\d{2}$/.test(payload.day) ? `${u.id}@${payload.day}` : u.id;
    const list = Array.isArray(row.dismissedBy) ? (row.dismissedBy as string[]) : [];
    next = { ...row, dismissedBy: [...new Set([...list, tag])].slice(-500) };
  } else if (c === 'notes' && action === 'done') {
    if (row.createdBy !== u.id && row.audience !== u.id && !isAdmin(u)) throw new Error('FORBIDDEN: not yours');
    next = { ...row, done: !row.done, updatedAt: now };
  } else {
    throw new Error('BAD_REQUEST: unknown action');
  }
  await writeSetting(recKey(c, id), next, u.id);
  return next;
}

export function errorStatus(msg: string): number {
  if (msg.startsWith('FORBIDDEN')) return 403;
  if (msg.startsWith('NOT_FOUND')) return 404;
  if (msg.startsWith('BAD_REQUEST')) return 400;
  return 500;
}
