import type { SessionUser } from '@/lib/domain/types';

/** Mirrors INSIDE_CHANNELS on the web OS and CHANNELS in the mobile app. */
export const CHAT_CHANNEL_LABELS: Record<string, string> = {
  general: 'General desk',
  'urgent-alerts': 'Urgent alerts & SOS',
  'bank-desk': 'Bank RM updates',
  'pre-approvals': 'Pre-approvals',
  progression: 'Valuations & FOL',
  disbursals: 'Disbursals & payouts',
  'attendance-checkin': 'Attendance',
  'owners-private': 'Owners private',
};

export function normalizeChannel(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

/**
 * Canonicalizes channel identifiers while preserving exact user-id casing inside `dm:A:B` threads
 * (with participants sorted deterministically) and lowercasing standard & `grp:*` channels.
 */
export function canonicalizeChannel(raw: string, fallback = 'general'): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('dm:')) {
    const parts = trimmed.split(':');
    if (parts.length === 3 && parts[1].trim() && parts[2].trim()) {
      const [a, b] = [parts[1].trim(), parts[2].trim()].sort();
      return `dm:${a}:${b}`;
    }
    return lower;
  }
  return lower;
}

export function canAccessChannel(
  channel: string,
  user: Pick<SessionUser, 'id' | 'isOwner'>,
): { ok: true } | { ok: false; reason: string } {
  const norm = normalizeChannel(channel);
  if (!norm || norm.length > 80) {
    return { ok: false, reason: 'Invalid channel name.' };
  }
  if (norm === 'owners-private' || norm.startsWith('owners-private:')) {
    return user.isOwner ? { ok: true } : { ok: false, reason: 'Owners-only private channel' };
  }
  if (norm.startsWith('dm:')) {
    const parts = channel.trim().split(':');
    const uid = user.id.trim().toLowerCase();
    const isExactParticipant =
      parts.length === 3 &&
      parts[0].toLowerCase() === 'dm' &&
      parts[1].trim().length > 0 &&
      parts[2].trim().length > 0 &&
      (parts[1].trim().toLowerCase() === uid || parts[2].trim().toLowerCase() === uid);
    return isExactParticipant
      ? { ok: true }
      : { ok: false, reason: 'Direct message thread restricted to exact participants' };
  }
  return { ok: true };
}

/** The DM channel id for two users; ids are sorted so both sides get the same thread. */
export function dmChannelFor(a: string, b: string): string {
  const [x, y] = [a, b].sort();
  return `dm:${x}:${y}`;
}

/** The other participant of a `dm:a:b` channel, or null for group channels. */
export function dmPeer(channel: string, meId: string): string | null {
  const parts = channel.trim().split(':');
  if (parts.length !== 3 || parts[0].toLowerCase() !== 'dm') return null;
  const me = meId.trim().toLowerCase();
  if (parts[1].trim().toLowerCase() === me) return parts[2].trim();
  if (parts[2].trim().toLowerCase() === me) return parts[1].trim();
  return null;
}

/** Who should be notified of a new message: everyone who can read the channel, minus the sender. */
export function chatRecipients(
  channel: string,
  senderId: string,
  users: Array<{ id: string; role: string }>,
): string[] {
  return users
    .filter((u) => u.id !== senderId)
    .filter((u) => canAccessChannel(channel, { id: u.id, isOwner: u.role === 'OWNER' }).ok)
    .map((u) => u.id);
}

export interface ChatReadState {
  /** channel -> ISO timestamp of the newest message the user has seen. */
  read: Record<string, string>;
  muted: string[];
  /** channel -> ISO timestamp of the newest message that reached one of the user's devices. */
  delivered?: Record<string, string>;
}

export const EMPTY_CHAT_STATE: ChatReadState = { read: {}, muted: [] };

/** Unread counts per channel for one user from a recent window of messages (newest first or any order). */
export function unreadByChannel(
  rows: Array<{ channel: string; sender_id: string; created_at: string }>,
  user: Pick<SessionUser, 'id' | 'isOwner'>,
  state: ChatReadState,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) {
    const ch = String(row.channel || 'general');
    if (row.sender_id === user.id) continue;
    if (!canAccessChannel(ch, user).ok) continue;
    const seen = state.read[ch];
    if (seen && row.created_at <= seen) continue;
    out[ch] = (out[ch] ?? 0) + 1;
  }
  return out;
}

/** Total unread across channels, excluding muted ones (what the app icon badge shows). */
export function totalUnread(unread: Record<string, number>, muted: string[]): number {
  return Object.entries(unread).reduce((sum, [ch, n]) => (muted.includes(ch) ? sum : sum + n), 0);
}

export function pushTitleAndBody(
  channel: string,
  senderName: string,
  body: string,
): { title: string; body: string } {
  if (normalizeChannel(channel).startsWith('dm:')) return { title: senderName, body };
  const label = CHAT_CHANNEL_LABELS[normalizeChannel(channel)] ?? channel;
  return { title: label, body: `${senderName.split(' ')[0]}: ${body}` };
}
