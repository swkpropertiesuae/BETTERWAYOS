import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { canAccessChannel } from '@/lib/chat/access';
import { markChannelRead, setChannelMuted, setTyping } from '@/lib/chat/state';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

/** Marks a chat read, mutes it, or reports that the signed-in user is typing in it. */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as { channel?: string; read?: boolean; muted?: boolean; typing?: boolean };
    const channel = String(body.channel || '').trim();
    const access = canAccessChannel(channel, auth.user);
    if (!access.ok) return NextResponse.json({ error: access.reason }, { status: 403 });

    if (typeof body.typing === 'boolean') await setTyping(channel, auth.user.id, auth.user.name, body.typing);

    let state = null;
    if (body.read) {
      const db = await getSupabaseAdmin();
      const { data } = await db
        .from('chat_messages')
        .select('created_at')
        .eq('channel', channel)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      // Mark up to the newest stored message, never to a client-supplied time.
      if (data?.created_at) state = await markChannelRead(auth.user.id, channel, data.created_at);
    }
    if (typeof body.muted === 'boolean') state = await setChannelMuted(auth.user.id, channel, body.muted);
    return NextResponse.json({ ok: true, muted: state?.muted.includes(channel) ?? undefined });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Update failed' }, { status: 400 });
  }
}
