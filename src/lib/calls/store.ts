import crypto from 'node:crypto';
import { dmChannelFor } from '@/lib/chat/access';
import { notifyNewChatMessage } from '@/lib/chat/notify';
import { broadcastLive } from '@/lib/live/broadcast';
import { DEFAULT_MEETING_CONNECTORS, generateRoomCode, type IceServerEntry, type MeetingConnectorConfig, type MeetingRoom } from '@/lib/meetings/types';
import { deleteSetting, readSetting, writeSetting } from '@/lib/office/store';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { callLogText, effectiveStatus, isTerminal, type CallRecord } from './logic';

const callKey = (id: string) => `call:${id.replace(/[^\w-]/g, '').slice(0, 64)}`;
const activeKey = (uid: string) => `call_active:${uid}`;
// Same keys as /api/v1/meetings, so a call is also a joinable in-house meeting room on the web.
const roomKey = (id: string) => `office:meetings:${id}`;
const signalKey = (id: string) => `office:meeting_signals:${id}`;

export async function getCall(id: string): Promise<CallRecord | null> {
  return readSetting<CallRecord | null>(callKey(id), null).catch(() => null);
}

/** The call a user is in or being rung for, if any. */
export async function getActiveCall(userId: string): Promise<CallRecord | null> {
  const id = await readSetting<string | null>(activeKey(userId), null).catch(() => null);
  return id ? getCall(id) : null;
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
  await broadcastLive([call.callerId, call.calleeId], 'call', { callId: call.id, status: call.status });
}

/** Closes a finished call: frees both users, closes the room, and leaves a call line in the DM. */
export async function finishCall(call: CallRecord, actorId: string): Promise<void> {
  if (isTerminal(call.status) && call.endedAt) return; // already closed
  const status = effectiveStatus(call);
  if (!isTerminal(status)) return;
  const done: CallRecord = { ...call, status, endedAt: call.endedAt ?? new Date().toISOString() };
  await saveCall(done, actorId);
  await Promise.all(
    [call.callerId, call.calleeId].map(async (uid) => {
      if ((await readSetting<string | null>(activeKey(uid), null).catch(() => null)) === call.id) await deleteSetting(activeKey(uid)).catch(() => undefined);
    }),
  );
  const room = await readSetting<MeetingRoom | null>(roomKey(call.roomId), null).catch(() => null);
  if (room && room.status !== 'ended') await writeSetting(roomKey(call.roomId), { ...room, status: 'ended', activeParticipants: [], updatedAt: done.endedAt }, actorId);
  await deleteSetting(signalKey(call.roomId)).catch(() => undefined);

  // Leave a call line in the DM, from the caller's side, like a messenger's call bubble.
  const db = await getSupabaseAdmin();
  const { data } = await db
    .from('chat_messages')
    .insert({
      channel: dmChannelFor(call.callerId, call.calleeId),
      sender_id: call.callerId,
      sender_name: call.callerName,
      sender_role: 'CALL',
      sender_avatar: '',
      message_kind: 'TEXT',
      body: callLogText(done),
      metadata: {},
    })
    .select('*')
    .single();
  if (data && done.status !== 'ended') await notifyNewChatMessage(data);
  else await broadcastLive([call.callerId, call.calleeId], 'chat', { channel: dmChannelFor(call.callerId, call.calleeId) });
}
