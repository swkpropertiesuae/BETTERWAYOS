/** Voice/video calls between staff (1:1, desk and ad-hoc group calls); media runs through self-hosted LiveKit. */
export type CallStatus = 'ringing' | 'accepted' | 'declined' | 'missed' | 'cancelled' | 'ended';
export type CallAction = 'accept' | 'decline' | 'cancel' | 'end' | 'timeout';

export interface CallRecord {
  id: string;
  roomId: string;
  video: boolean;
  callerId: string;
  callerName: string;
  calleeId: string;
  calleeName: string;
  status: CallStatus;
  createdAt: string;
  answeredAt?: string;
  endedAt?: string;
  /** Present for group calls; `callerId` is whoever started it, `calleeId` is empty. */
  group?: GroupCall;
}

export interface GroupCall {
  /** Desk channel the call belongs to; '' for an ad-hoc call (people picked by hand or added mid-call). */
  channel: string;
  title: string;
  /** `invitedAt` is set for people added after the start, so their ring window starts then. */
  invitees: Array<{ id: string; name: string; invitedAt?: string }>;
  /** Who is in the call now (the starter joins straight away). */
  joined: string[];
  declined: string[];
}

/** People in one call, starter included. The SFU forwards streams, so this is a UI/bandwidth cap, not a mesh limit. */
export const GROUP_CALL_MAX = 32;

/** How long a call rings before it counts as missed (WhatsApp rings for about 45 s). */
export const RING_TIMEOUT_MS = 45_000;
/** An accepted call nobody ended (both apps died) stops blocking new calls after this. */
export const STALE_ACCEPTED_MS = 4 * 60 * 60 * 1000;

export const isTerminal = (s: CallStatus) => s !== 'ringing' && s !== 'accepted';

/** Status with the ring timeout applied, so a call whose caller vanished still reads as missed. */
export function effectiveStatus(call: CallRecord, now = Date.now()): CallStatus {
  if (call.status === 'ringing' && now - Date.parse(call.createdAt) > RING_TIMEOUT_MS) return 'missed';
  return call.status;
}

/** A group call is still ringing for this member: invited, not yet in or declined, inside the ring window. */
export function isPendingFor(call: CallRecord, userId: string, now = Date.now()): boolean {
  const g = call.group;
  if (!g || isTerminal(effectiveStatus(call, now))) return false;
  if (!g.invitees.some((i) => i.id === userId) || g.joined.includes(userId) || g.declined.includes(userId)) return false;
  const invitedAt = g.invitees.find((i) => i.id === userId)?.invitedAt ?? call.createdAt;
  return now - Date.parse(invitedAt) <= RING_TIMEOUT_MS;
}

/** "Warda, Shabib & Omar" style title for an ad-hoc call. */
export function adhocTitle(names: string[]): string {
  const first = names.map((n) => n.split(' ')[0]);
  return first.length <= 3 ? first.join(', ').replace(/, ([^,]*)$/, ' & $1') : `${first.slice(0, 2).join(', ')} & ${first.length - 2} others`;
}

/**
 * Adds people to a running call. A 1:1 call becomes an ad-hoc group call (both people stay in);
 * only someone in the call can add, and the total stays within GROUP_CALL_MAX.
 */
export function inviteToCall(call: CallRecord, inviterId: string, people: Array<{ id: string; name: string }>, now = Date.now()): { call: CallRecord; added: string[] } | { error: string } {
  const cur = effectiveStatus(call, now);
  if (isTerminal(cur)) return { error: 'This call has ended.' };
  const stamp = new Date(now).toISOString();
  const g: GroupCall = call.group ?? {
    channel: '',
    title: '',
    invitees: [{ id: call.calleeId, name: call.calleeName }],
    joined: cur === 'accepted' ? [call.callerId, call.calleeId] : [call.callerId],
    declined: [],
  };
  if (!g.joined.includes(inviterId)) return { error: 'Join the call before adding people.' };
  const fresh = people.filter((p) => p.id !== call.callerId && !g.invitees.some((i) => i.id === p.id));
  // Someone who declined or left earlier can be rung again.
  const again = people.filter((p) => g.invitees.some((i) => i.id === p.id) && !g.joined.includes(p.id));
  if (1 + g.invitees.length + fresh.length > GROUP_CALL_MAX) return { error: `A call can have up to ${GROUP_CALL_MAX} people.` };
  const invitees = [
    ...g.invitees.map((i) => (again.some((a) => a.id === i.id) ? { ...i, invitedAt: stamp } : i)),
    ...fresh.map((p) => ({ id: p.id, name: p.name, invitedAt: stamp })),
  ];
  const added = [...fresh, ...again].map((p) => p.id);
  const declined = g.declined.filter((d) => !added.includes(d));
  const title = g.channel ? g.title : adhocTitle([call.callerName, ...invitees.map((i) => i.name)]);
  return { call: { ...call, calleeId: '', calleeName: title, group: { ...g, title, invitees, declined } }, added };
}

