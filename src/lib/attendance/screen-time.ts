import crypto from 'node:crypto';
import type { SessionUser } from '@/lib/domain/types';
import { listSettings, readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import { dubaiToday } from '@/lib/office/types';

export type ScreenTimeEventKind = 'checkin' | 'unlock' | 'lock' | 'heartbeat' | 'signout';
export type ScreenTimeMethod = 'qr' | 'password' | 'idle' | 'manual' | 'auto';

export interface ScreenTimeEvent {
  id: string;
  kind: ScreenTimeEventKind;
  method: ScreenTimeMethod;
  at: string;
  dubaiTime: string;
  page?: string;
  deviceLabel?: string;
  deltaSec?: number;
}

export interface DailyScreenTimeRecord {
  userId: string;
  userName: string;
  designation: string;
  department: string;
  dateDubai: string;
  checkInAt: string | null;
  lastSeenAt: string;
  activeSeconds: number;
  unlockCount: number;
  lockCount: number;
  qrScanCount: number;
  currentlyLocked: boolean;
  pageSeconds: Record<string, number>;
  events: ScreenTimeEvent[];
}

const PREFIX = 'office:screen_time:';
const keyFor = (dateDubai: string, userId: string) => `${PREFIX}${dateDubai}:${userId}`;
const FORBIDDEN_PAGE_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf']);

function sanitizePageKey(raw: string | undefined): string {
  const clean = String(raw || '/os').split('?')[0].trim().slice(0, 80);
  if (!clean || !clean.startsWith('/') || FORBIDDEN_PAGE_KEYS.has(clean)) return '/os';
  return clean;
}

export function dubaiClockLabel(d = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  })
    .format(d)
    .toUpperCase();
}

export function formatDurationHuman(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`;
  return `${secs}s`;
}

export async function recordScreenTimeEvent(
  user: Pick<SessionUser, 'id' | 'name' | 'designation' | 'department'>,
  input: {
    kind: ScreenTimeEventKind;
    method?: ScreenTimeMethod;
    page?: string;
    deviceLabel?: string;
    deltaSec?: number;
  },
): Promise<DailyScreenTimeRecord> {
  const now = new Date();
  const iso = now.toISOString();
  const today = dubaiToday(now);
  const key = keyFor(today, user.id);

  return withSharedLock(`screen_time_${today}_${user.id}`, async () => {
    const existing = await readSetting<DailyScreenTimeRecord | null>(key, null);
    const rawDelta = Number(input.deltaSec ?? 60);
    const requestedDelta =
      input.kind === 'heartbeat' && Number.isFinite(rawDelta)
        ? Math.min(300, Math.max(0, Math.round(rawDelta)))
        : 0;
    const pageKey = sanitizePageKey(input.page);

    const base: DailyScreenTimeRecord = existing ?? {
      userId: user.id,
      userName: user.name,
      designation: user.designation || '',
      department: user.department || '',
      dateDubai: today,
      checkInAt: iso,
      lastSeenAt: iso,
      activeSeconds: 0,
      unlockCount: 0,
      lockCount: 0,
      qrScanCount: 0,
      currentlyLocked: false,
      pageSeconds: {},
      events: [],
    };

    const prevActiveSec = Number.isFinite(base.activeSeconds) ? base.activeSeconds : 0;
    // Cap client-reported heartbeat seconds to actual server-observed elapsed time since lastSeenAt.
    let delta = requestedDelta;
    if (delta > 0 && existing?.lastSeenAt) {
      const lastMs = Date.parse(existing.lastSeenAt);
      if (Number.isFinite(lastMs)) {
        const serverElapsedSec = Math.max(0, Math.ceil((now.getTime() - lastMs) / 1000) + 5);
        delta = Math.min(delta, serverElapsedSec);
      }
    }
    const maxRemainingToday = Math.max(0, 86_400 - prevActiveSec);
    delta = Math.min(delta, maxRemainingToday);

    const ev: ScreenTimeEvent = {
      id: `st_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
      kind: input.kind,
      method: input.method ?? 'auto',
      at: iso,
      dubaiTime: dubaiClockLabel(now),
      page: pageKey,
      deviceLabel: input.deviceLabel?.slice(0, 80),
      deltaSec: delta || undefined,
    };

    const pageSeconds: Record<string, number> = Object.create(null);
    for (const [k, v] of Object.entries(base.pageSeconds ?? {})) {
      if (!FORBIDDEN_PAGE_KEYS.has(k) && typeof v === 'number' && Number.isFinite(v)) {
        pageSeconds[k] = v;
      }
    }
    if (delta > 0) {
      pageSeconds[pageKey] = (pageSeconds[pageKey] ?? 0) + delta;
    }

    // Keep heartbeat events compact so the timeline stays focused on checkin/unlock/lock transitions
    const events =
      input.kind === 'heartbeat'
        ? base.events
        : [...(base.events ?? []).slice(-119), ev];

    const next: DailyScreenTimeRecord = {
      ...base,
      userName: user.name,
      designation: user.designation || base.designation,
      department: user.department || base.department,
      checkInAt: base.checkInAt || iso,
      lastSeenAt: iso,
      activeSeconds: prevActiveSec + delta,
      unlockCount: base.unlockCount + (input.kind === 'unlock' || input.kind === 'checkin' ? 1 : 0),
      lockCount: base.lockCount + (input.kind === 'lock' || input.kind === 'signout' ? 1 : 0),
      qrScanCount: base.qrScanCount + (input.method === 'qr' ? 1 : 0),
      currentlyLocked:
        input.kind === 'lock' || input.kind === 'signout'
          ? true
          : input.kind === 'unlock' || input.kind === 'checkin' || input.kind === 'heartbeat'
            ? false
            : base.currentlyLocked,
      pageSeconds: { ...pageSeconds },
      events,
    };

    await writeSetting(key, next, user.id);
    return next;
  });
}

export async function getUserScreenTimeToday(userId: string, dateDubai = dubaiToday()): Promise<DailyScreenTimeRecord | null> {
  return readSetting<DailyScreenTimeRecord | null>(keyFor(dateDubai, userId), null);
}

export async function getScreenTimeOverview(user: SessionUser) {
  const today = dubaiToday();
  const canViewTeam = user.role === 'OWNER' || user.role === 'HR_MANAGER' || user.role === 'OFFICE_ADMIN';

  const todayRows = await listSettings<DailyScreenTimeRecord>(`${PREFIX}${today}:`, 100);
  const myToday = todayRows[user.id] ?? null;

  // Build last 7 days history for current user
  const history: Array<{ dateDubai: string; activeSeconds: number; unlockCount: number; qrScanCount: number }> = [];
  const now = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getTime() - i * 86_400_000);
    const iso = dubaiToday(d);
    const rec = i === 0 ? myToday : await readSetting<DailyScreenTimeRecord | null>(keyFor(iso, user.id), null);
    history.push({
      dateDubai: iso,
      activeSeconds: rec?.activeSeconds ?? 0,
      unlockCount: rec?.unlockCount ?? 0,
      qrScanCount: rec?.qrScanCount ?? 0,
    });
  }

  const teamToday = canViewTeam
    ? Object.values(todayRows)
        .filter((r): r is DailyScreenTimeRecord => Boolean(r && r.userId))
        .sort((a, b) => b.activeSeconds - a.activeSeconds)
    : myToday
      ? [myToday]
      : [];

  return {
    dateDubai: today,
    today: myToday,
    history,
    teamToday,
    canViewTeam,
  };
}
