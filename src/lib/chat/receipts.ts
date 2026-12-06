import { broadcastLive } from '@/lib/live/broadcast';
import { dmPeer } from './access';
import { markChannelsDelivered } from './state';

/**
 * Records that a user's device received the newest messages in these direct-message chats and
 * pings each sender so their single tick turns into a double tick. Best effort.
 */
export async function ackDelivered(userId: string, latestIncoming: Record<string, string>): Promise<void> {
  const dms = Object.fromEntries(Object.entries(latestIncoming).filter(([ch]) => dmPeer(ch, userId)));
  if (!Object.keys(dms).length) return;
  const changed = await markChannelsDelivered(userId, dms).catch(() => [] as string[]);
  await Promise.all(
    changed.map((ch) => broadcastLive([dmPeer(ch, userId)!], 'receipt', { channel: ch })),
  );
}
