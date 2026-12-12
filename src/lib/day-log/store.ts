import crypto from 'node:crypto';
import type { SessionUser } from '@/lib/domain/types';
import { deleteSetting, listSettings, readSetting, writeSetting } from '@/lib/office/store';
import { clampString } from '@/lib/security/guards';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { isDayLogKind, type DayLogEntry } from './types';

const PREFIX = 'bw_day_log:';
const MAX_ROWS = 4000;

export const dubaiDay = (d: Date = new Date()): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(d);

/** Roles with a team-wide pipeline see everybody's day; an agent sees only their own. */
export function canSeeTeamDayLog(user: Pick<SessionUser, 'role'>): boolean {
  const scope = getCapabilitiesForRole(user.role).pipelineScope;
  return scope === 'ALL' || scope === 'TEAM';
}

export function canUseDayLog(user: Pick<SessionUser, 'role'>): boolean {
  return getCapabilitiesForRole(user.role).pipelineScope !== 'NONE';
}

export async function listDayLog(user: SessionUser, opts: { date?: string; userId?: string } = {}): Promise<DayLogEntry[]> {
  const all = Object.values(await listSettings<DayLogEntry>(PREFIX, MAX_ROWS, { newestKeysFirst: true }));
  const team = canSeeTeamDayLog(user);
  return all
    .filter((e) => e && typeof e.id === 'string')
    .filter((e) => (team ? true : e.userId === user.id))
    .filter((e) => (opts.date ? e.date === opts.date : true))
    .filter((e) => (opts.userId && team ? e.userId === opts.userId : true))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function addDayLog(user: SessionUser, input: Record<string, unknown>): Promise<DayLogEntry> {
  if (!isDayLogKind(input.kind)) throw new Error('Pick what kind of activity this is.');
  const title = clampString(String(input.title ?? ''), 140);
  const context = clampString(String(input.context ?? ''), 2000);
  const contactName = clampString(String(input.contactName ?? ''), 120);
  const contactPhone = clampString(String(input.contactPhone ?? ''), 40);
  if (!title && !contactName && !context) throw new Error('Write a title, a name or some context.');
  if (contactPhone && !/^[+\d\s().-]{5,40}$/.test(contactPhone)) throw new Error('That phone number does not look right.');
  const entry: DayLogEntry = {
    id: `DL-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
    userId: user.id,
    userName: user.name,
    date: dubaiDay(),
    kind: input.kind,
    title: title || contactName || input.kind,
    contactName,
    contactPhone,
    company: clampString(String(input.company ?? ''), 140),
    context,
    caseRef: clampString(String(input.caseRef ?? ''), 40),
    createdAt: new Date().toISOString(),
  };
  await writeSetting(PREFIX + entry.id, entry, user.id);
  return entry;
}

/** A person removes only their own entries, and only on the day they made them; Owners can remove any. */
export async function deleteDayLog(user: SessionUser, id: string): Promise<boolean> {
  const key = PREFIX + id;
  const row = await readSetting<DayLogEntry | null>(key, null);
  if (!row) return false;
  const mine = row.userId === user.id && row.date === dubaiDay();
  if (!mine && !user.isOwner) throw new Error('FORBIDDEN: You can only remove your own entries from today.');
  await deleteSetting(key);
  return true;
}