export function isCallMember(call: CallRecord, userId: string): boolean {
  return call.callerId === userId || call.calleeId === userId || !!call.group?.invitees.some((i) => i.id === userId);
}

/** Whether `userId` is tied up by this call (in it, or still being rung), so new calls get "busy". */
export function isBusyFor(call: CallRecord | null, userId: string, now = Date.now()): boolean {
  if (!call) return false;
  if (!call.group) return isBusy(call, now);
  if (isTerminal(effectiveStatus(call, now))) return false;
  const fresh = now - Date.parse(call.answeredAt ?? call.createdAt) < STALE_ACCEPTED_MS;
  return (call.group.joined.includes(userId) && fresh) || isPendingFor(call, userId, now);
}

/**
 * Applies a member's action to a group call. Hanging up only takes you out; the call ends when the
 * last person leaves, or rings out / is declined by everyone before anyone else joins.
 */
export function nextGroupCall(call: CallRecord, action: CallAction, userId: string, now = Date.now()): { call: CallRecord } | { error: string } {
  const g = call.group!;
  if (!isCallMember(call, userId)) return { error: 'Not a member of this call.' };
  const cur = effectiveStatus(call, now);
  if (isTerminal(cur)) return { call: { ...call, status: cur } };
  const stamp = new Date(now).toISOString();
  const others = (joined: string[]) => joined.filter((id) => id !== call.callerId).length;

  if (action === 'accept') {
    if (g.joined.includes(userId)) return { call };
    if (g.joined.length >= GROUP_CALL_MAX) return { error: `This call is full (${GROUP_CALL_MAX} people).` };
    const joined = [...g.joined, userId];
    return {
      call: { ...call, status: 'accepted', answeredAt: call.answeredAt ?? stamp, group: { ...g, joined, declined: g.declined.filter((d) => d !== userId) } },
    };
  }
  if (action === 'decline') {
    const declined = Array.from(new Set([...g.declined, userId]));
    const everyoneDeclined = g.invitees.every((i) => declined.includes(i.id));
    const status: CallStatus = everyoneDeclined && !others(g.joined) && cur === 'ringing' ? 'declined' : cur;
    return { call: { ...call, status, group: { ...g, declined } } };
  }
  if (action === 'timeout') {
    return { call: { ...call, status: others(g.joined) || cur === 'accepted' ? cur : 'missed' } };
  }
  // cancel / end: leave.
  const joined = g.joined.filter((id) => id !== userId);
  const status: CallStatus = joined.length ? cur : call.answeredAt ? 'ended' : 'cancelled';
  return { call: { ...call, status, group: { ...g, joined } } };
}

export function isBusy(call: CallRecord | null, now = Date.now()): boolean {
  if (!call) return false;
  const s = effectiveStatus(call, now);
  if (s === 'ringing') return true;
  return s === 'accepted' && now - Date.parse(call.answeredAt ?? call.createdAt) < STALE_ACCEPTED_MS;
}

/** Applies a participant's action; returns the next status or an error message. */
export function nextStatus(call: CallRecord, action: CallAction, userId: string, now = Date.now()): { status: CallStatus } | { error: string } {
  const isCaller = userId === call.callerId;
  const isCallee = userId === call.calleeId;
  if (!isCaller && !isCallee) return { error: 'Not a participant in this call.' };
  const cur = effectiveStatus(call, now);
  if (isTerminal(cur)) return { status: cur }; // already over: idempotent
  switch (action) {
    case 'accept':
      if (!isCallee) return { error: 'Only the person being called can answer.' };
      return cur === 'ringing' ? { status: 'accepted' } : { status: cur };
    case 'decline':
      if (!isCallee) return { error: 'Only the person being called can decline.' };
      return cur === 'ringing' ? { status: 'declined' } : { status: 'ended' };
    case 'timeout':
      return { status: cur === 'accepted' ? 'ended' : 'missed' };
    case 'cancel':
    case 'end':
      if (cur === 'accepted') return { status: 'ended' };
      return { status: isCaller ? 'cancelled' : 'declined' };
  }
}

export function fmtCallDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** The line left in the DM after a call, like WhatsApp's call bubbles. */
export function callLogText(call: CallRecord): string {
  const icon = call.video ? '🎥' : '📞';
  const kind = `${call.group ? 'group ' : ''}${call.video ? 'video call' : 'voice call'}`;
  if (call.status === 'ended' && call.answeredAt) {
    const sec = (Date.parse(call.endedAt ?? new Date().toISOString()) - Date.parse(call.answeredAt)) / 1000;
    return `${icon} ${kind[0].toUpperCase()}${kind.slice(1)} · ${fmtCallDuration(sec)}`;
  }
  if (call.status === 'declined') return `${icon} Declined ${kind}`;
  return `${icon} Missed ${kind}`;
}
