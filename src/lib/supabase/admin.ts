import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { noteDataChange } from '@/lib/live/data-changes';

const WRITE_METHODS = new Set(['insert', 'update', 'upsert', 'delete']);

function wrapWriteBuilder(query: unknown, table: string, initialPayload: unknown): unknown {
  if (!query || typeof query !== 'object') return query;
  const capturedKeys: string[] = [];
  const wrap = (target: object): object =>
    new Proxy(target, {
      get(obj, prop) {
        const value = Reflect.get(obj, prop, obj);
        if (typeof value !== 'function') return value;
        if (prop === 'then') {
          return (onFulfilled?: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
            (value as (a?: unknown, b?: unknown) => unknown).call(
              obj,
              (res: unknown) => {
                const hasError = Boolean(res && typeof res === 'object' && 'error' in res && (res as { error?: unknown }).error);
                if (!hasError) {
                  noteDataChange(table, capturedKeys.length > 0 ? capturedKeys : initialPayload);
                }
                return typeof onFulfilled === 'function' ? onFulfilled(res) : res;
              },
              onRejected,
            );
        }
        return (...args: unknown[]) => {
          if (table === 'app_settings' && prop === 'eq' && args[0] === 'key' && typeof args[1] === 'string') {
            capturedKeys.push(args[1]);
          } else if (table === 'app_settings' && prop === 'in' && args[0] === 'key' && Array.isArray(args[1])) {
            for (const item of args[1]) {
              if (typeof item === 'string') capturedKeys.push(item);
            }
          }
          const next = (value as (...a: unknown[]) => unknown).apply(obj, args);
          return next && typeof next === 'object' ? wrap(next) : next;
        };
      },
    });
  return wrap(query);
}

/**
 * Wraps the client so every insert / update / upsert / delete is noted for a live "data changed" ping
 * after the write succeeds (see lib/live/data-changes.ts). Reads and storage calls pass straight through.
 */
function withLiveChangeNotes(client: SupabaseClient): SupabaseClient {
  return new Proxy(client, {
    get(target, prop, receiver) {
      if (prop !== 'from') return Reflect.get(target, prop, receiver);
      return (table: string) => {
        const builder = target.from(table);
        return new Proxy(builder, {
          get(b, p) {
            const value = Reflect.get(b, p, b);
            if (typeof value !== 'function') return value;
            if (typeof p === 'string' && WRITE_METHODS.has(p)) {
              return (...args: unknown[]) => {
                const next = (value as (...a: unknown[]) => unknown).apply(b, args);
                return wrapWriteBuilder(next, table, p === 'insert' || p === 'upsert' ? args[0] : undefined);
              };
            }
            return (value as (...a: unknown[]) => unknown).bind(b);
          },
        });
      };
    },
  });
}

let cachedAdmin: SupabaseClient | null = null;
let cachedSessionExpiry = 0;

/**
 * Server-only Supabase database & private storage client.
 * - Production (AWS): uses SUPABASE_SERVICE_ROLE_KEY directly.
 * - Local/Staging fallback: authenticates once as the locked backend service user
 *   (`raw_app_meta_data.bw_service = true`), which passes strict RLS while keeping
 *   anonymous callers 100% locked out of all private tables and storage buckets.
 */
export async function getSupabaseAdmin(): Promise<SupabaseClient> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL is required');

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceRoleKey) {
    if (!cachedAdmin) {
      cachedAdmin = withLiveChangeNotes(
        createClient(url, serviceRoleKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        }),
      );
    }
    return cachedAdmin;
  }

  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  const email = process.env.BW_BACKEND_AUTH_EMAIL?.trim();
  const password = process.env.BW_BACKEND_AUTH_PASSWORD?.trim();

  if (!anonKey || !email || !password) {
    throw new Error(
      'Missing SUPABASE_SERVICE_ROLE_KEY or backend service auth credentials (BW_BACKEND_AUTH_EMAIL / BW_BACKEND_AUTH_PASSWORD)',
    );
  }

  const now = Date.now();
  if (cachedAdmin && cachedSessionExpiry > now + 60_000) {
    return cachedAdmin;
  }

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    throw new Error(`Backend Supabase auth failed: ${error?.message ?? 'no session'}`);
  }

  cachedAdmin = withLiveChangeNotes(
    createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: {
          Authorization: `Bearer ${data.session.access_token}`,
        },
      },
    }),
  );
  cachedSessionExpiry = (data.session.expires_at ?? Math.floor(now / 1000) + 3000) * 1000;
  return cachedAdmin;
}

export function resetSupabaseAdminCache() {
  cachedAdmin = null;
  cachedSessionExpiry = 0;
}
