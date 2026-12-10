import { resolveAuthorizedChannelRecipients } from '@/lib/chat/access-server';
import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import {
  canAccessChannel,
  canonicalizeChannel,
  dmPeer,
} from '@/lib/chat/access';
import { canUserAccessCustomGroup } from '@/lib/chat/groups';
import { ackDelivered } from '@/lib/chat/receipts';
import { markChannelRead, setChannelMuted, setTyping } from '@/lib/chat/state';
import { broadcastLive } from '@/lib/live/broadcast';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

/** Marks a chat read or delivered, mutes it, or reports that the signed-in user is typing in it. */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as { channel?: string; read?: boolean; delivered?: boolean; muted?: boolean; typing?: boolean };
    const rawChannel = String(body.channel || '').trim();
    const channel = canonicalizeChannel(rawChannel, '');
    const access = canAccessChannel(channel, auth.user);
    if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });
    if (channel.toLowerCase().startsWith('grp:')) {
      const grpAccess = await canUserAccessCustomGroup(channel, auth.user);
      if (!grpAccess.ok) return NextResponse.json({ error: grpAccess.reason }, { status: 403 });
    }
    const db = await getSupabaseAdmin();

    if (typeof body.typing === 'boolean') {
      await setTyping(channel, auth.user.id, auth.user.name, body.typing);
      try {
        const peer = dmPeer(channel, auth.user.id);
        const targets = peer
          ? [peer]
          : await resolveAuthorizedChannelRecipients(
              channel,
              auth.user.id,
              ((await db.from('users').select('id,role').eq('active', true)).data ?? []) as Array<{ id: string; role: string }>,
            );
        if (targets.length > 0) {
          await broadcastLive(targets, 'typing', { channel });
        }
      } catch {
        /* best-effort typing broadcast */
      }
    }

    let state = null;
    if (body.read || body.delivered) {
      // Mark up to the newest stored message from someone else, never to a client-supplied time.
      const { data } = await db
        .from('chat_messages')
        .select('created_at')
        .eq('channel', channel)
        .neq('sender_id', auth.user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (data?.created_at) {
        if (body.read) {
          const readRes = await markChannelRead(auth.user.id, channel, data.created_at);
          state = readRes.state;
          if (readRes.changed) {
            const peer = dmPeer(channel, auth.user.id);
            await broadcastLive(peer ? [peer, auth.user.id] : [auth.user.id], 'receipt', { channel }).catch(() => undefined);
          }
        } else {
          await ackDelivered(auth.user.id, { [channel]: data.created_at }).catch(() => undefined);
        }
      }
    }
    if (typeof body.muted === 'boolean') state = await setChannelMuted(auth.user.id, channel, body.muted);
    return NextResponse.json(
      { ok: true, muted: state?.muted.includes(channel) ?? undefined },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Update failed' }, { status: 400 });
  }
}
