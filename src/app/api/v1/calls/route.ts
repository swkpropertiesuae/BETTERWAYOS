import { after, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { effectiveStatus, isBusy, isTerminal, nextStatus, type CallAction } from '@/lib/calls/logic';
import { createCall, finishCall, getActiveCall, getCall, iceServers, saveCall } from '@/lib/calls/store';
import { broadcastLive } from '@/lib/live/broadcast';
import { dispatchExpoPushToUsers } from '@/lib/notifications/push-dispatch';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

/**
 * GET ?id=<callId>  → that call (participants only) with ICE servers.
 * GET               → the call currently ringing for me, if any (foreground fallback to push).
 */
export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const id = new URL(req.url).searchParams.get('id');

  const call = id ? await getCall(id) : await getActiveCall(auth.user.id);
  if (!call) return id ? NextResponse.json({ error: 'Call not found' }, { status: 404 }) : NextResponse.json({ call: null });
  if (call.callerId !== auth.user.id && call.calleeId !== auth.user.id) {
    return id ? NextResponse.json({ error: 'Not a participant in this call.' }, { status: 403 }) : NextResponse.json({ call: null });
  }
  const status = effectiveStatus(call);
  if (status !== call.status) after(() => finishCall(call, auth.user.id)); // rang out with nobody left to say so
  if (!id && status !== 'ringing') return NextResponse.json({ call: null });
  return NextResponse.json({ call: { ...call, status }, iceServers: await iceServers() }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as { action?: string; calleeId?: string; video?: boolean; callId?: string };

    if (body.action === 'start') {
      const calleeId = String(body.calleeId || '').trim();
      if (!calleeId || calleeId === auth.user.id) return NextResponse.json({ error: 'Choose someone to call.' }, { status: 400 });
      const db = await getSupabaseAdmin();
      const { data: callee } = await db.from('users').select('id,name,active').eq('id', calleeId).maybeSingle();
      if (!callee || callee.active === false) return NextResponse.json({ error: 'That person is not available.' }, { status: 404 });

      const [mine, theirs] = await Promise.all([getActiveCall(auth.user.id), getActiveCall(calleeId)]);
      if (isBusy(mine)) return NextResponse.json({ error: 'You are already in a call.' }, { status: 409 });
      if (isBusy(theirs)) return NextResponse.json({ error: `${callee.name} is on another call.`, busy: true }, { status: 409 });

      const video = body.video === true;
      const call = await createCall({ id: auth.user.id, name: auth.user.name }, { id: callee.id, name: callee.name }, video);
      after(async () => {
        await broadcastLive([callee.id], 'call', { callId: call.id, status: 'ringing' });
        await dispatchExpoPushToUsers([callee.id], {
          title: auth.user.name,
          body: video ? 'Incoming video call' : 'Incoming voice call',
          channelId: 'messages',
          androidChannelId: 'calls',
          categoryId: 'bw_incoming_call',
          priority: 'high',
          ttl: 45,
          severity: 'critical',
          url: `/call/${call.id}`,
          data: { type: 'call', callId: call.id, video: video ? '1' : '0', callerName: auth.user.name },
        });
      });
      return NextResponse.json({ call, iceServers: await iceServers() }, { status: 201 });
    }

    const action = body.action as CallAction;
    if (!['accept', 'decline', 'cancel', 'end', 'timeout'].includes(action)) return NextResponse.json({ error: 'Unknown call action.' }, { status: 400 });
    const call = await getCall(String(body.callId || ''));
    if (!call) return NextResponse.json({ error: 'Call not found' }, { status: 404 });
    const res = nextStatus(call, action, auth.user.id);
    if ('error' in res) return NextResponse.json({ error: res.error }, { status: 403 });
    if (res.status === call.status) return NextResponse.json({ call });

    const next = { ...call, status: res.status, ...(res.status === 'accepted' ? { answeredAt: new Date().toISOString() } : {}) };
    if (isTerminal(res.status)) await finishCall(next, auth.user.id);
    else await saveCall(next, auth.user.id);
    return NextResponse.json({ call: next });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Call failed' }, { status: 400 });
  }
}
