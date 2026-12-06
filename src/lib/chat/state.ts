import { readSetting, writeSetting } from '@/lib/office/store';
import { EMPTY_CHAT_STATE, type ChatReadState } from './access';

const KEY = (uid: string) => `chat_state:${uid}`;
const locks = new Map<string, Promise<unknown>>();

export async function getChatState(userId: string): Promise<ChatReadState> {
  const saved = await readSetting<ChatReadState | null>(KEY(userId), null).catch(() => null);
  if (!saved || typeof saved !== 'object') return { read: {}, muted: [] };
  return {
    read: saved.read && typeof saved.read === 'object' ? saved.read : {},
    muted: Array.isArray(saved.muted) ? saved.muted.filter((c) => typeof c === 'string') : [],
  };
}

async function update(userId: string, fn: (s: ChatReadState) => ChatReadState): Promise<ChatReadState> {
  const prev = locks.get(userId) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(async () => {
    const state = fn(await getChatState(userId));
    await writeSetting(KEY(userId), state, userId);
    return state;
  });
  locks.set(userId, next);
  try {
    return await next;
  } finally {
    if (locks.get(userId) === next) locks.delete(userId);
  }
}

/** Moves the user's read marker forward (never backwards) for a channel. */
export function markChannelRead(userId: string, channel: string, at: string): Promise<ChatReadState> {
  return update(userId, (s) => {
    const cur = s.read[channel];
    if (cur && cur >= at) return s;
    // Keep the map bounded: drop the oldest markers beyond 200 channels.
    const read = { ...s.read, [channel]: at };
    const keys = Object.keys(read);
    if (keys.length > 200) {
      keys.sort((a, b) => read[a].localeCompare(read[b])).slice(0, keys.length - 200).forEach((k) => delete read[k]);
    }
    return { ...s, read };
  });
}

export function setChannelMuted(userId: string, channel: string, muted: boolean): Promise<ChatReadState> {
  return update(userId, (s) => ({
    ...s,
    muted: muted ? Array.from(new Set([...s.muted, channel])).slice(0, 200) : s.muted.filter((c) => c !== channel),
  }));
}

export { EMPTY_CHAT_STATE };
