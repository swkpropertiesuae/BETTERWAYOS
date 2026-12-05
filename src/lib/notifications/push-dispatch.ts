import { readSetting, writeSetting } from '@/lib/office/store';

export type NotificationChannelId =
  | 'urgent-alerts'
  | 'approvals'
  | 'case-handoffs'
  | 'messages'
  | 'attendance';

export interface RegisteredPushDevice {
  token: string;
  platform: 'ios' | 'android' | 'web';
  deviceName: string;
  updatedAt: string;
}

export interface UserNotificationPrefs {
  soundEnabled: boolean;
  badgeEnabled: boolean;
  channels: Record<NotificationChannelId, boolean>;
}

export interface StoredUserPushState {
  devices: RegisteredPushDevice[];
  prefs: UserNotificationPrefs;
}

export const DEFAULT_USER_PUSH_PREFS: UserNotificationPrefs = {
  soundEnabled: true,
  badgeEnabled: true,
  channels: {
    'urgent-alerts': true,
    approvals: true,
    'case-handoffs': true,
    messages: true,
    attendance: true,
  },
};

const PUSH_KEY_PREFIX = 'push_devices:';
const EXPO_PUSH_TOKEN_RE = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,120}\]$/;

export function isValidExpoPushToken(token: string): boolean {
  return EXPO_PUSH_TOKEN_RE.test(token.trim());
}

export async function getUserPushState(userId: string): Promise<StoredUserPushState> {
  try {
    const saved = await readSetting<StoredUserPushState | null>(`${PUSH_KEY_PREFIX}${userId}`, null);
    if (saved && Array.isArray(saved.devices)) {
      return {
        devices: saved.devices,
        prefs: {
          ...DEFAULT_USER_PUSH_PREFS,
          ...(saved.prefs ?? {}),
          channels: {
            ...DEFAULT_USER_PUSH_PREFS.channels,
            ...(saved.prefs?.channels ?? {}),
          },
        },
      };
    }
  } catch {
    /* ignore offline fallback */
  }
  return { devices: [], prefs: DEFAULT_USER_PUSH_PREFS };
}

const userPushLocks = new Map<string, Promise<unknown>>();

async function withUserPushLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const key = `${PUSH_KEY_PREFIX}${userId}`;
  const prev = userPushLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((res) => {
    release = res;
  });
  const chained = prev.then(() => current, () => current);
  userPushLocks.set(key, chained);
  await prev.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
    if (userPushLocks.get(key) === chained) {
      userPushLocks.delete(key);
    }
  }
}

export async function upsertUserPushDevice(
  userId: string,
  device: { token: string; platform: 'ios' | 'android' | 'web'; deviceName?: string },
): Promise<StoredUserPushState> {
  return withUserPushLock(userId, async () => {
    const state = await getUserPushState(userId);
    const cleanToken = device.token.trim();
    const nextDevice: RegisteredPushDevice = {
      token: cleanToken,
      platform: device.platform,
      deviceName: (device.deviceName || `${device.platform.toUpperCase()} Device`).slice(0, 80),
      updatedAt: new Date().toISOString(),
    };
    const deduped = [nextDevice, ...state.devices.filter((d) => d.token !== cleanToken)].slice(0, 8);
    const nextState: StoredUserPushState = { ...state, devices: deduped };
    await writeSetting(`${PUSH_KEY_PREFIX}${userId}`, nextState, userId);
    return nextState;
  });
}

export async function removeUserPushDevice(userId: string, token: string): Promise<StoredUserPushState> {
  return withUserPushLock(userId, async () => {
    const state = await getUserPushState(userId);
    const nextState: StoredUserPushState = {
      ...state,
      devices: state.devices.filter((d) => d.token !== token.trim()),
    };
    await writeSetting(`${PUSH_KEY_PREFIX}${userId}`, nextState, userId);
    return nextState;
  });
}

export async function updateUserPushPrefs(
  userId: string,
  prefsPatch: Partial<UserNotificationPrefs>,
): Promise<StoredUserPushState> {
  return withUserPushLock(userId, async () => {
    const state = await getUserPushState(userId);
    const nextState: StoredUserPushState = {
      ...state,
      prefs: {
        ...state.prefs,
        ...prefsPatch,
        channels: {
          ...state.prefs.channels,
          ...(prefsPatch.channels ?? {}),
        },
      },
    };
    await writeSetting(`${PUSH_KEY_PREFIX}${userId}`, nextState, userId);
    return nextState;
  });
}

export interface PushDispatchPayload {
  title: string;
  body: string;
  channelId?: NotificationChannelId;
  categoryId?: 'bw_case_action' | 'bw_approval_action' | 'bw_attendance_action';
  url?: string;
  severity?: 'info' | 'warning' | 'critical';
  badge?: number;
}

/**
 * Best-effort native iOS / Android push delivery via Expo Push API (`exp.host/--/api/v2/push/send`).
 * Respects per-user channel preferences and sound settings. Never throws into calling business logic.
 */
export async function dispatchExpoPushToUsers(
  userIds: string[],
  payload: PushDispatchPayload,
): Promise<{ sent: number; skipped: number }> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { sent: 0, skipped: 0 };

  const channelId: NotificationChannelId = payload.channelId ?? 'case-handoffs';
  const messages: Array<Record<string, unknown>> = [];
  let skipped = 0;

  for (const uid of uniqueIds) {
    const state = await getUserPushState(uid).catch(() => null);
    if (!state || state.devices.length === 0) {
      skipped += 1;
      continue;
    }
    if (state.prefs.channels[channelId] === false) {
      skipped += 1;
      continue;
    }
    for (const dev of state.devices) {
      if (!isValidExpoPushToken(dev.token)) continue;
      messages.push({
        to: dev.token,
        title: payload.title.slice(0, 120),
        body: payload.body.slice(0, 240),
        sound: state.prefs.soundEnabled ? 'default' : null,
        priority: payload.severity === 'critical' || channelId === 'urgent-alerts' ? 'high' : 'default',
        channelId,
        categoryId: payload.categoryId ?? 'bw_case_action',
        ...(state.prefs.badgeEnabled && typeof payload.badge === 'number' ? { badge: payload.badge } : {}),
        data: {
          url: payload.url || '/notifications',
          channelId,
          severity: payload.severity || 'info',
        },
      });
    }
  }

  if (messages.length === 0) return { sent: 0, skipped };

  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });
    if (!res.ok) return { sent: 0, skipped: skipped + messages.length };
    return { sent: messages.length, skipped };
  } catch {
    return { sent: 0, skipped: skipped + messages.length };
  }
}
