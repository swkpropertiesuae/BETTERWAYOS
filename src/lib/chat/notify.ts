import { resolveAuthorizedChannelRecipients } from '@/lib/chat/access-server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { broadcastLive } from '@/lib/live/broadcast';
import { dispatchExpoPushToUsers } from '@/lib/notifications/push-dispatch';
import {
  normalizeChannel,
  pushTitleAndBody,
  totalUnread,
  unreadByChannel,
} from './access';
import { listCustomGroups } from './groups';
import { getChatState } from './state';
import { findCustomGroup } from './groups';

interface NewChatMessage {
  id: string;
  channel: string;
  sender_id: string;
  sender_name: string;
  message_kind: string;
  body: string;
  metadata?: { attachments?: unknown[] } | null;
}

function insideWebHref(channel: string, senderId: string): string {
  if (normalizeChannel(channel).startsWith('dm:')) {
    return `/os/inside?dm=${encodeURIComponent(senderId)}`;
  }
  return channel === 'attendance-checkin' ? '/os/inside' : `/os/inside?tab=${encodeURIComponent(channel)}`;
}

async function withSoftTimeout<T>(task: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      task,
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Pushes a new Inside message to every other member who can read the channel:
 * 1) Instant Realtime live ping (muted or not, including sender's other devices)
 * 2) Persistent `public.notifications` rows so Web NotificationBell & Mobile Alerts update immediately
 * 3) Native Expo Push notification with per-user unread badge count
 * Bounded with a soft timeout so awaiting synchronously in POST /api/v1/chat works on AWS Amplify Lambda
 * without ever stalling message send. Best effort: never throws.
 */
export async function notifyNewChatMessage(msg: NewChatMessage): Promise<void> {
  await withSoftTimeout(
    (async () => {
      try {
        const db = await getSupabaseAdmin();
        const { data: users } = await db.from('users').select('id,role').eq('active', true);
        const activeUsers = (users ?? []) as Array<{ id: string; role: string }>;
        const recipients = await resolveAuthorizedChannelRecipients(msg.channel, msg.sender_id, activeUsers);
        // Instant refresh for everyone with the app open (muted or not), including the sender's other devices.
        const livePingPromise = broadcastLive([...recipients, msg.sender_id], 'chat', {
          channel: msg.channel,
          messageId: msg.id,
          senderId: msg.sender_id,
        });
        if (!recipients.length) {
          await livePingPromise;
          return;
        }

        const [{ data: recent }, allGroups] = await Promise.all([
          db
            .from('chat_messages')
            .select('channel,sender_id,created_at')
            .order('created_at', { ascending: false })
            .limit(500),
          listCustomGroups().catch(() => []),
          livePingPromise,
        ]);
        const rows = (recent ?? []) as Array<{ channel: string; sender_id: string; created_at: string }>;
        const roleOf = new Map(activeUsers.map((u) => [u.id, u.role]));
        const groupMap = new Map(allGroups.map((g) => [g.id.toLowerCase(), g]));

        const targets: string[] = [];
        const badgeByUser: Record<string, number> = {};
        await Promise.all(
          recipients.map(async (uid) => {
            const state = await getChatState(uid);
            if (state.muted.includes(msg.channel)) return;
            targets.push(uid);
            const isOwner = roleOf.get(uid) === 'OWNER';
            const visibleForUid = rows.filter((row) => {
              const ch = normalizeChannel(row.channel || 'general');
              if (!ch.startsWith('grp:')) return true;
              const grp = groupMap.get(ch);
              return Boolean(grp && (isOwner || grp.createdBy === uid || grp.memberIds.includes(uid)));
            });
            badgeByUser[uid] = totalUnread(
              unreadByChannel(visibleForUid, { id: uid, isOwner }, state),
              state.muted,
            );
          }),
        );
        if (!targets.length) return;

        const hasFiles = Array.isArray(msg.metadata?.attachments) && msg.metadata!.attachments!.length > 0;
        const text = msg.body === 'Shared attachment(s)' && hasFiles ? '📎 Attachment' : msg.body;
        const grpInfo = groupMap.get(normalizeChannel(msg.channel));
        const { title: baseTitle, body } = pushTitleAndBody(msg.channel, msg.sender_name, text);
        const title = grpInfo?.name || baseTitle;
        const urgent = msg.message_kind === 'ALERT' || msg.message_kind === 'SOS';
        const webHref = insideWebHref(msg.channel, msg.sender_id);
        const trimmedBody = body.length > 220 ? `${body.slice(0, 217)}…` : body;

        // Persist in public.notifications AND send Expo Push in parallel so Web Bell, Mobile Alerts & OS Push all fire.
        const notifRows = targets.map((uid) => ({
          recipient_user_id: uid,
          severity: urgent ? 'critical' : 'info',
          title: `Inside · ${title}`,
          body: trimmedBody,
          href: webHref,
          is_read: false,
        }));

        await Promise.allSettled([
          db.from('notifications').insert(notifRows),
          dispatchExpoPushToUsers(targets, {
            title,
            body: trimmedBody,
            channelId: urgent ? 'urgent-alerts' : 'messages',
            androidChannelId: urgent ? 'urgent-alerts' : 'chat',
            categoryId: 'bw_chat_message',
            priority: 'high',
            severity: urgent ? 'critical' : 'info',
            url: `/thread/${encodeURIComponent(msg.channel)}`,
            badgeByUser,
            data: { channel: msg.channel, messageId: msg.id, senderName: msg.sender_name },
          }),
        ]);
      } catch {
        /* push & notification persistence are best effort; the message itself is already stored */
      }
    })(),
    3_200,
  );
}
