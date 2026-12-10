import crypto from 'node:crypto';
import { readSetting, withSharedLock, writeSetting } from '@/lib/office/store';

/**
 * Custom WhatsApp-style internal staff groups (`grp:<id>`) persisted in `app_settings`.
 * Messages are stored in the standard `chat_messages` table with `channel = grp:<id>`
 * so Supabase Realtime, read receipts, typing indicators, voice notes, reactions, and
 * Expo push notifications work seamlessly across `/inside`, `/os/inside`, and Mobile.
 */

const GROUPS_KEY = 'inside:custom_groups';
const GROUPS_LOCK_KEY = 'inside_custom_groups';
const MAX_GROUPS = 80;

export interface InsideCustomGroup {
  id: string; // e.g. `grp:dubai-hills-a4f1`
  name: string;
  description: string;
  memberIds: string[];
  createdBy: string;
  createdAt: string;
  caseRef?: string;
  archived?: boolean;
}

/** Raw unfiltered groups list including archived groups, used by write paths so mutations never drop archived history. */
export async function readAllCustomGroups(): Promise<InsideCustomGroup[]> {
  const raw = await readSetting<InsideCustomGroup[]>(GROUPS_KEY, []).catch(() => []);
  return Array.isArray(raw) ? raw.filter((g) => g && typeof g.id === 'string' && g.id.length > 0) : [];
}

export async function listCustomGroups(): Promise<InsideCustomGroup[]> {
  const all = await readAllCustomGroups();
  return all.filter((g) => !g.archived);
}

export async function listCustomGroupsForUser(user: { id: string; isOwner: boolean }): Promise<InsideCustomGroup[]> {
  const all = await listCustomGroups();
  if (user.isOwner) return all;
  return all.filter((g) => g.memberIds.includes(user.id) || g.createdBy === user.id);
}

export async function findCustomGroup(channelId: string): Promise<InsideCustomGroup | null> {
  const norm = channelId.trim().toLowerCase();
  const all = await listCustomGroups();
  return all.find((g) => g.id.toLowerCase() === norm) ?? null;
}

export async function canUserAccessCustomGroup(
  channelId: string,
  user: { id: string; isOwner: boolean },
): Promise<{ ok: true; group: InsideCustomGroup } | { ok: false; reason: string }> {
  const grp = await findCustomGroup(channelId);
  if (!grp) return { ok: false, reason: 'Group not found.' };
  if (user.isOwner || grp.memberIds.includes(user.id) || grp.createdBy === user.id) {
    return { ok: true, group: grp };
  }
  return { ok: false, reason: 'Group restricted to its members.' };
}

/** Filters candidate recipient user IDs down to actual group members for `grp:*` channels. */
export async function filterCustomGroupRecipients(channel: string, candidateIds: string[]): Promise<string[]> {
  if (!channel.trim().toLowerCase().startsWith('grp:')) return candidateIds;
  const grp = await findCustomGroup(channel).catch(() => null);
  if (!grp) return [];
  const members = new Set([grp.createdBy, ...grp.memberIds].map(String));
  return candidateIds.filter((id) => members.has(id));
}

export async function createCustomGroup(input: {
  name: string;
  description?: string;
  memberIds: string[];
  createdBy: string;
  caseRef?: string;
}): Promise<InsideCustomGroup> {
  const cleanName = input.name.trim().slice(0, 64);
  if (cleanName.length < 2) {
    throw new Error('Group name must be at least 2 characters.');
  }
  const slug =
    cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'group';
  const suffix = crypto.randomBytes(3).toString('hex');
  const id = `grp:${slug}-${suffix}`;
  const members = [...new Set([input.createdBy, ...input.memberIds.map((m) => m.trim()).filter(Boolean)])].slice(0, 30);

  const grp: InsideCustomGroup = {
    id,
    name: cleanName,
    description: String(input.description ?? '').trim().slice(0, 200),
    memberIds: members,
    createdBy: input.createdBy,
    createdAt: new Date().toISOString(),
    caseRef: input.caseRef?.trim().slice(0, 60) || undefined,
  };

  return withSharedLock(GROUPS_LOCK_KEY, async () => {
    const current = await readAllCustomGroups();
    const active = current.filter((g) => !g.archived);
    const archived = current.filter((g) => g.archived).slice(0, MAX_GROUPS);
    await writeSetting(GROUPS_KEY, [grp, ...active].slice(0, MAX_GROUPS).concat(archived), input.createdBy);
    return grp;
  });
}

export async function updateCustomGroup(
  groupId: string,
  patch: { name?: string; description?: string; memberIds?: string[]; caseRef?: string; archived?: boolean },
  actor: { id: string; isOwner: boolean },
): Promise<InsideCustomGroup> {
  return withSharedLock(GROUPS_LOCK_KEY, async () => {
    const all = await readAllCustomGroups();
    const normId = groupId.trim().toLowerCase();
    const idx = all.findIndex((g) => g.id.toLowerCase() === normId);
    if (idx < 0) throw new Error('Group not found.');
    const existing = all[idx];
    const isGroupAdmin = actor.isOwner || existing.createdBy === actor.id;
    const isMember = existing.memberIds.includes(actor.id);

    if (!isGroupAdmin && (!isMember || existing.archived)) {
      throw new Error('Only group members or Owners can update this group.');
    }

    if (patch.archived !== undefined && Boolean(patch.archived) !== Boolean(existing.archived) && !isGroupAdmin) {
      throw new Error('FORBIDDEN: Only the group creator or Owners can archive or restore this group.');
    }

    let nextMemberIds = existing.memberIds;
    if (Array.isArray(patch.memberIds)) {
      const requested = [...new Set(patch.memberIds.map((m) => m.trim()).filter(Boolean))].slice(0, 30);
      const removedOthers = existing.memberIds.filter((uid) => uid !== actor.id && !requested.includes(uid));
      if (removedOthers.length > 0 && !isGroupAdmin) {
        throw new Error('FORBIDDEN: Only the group creator or Owners can remove other members.');
      }
      // Always retain the creator; allow a regular member to remove themselves cleanly
      const merged = [...new Set([existing.createdBy, ...requested])].slice(0, 30);
      if (merged.length > 0) {
        nextMemberIds = merged;
      }
    }

    const next: InsideCustomGroup = {
      ...existing,
      ...(patch.name !== undefined && patch.name.trim().length >= 2 ? { name: patch.name.trim().slice(0, 64) } : {}),
      ...(patch.description !== undefined ? { description: patch.description.trim().slice(0, 200) } : {}),
      memberIds: nextMemberIds,
      ...(patch.caseRef !== undefined ? { caseRef: patch.caseRef.trim().slice(0, 60) || undefined } : {}),
      ...(patch.archived !== undefined ? { archived: Boolean(patch.archived) } : {}),
    };
    const updated = [...all];
    updated[idx] = next;
    await writeSetting(GROUPS_KEY, updated, actor.id);
    return next;
  });
}
