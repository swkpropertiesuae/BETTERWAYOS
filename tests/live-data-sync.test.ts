import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { broadcastDataChanged, broadcastLive, liveClientConfig, liveTopic, staffDataTopic } from '@/lib/live/broadcast';
import { areaForSettingKey, areaForTable, noteDataChange } from '@/lib/live/data-changes';

const env = { ...process.env };
let calls: Array<{ url: string; body: { messages: Array<{ topic: string; event: string; payload: Record<string, string> }> } }> = [];

beforeEach(() => {
  calls = [];
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://proj.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
  process.env.BW_SESSION_SECRET = 'test-secret-for-live-topics-0123456789';
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response('{}', { status: 202 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...env };
});

describe('live pings use Supabase server broadcast', () => {
  it('posts one batch to /realtime/v1/api/broadcast, one message per user topic', async () => {
    await broadcastLive(['U1', 'U2', 'U1'], 'chat', { channel: 'general' });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://proj.supabase.co/realtime/v1/api/broadcast');
    expect(calls[0].body.messages.map((m) => m.topic)).toEqual([liveTopic('U1'), liveTopic('U2')]);
    expect(calls[0].body.messages[0]).toMatchObject({ event: 'chat', payload: { channel: 'general' } });
  });

  it('sends data-changed pings on the shared staff topic, carrying only area names', async () => {
    await broadcastDataChanged(['cases', 'leads', 'cases']);
    expect(calls[0].body.messages).toEqual([{ topic: staffDataTopic(), event: 'data', payload: { areas: 'cases,leads' } }]);
  });

  it('gives signed-in clients the staff topic too, and topics cannot be guessed without the secret', () => {
    const cfg = liveClientConfig('U1');
    expect(cfg).toMatchObject({ enabled: true, topic: liveTopic('U1'), dataTopic: staffDataTopic() });
    const before = staffDataTopic();
    process.env.BW_SESSION_SECRET = 'another-secret-another-secret-0000';
    expect(staffDataTopic()).not.toBe(before);
  });
});

describe('which saves ping which screens', () => {
  it('maps records to areas and keeps noisy housekeeping quiet', () => {
    expect(areaForSettingKey('case_login:CL-1')).toBe('cases');
    expect(areaForSettingKey('bw_unified_lead:L1')).toBe('leads');
    expect(areaForSettingKey('office:invoices:INV-1')).toBe('office');
    expect(areaForSettingKey('office:petty_cash:P1')).toBe('expenses');
    for (const quiet of ['lock:case_login:x', 'login_fail:abc', 'chat_typing:g', 'office:screen_time:2026', 'office:meeting_signals:r', 'push_devices:U1']) {
      expect(areaForSettingKey(quiet)).toBeNull();
    }
    expect(areaForTable('tasks')).toBe('tasks');
    expect(areaForTable('mortgage_cases')).toBe('pipeline');
    expect(areaForTable('audit_events')).toBeNull();
  });

  it('collapses many saves in one request into a single ping', async () => {
    process.env.BW_TEST_LIVE_PINGS = 'true';
    noteDataChange('app_settings', { key: 'case_login:A' });
    noteDataChange('app_settings', [{ key: 'case_login:B' }, { key: 'lock:x' }]);
    noteDataChange('tasks');
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).toHaveLength(1);
    expect(calls[0].body.messages[0].payload.areas.split(',').sort()).toEqual(['cases', 'tasks']);
  });
});
