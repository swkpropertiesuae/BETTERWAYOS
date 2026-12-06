import crypto from 'node:crypto';

/**
 * Live "something changed" pings over Supabase Realtime broadcast.
 *
 * Each user listens on a topic derived from their id with a server secret, so topics cannot be
 * guessed. Pings carry only ids (channel, call id), never message text: clients refetch through
 * the authenticated API. If Realtime is not configured, everything falls back to polling.
 */
const SECRET = () => process.env.BW_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export function liveTopic(userId: string): string | null {
  const secret = SECRET();
  if (!secret) return null;
  return `bw-live-${crypto.createHmac('sha256', secret).update(`live:${userId}`).digest('hex').slice(0, 40)}`;
}

export function liveClientConfig(userId: string): { enabled: false } | { enabled: true; url: string; anonKey: string; topic: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const topic = liveTopic(userId);
  if (!url || !anonKey || !topic) return { enabled: false };
  return { enabled: true, url, anonKey, topic };
}

export type LiveEvent = 'chat' | 'typing' | 'receipt' | 'call';

/** Best effort: never throws, never blocks longer than a few seconds. */
export async function broadcastLive(userIds: string[], event: LiveEvent, payload: Record<string, string>): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  await Promise.all(
    [...new Set(userIds.filter(Boolean))].map(async (uid) => {
      const topic = liveTopic(uid);
      if (!topic) return;
      try {
        await fetch(`${url}/realtime/v1/api/broadcast/${topic}/events/${event}`, {
          method: 'POST',
          headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(4_000),
        });
      } catch {
        /* polling still picks the change up */
      }
    }),
  );
}
