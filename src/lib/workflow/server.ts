import type { SessionUser } from '@/lib/domain/types';
import { deleteSetting, listSettings, readSetting, writeSetting } from '@/lib/office/store';
import { normalizePlaybook, type MortgageCase, type Playbook } from './playbook';

const PLAYBOOK_KEY = 'workflow:playbook';
const CASE_PREFIX = 'workflow:case:';
const ID_RE = /^[\w.-]{1,80}$/;
export const MAX_PLAYBOOK_BYTES = 400_000;
export const MAX_CASE_BYTES = 120_000;

/** Owner, office admin and managers shape the playbook; everyone else follows it. */
export function canEditPlaybook(u: SessionUser): boolean {
  return ['OWNER', 'OFFICE_ADMIN', 'TEAM_MANAGER', 'OPERATIONS_MANAGER'].includes(u.role);
}

export function canWorkCases(u: SessionUser): boolean {
  return u.role !== 'HR_MANAGER' && u.role !== 'IT_MARKETING';
}

/** Advisors see their own and unassigned cases; managers and owners see all. */
export function canSeeCase(u: SessionUser, c: Pick<MortgageCase, 'advisor'>): boolean {
  if (u.role !== 'ADVISOR') return canWorkCases(u);
  return !c.advisor || c.advisor === u.name;
}

export async function loadPlaybook(): Promise<Playbook> {
  return normalizePlaybook(await readSetting<unknown>(PLAYBOOK_KEY, null));
}

export async function savePlaybook(raw: unknown, by: SessionUser): Promise<Playbook> {
  if (JSON.stringify(raw ?? null).length > MAX_PLAYBOOK_BYTES) throw new Error('TOO_LARGE: Playbook is too large');
  const pb = normalizePlaybook(raw);
  pb.updatedAt = new Date().toISOString();
  await writeSetting(PLAYBOOK_KEY, pb, by.id);
  return pb;
}

export async function resetPlaybook(): Promise<void> {
  await deleteSetting(PLAYBOOK_KEY);
}

export async function listCases(u: SessionUser): Promise<MortgageCase[]> {
  const rows = await listSettings<MortgageCase>(CASE_PREFIX);
  return Object.values(rows)
    .filter((c) => c && typeof c === 'object' && c.id && canSeeCase(u, c))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export async function saveCase(raw: unknown, u: SessionUser): Promise<MortgageCase> {
  if (!raw || typeof raw !== 'object') throw new Error('BAD_REQUEST: case is required');
  const c = raw as MortgageCase;
  if (!ID_RE.test(String(c.id ?? ''))) throw new Error('BAD_REQUEST: invalid case id');
  if (JSON.stringify(c).length > MAX_CASE_BYTES) throw new Error('TOO_LARGE: case is too large');
  if (!String(c.clientName ?? '').trim()) throw new Error('BAD_REQUEST: client name is required');
  const existing = await readSetting<MortgageCase | null>(CASE_PREFIX + c.id, null);
  if (existing && !canSeeCase(u, existing)) throw new Error('FORBIDDEN: not your case');
  // Advisors cannot hand a case to someone else.
  const advisor = u.role === 'ADVISOR' ? (existing?.advisor || u.name) : String(c.advisor ?? '');
  const saved: MortgageCase = { ...c, advisor, createdAt: existing?.createdAt ?? c.createdAt, updatedAt: new Date().toISOString() };
  await writeSetting(CASE_PREFIX + c.id, saved, u.id);
  return saved;
}

export async function removeCase(id: string, u: SessionUser): Promise<void> {
  if (!ID_RE.test(id)) throw new Error('BAD_REQUEST: invalid case id');
  if (!canEditPlaybook(u)) throw new Error('FORBIDDEN: only managers can delete cases');
  await deleteSetting(CASE_PREFIX + id);
}

export function statusFor(msg: string): number {
  if (msg.startsWith('BAD_REQUEST')) return 400;
  if (msg.startsWith('FORBIDDEN')) return 403;
  if (msg.startsWith('TOO_LARGE')) return 413;
  return 500;
}
