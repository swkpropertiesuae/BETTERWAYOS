import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/*
 * A small in-memory stand-in for the app_settings table that behaves like Supabase where it matters:
 * at most 1000 rows per request, a primary key on `key` (insert fails with 23505) and filters on
 * key / updated_at / value->>owner for deletes.
 */
type Row = { key: string; value: unknown; updated_at: string };
const table = new Map<string, Row>();
const MAX_ROWS = 1000;

function fakeDb() {
  return {
    from: () => {
      const filters: Array<(r: Row) => boolean> = [];
      let likePrefix = '';
      let asc = true;
      const apply = () =>
        [...table.values()]
          .filter((r) => r.key.startsWith(likePrefix) && filters.every((f) => f(r)))
          .sort((a, b) => (asc ? a.key.localeCompare(b.key) : b.key.localeCompare(a.key)));
      const field = (r: Row, col: string) =>
        col.startsWith('value->>') ? String((r.value as Record<string, unknown>)?.[col.slice(8)] ?? '') : String((r as Record<string, unknown>)[col]);
      const q = {
        select: () => q,
        like: (_c: string, pattern: string) => {
          likePrefix = pattern.slice(0, -1).replace(/\\(.)/g, '$1');
          return q;
        },
        eq: (col: string, val: string) => {
          filters.push((r) => field(r, col) === val);
          return q;
        },
        order: (_c: string, o: { ascending: boolean }) => {
          asc = o.ascending;
          return q;
        },
        range: async (from: number, to: number) => ({
          data: apply().slice(from, Math.min(to + 1, from + MAX_ROWS)),
          error: null,
        }),
        limit: () => q,
        maybeSingle: async () => ({ data: apply()[0] ?? null, error: null }),
      };
      return {
        ...q,
        insert: async (row: Row) => {
          if (table.has(row.key)) return { error: { code: '23505', message: 'duplicate key' } };
          table.set(row.key, { ...row, updated_at: row.updated_at ?? new Date().toISOString() });
          return { error: null };
        },
        upsert: async (row: Row) => {
          table.set(row.key, { ...row, updated_at: new Date().toISOString() });
          return { error: null };
        },
        delete: () => {
          const del = {
            eq: (col: string, val: string) => {
              filters.push((r) => field(r, col) === val);
              return del;
            },
            then: (resolve: (v: { error: null }) => void) => {
              for (const r of [...table.values()]) if (filters.every((f) => f(r))) table.delete(r.key);
              resolve({ error: null });
            },
          };
          return del;
        },
      };
    },
  };
}

vi.mock('@/lib/supabase/admin', () => ({ getSupabaseAdmin: async () => fakeDb() }));

const savedEnv = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, lock: process.env.BW_TEST_SHARED_LOCK };
beforeAll(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.BW_TEST_SHARED_LOCK = 'true';
});
afterAll(() => {
  const restore = (k: string, v: string | undefined) => {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  };
  restore('NEXT_PUBLIC_SUPABASE_URL', savedEnv.url);
  restore('BW_TEST_SHARED_LOCK', savedEnv.lock);
});

describe('shared data across server instances', () => {
  it('lists every record, not just the first 1000', async () => {
    table.clear();
    for (let i = 0; i < 2500; i++) {
      const key = `case_login:${String(i).padStart(5, '0')}`;
      table.set(key, { key, value: { id: i }, updated_at: '' });
    }
    const { listSettings } = await import('@/lib/office/store');
    const all = await listSettings<{ id: number }>('case_login:');
    expect(Object.keys(all)).toHaveLength(2500);
    const newest = await listSettings<{ id: number }>('case_login:', 10, { newestKeysFirst: true });
    expect(Object.keys(newest)).toEqual(Array.from({ length: 10 }, (_, i) => String(2499 - i).padStart(5, '0')));
  });

  it('two servers saving the same record never overwrite each other', async () => {
    table.clear();
    // Two separate module instances = two servers with their own memory, sharing one database.
    vi.resetModules();
    const serverA = await import('@/lib/office/store');
    vi.resetModules();
    const serverB = await import('@/lib/office/store');
    expect(serverA).not.toBe(serverB);

    await serverA.writeSetting('counter', { n: 0 }, 't');
    const bump = async (s: typeof serverA) =>
      s.withSharedLock('counter', async () => {
        const cur = await s.readSetting<{ n: number }>('counter', { n: 0 });
        await new Promise((r) => setTimeout(r, 5)); // a slow save in between read and write
        await s.writeSetting('counter', { n: cur.n + 1 }, 't');
      });
    await Promise.all(Array.from({ length: 20 }, (_, i) => bump(i % 2 ? serverA : serverB)));
    expect((await serverA.readSetting<{ n: number }>('counter', { n: 0 })).n).toBe(20);
    expect([...table.keys()].some((k) => k.startsWith('lock:'))).toBe(false);
  });

  it('takes over a lock left behind by a crashed server', async () => {
    table.clear();
    const { withSharedLock } = await import('@/lib/office/store');
    table.set('lock:stuck', { key: 'lock:stuck', value: { owner: 'dead', exp: Date.now() - 1 }, updated_at: 'x' });
    await expect(withSharedLock('stuck', async () => 'ran')).resolves.toBe('ran');
  });

  it('finds a record by a JSON field', async () => {
    table.clear();
    table.set('website:form_submissions:A', { key: 'website:form_submissions:A', value: { id: 'A', eventId: 'e1' }, updated_at: '' });
    table.set('website:form_submissions:B', { key: 'website:form_submissions:B', value: { id: 'B', eventId: 'e2' }, updated_at: '' });
    const { findSettingByField } = await import('@/lib/office/store');
    expect(await findSettingByField<{ id: string }>('website:form_submissions:', 'eventId', 'e2')).toEqual({ id: 'B', eventId: 'e2' });
  });
});
