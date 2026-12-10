import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SessionUser } from '@/lib/domain/types';
import { noteDataChange } from '@/lib/live/data-changes';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  ADMIN_ROLES,
  SUPERVISOR_ROLES,
  commissionFigures,
  deriveCommissionStatus,
  invoiceTotals,
  type AgentCommission,
  type Invoice,
  type OfficeCollection,
  type OfficeNote,
  type PinnedStickyBoardItem,
  type StickyBoardState,
  type WarningRecord,
} from './types';

/*
 * One `app_settings` row per record: `office:<collection>:<id>`. Saves on different records never collide.
 * The older one-array-per-collection row (`office:<collection>`) is still read and is moved into per-record
 * rows on the next write to that collection.
 */
const MAX_RECORDS = 20000;
const SETTINGS_PAGE = 1000;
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
    noteDataChange('app_settings', key);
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
export async function listSettings<T>(
  prefix: string,
  limit = MAX_RECORDS,
  opts: { newestKeysFirst?: boolean } = {},
): Promise<Record<string, T>> {
  try {
    const db = await getSupabaseAdmin();
    // Supabase's API returns at most 1000 rows per request (its max-rows setting) whatever `.limit()` asks for,
    // so read in ordered pages; otherwise lists silently stop at 1000 records.
    const out: Record<string, T> = {};
    let fetched = 0;
    while (fetched < limit) {
      const size = Math.min(SETTINGS_PAGE, limit - fetched);
      const { data, error } = await db
        .from('app_settings')
        .select('key,value')
        .like('key', `${likeEscape(prefix)}%`)
        .order('key', { ascending: !opts.newestKeysFirst })
        .range(fetched, fetched + size - 1);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as Array<{ key: string; value: unknown }>;
      for (const r of rows) out[String(r.key).slice(prefix.length)] = r.value as T;
      fetched += rows.length;
      if (rows.length < size) break;
    }
    return out;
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

/** First app_settings row under `prefix` whose JSON `field` equals `value` (one indexed query, no full scan in Node). */
export async function findSettingByField<T>(prefix: string, field: string, value: string): Promise<T | null> {
  if (!/^\w{1,60}$/.test(field)) throw new Error('Invalid field name');
  try {
    const db = await getSupabaseAdmin();
    const { data, error } = await db
      .from('app_settings')
      .select('value')
      .like('key', `${likeEscape(prefix)}%`)
      .eq(`value->>${field}`, value)
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data?.value as T | undefined) ?? null;
  } catch (err) {
    if (isOfflineDevFallbackError(err)) {
      const map = readLocalSettingsMap();
      const hit = Object.entries(map).find(
        ([k, v]) => k.startsWith(prefix) && v && typeof v === 'object' && String((v as Record<string, unknown>)[field]) === value,
      );
      return (hit?.[1] as T | undefined) ?? null;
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

export async function readRecord(c: OfficeCollection, id: string): Promise<AnyRecord | null> {
  const row = await readSetting<AnyRecord | null>(recKey(c, id), null);
  if (row) return row;
  return (await readLegacy(c)).find((r) => r.id === id) ?? null;
}

/** Move the old one-array row into per-record rows (rows already saved win), then drop it. */
async function migrateLegacy(c: OfficeCollection, by: string): Promise<void> {
  const legacy = await readLegacy(c);
  if (legacy.length === 0) return;
  const existing = await listSettings<AnyRecord>(`office:${c}:`);
  for (const r of legacy) {
    if (!r || typeof r !== 'object') continue;
    const rawId = String(r.id ?? '').trim();
    const cleanId = ID_RE.test(rawId) ? rawId : rawId.replace(/[^\w.:-]/g, '_').slice(0, 80);
    if (!cleanId) continue;
    if (!existing[cleanId]) {
      await writeSetting(recKey(c, cleanId), { ...r, id: cleanId }, by);
      existing[cleanId] = { ...r, id: cleanId };
    }
  }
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
    const alreadyAck = Boolean(existing?.acknowledged);
    // Once an employee acknowledges a warning, substantive allegations/level/employee cannot be rewritten retroactively;
    // only status ('Open' -> 'Closed'/'Withdrawn'), reviewDate, and extra administrative notes may be updated.
    const protectedFields = alreadyAck
      ? {
          refNo: existing!.refNo,
          employeeId: existing!.employeeId,
          employeeName: existing!.employeeName,
          employeeDesignation: existing!.employeeDesignation,
          department: existing!.department,
          level: existing!.level,
          category: existing!.category,
          incidentDate: existing!.incidentDate,
          issuedDate: existing!.issuedDate,
          subject: existing!.subject,
          details: existing!.details,
          previousWarnings: existing!.previousWarnings,
          actionRequired: existing!.actionRequired,
          consequence: existing!.consequence,
          witness: existing!.witness,
        }
      : {};
    return {
      ...base,
      ...protectedFields,
      issuedBy: (existing?.issuedBy as string) ?? u.id,
      issuedByName: (existing?.issuedByName as string) ?? u.name,
      // the acknowledgement belongs to the employee; the Owner cannot fake it
      acknowledged: alreadyAck,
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
    const rawRec = { ...base, createdBy: (existing?.createdBy as string) ?? u.id } as unknown as AgentCommission;
    const seenPayIds = new Set<string>();
    const cleanPayments = (Array.isArray(rawRec.payments) ? rawRec.payments : []).map((p, idx) => {
      const amt = Number(p?.amount);
      if (!Number.isFinite(amt) || amt <= 0) {
        throw new Error('BAD_REQUEST: Commission payment amount must be a positive number greater than 0.');
      }
      const rawPid = String(p?.id || `pay_${idx + 1}`).trim().slice(0, 80);
      if (seenPayIds.has(rawPid)) {
        throw new Error('CONFLICT: Duplicate payment entry detected.');
      }
      seenPayIds.add(rawPid);
      return {
        ...p,
        id: rawPid,
        amount: Math.round(amt * 100) / 100,
      };
    });
    const rec: AgentCommission = { ...rawRec, payments: cleanPayments };
    const figs = commissionFigures(rec);
    if (cleanPayments.length > 0 && figs.paid > figs.gross + 0.01) {
      throw new Error(
        `BAD_REQUEST: Total commission payments (${figs.paid.toFixed(2)}) cannot exceed gross commission payable (${figs.gross.toFixed(2)}).`,
      );
    }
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
  return withSharedLock(`office_${c}`, async () => {
    await migrateLegacy(c, u.id);
    const existing = await readRecord(c, String(incoming.id));
    if (!canWrite(c, u, existing, incoming)) throw new Error('FORBIDDEN: you cannot change this record');

    if (c === 'invoices') {
      const inv = incoming as unknown as Invoice;
      const invNo = String(inv.number ?? '').trim();
      if (!invNo && (inv.status === 'Issued' || inv.status === 'Paid')) {
        throw new Error('BAD_REQUEST: Invoice number is required.');
      }
      if (invNo) {
        const allInvoices = await readCollection<Invoice & AnyRecord>('invoices');
        const dup = allInvoices.find(
          (other) => other.id !== String(incoming.id) && String(other.number ?? '').trim().toUpperCase() === invNo.toUpperCase(),
        );
        if (dup) {
          throw new Error(`CONFLICT: Invoice number ${invNo} is already assigned to another invoice.`);
        }
      }
      if (existing && (existing as unknown as Invoice).status === 'Paid') {
        const prevInv = existing as unknown as Invoice;
        if (inv.status !== 'Paid') {
          throw new Error('CONFLICT: Paid FTA tax invoices cannot be downgraded from Paid status. Issue a Credit Note instead.');
        }
        const prevTotals = invoiceTotals(Array.isArray(prevInv.lines) ? prevInv.lines : []);
        const nextTotals = invoiceTotals(Array.isArray(inv.lines) ? inv.lines : []);
        if (
          Math.abs(prevTotals.total - nextTotals.total) > 0.009 ||
          Math.abs(prevTotals.vat - nextTotals.vat) > 0.009 ||
          String(prevInv.number ?? '').trim() !== invNo
        ) {
          throw new Error('CONFLICT: Paid FTA tax invoices cannot have their number, taxable total, or VAT altered. Issue a Credit Note instead.');
        }
      }
    }

    const rec = stamp(c, u, incoming, existing);
    await writeSetting(recKey(c, rec.id), rec, u.id);
    return rec;
  });
}

const ATTACHMENT_SINGULAR_SCOPE: Record<OfficeCollection, string> = {
  invoices: 'office-invoice',
  commissions: 'office-commission',
  warnings: 'office-warning',
  notes: 'office-note',
};

export async function deleteRecord(c: OfficeCollection, u: SessionUser, id: string): Promise<void> {
  if (!ID_RE.test(id)) throw new Error('BAD_REQUEST: invalid record id');
  await withSharedLock(`office_${c}`, async () => {
    await migrateLegacy(c, u.id);
    const existing = await readRecord(c, id);
    if (!existing) return;
    if (!canWrite(c, u, existing)) throw new Error('FORBIDDEN: you cannot delete this record');
    if (c === 'invoices' && (existing as unknown as Invoice).status === 'Paid') {
      throw new Error('CONFLICT: Paid FTA tax invoices cannot be deleted. Issue a Credit Note instead.');
    }
    await deleteSetting(recKey(c, id));

    // Best-effort cleanup of scoped attachments and Home sticky-board pins referencing the deleted record
    const attKey = `bw_attachments:${ATTACHMENT_SINGULAR_SCOPE[c]}:${id}`;
    await deleteSetting(attKey).catch(() => undefined);
    if (c === 'notes') {
      try {
        const pinned = await readSetting<PinnedStickyBoardItem[]>('office:sticky_board_pinned', []);
        if (Array.isArray(pinned) && pinned.some((p) => p.sourceOfficeNoteId === id)) {
          const removedIds = new Set(pinned.filter((p) => p.sourceOfficeNoteId === id).map((p) => p.id));
          const nextPinned = pinned.filter((p) => p.sourceOfficeNoteId !== id);
          await writeSetting('office:sticky_board_pinned', nextPinned, u.id);
          const st = await readSetting<Partial<StickyBoardState> | null>('office:sticky_board_state', null);
          if (st && Array.isArray(st.slotOrder)) {
            await writeSetting(
              'office:sticky_board_state',
              { ...st, slotOrder: st.slotOrder.filter((s) => !removedIds.has(s)) },
              u.id,
            );
          }
        }
      } catch {
        /* ignore */
      }
    }
  });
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
  return withSharedLock(`office_${c}`, async () => {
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
      next = { ...row, dismissedBy: [...new Set([...list, tag])].slice(-500), updatedAt: now };
    } else if (c === 'notes' && action === 'done') {
      if (row.createdBy !== u.id && row.audience !== u.id && !isAdmin(u)) throw new Error('FORBIDDEN: not yours');
      next = { ...row, done: !row.done, updatedAt: now };
    } else {
      throw new Error('BAD_REQUEST: unknown action');
    }
    await writeSetting(recKey(c, id), next, u.id);
    return next;
  });
}

export function errorStatus(msg: string): number {
  if (msg.startsWith('FORBIDDEN')) return 403;
  if (msg.startsWith('NOT_FOUND')) return 404;
  if (msg.startsWith('CONFLICT')) return 409;
  if (msg.startsWith('BAD_REQUEST')) return 400;
  if (msg.startsWith('BUSY')) return 503;
  return 500;
}

/*
 * Cross-server lock. The OS can run as several server instances at once (Amplify compute, ECS tasks, a
 * restart overlap), so an in-memory lock alone does not stop two saves of the same record from
 * overwriting each other. The lock is a lease row `lock:<name>` in app_settings: inserting it succeeds for one
 * caller only (primary key). A lease that outlives LOCK_LEASE_MS (crashed holder) is taken over.
 */
const LOCK_LEASE_MS = 15_000;
const LOCK_WAIT_MS = 12_000;
const localLocks = new Map<string, Promise<unknown>>();

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function acquireLease(name: string, owner: string): Promise<boolean> {
  const key = `lock:${name}`;
  let db: Awaited<ReturnType<typeof getSupabaseAdmin>>;
  try {
    db = await getSupabaseAdmin();
  } catch (err) {
    if (isOfflineDevFallbackError(err)) return false; // offline dev: one process, the local lock is enough
    throw err;
  }
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (let attempt = 0; ; attempt++) {
    const now = Date.now();
    if (now > deadline) {
      throw new Error('BUSY: This record is being saved by someone else. Try again in a moment.');
    }
    const { error } = await db
      .from('app_settings')
      .insert({ key, value: { owner, exp: now + LOCK_LEASE_MS }, updated_by: 'lock', updated_at: new Date(now).toISOString() });
    if (!error) return true;
    if (error.code !== '23505') throw new Error(error.message);
    const { data } = await db.from('app_settings').select('value,updated_at').eq('key', key).maybeSingle();
    const exp = Number((data?.value as { exp?: number } | undefined)?.exp ?? 0);
    if (data && exp < now) {
      // Stale lease: remove exactly the row we saw, then race for it again with bounded backoff.
      const { error: delErr } = await db
        .from('app_settings')
        .delete()
        .eq('key', key)
        .eq('updated_at', data.updated_at);
      if (delErr) {
        await sleep(Math.min(400, 40 + attempt * 30) + Math.floor(Math.random() * 40));
      } else {
        await sleep(15 + Math.floor(Math.random() * 25));
      }
      continue;
    }
    if (Date.now() > deadline) throw new Error('BUSY: This record is being saved by someone else. Try again in a moment.');
    await sleep(Math.min(400, 40 + attempt * 30) + Math.floor(Math.random() * 40));
  }
}

async function releaseLease(name: string, owner: string): Promise<void> {
  try {
    const db = await getSupabaseAdmin();
    await db.from('app_settings').delete().eq('key', `lock:${name}`).eq('value->>owner', owner);
  } catch {
    /* the lease expires by itself */
  }
}

/** Runs `fn` while holding `name` on this server and across all servers sharing the database. */
export async function withSharedLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const prev = localLocks.get(name) ?? Promise.resolve();
  const run = prev
    .catch(() => undefined)
    .then(async () => {
      const owner = `${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      // Without a database there is only this process, and the local chain above already serialises it.
      // Unit tests use partial database fakes, so they opt in to the lease with BW_TEST_SHARED_LOCK.
      const useLease =
        Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) &&
        (process.env.VITEST !== 'true' || process.env.BW_TEST_SHARED_LOCK === 'true');
      const held = useLease ? await acquireLease(name, owner) : false;
      try {
        return await fn();
      } finally {
        if (held) await releaseLease(name, owner);
      }
    });
  localLocks.set(name, run);
  try {
    return await run;
  } finally {
    if (localLocks.get(name) === run) localLocks.delete(name);
  }
}
