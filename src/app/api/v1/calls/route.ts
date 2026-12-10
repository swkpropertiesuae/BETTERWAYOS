import { resolveAuthorizedChannelRecipients } from '@/lib/chat/access-server';
import { after, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import {
  CHAT_CHANNEL_LABELS,
  canAccessChannel,
  normalizeChannel,
} from '@/lib/chat/access';
import { canUserAccessCustomGroup, findCustomGroup } from '@/lib/chat/groups';
import {
  effectiveStatus,
  adhocTitle,
  GROUP_CALL_MAX,
  inviteToCall,
  isBusyFor,
  isCallMember,
  isPendingFor,
  isTerminal,
  nextGroupCall,
  nextStatus,
  type CallAction,
  type CallRecord,
} from '@/lib/calls/logic';
import { isLiveKitConfigured, livekitJoin, livekitParticipantCount } from '@/lib/calls/livekit';
import {
  claimMember,
  createCall,
  createGroupCall,
  finishCall,
  finishCallUnlocked,
  freeUsers,
  getActiveCall,
  getCall,
  getChannelCall,
  iceServers,
  releaseMember,
  saveCall,
  withCallLock,
} from '@/lib/calls/store';
import { broadcastLive } from '@/lib/live/broadcast';
import { readSetting } from '@/lib/office/store';
import { dispatchExpoPushToUsers } from '@/lib/notifications/push-dispatch';
import { sendIncomingCallPush } from '@/lib/notifications/voip-push';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

/** How long a live call can sit with nobody connected before it is closed. */
const GROUP_IDLE_MS = 30_000;

async function ring(call: CallRecord, to: string[], title: string, body: string) {
  if (!to.length) return;
  await broadcastLive(to, 'call', { callId: call.id, status: 'ringing' });
  // Native ring first (CallKit / Android call screen, works with the app killed); a phone without a
  // VoIP token (older app, simulator, Firebase not set up) gets the high-priority notification instead.
  const fallback = await sendIncomingCallPush(to, {
    serverCallId: call.id,
    hasVideo: call.video,
    startedAt: call.createdAt,
    caller: { id: call.callerId, displayName: call.group ? `${call.callerName} · ${call.group.title}` : call.callerName },
    metadata: { group: call.group ? '1' : '0' },
  }).catch(() => to);
  if (!fallback.length) return;
  await dispatchExpoPushToUsers(fallback, {
    title,
    body,
    channelId: 'messages',
    androidChannelId: 'calls',
    categoryId: 'bw_incoming_call',
    priority: 'high',
    ttl: 45,
    severity: 'critical',
    url: `/call/${call.id}`,
    data: { type: 'call', callId: call.id, video: call.video ? '1' : '0', callerName: call.callerName },
  });
}

/** A live call whose members all vanished (apps killed, phones off): nobody is connected to its room. */
async function isAbandoned(call: CallRecord): Promise<boolean> {
  if (effectiveStatus(call) !== 'accepted' || Date.now() - Date.parse(call.answeredAt ?? call.createdAt) < GROUP_IDLE_MS) return false;
  if (await isLiveKitConfigured()) return (await livekitParticipantCount(call.roomId)) === 0;
  if (!call.group) return false;
  const room = await readSetting<{ activeParticipants?: Array<{ lastSeenAt: string }> } | null>(`office:meetings:${call.roomId}`, null).catch(() => null);
  const now = Date.now();
  const alive = (room?.activeParticipants ?? []).some((p) => now - Date.parse(p.lastSeenAt) < GROUP_IDLE_MS);
  return !alive && now - Date.parse(call.answeredAt ?? call.createdAt) > GROUP_IDLE_MS;
}

/**
 * GET ?id=<callId>  → that call (members only) with ICE servers & LiveKit join token.
 * GET               → the call currently ringing for me, if any (foreground fallback to push).
 */
export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const id = new URL(req.url).searchParams.get('id');
  const me = auth.user.id;

  const call = id ? await getCall(id) : await getActiveCall(me);
  if (!call) return id ? NextResponse.json({ error: 'Call not found' }, { status: 404 }) : NextResponse.json({ call: null });
  if (!isCallMember(call, me)) {
    return id ? NextResponse.json({ error: 'Not a participant in this call.' }, { status: 403 }) : NextResponse.json({ call: null });
  }
  let status = effectiveStatus(call);
  if (await isAbandoned(call)) status = 'ended';
  if (status !== call.status) after(() => finishCall({ ...call, status }, me)); // rang out or emptied with nobody left to say so
  const ringingForMe = call.group ? isPendingFor(call, me) : status === 'ringing' && call.calleeId === me;
  if (!id && !ringingForMe) return NextResponse.json({ call: null });
  const livekit = isTerminal(status) ? null : await livekitJoin(call.roomId, auth.user);
  return NextResponse.json(
    { call: { ...call, status }, iceServers: await iceServers(), livekit, livekitConfigured: Boolean(livekit) || (await isLiveKitConfigured()) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const me = { id: auth.user.id, name: auth.user.name };
  try {
    const body = (await req.json()) as { action?: string; calleeId?: string; channel?: string; video?: boolean; callId?: string; userIds?: string[] };
    const db = await getSupabaseAdmin();
    const pickUsers = async (ids: unknown) => {
      const want = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter((x) => x && x !== me.id))].slice(0, GROUP_CALL_MAX);
      if (!want.length) return [];
      const { data } = await db.from('users').select('id,name,role,active').in('id', want);
      return ((data ?? []) as Array<{ id: string; name: string; role: string; active?: boolean }>)
        .filter((u) => u.active !== false)
        .map((u) => ({ id: u.id, name: u.name, role: u.role }));
    };

    if (body.action === 'start' && Array.isArray(body.userIds) && body.userIds.length > 1) {
      // Ad-hoc group call with people picked by hand.
      if (isBusyFor(await getActiveCall(me.id), me.id)) return NextResponse.json({ error: 'You are already in a call.' }, { status: 409 });
      const invitees = (await pickUsers(body.userIds)).map((u) => ({ id: u.id, name: u.name }));
      if (invitees.length < 2) return NextResponse.json({ error: 'Pick at least two people for a group call.' }, { status: 400 });
      if (invitees.length + 1 > GROUP_CALL_MAX) return NextResponse.json({ error: `A call can have up to ${GROUP_CALL_MAX} people.` }, { status: 400 });
      const video = body.video === true;
      const title = adhocTitle([me.name, ...invitees.map((i) => i.name)]);
      const { call, rung } = await createGroupCall(me, '', title, invitees, video);
      after(() => ring(call, rung, me.name, video ? 'Incoming group video call' : 'Incoming group voice call'));
      const livekit = await livekitJoin(call.roomId, auth.user);
      return NextResponse.json({ call, livekit }, { status: 201 });
    }

    if (body.action === 'invite') {
      // Add people to a call in progress (turns a 1:1 call into a group call).
      const callId = String(body.callId || '').trim();
      if (!callId) return NextResponse.json({ error: 'Call not found' }, { status: 404 });
      const picked = await pickUsers(body.userIds);
      if (!picked.length) return NextResponse.json({ error: 'Choose someone to add.' }, { status: 400 });

      const inviteRes = await withCallLock(callId, async () => {
        const call = await getCall(callId);
        if (!call || !isCallMember(call, me.id)) {
          return { error: NextResponse.json({ error: 'Call not found' }, { status: 404 }) } as const;
        }
        let allowedPeople = picked;
        if (call.group?.channel && normalizeChannel(call.group.channel).startsWith('grp:')) {
          const grp = await findCustomGroup(call.group.channel);
          if (!grp) {
            return { error: NextResponse.json({ error: 'Group not found.' }, { status: 403 }) } as const;
          }
          const allowedSet = new Set([grp.createdBy, ...grp.memberIds]);
          allowedPeople = picked.filter((u) => u.role === 'OWNER' || allowedSet.has(u.id));
          if (!allowedPeople.length) {
            return { error: NextResponse.json({ error: 'Only members of this private group or Owners can be invited.' }, { status: 403 }) } as const;
          }
        }
        const res = inviteToCall(
          call,
          me.id,
          allowedPeople.map((u) => ({ id: u.id, name: u.name })),
        );
        if ('error' in res) {
          return { error: NextResponse.json({ error: res.error }, { status: 409 }) } as const;
        }
        await saveCall(res.call, me.id);
        const free = await freeUsers(res.added, call.id);
        await Promise.all(free.map((uid) => claimMember(res.call, uid)));
        return { call: res.call, free } as const;
      });
      if ('error' in inviteRes) return inviteRes.error;
      after(() =>
        ring(
          inviteRes.call,
          inviteRes.free,
          `${me.name} · ${inviteRes.call.group!.title}`,
          inviteRes.call.video ? 'Incoming group video call' : 'Incoming group voice call',
        ),
      );
      return NextResponse.json({ call: inviteRes.call, rung: inviteRes.free });
    }

    if (body.action === 'start' && body.channel) {
      // Desk or private custom group call: strictly limited to authorized members of the channel.
      const channel = normalizeChannel(body.channel);
      const access = canAccessChannel(channel, auth.user);
      if (!access.ok || channel.startsWith('dm:')) {
        return NextResponse.json({ error: access.ok ? 'Use a voice or video call in a direct chat.' : access.reason }, { status: 403 });
      }
      let customGroupTitle: string | undefined;
      if (channel.startsWith('grp:')) {
        const grpAccess = await canUserAccessCustomGroup(channel, auth.user);
        if (!grpAccess.ok) {
          return NextResponse.json({ error: grpAccess.reason }, { status: 403 });
        }
        customGroupTitle = grpAccess.group.name;
      }

      const running = await getChannelCall(channel);
      if (running) {
        // Joining a call already going on this desk/group (serialized under call lock).
        const joinRes = await withCallLock(running.id, async () => {
          const latest = await getCall(running.id);
          if (!latest || isTerminal(effectiveStatus(latest))) return null;
          const res = nextGroupCall(latest, 'accept', me.id);
          if ('error' in res) return { error: NextResponse.json({ error: res.error }, { status: 409 }) } as const;
          if (res.call !== latest) {
            await saveCall(res.call, me.id);
            await claimMember(res.call, me.id);
          }
          return { call: res.call } as const;
        });
        if (joinRes && 'error' in joinRes) return joinRes.error;
        if (joinRes) {
          const livekit = await livekitJoin(joinRes.call.roomId, auth.user);
          return NextResponse.json({ call: joinRes.call, iceServers: await iceServers(), livekit, joined: true });
        }
      }
      if (isBusyFor(await getActiveCall(me.id), me.id)) return NextResponse.json({ error: 'You are already in a call.' }, { status: 409 });

      const { data: users } = await db.from('users').select('id,name,role').eq('active', true);
      const list = (users ?? []) as Array<{ id: string; name: string; role: string }>;
      const ids = new Set(await resolveAuthorizedChannelRecipients(channel, me.id, list));
      const invitees = list.filter((u) => ids.has(u.id)).map((u) => ({ id: u.id, name: u.name }));
      if (!invitees.length) return NextResponse.json({ error: 'Nobody else is on this desk yet.' }, { status: 400 });

      const title = customGroupTitle ?? CHAT_CHANNEL_LABELS[channel] ?? channel;
      const video = body.video === true;
      const { call, rung } = await createGroupCall(me, channel, title, invitees, video);
      after(() => ring(call, rung, `${me.name} · ${title}`, video ? 'Incoming group video call' : 'Incoming group voice call'));
      const livekit = await livekitJoin(call.roomId, auth.user);
      return NextResponse.json({ call, iceServers: await iceServers(), livekit, maxParticipants: GROUP_CALL_MAX }, { status: 201 });
    }

    if (body.action === 'start') {
      const calleeId = String(body.calleeId || '').trim();
      if (!calleeId || calleeId === me.id) return NextResponse.json({ error: 'Choose someone to call.' }, { status: 400 });
      const { data: callee } = await db.from('users').select('id,name,active').eq('id', calleeId).maybeSingle();
      if (!callee || callee.active === false) return NextResponse.json({ error: 'That person is not available.' }, { status: 404 });

      const [mine, theirs] = await Promise.all([getActiveCall(me.id), getActiveCall(calleeId)]);
      if (isBusyFor(mine, me.id)) return NextResponse.json({ error: 'You are already in a call.' }, { status: 409 });
      if (isBusyFor(theirs, calleeId)) return NextResponse.json({ error: `${callee.name} is on another call.`, busy: true }, { status: 409 });

      const video = body.video === true;
      const call = await createCall(me, { id: callee.id, name: callee.name }, video);
      after(() => ring(call, [callee.id], me.name, video ? 'Incoming video call' : 'Incoming voice call'));
      const livekit = await livekitJoin(call.roomId, auth.user);
      return NextResponse.json({ call, iceServers: await iceServers(), livekit }, { status: 201 });
    }

    const action = body.action as CallAction;
    if (!['accept', 'decline', 'cancel', 'end', 'timeout'].includes(action)) {
      return NextResponse.json({ error: 'Unknown call action.' }, { status: 400 });
    }
    const callId = String(body.callId || '').trim();
    if (!callId) return NextResponse.json({ error: 'Call not found' }, { status: 404 });

    const transition = await withCallLock(callId, async () => {
      const call = await getCall(callId);
      if (!call) return { error: NextResponse.json({ error: 'Call not found' }, { status: 404 }) } as const;

      if (call.group) {
        const res = nextGroupCall(call, action, me.id);
        if ('error' in res) {
          return { error: NextResponse.json({ error: res.error }, { status: action === 'accept' ? 409 : 403 }) } as const;
        }
        const next = res.call;
        if (isTerminal(next.status)) {
          await finishCallUnlocked(next, me.id);
        } else {
          await saveCall(next, me.id);
          if (action === 'accept') await claimMember(next, me.id);
          else if (action !== 'timeout') await releaseMember(next, me.id); // declined or left: free for new calls
        }
        return { call: next } as const;
      }

      const res = nextStatus(call, action, me.id);
      if ('error' in res) return { error: NextResponse.json({ error: res.error }, { status: 403 }) } as const;
      if (res.status === call.status) {
        return { call } as const;
      }
      const next = { ...call, status: res.status, ...(res.status === 'accepted' ? { answeredAt: new Date().toISOString() } : {}) };
      if (isTerminal(res.status)) await finishCallUnlocked(next, me.id);
      else await saveCall(next, me.id);
      return { call: next } as const;
    });

    if ('error' in transition) return transition.error;
    const livekit = isTerminal(transition.call.status) ? null : await livekitJoin(transition.call.roomId, auth.user);
    return NextResponse.json({ call: transition.call, livekit });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Call failed' }, { status: 400 });
  }
}
