import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/lib/domain/types';

// In-memory app_settings with just the query shapes src/lib/office/store.ts uses.
const table = new Map<string, unknown>();
vi.mock('@/lib/supabase/admin', () => ({
  getSupabaseAdmin: async () => ({
    from: () => ({
      select: () => ({
        eq: (_c: string, key: string) => ({ maybeSingle: async () => ({ data: table.has(key) ? { value: table.get(key) } : null, error: null }) }),
        like: (_c: string, pattern: string) => ({
          order: () => ({
            range: async (from: number, to: number) => {
              const prefix = pattern.slice(0, -1).replace(/\\(.)/g, '$1');
              const rows = [...table].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b));
              return { data: rows.slice(from, to + 1).map(([key, value]) => ({ key, value })), error: null };
            },
          }),
          limit: async () => {
            const prefix = pattern.slice(0, -1).replace(/\\(.)/g, '$1');
            return { data: [...table].filter(([k]) => k.startsWith(prefix)).map(([key, value]) => ({ key, value })), error: null };
          },
        }),
      }),
      upsert: async (row: { key: string; value: unknown }) => {
        table.set(row.key, row.value);
        return { error: null };
      },
      delete: () => ({
        eq: async (_c: string, key: string) => {
          table.delete(key);
          return { error: null };
        },
      }),
    }),
  }),
}));

const { actOnRecord, deleteRecord, listFor, upsertRecord } = await import('@/lib/office/store');
const owner = { id: 'USR-01', name: 'Owner', role: 'OWNER' } as SessionUser;
const advisor = { id: 'USR-07', name: 'Advisor', role: 'ADVISOR' } as SessionUser;

describe('office store: one row per record', () => {
  beforeEach(() => table.clear());

  it('saves each record in its own row', async () => {
    await upsertRecord('invoices', owner, { id: 'inv_a', number: '1' });
    await upsertRecord('invoices', owner, { id: 'inv_b', number: '2' });
    expect([...table.keys()].sort()).toEqual(['office:invoices:inv_a', 'office:invoices:inv_b']);
    expect((await listFor('invoices', owner)).map((r) => r.id).sort()).toEqual(['inv_a', 'inv_b']);
  });

  it('moves the old single-array row into per-record rows without losing anything', async () => {
    table.set('office:invoices', [{ id: 'old_1', number: 'A' }, { id: 'old_2', number: 'B' }]);
    expect((await listFor('invoices', owner)).length).toBe(2);
    await upsertRecord('invoices', owner, { id: 'new_1', number: 'C' });
    expect(table.has('office:invoices')).toBe(false);
    expect((await listFor('invoices', owner)).map((r) => r.id).sort()).toEqual(['new_1', 'old_1', 'old_2']);
  });

  it('deletes only the one row and keeps permissions', async () => {
    await upsertRecord('invoices', owner, { id: 'inv_a' });
    await upsertRecord('invoices', owner, { id: 'inv_b' });
    await expect(deleteRecord('invoices', advisor, 'inv_a')).rejects.toThrow(/FORBIDDEN/);
    await deleteRecord('invoices', owner, 'inv_a');
    expect((await listFor('invoices', owner)).map((r) => r.id)).toEqual(['inv_b']);
  });

  it('acts on one note without touching others, and rejects bad ids', async () => {
    await upsertRecord('notes', owner, { id: 'n1', audience: 'all', title: 'x', done: false });
    await upsertRecord('notes', owner, { id: 'n2', audience: 'all', title: 'y', done: false });
    await actOnRecord('notes', advisor, 'n1', 'dismiss', {});
    expect((table.get('office:notes:n1') as { dismissedBy: string[] }).dismissedBy).toEqual(['USR-07']);
    expect((table.get('office:notes:n2') as { dismissedBy: string[] }).dismissedBy).toEqual([]);
    await expect(upsertRecord('notes', owner, { id: 'bad id/../x' })).rejects.toThrow(/BAD_REQUEST/);
  });
});
