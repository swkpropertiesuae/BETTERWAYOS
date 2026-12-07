import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('@/lib/office/store', () => ({
  readSetting: async (k: string, fb: unknown) => (store.has(k) ? store.get(k) : fb),
  writeSetting: async (k: string, v: unknown) => void store.set(k, v),
  withSharedLock: async <T,>(_name: string, fn: () => Promise<T>) => fn(),
}));

import { liveClientConfig, liveTopic } from '@/lib/live/broadcast';
import { markChannelRead, markChannelsDelivered } from '@/lib/chat/state';

describe('live topics', () => {
  it('are stable per user, different across users, and not the raw id', () => {
    process.env.BW_SESSION_SECRET = 'test-secret';
    expect(liveTopic('u1')).toBe(liveTopic('u1'));
    expect(liveTopic('u1')).not.toBe(liveTopic('u2'));
    expect(liveTopic('u1')).not.toContain('u1');
  });

  it('is disabled when Supabase is not configured', () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(liveClientConfig('u1')).toEqual({ enabled: false });
  });
});

describe('delivered markers', () => {
  beforeEach(() => store.clear());

  it('only move forward and report what changed', async () => {
    expect(await markChannelsDelivered('u1', { 'dm:u1:u2': '2026-12-06T10:00:00Z' })).toEqual(['dm:u1:u2']);
    expect(await markChannelsDelivered('u1', { 'dm:u1:u2': '2026-12-06T09:00:00Z' })).toEqual([]);
    expect(await markChannelsDelivered('u1', { 'dm:u1:u2': '2026-12-06T10:00:00Z' })).toEqual([]);
  });

  it('skip messages already read', async () => {
    await markChannelRead('u1', 'dm:u1:u2', '2026-12-06T11:00:00Z');
    expect(await markChannelsDelivered('u1', { 'dm:u1:u2': '2026-12-06T10:30:00Z' })).toEqual([]);
  });
});
