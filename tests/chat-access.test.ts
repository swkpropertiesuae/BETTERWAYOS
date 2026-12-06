import { describe, expect, it } from 'vitest';
import {
  canAccessChannel,
  chatRecipients,
  dmPeer,
  pushTitleAndBody,
  totalUnread,
  unreadByChannel,
} from '@/lib/chat/access';

const owner = { id: 'o1', isOwner: true };
const agent = { id: 'a1', isOwner: false };

describe('chat access', () => {
  it('limits owners-private to owners and DMs to their two participants', () => {
    expect(canAccessChannel('owners-private', owner).ok).toBe(true);
    expect(canAccessChannel('owners-private', agent).ok).toBe(false);
    expect(canAccessChannel('dm:a1:b2', agent).ok).toBe(true);
    expect(canAccessChannel('dm:b2:c3', agent).ok).toBe(false);
    expect(canAccessChannel('general', agent).ok).toBe(true);
  });

  it('finds the DM peer', () => {
    expect(dmPeer('dm:a1:b2', 'a1')).toBe('b2');
    expect(dmPeer('dm:a1:b2', 'b2')).toBe('a1');
    expect(dmPeer('general', 'a1')).toBeNull();
  });

  it('notifies everyone who can read the channel except the sender', () => {
    const users = [
      { id: 'o1', role: 'OWNER' },
      { id: 'a1', role: 'AGENT' },
      { id: 'b2', role: 'AGENT' },
    ];
    expect(chatRecipients('general', 'a1', users).sort()).toEqual(['b2', 'o1']);
    expect(chatRecipients('owners-private', 'a1', users)).toEqual(['o1']);
    expect(chatRecipients('dm:a1:b2', 'a1', users)).toEqual(['b2']);
  });

  it('counts unread after the read marker, skipping own messages and muted channels in the total', () => {
    const rows = [
      { channel: 'general', sender_id: 'b2', created_at: '2026-12-06T10:00:00Z' },
      { channel: 'general', sender_id: 'b2', created_at: '2026-12-06T09:00:00Z' },
      { channel: 'general', sender_id: 'a1', created_at: '2026-12-06T10:05:00Z' },
      { channel: 'bank-desk', sender_id: 'b2', created_at: '2026-12-06T08:00:00Z' },
      { channel: 'owners-private', sender_id: 'o1', created_at: '2026-12-06T08:00:00Z' },
    ];
    const unread = unreadByChannel(rows, agent, { read: { general: '2026-12-06T09:30:00Z' }, muted: [] });
    expect(unread).toEqual({ general: 1, 'bank-desk': 1 });
    expect(totalUnread(unread, ['bank-desk'])).toBe(1);
  });

  it('titles DMs by sender and groups by channel', () => {
    expect(pushTitleAndBody('dm:a1:b2', 'Sara Khan', 'hi')).toEqual({ title: 'Sara Khan', body: 'hi' });
    expect(pushTitleAndBody('general', 'Sara Khan', 'hi')).toEqual({ title: 'General desk', body: 'Sara: hi' });
  });
});
