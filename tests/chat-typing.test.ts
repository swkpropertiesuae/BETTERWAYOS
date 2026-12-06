import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('@/lib/office/store', () => ({
  readSetting: async (k: string, fb: unknown) => (store.has(k) ? store.get(k) : fb),
  writeSetting: async (k: string, v: unknown) => void store.set(k, v),
}));

import { getTyping, setTyping, TYPING_TTL_MS } from '@/lib/chat/state';

describe('chat typing indicator', () => {
  beforeEach(() => store.clear());

  it('shows others typing, never yourself, and clears on stop', async () => {
    await setTyping('general', 'u1', 'Sara Khan', true);
    await setTyping('general', 'u2', 'Omar Ali', true);
    expect(await getTyping('general', 'u1')).toEqual(['Omar']);
    await setTyping('general', 'u2', 'Omar Ali', false);
    expect(await getTyping('general', 'u1')).toEqual([]);
  });

  it('expires stale pings so a closed app never stays "typing"', async () => {
    vi.useFakeTimers();
    await setTyping('dm:u1:u2', 'u2', 'Omar Ali', true);
    vi.advanceTimersByTime(TYPING_TTL_MS + 1);
    expect(await getTyping('dm:u1:u2', 'u1')).toEqual([]);
    vi.useRealTimers();
  });
});
