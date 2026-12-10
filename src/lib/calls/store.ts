import crypto from 'node:crypto';
import { dmChannelFor } from '@/lib/chat/access';
import { notifyNewChatMessage } from '@/lib/chat/notify';
import { broadcastLive } from '@/lib/live/broadcast';
import { DEFAULT_MEETING_CONNECTORS, generateRoomCode, type IceServerEntry, type MeetingConnectorConfig, type MeetingRoom } from '@/lib/meetings/types';
import { deleteSetting, readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { sendCallEndedPush } from '@/lib/notifications/voip-push';
import { livekitCloseRoom } from './livekit';
import { callLogText, effectiveStatus, isBusyFor, isTerminal, type CallRecord } from './logic';

const cleanCallId = (id: string) => id.replace(/[^\w-]/g, '').slice(0, 64);
const callKey = (id: string) => `call:${cleanCallId(id)}`;
const activeKey = (uid: string) => `call_active:${uid}`;
const channelKey = (channel: string) => `call_channel:${channel}`;
// Same keys as /api/v1/meetings, so a call is also a joinable in-house meeting room on the web.
const roomKey = (id: string) => `office:meetings:${id}`;
const signalKey = (id: string) => `office:meeting_signals:${id}`;

/** Serializes state transitions for a single `call:<id>` across server instances. */
export function withCallLock<T>(callId: string, fn: () => Promise<T>): Promise<T> {
  return withSharedLock(`call_${cleanCallId(callId)}`, fn);
}

export async function getCall(id: string): Promise<CallRecord | null> {
  return readSetting<CallRecord | null>(callKey(id), null).catch(() => null);
}

/** The call a user is in or being rung for, if any. */
export async function getActiveCall(userId: string): Promise<CallRecord | null> {
  const id = await readSetting<string | null>(activeKey(userId), null).catch(() => null);
  return id ? getCall(id) : null;
}

/** The group call running on a desk channel, if any (so the call button joins instead of starting another). */
export async function getChannelCall(channel: string): Promise<CallRecord | null> {
  const id = await readSetting<string | null>(channelKey(channel), null).catch(() => null);
  const call = id ? await getCall(id) : null;
  return call && !isTerminal(effectiveStatus(call)) ? call : null;
}

/** Starts a group call (desk, or ad-hoc when `channel` is ''): the starter is in straight away, every free invitee gets rung. */
export async function createGroupCall(
  starter: { id: string; name: string },
  channel: string,
  title: string,
  invitees: Array<{ id: string; name: string }>,
  video: boolean,
): Promise<{ call: CallRecord; rung: string[] }> {
  const now = new Date().toISOString();
  const id = `call_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const roomId = `meet_${id}`;
  const members = [starter.id, ...invitees.map((i) => i.id)];
  const room: MeetingRoom = {
    id: roomId,
    code: generateRoomCode(),
    title: `${video ? 'Video' : 'Voice'} group call: ${title}`,
    kind: 'direct', // invited members only, so owners-private calls stay private
    provider: 'inhouse',
    hostId: starter.id,
    hostName: starter.name,
    status: 'live',
    invitedUserIds: members,
    activeParticipants: [],
    chat: [],
    createdAt: now,
    updatedAt: now,
  };
  const call: CallRecord = {
    id,
    roomId,
    video,
    callerId: starter.id,
    callerName: starter.name,
    calleeId: '',
    calleeName: title,
    status: 'ringing',
    createdAt: now,
    group: { channel, title, invitees, joined: [starter.id], declined: [] },
  };
  await writeSetting(roomKey(roomId), room, starter.id);
  await writeSetting(callKey(id), call, starter.id);
  // Only ring people who are free; someone on another call just sees the call line afterwards.
  const free = (
    await Promise.all(invitees.map(async (i) => ((isBusyFor(await getActiveCall(i.id), i.id)) ? null : i.id)))
  ).filter((x): x is string => !!x);
  await Promise.all([
    ...(channel ? [writeSetting(channelKey(channel), id, starter.id)] : []),
    ...[starter.id, ...free].map((uid) => writeSetting(activeKey(uid), id, starter.id)),
  ]);
  return { call, rung: free };
}

/** The people in `ids` not tied up by another call, so only they get rung. */
export async function freeUsers(ids: string[], callId: string): Promise<string[]> {
  const res = await Promise.all(ids.map(async (uid) => {
    const active = await getActiveCall(uid);
    return active && active.id !== callId && isBusyFor(active, uid) ? null : uid;
  }));
  return res.filter((x): x is string => !!x);
}

/** Marks a member as in this call, so 1:1 calls to them get "busy". */
export async function claimMember(call: CallRecord, userId: string): Promise<void> {
  await writeSetting(activeKey(userId), call.id, userId);
}

/** Frees one member of a group call (they declined or left) so new calls reach them. */
export async function releaseMember(call: CallRecord, userId: string): Promise<void> {
  if ((await readSetting<string | null>(activeKey(userId), null).catch(() => null)) === call.id) await deleteSetting(activeKey(userId)).catch(() => undefined);
}

export async function iceServers(): Promise<IceServerEntry[]> {
  const cfg = { ...DEFAULT_MEETING_CONNECTORS, ...((await readSetting<Partial<MeetingConnectorConfig> | null>('office:meeting_connectors', null)) ?? {}) };
  if (cfg.inhouseLanOnly) return [];
  return cfg.inhouseIceServers?.length ? cfg.inhouseIceServers : DEFAULT_MEETING_CONNECTORS.inhouseIceServers;
}

export async function createCall(caller: { id: string; name: string }, callee: { id: string; name: string }, video: boolean): Promise<CallRecord> {
  const now = new Date().toISOString();
  const id = `call_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const roomId = `meet_${id}`;
  const room: MeetingRoom = {
    id: roomId,
    code: generateRoomCode(),
    title: `${video ? 'Video' : 'Voice'} call: ${caller.name} & ${callee.name}`,
    kind: 'direct',
    provider: 'inhouse',
    hostId: caller.id,
    hostName: caller.name,
    status: 'live',
    invitedUserIds: [caller.id, callee.id],
    activeParticipants: [],
    chat: [],
    createdAt: now,
    updatedAt: now,
  };
  const call: CallRecord = { id, roomId, video, callerId: caller.id, callerName: caller.name, calleeId: callee.id, calleeName: callee.name, status: 'ringing', createdAt: now };
  await writeSetting(roomKey(roomId), room, caller.id);
  await writeSetting(callKey(id), call, caller.id);
  await Promise.all([writeSetting(activeKey(caller.id), id, caller.id), writeSetting(activeKey(callee.id), id, caller.id)]);
  return call;
}

export async function saveCall(call: CallRecord, actorId: string): Promise<void> {
  await writeSetting(callKey(call.id), call, actorId);
  const members = call.group ? [call.callerId, ...call.group.invitees.map((i) => i.id)] : [call.callerId, call.calleeId];
  await broadcastLive(members, 'call', { callId: call.id, status: call.status });
}

/** Internal unlocked close routine (caller MUST already hold `withCallLock(call.id)`). */
export async function finishCallUnlocked(call: CallRecord, actorId: string): Promise<void> {
  const latest = await getCall(call.id);
  if (latest && isTerminal(latest.status) && latest.endedAt) return; // already closed by another caller
  if (isTerminal(call.status) && call.endedAt) return;
  const effectiveInput: CallRecord = isTerminal(call.status) ? call : (latest ?? call);
  const status = effectiveStatus(effectiveInput);
  if (!isTerminal(status)) return;
  const done: CallRecord = { ...effectiveInput, status, endedAt: effectiveInput.endedAt ?? new Date().toISOString() };
  await saveCall(done, actorId);
  const members = done.group ? [done.callerId, ...done.group.invitees.map((i) => i.id)] : [done.callerId, done.calleeId];
  await Promise.all(members.map((uid) => releaseMember(done, uid)));
  if (done.group && (await readSetting<string | null>(channelKey(done.group.channel), null).catch(() => null)) === done.id) {
    await deleteSetting(channelKey(done.group.channel)).catch(() => undefined);
  }
  const room = await readSetting<MeetingRoom | null>(roomKey(done.roomId), null).catch(() => null);
  if (room && room.status !== 'ended') await writeSetting(roomKey(done.roomId), { ...room, status: 'ended', activeParticipants: [], updatedAt: done.endedAt }, actorId);
  await deleteSetting(signalKey(done.roomId)).catch(() => undefined);
  await livekitCloseRoom(done.roomId);
  // Phones still ringing with the app killed (Android) stop now instead of at their own timeout.
  const stillRinging = done.group ? done.group.invitees.map((i) => i.id).filter((uid) => !done.group!.joined.includes(uid)) : done.answeredAt ? [] : [done.calleeId];
  await sendCallEndedPush(stillRinging, done.id, done.status === 'missed' ? 'unanswered' : 'remoteEnded').catch(() => undefined);
  if (done.group && !done.group.channel) {
    await broadcastLive(members, 'call', { callId: done.id, status: done.status }); // ad-hoc: no chat to leave a line in
    return;
  }

  // Leave a call line in the chat, from the caller's side, like a messenger's call bubble.
  const chatChannel = done.group ? done.group.channel : dmChannelFor(done.callerId, done.calleeId);
  const db = await getSupabaseAdmin();
  const { data } = await db
    .from('chat_messages')
    .insert({
      channel: chatChannel,
      sender_id: done.callerId,
      sender_name: done.callerName,
      sender_role: 'CALL',
      sender_avatar: '',
      message_kind: 'TEXT',
      body: callLogText(done),
      metadata: {},
    })
    .select('*')
    .single();
  // A missed 1:1 call pushes like WhatsApp; group call lines just appear (members already got the ring).
  if (data && done.status !== 'ended' && !done.group) await notifyNewChatMessage(data);
  else await broadcastLive(members, 'chat', { channel: chatChannel });
}

/** Closes a finished call: frees both users, closes the room, and leaves a call line in the DM. */
export async function finishCall(call: CallRecord, actorId: string): Promise<void> {
  return withCallLock(call.id, () => finishCallUnlocked(call, actorId));
}
