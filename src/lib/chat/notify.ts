import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { broadcastLive } from '@/lib/live/broadcast';
import { dispatchExpoPushToUsers } from '@/lib/notifications/push-dispatch';
import { chatRecipients, pushTitleAndBody, totalUnread, unreadByChannel } from './access';
import { getChatState } from './state';

interface NewChatMessage {
  id: string;
  channel: string;
  sender_id: string;
  sender_name: string;
  message_kind: string;
  body: string;
  metadata?: { attachments?: unknown[] } | null;
}

/**
 * Pushes a new Inside message to every other member who can read the channel, like a
 * messenger: sender as title, text as body, each recipient's own unread count as the badge,
 * muted chats skipped. Best effort: never throws.
 */
export async function notifyNewChatMessage(msg: NewChatMessage): Promise<void> {
  try {
    const db = await getSupabaseAdmin();
    const { data: users } = await db.from('users').select('id,role').eq('active', true);
    const recipients = chatRecipients(msg.channel, msg.sender_id, (users ?? []) as Array<{ id: string; role: string }>);
    // Instant refresh for everyone with the app open (muted or not), including the sender's other devices.
    await broadcastLive([...recipients, msg.sender_id], 'chat', { channel: msg.channel });
    if (!recipients.length) return;

    const { data: recent } = await db
      .from('chat_messages')
      .select('channel,sender_id,created_at')
      .order('created_at', { ascending: false })
      .limit(500);
    const rows = (recent ?? []) as Array<{ channel: string; sender_id: string; created_at: string }>;
    const roleOf = new Map((users ?? []).map((u: { id: string; role: string }) => [u.id, u.role]));

    const targets: string[] = [];
    const badgeByUser: Record<string, number> = {};
    await Promise.all(
      recipients.map(async (uid) => {
        const state = await getChatState(uid);
        if (state.muted.includes(msg.channel)) return;
        targets.push(uid);
        badgeByUser[uid] = totalUnread(unreadByChannel(rows, { id: uid, isOwner: roleOf.get(uid) === 'OWNER' }, state), state.muted);
      }),
    );
    if (!targets.length) return;

    const hasFiles = Array.isArray(msg.metadata?.attachments) && msg.metadata!.attachments!.length > 0;
    const text = msg.body === 'Shared attachment(s)' && hasFiles ? '📎 Attachment' : msg.body;
    const { title, body } = pushTitleAndBody(msg.channel, msg.sender_name, text);
    const urgent = msg.message_kind === 'ALERT' || msg.message_kind === 'SOS';

    await dispatchExpoPushToUsers(targets, {
      title,
      body,
      channelId: urgent ? 'urgent-alerts' : 'messages',
      androidChannelId: urgent ? 'urgent-alerts' : 'chat',
      categoryId: 'bw_chat_message',
      priority: 'high',
      severity: urgent ? 'critical' : 'info',
      url: `/thread/${encodeURIComponent(msg.channel)}`,
      badgeByUser,
      data: { channel: msg.channel, messageId: msg.id, senderName: msg.sender_name },
    });
  } catch {
    /* push is best effort; the message itself is already stored */
  }
}
