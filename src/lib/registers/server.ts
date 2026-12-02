import type { SessionUser } from '@/lib/domain/types';
import { deleteSetting, listSettings, readSetting, writeSetting } from '@/lib/office/store';
import { DEFAULT_REGISTERS, normalizeSchema, resolveSchema, type RegRow, type RegisterSchema } from './types';

const SCHEMA = 'workflow:regschema:';
const ROW = (id: string) => `workflow:regrow:${id}:`;
const SEEDED = (id: string) => `workflow:regseeded:${id}`;
const ID_RE = /^[\w-]{1,60}$/;
const MAX_ROW_BYTES = 60_000;

/** Owner, office admin and managers change columns and registers; everyone else fills rows. */
export function canDesign(u: SessionUser): boolean {
  return ['OWNER', 'OFFICE_ADMIN', 'TEAM_MANAGER', 'OPERATIONS_MANAGER'].includes(u.role);
}

/** HR registers are for HR / admin / owner; salary is the most private. */
export function canUseRegister(u: SessionUser, schema: Pick<RegisterSchema, 'id' | 'group'>): boolean {
  if (schema.id === 'salary') return ['OWNER', 'HR_MANAGER', 'OFFICE_ADMIN'].includes(u.role);
  // Suspicious transaction reports: Owner and the MLRO (office admin) only — tipping-off risk.
  if (schema.id === 'str_reports') return ['OWNER', 'OFFICE_ADMIN'].includes(u.role);
  if (schema.id === 'statutory_calendar' || schema.id === 'staff_licences')
    return ['OWNER', 'OFFICE_ADMIN', 'HR_MANAGER', 'TEAM_MANAGER', 'OPERATIONS_MANAGER'].includes(u.role);
  if (schema.group === 'HR & team') return ['OWNER', 'HR_MANAGER', 'OFFICE_ADMIN', 'TEAM_MANAGER', 'OPERATIONS_MANAGER'].includes(u.role);
  return true;
}

export async function listSchemas(u: SessionUser): Promise<RegisterSchema[]> {
  const stored = await listSettings<RegisterSchema>(SCHEMA);
  const ids = [...new Set([...DEFAULT_REGISTERS.map((r) => r.id), ...Object.keys(stored)])];
  return ids
    .map((id) => resolveSchema(id, stored[id]))
    .filter((s): s is RegisterSchema => Boolean(s) && canUseRegister(u, s!) && (!s!.hidden || canDesign(u)))
    .map(({ seedRows: _seed, ...s }) => s);
}

export async function getRegister(id: string, u: SessionUser): Promise<{ schema: RegisterSchema; rows: RegRow[] }> {
  if (!ID_RE.test(id)) throw new Error('BAD_REQUEST: invalid register');
  const schema = resolveSchema(id, await readSetting<RegisterSchema | null>(SCHEMA + id, null));
  if (!schema) throw new Error('NOT_FOUND: register not found');
  if (!canUseRegister(u, schema)) throw new Error('FORBIDDEN: no access to this register');
  let rows = Object.values(await listSettings<RegRow>(ROW(id)));
  // Matrix registers start from the workbook rows the first time they are opened.
  if (!rows.length && schema.seedRows?.length && !(await readSetting<boolean>(SEEDED(id), false))) {
    rows = schema.seedRows.map((cells, i) => ({ id: `seed_${String(i).padStart(3, '0')}`, cells, createdAt: '' }));
  }
  rows.sort((a, b) => String(a.id.startsWith('seed_') ? a.id : a.createdAt).localeCompare(String(b.id.startsWith('seed_') ? b.id : b.createdAt)));
  const { seedRows: _s, ...clean } = schema;
  return { schema: clean, rows };
}

export async function saveSchema(raw: unknown, u: SessionUser): Promise<RegisterSchema> {
  if (!canDesign(u)) throw new Error('FORBIDDEN: only the Owner and managers can change columns');
  if (JSON.stringify(raw ?? null).length > 200_000) throw new Error('TOO_LARGE: register is too large');
  const s = normalizeSchema(raw);
  if (!s) throw new Error('BAD_REQUEST: invalid register');
  s.updatedAt = new Date().toISOString();
  await writeSetting(SCHEMA + s.id, s, u.id);
  return s;
}

/** Built-in registers go back to their defaults; custom registers are removed with their rows. */
export async function deleteRegister(id: string, u: SessionUser): Promise<void> {
  if (u.role !== 'OWNER') throw new Error('FORBIDDEN: only the Owner can delete a register');
  if (!ID_RE.test(id)) throw new Error('BAD_REQUEST: invalid register');
  await deleteSetting(SCHEMA + id);
  if (!DEFAULT_REGISTERS.some((r) => r.id === id)) {
    for (const rowId of Object.keys(await listSettings(ROW(id)))) await deleteSetting(ROW(id) + rowId);
  }
}

async function materializeSeed(id: string, u: SessionUser) {
  // First edit of a seeded matrix: store every seed row so edits and deletes stick.
  if (await readSetting<boolean>(SEEDED(id), false)) return;
  const schema = resolveSchema(id, null);
  const existing = await listSettings(ROW(id));
  if (schema?.seedRows?.length && !Object.keys(existing).length) {
    for (const [i, cells] of schema.seedRows.entries()) {
      const rid = `seed_${String(i).padStart(3, '0')}`;
      await writeSetting(ROW(id) + rid, { id: rid, cells, createdAt: '' }, u.id);
    }
  }
  await writeSetting(SEEDED(id), true, u.id);
}

export async function saveRow(id: string, raw: unknown, u: SessionUser): Promise<RegRow> {
  const { schema } = await getRegister(id, u);
  const r = raw as RegRow;
  if (!r || typeof r !== 'object' || !ID_RE.test(String(r.id ?? '')) || typeof r.cells !== 'object') throw new Error('BAD_REQUEST: invalid row');
  if (JSON.stringify(r).length > MAX_ROW_BYTES) throw new Error('TOO_LARGE: row is too large');
  if (schema.layout === 'matrix' && !canDesign(u)) throw new Error('FORBIDDEN: only the Owner and managers can edit the bank matrix');
  await materializeSeed(id, u);
  const cells = Object.fromEntries(
    Object.entries(r.cells)
      .filter(([k]) => ID_RE.test(k))
      .map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 20_000) : typeof v === 'number' || typeof v === 'boolean' || v === null ? v : String(v)]),
  );
  const saved: RegRow = { id: r.id, cells, color: typeof r.color === 'string' ? r.color.slice(0, 20) : undefined, createdAt: r.createdAt || new Date().toISOString(), createdBy: r.createdBy || u.name, updatedAt: new Date().toISOString() };
  await writeSetting(ROW(id) + r.id, saved, u.id);
  return saved;
}

export async function removeRow(id: string, rowId: string, u: SessionUser): Promise<void> {
  const { schema } = await getRegister(id, u);
  if (!ID_RE.test(rowId)) throw new Error('BAD_REQUEST: invalid row');
  if (schema.layout === 'matrix' && !canDesign(u)) throw new Error('FORBIDDEN: only the Owner and managers can edit the bank matrix');
  await materializeSeed(id, u);
  await deleteSetting(ROW(id) + rowId);
}

export function statusFor(msg: string): number {
  if (msg.startsWith('BAD_REQUEST')) return 400;
  if (msg.startsWith('FORBIDDEN')) return 403;
  if (msg.startsWith('NOT_FOUND')) return 404;
  if (msg.startsWith('TOO_LARGE')) return 413;
  return 500;
}
