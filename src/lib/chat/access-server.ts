import { chatRecipients, normalizeChannel } from './access';
import { findCustomGroup } from './groups';

/**
 * Group-aware recipient resolver: for private `grp:*` channels, strictly limits recipients to
 * group members, creator, and Owners (failing closed to `[]` if the group does not exist).
 */
export async function resolveAuthorizedChannelRecipients(
  channel: string,
  senderId: string,
  activeUsers: Array<{ id: string; role: string }>,
): Promise<string[]> {
  const norm = normalizeChannel(channel);
  if (norm.startsWith('grp:')) {
    const grp = await findCustomGroup(norm);
    if (!grp) return [];
    const allowed = new Set<string>([grp.createdBy, ...grp.memberIds]);
    for (const u of activeUsers) {
      if (u.role === 'OWNER') allowed.add(u.id);
    }
    return activeUsers.filter((u) => u.id !== senderId && allowed.has(u.id)).map((u) => u.id);
  }
  return chatRecipients(channel, senderId, activeUsers);
}
