import { readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import { EMPTY_CHAT_STATE, type ChatReadState } from './access';

const KEY = (uid: string) => `chat_state:${uid}`;

export async function getChatState(userId: string): Promise<ChatReadState> {
  const saved = await readSetting<ChatReadState | null>(KEY(userId), null).catch(() => null);
  if (!saved || typeof saved !== 'object') return { read: {}, muted: [] };
  return {
    read: saved.read && typeof saved.read === 'object' ? saved.read : {},
    muted: Array.isArray(saved.muted) ? saved.muted.filter((c) => typeof c === 'string') : [],
    delivered: saved.delivered && typeof saved.delivered === 'object' ? saved.delivered : {},
  };
}

async function update(userId: string, fn: (s: ChatReadState) => ChatReadState): Promise<ChatReadState> {
  return withSharedLock(KEY(userId), async () => {
    const state = fn(await getChatState(userId));
    await writeSetting(KEY(userId), state, userId);
    return state;
  });
}

/** Moves the user's read marker forward (never backwards) for a channel, reporting whether it actually advanced. */
export async function markChannelRead(
  userId: string,
  channel: string,
  at: string,
): Promise<{ state: ChatReadState; changed: boolean }> {
  return withSharedLock(KEY(userId), async () => {
    const curState = await getChatState(userId);
    const cur = curState.read[channel];
    if (cur && cur >= at) {
      return { state: curState, changed: false };
    }
    // Keep the map bounded: drop the oldest markers beyond 200 channels.
    const read = { ...curState.read, [channel]: at };
    const keys = Object.keys(read);
    if (keys.length > 200) {
      keys.sort((a, b) => read[a].localeCompare(read[b])).slice(0, keys.length - 200).forEach((k) => delete read[k]);
    }
    const next = { ...curState, read };
    await writeSetting(KEY(userId), next, userId);
    return { state: next, changed: true };
  });
}

/**
 * Moves delivery markers forward for the given channels; returns the channels that changed
 * (so callers only notify senders when a tick actually turns grey-double).
 */
export async function markChannelsDelivered(userId: string, latest: Record<string, string>): Promise<string[]> {
  const cur = await getChatState(userId);
  const changed = Object.entries(latest).filter(([ch, at]) => at && !((cur.delivered?.[ch] ?? '') >= at) && !((cur.read[ch] ?? '') >= at));
  if (!changed.length) return [];
  await update(userId, (s) => {
    const delivered = { ...(s.delivered ?? {}) };
    for (const [ch, at] of changed) if (!((delivered[ch] ?? '') >= at)) delivered[ch] = at;
    const keys = Object.keys(delivered);
    if (keys.length > 200) keys.sort((a, b) => delivered[a].localeCompare(delivered[b])).slice(0, keys.length - 200).forEach((k) => delete delivered[k]);
    return { ...s, delivered };
  });
  return changed.map(([ch]) => ch);
}

export function setChannelMuted(userId: string, channel: string, muted: boolean): Promise<ChatReadState> {
  return update(userId, (s) => ({
    ...s,
    muted: muted ? Array.from(new Set([...s.muted, channel])).slice(0, 200) : s.muted.filter((c) => c !== channel),
  }));
}

export { EMPTY_CHAT_STATE };

/** Typing pings older than this are ignored, so a closed app never leaves "typing…" stuck on. */
export const TYPING_TTL_MS = 6_000;
type TypingMap = Record<string, { name: string; at: number }>;
const typingKey = (channel: string) => `chat_typing:${channel}`;

/** Records (or clears) that a user is typing in a channel. Last write wins; a lost ping only drops one beat. */
export async function setTyping(channel: string, userId: string, name: string, typing: boolean): Promise<void> {
  const now = Date.now();
  const cur = await readSetting<TypingMap>(typingKey(channel), {}).catch(() => ({}) as TypingMap);
  const next: TypingMap = {};
  for (const [uid, v] of Object.entries(cur ?? {})) {
    if (uid !== userId && v && now - v.at < TYPING_TTL_MS) next[uid] = v;
  }
  if (typing) next[userId] = { name: name.slice(0, 100), at: now };
  await writeSetting(typingKey(channel), next, userId);
}

/** First names of everyone else currently typing in a channel. */
export async function getTyping(channel: string, exceptUserId: string): Promise<string[]> {
  const cur = await readSetting<TypingMap>(typingKey(channel), {}).catch(() => ({}) as TypingMap);
  const now = Date.now();
  return Object.entries(cur ?? {})
    .filter(([uid, v]) => uid !== exceptUserId && v && now - v.at < TYPING_TTL_MS)
    .map(([, v]) => String(v.name || '').split(' ')[0])
    .filter(Boolean);
}
