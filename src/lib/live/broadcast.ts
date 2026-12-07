import crypto from 'node:crypto';

/**
 * Live "something changed" pings over Supabase Realtime broadcast.
 *
 * Each user listens on a topic derived from their id with a server secret, so topics cannot be
 * guessed. Staff also share one staff topic that carries "data changed" pings (cases, leads, tasks…),
 * so every open web tab and phone refreshes within a second of a save anywhere. Pings carry only ids
 * and area names, never record contents: clients refetch through the authenticated API. If Realtime is
 * not configured, everything falls back to polling.
 */
const SECRET = () => process.env.BW_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

function hmacTopic(label: string): string | null {
  const secret = SECRET();
  if (!secret) return null;
  return `bw-live-${crypto.createHmac('sha256', secret).update(label).digest('hex').slice(0, 40)}`;
}

export function liveTopic(userId: string): string | null {
  return hmacTopic(`live:${userId}`);
}

/** One topic every signed-in staff member listens on, for "data changed" pings. */
export function staffDataTopic(): string | null {
  return hmacTopic('live:staff-data');
}

export function liveClientConfig(
  userId: string,
): { enabled: false } | { enabled: true; url: string; anonKey: string; topic: string; dataTopic?: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const topic = liveTopic(userId);
  if (!url || !anonKey || !topic) return { enabled: false };
  return { enabled: true, url, anonKey, topic, dataTopic: staffDataTopic() ?? undefined };
}

export type LiveEvent = 'chat' | 'typing' | 'receipt' | 'call' | 'data';

type BroadcastMessage = { topic: string; event: LiveEvent; payload: Record<string, string> };

/**
 * Sends messages with Supabase's server broadcast endpoint (POST /realtime/v1/api/broadcast, a batch of
 * { topic, event, payload }). Best effort: never throws, never blocks longer than a few seconds.
 */
async function sendBroadcast(messages: BroadcastMessage[]): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || messages.length === 0) return false;
  try {
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages }),
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok && process.env.NODE_ENV === 'production') {
      console.warn(`[live] broadcast refused: HTTP ${res.status}`);
    }
    return res.ok;
  } catch {
    return false; /* polling still picks the change up */
  }
}

/** Pings each user's private topic. */
export async function broadcastLive(userIds: string[], event: LiveEvent, payload: Record<string, string>): Promise<void> {
  const messages = [...new Set(userIds.filter(Boolean))]
    .map((uid) => liveTopic(uid))
    .filter((t): t is string => Boolean(t))
    .map((topic) => ({ topic, event, payload }));
  await sendBroadcast(messages);
}

/** Tells every open OS tab and phone that these areas changed, so they refetch now. */
export async function broadcastDataChanged(areas: string[]): Promise<void> {
  const topic = staffDataTopic();
  const unique = [...new Set(areas.filter(Boolean))];
  if (!topic || unique.length === 0) return;
  await sendBroadcast([{ topic, event: 'data', payload: { areas: unique.join(',') } }]);
}
