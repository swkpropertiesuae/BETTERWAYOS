import { describe, expect, it } from 'vitest';
import { adhocTitle, callLogText, effectiveStatus, GROUP_CALL_MAX, inviteToCall, isBusy, isBusyFor, isPendingFor, nextGroupCall, nextStatus, RING_TIMEOUT_MS, type CallRecord } from '@/lib/calls/logic';

const t0 = Date.parse('2026-12-06T10:00:00Z');
const base: CallRecord = {
  id: 'c1', roomId: 'r1', video: false, callerId: 'a', callerName: 'Sara Khan', calleeId: 'b', calleeName: 'Omar Ali',
  status: 'ringing', createdAt: new Date(t0).toISOString(),
};

describe('call state machine', () => {
  it('only the callee answers or declines; strangers are refused', () => {
    expect(nextStatus(base, 'accept', 'b', t0)).toEqual({ status: 'accepted' });
    expect(nextStatus(base, 'accept', 'a', t0)).toHaveProperty('error');
    expect(nextStatus(base, 'decline', 'b', t0)).toEqual({ status: 'declined' });
    expect(nextStatus(base, 'end', 'x', t0)).toHaveProperty('error');
  });

  it('caller hang-up while ringing is a cancel; after answer it is an end', () => {
    expect(nextStatus(base, 'end', 'a', t0)).toEqual({ status: 'cancelled' });
    expect(nextStatus({ ...base, status: 'accepted' }, 'end', 'b', t0)).toEqual({ status: 'ended' });
  });

  it('rings out to missed and stops counting as busy', () => {
    const later = t0 + RING_TIMEOUT_MS + 1;
    expect(effectiveStatus(base, later)).toBe('missed');
    expect(isBusy(base, t0)).toBe(true);
    expect(isBusy(base, later)).toBe(false);
    expect(nextStatus(base, 'accept', 'b', later)).toEqual({ status: 'missed' });
    expect(nextStatus(base, 'timeout', 'a', t0)).toEqual({ status: 'missed' });
  });

  it('writes WhatsApp-style call log lines', () => {
    expect(callLogText({ ...base, status: 'missed' })).toBe('📞 Missed voice call');
    expect(callLogText({ ...base, video: true, status: 'declined' })).toBe('🎥 Declined video call');
    expect(
      callLogText({ ...base, status: 'ended', answeredAt: new Date(t0).toISOString(), endedAt: new Date(t0 + 151_000).toISOString() }),
    ).toBe('📞 Voice call · 2:31');
  });
});

describe('group calls', () => {
  const group: CallRecord = {
    ...base,
    calleeId: '',
    calleeName: 'General desk',
    group: { channel: 'general', title: 'General desk', invitees: [{ id: 'b', name: 'Omar' }, { id: 'c', name: 'Lina' }], joined: ['a'], declined: [] },
  };
  const step = (c: CallRecord, action: Parameters<typeof nextGroupCall>[1], who: string, at = t0) => {
    const r = nextGroupCall(c, action, who, at);
    if ('error' in r) throw new Error(r.error);
    return r.call;
  };

  it('rings each invitee until they join or decline; outsiders are refused', () => {
    expect(isPendingFor(group, 'b', t0)).toBe(true);
    const c1 = step(group, 'accept', 'b');
    expect(c1.status).toBe('accepted');
    expect(isPendingFor(c1, 'b', t0)).toBe(false);
    expect(isPendingFor(c1, 'c', t0)).toBe(true);
    expect(isPendingFor(c1, 'c', t0 + RING_TIMEOUT_MS + 1)).toBe(false);
    expect(nextGroupCall(group, 'accept', 'x', t0)).toHaveProperty('error');
  });

  it('hanging up leaves; the call ends with the last person out', () => {
    let c = step(group, 'accept', 'b');
    c = step(c, 'end', 'a');
    expect(c.status).toBe('accepted');
    expect(c.group!.joined).toEqual(['b']);
    c = step(c, 'end', 'b');
    expect(c.status).toBe('ended');
  });

  it('is declined when everyone declines, missed when nobody joins in time', () => {
    const c = step(step(group, 'decline', 'b'), 'decline', 'c');
    expect(c.status).toBe('declined');
    expect(step(group, 'timeout', 'a').status).toBe('missed');
    expect(step(group, 'end', 'a').status).toBe('cancelled');
  });

  it('caps the call and counts busy members', () => {
    const full = { ...group, group: { ...group.group!, joined: ['a', ...Array.from({ length: GROUP_CALL_MAX - 1 }, (_, i) => String(i))] } };
    expect(nextGroupCall(full, 'accept', 'b', t0)).toHaveProperty('error');
    expect(isBusyFor(group, 'a', t0)).toBe(true);
    expect(isBusyFor(step(group, 'decline', 'b'), 'b', t0)).toBe(false);
    expect(callLogText({ ...group, status: 'missed' })).toBe('📞 Missed group voice call');
  });
});

describe('adding people to a call', () => {
  it('turns an answered 1:1 call into an ad-hoc group call with both people still in', () => {
    const live: CallRecord = { ...base, status: 'accepted', answeredAt: new Date(t0).toISOString() };
    const res = inviteToCall(live, 'b', [{ id: 'c', name: 'Lina Haddad' }], t0 + 1000);
    if ('error' in res) throw new Error(res.error);
    expect(res.added).toEqual(['c']);
    expect(res.call.group?.channel).toBe('');
    expect(res.call.group?.joined).toEqual(['a', 'b']);
    expect(res.call.group?.title).toBe('Sara, Omar & Lina');
    // The late invitee's ring window starts when they were added, not when the call started.
    expect(isPendingFor(res.call, 'c', t0 + RING_TIMEOUT_MS + 500)).toBe(true);
  });

  it('only people in the call can add, and ended calls refuse', () => {
    expect(inviteToCall(base, 'b', [{ id: 'c', name: 'C' }], t0)).toHaveProperty('error'); // callee has not answered
    expect(inviteToCall({ ...base, status: 'ended' }, 'a', [{ id: 'c', name: 'C' }], t0)).toHaveProperty('error');
  });

  it('shortens long titles', () => {
    expect(adhocTitle(['Sara Khan', 'Omar Ali', 'Lina H', 'Ziad M', 'Noor A'])).toBe('Sara, Omar & 3 others');
  });
});
