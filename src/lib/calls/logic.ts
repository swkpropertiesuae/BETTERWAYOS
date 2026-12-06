/** 1:1 voice/video calls between staff, signalled over the in-house WebRTC meeting rooms. */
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
}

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
  const kind = call.video ? 'video call' : 'voice call';
  if (call.status === 'ended' && call.answeredAt) {
    const sec = (Date.parse(call.endedAt ?? new Date().toISOString()) - Date.parse(call.answeredAt)) / 1000;
    return `${icon} ${kind[0].toUpperCase()}${kind.slice(1)} · ${fmtCallDuration(sec)}`;
  }
  if (call.status === 'declined') return `${icon} Declined ${kind}`;
  return `${icon} Missed ${kind}`;
}
