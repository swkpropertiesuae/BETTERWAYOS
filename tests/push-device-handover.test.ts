import { describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('@/lib/office/store', () => ({
  readSetting: async (k: string, fb: unknown) => (store.has(k) ? store.get(k) : fb),
  writeSetting: async (k: string, v: unknown) => void store.set(k, v),
  listSettings: async (prefix: string) =>
    Object.fromEntries([...store].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v])),
  withSharedLock: async <T,>(_n: string, fn: () => Promise<T>) => fn(),
}));

import { getUserPushState, upsertUserPushDevice } from '@/lib/notifications/push-dispatch';
import { getVoipDevices, saveVoipDevice } from '@/lib/notifications/voip-push';

describe('a phone that changes hands', () => {
  it('stops getting the previous person’s notifications', async () => {
    const token = 'ExponentPushToken[shared-phone-123]';
    await upsertUserPushDevice('USR-A', { token, platform: 'android' });
    await upsertUserPushDevice('USR-B', { token, platform: 'android' });
    expect((await getUserPushState('USR-A')).devices.map((d) => d.token)).not.toContain(token);
    expect((await getUserPushState('USR-B')).devices.map((d) => d.token)).toContain(token);
  });

  it('rings only for the person signed in on it now', async () => {
    const token = 'f'.repeat(64);
    await saveVoipDevice('USR-A', token, 'FCM');
    await saveVoipDevice('USR-B', token, 'FCM');
    expect((await getVoipDevices('USR-A')).map((d) => d.token)).not.toContain(token);
    expect((await getVoipDevices('USR-B')).map((d) => d.token)).toContain(token);
  });
});
