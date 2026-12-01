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
 * shortcut: each collection is one JSON array in one `app_settings` row, so two people saving the same
 * collection in the same instant can overwrite each other. Fine for an office of this size; move to real
 * tables (one row per record) if volume or concurrent editing grows.
 */
const KEY_PREFIX = 'office:';
const MAX_RECORDS = 2000;

export async function readSetting<T>(key: string, fallback: T): Promise<T> {
  const db = await getSupabaseAdmin();
  const { data, error } = await db.from('app_settings').select('value').eq('key', key).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.value as T | undefined) ?? fallback;
}

export async function writeSetting(key: string, value: unknown, updatedBy: string): Promise<void> {
  const db = await getSupabaseAdmin();
  const { error } = await db
    .from('app_settings')
    .upsert({ key, value, updated_by: updatedBy, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw new Error(error.message);
}

type AnyRecord = { id: string } & Record<string, unknown>;

export async function readCollection<T extends AnyRecord>(c: OfficeCollection): Promise<T[]> {
  const rows = await readSetting<unknown>(`${KEY_PREFIX}${c}`, []);
  return Array.isArray(rows) ? (rows as T[]) : [];
}

async function writeCollection(c: OfficeCollection, rows: AnyRecord[], by: string) {
  await writeSetting(`${KEY_PREFIX}${c}`, rows.slice(0, MAX_RECORDS), by);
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
      if (existing && (existing as unknown as OfficeNote).createdBy !== u.id && !isOwner(u)) return false;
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
  if (JSON.stringify(incoming).length > 200_000) throw new Error('BAD_REQUEST: record is too large');
  const rows = await readCollection<AnyRecord>(c);
  const idx = rows.findIndex((r) => r.id === incoming.id);
  const existing = idx >= 0 ? rows[idx] : null;
  if (!canWrite(c, u, existing, incoming)) throw new Error('FORBIDDEN: you cannot change this record');
  const rec = stamp(c, u, incoming, existing);
  if (idx >= 0) rows[idx] = rec;
  else rows.unshift(rec);
  await writeCollection(c, rows, u.id);
  return rec;
}

export async function deleteRecord(c: OfficeCollection, u: SessionUser, id: string): Promise<void> {
  const rows = await readCollection<AnyRecord>(c);
  const existing = rows.find((r) => r.id === id) ?? null;
  if (!existing) return;
  if (!canWrite(c, u, existing)) throw new Error('FORBIDDEN: you cannot delete this record');
  await writeCollection(c, rows.filter((r) => r.id !== id), u.id);
}

/** Narrow actions a reader may take on a record they do not own. */
export async function actOnRecord(
  c: OfficeCollection,
  u: SessionUser,
  id: string,
  action: 'acknowledge' | 'dismiss' | 'done',
  payload: { response?: string; day?: string },
): Promise<AnyRecord> {
  const rows = await readCollection<AnyRecord>(c);
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) throw new Error('NOT_FOUND: record not found');
  const row = rows[idx];
  if (!canRead(c, u, row)) throw new Error('FORBIDDEN: not yours');
  const now = new Date().toISOString();

  if (c === 'warnings' && action === 'acknowledge') {
    if ((row as unknown as WarningRecord).employeeId !== u.id) throw new Error('FORBIDDEN: only the employee can acknowledge');
    rows[idx] = { ...row, acknowledged: true, acknowledgedAt: now, employeeResponse: clip(payload.response, 4000), updatedAt: now };
  } else if (c === 'notes' && action === 'dismiss') {
    const tag = payload.day && /^\d{4}-\d{2}-\d{2}$/.test(payload.day) ? `${u.id}@${payload.day}` : u.id;
    const list = Array.isArray(row.dismissedBy) ? (row.dismissedBy as string[]) : [];
    rows[idx] = { ...row, dismissedBy: [...new Set([...list, tag])].slice(-500) };
  } else if (c === 'notes' && action === 'done') {
    if (row.createdBy !== u.id && row.audience !== u.id && !isOwner(u)) throw new Error('FORBIDDEN: not yours');
    rows[idx] = { ...row, done: !row.done, updatedAt: now };
  } else {
    throw new Error('BAD_REQUEST: unknown action');
  }
  await writeCollection(c, rows, u.id);
  return rows[idx];
}

export function errorStatus(msg: string): number {
  if (msg.startsWith('FORBIDDEN')) return 403;
  if (msg.startsWith('NOT_FOUND')) return 404;
  if (msg.startsWith('BAD_REQUEST')) return 400;
  return 500;
}
