import { resolveAuthorizedChannelRecipients } from '@/lib/chat/access-server';
import { after, NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  canAccessChannel,
  canonicalizeChannel,
  dmPeer,
  totalUnread,
  unreadByChannel,
} from '@/lib/chat/access';
import { canUserAccessCustomGroup, listCustomGroupsForUser } from '@/lib/chat/groups';
import { notifyNewChatMessage } from '@/lib/chat/notify';
import { ackDelivered } from '@/lib/chat/receipts';
import { getChannelCall } from '@/lib/calls/store';
import { broadcastLive } from '@/lib/live/broadcast';
import { getChatState, getTyping, markChannelRead, setTyping } from '@/lib/chat/state';
import { withSharedLock } from '@/lib/office/store';
import { clampString, sanitizeSafeMapsUrl } from '@/lib/security/guards';
import { normalizeAttachmentUrl } from '@/lib/workspace/attachments-types';
import { listScopeAttachments } from '@/lib/workspace/task-followups-server';

// Users may only post TEXT or ALERT directly; CHECKIN_CARD and SOS are system-dispatched via attendance/GPS routes.
const USER_ALLOWED_KINDS = new Set(['TEXT', 'ALERT']);
const FORBIDDEN_EMOJI_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeChatMetadata(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  if (src.cardType === 'LOCATION' || src.cardType === 'CASE_CARD' || src.cardType === 'VOICE_NOTE') {
    out.cardType = src.cardType;
  }
  if (src.voiceNote && typeof src.voiceNote === 'object' && !Array.isArray(src.voiceNote)) {
    const vn = src.voiceNote as Record<string, unknown>;
    const dur = typeof vn.durationSec === 'number' && Number.isFinite(vn.durationSec) ? Math.min(600, Math.max(1, Math.round(vn.durationSec))) : 1;
    out.voiceNote = {
      durationSec: dur,
      mimeType: clampString(vn.mimeType || 'audio/webm', 60),
    };
  }
  if (src.mapsLink !== undefined) {
    const safeMap = sanitizeSafeMapsUrl(src.mapsLink);
    if (safeMap) out.mapsLink = safeMap;
  }
  if (typeof src.lat === 'number' && Number.isFinite(src.lat) && src.lat >= -90 && src.lat <= 90) {
    out.lat = src.lat;
  }
  if (typeof src.lng === 'number' && Number.isFinite(src.lng) && src.lng >= -180 && src.lng <= 180) {
    out.lng = src.lng;
  }
  if (typeof src.caseCode === 'string') out.caseCode = clampString(src.caseCode, 60);
  if (typeof src.bankName === 'string') out.bankName = clampString(src.bankName, 80);
  if (typeof src.loanAmount === 'string') out.loanAmount = clampString(src.loanAmount, 40);

  if (src.replyTo && typeof src.replyTo === 'object' && !Array.isArray(src.replyTo)) {
    const r = src.replyTo as Record<string, unknown>;
    out.replyTo = {
      id: clampString(r.id, 80),
      senderName: clampString(r.senderName, 100),
      excerpt: clampString(r.excerpt, 240),
    };
  }

  if (Array.isArray(src.attachments)) {
    out.attachments = src.attachments.slice(0, 10).map((att) => {
      const a = (att && typeof att === 'object' ? att : {}) as Record<string, unknown>;
      const id = clampString(a.id, 80);
      const name = clampString(a.name ?? a.fileName, 160);
      const scope = clampString(a.scope || 'inside-chat', 60);
      const entityId = clampString(a.entityId, 100);
      const mimeType = clampString(a.mimeType || 'application/octet-stream', 100);
      const sizeBytes = typeof a.sizeBytes === 'number' && Number.isFinite(a.sizeBytes) ? Math.max(0, a.sizeBytes) : 0;
      const uploadedAt = typeof a.uploadedAt === 'string' && a.uploadedAt.trim() ? clampString(a.uploadedAt, 40) : new Date().toISOString();
      const downloadUrl = normalizeAttachmentUrl({
        id,
        name,
        scope,
        entityId,
        mimeType,
        sizeBytes,
        uploadedAt,
        downloadUrl: typeof a.downloadUrl === 'string' ? a.downloadUrl : null,
        dataUrl: typeof a.dataUrl === 'string' && a.dataUrl.length <= 700_000 ? a.dataUrl : null,
      });
      return {
        id,
        name,
        scope,
        entityId,
        mimeType,
        sizeBytes,
        uploadedAt,
        downloadUrl,
      };
    });
  }

  return out;
}

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const url = new URL(req.url);
  const summary = url.searchParams.get('summary') === '1';
  const db = await getSupabaseAdmin();

  if (summary) {
    const { data } = await db
      .from('chat_messages')
      .select('id,channel,sender_id,sender_name,body,message_kind,created_at')
      .order('created_at', { ascending: false })
      .limit(500);

    const latestByChannel: Record<
      string,
      {
        id: string;
        sender_id: string;
        sender_name: string;
        body: string;
        message_kind: string;
        created_at: string;
        count: number;
        unread: number;
        muted: boolean;
      }
    > = {};
    const [state, userGroups] = await Promise.all([
      getChatState(auth.user.id),
      listCustomGroupsForUser({ id: auth.user.id, isOwner: auth.user.isOwner }),
    ]);
    const allowedGroupIds = new Set(userGroups.map((g) => g.id.toLowerCase()));
    const visibleRows = (data ?? []).filter((row) => {
      const ch = canonicalizeChannel(String(row.channel || 'general'));
      if (!canAccessChannel(ch, auth.user).ok) return false;
      if (ch.toLowerCase().startsWith('grp:') && !allowedGroupIds.has(ch.toLowerCase())) return false;
      return true;
    });
    const unread = unreadByChannel(visibleRows, auth.user, state);

    for (const row of visibleRows) {
      const ch = String(row.channel || 'general');
      if (!latestByChannel[ch]) {
        latestByChannel[ch] = {
          id: row.id,
          sender_id: row.sender_id,
          sender_name: row.sender_name,
          body: row.body,
          message_kind: row.message_kind,
          created_at: row.created_at,
          count: 1,
          unread: unread[ch] ?? 0,
          muted: state.muted.includes(ch),
        };
      } else {
        latestByChannel[ch].count += 1;
      }
    }

    // Fetching the chat list means this device now holds the newest messages: tell DM senders.
    const latestIncoming: Record<string, string> = {};
    for (const row of visibleRows) {
      const ch = String(row.channel || 'general');
      if (row.sender_id !== auth.user.id && !latestIncoming[ch]) latestIncoming[ch] = row.created_at;
    }
    after(() => ackDelivered(auth.user.id, latestIncoming));

    return NextResponse.json(
      {
        channels: latestByChannel,
        totalUnread: totalUnread(unread, state.muted),
        muted: state.muted,
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', Pragma: 'no-cache' } },
    );
  }

  const channel = canonicalizeChannel(url.searchParams.get('channel') || 'attendance-checkin', 'attendance-checkin');
  const access = canAccessChannel(channel, auth.user);
  if (!access.ok) {
    return NextResponse.json({ error: access.reason }, { status: 403 });
  }
  if (channel.toLowerCase().startsWith('grp:')) {
    const grpAccess = await canUserAccessCustomGroup(channel, auth.user);
    if (!grpAccess.ok) {
      return NextResponse.json({ error: grpAccess.reason }, { status: 403 });
    }
  }

  const { data } = await db
    .from('chat_messages')
    .select('*')
    .eq('channel', channel)
    .order('created_at', { ascending: false })
    .limit(120);

  // Read receipts: in a direct message, the peer's read marker shows which of my messages they have seen.
  const peer = dmPeer(channel, auth.user.id);
  const [mine, peerState, typing, groupCall] = await Promise.all([
    getChatState(auth.user.id),
    peer ? getChatState(peer) : null,
    getTyping(channel, auth.user.id),
    peer ? null : getChannelCall(channel),
  ]);
  return NextResponse.json(
    {
      channel,
      messages: (data ?? []).reverse(),
      readAt: mine.read[channel] ?? null,
      peerReadAt: peerState?.read[channel] ?? null,
      peerDeliveredAt: peerState?.delivered?.[channel] ?? null,
      muted: mine.muted.includes(channel),
      typing,
      // A desk call in progress, for the "Join" bar.
      activeCall: groupCall ? { id: groupCall.id, video: groupCall.video, joined: groupCall.group?.joined ?? [] } : null,
    },
    { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', Pragma: 'no-cache' } },
  );
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as {
      channel?: string;
      body?: string;
      messageKind?: string;
      metadata?: Record<string, unknown>;
    };
    const channel = canonicalizeChannel(body.channel || 'general', 'general');
    const access = canAccessChannel(channel, auth.user);
    if (!access.ok) {
      return NextResponse.json({ error: access.reason }, { status: 403 });
    }
    if (channel.toLowerCase().startsWith('grp:')) {
      const grpAccess = await canUserAccessCustomGroup(channel, auth.user);
      if (!grpAccess.ok) {
        return NextResponse.json({ error: grpAccess.reason }, { status: 403 });
      }
    }

    const safeBody = clampString(body.body, 4000);
    const safeMetadata = sanitizeChatMetadata(body.metadata);
    const db = await getSupabaseAdmin();

    if (Array.isArray(safeMetadata.attachments) && safeMetadata.attachments.length > 0) {
      const verifiedAttachments: Record<string, unknown>[] = [];
      const expectedPrefix = channel.toLowerCase().replace(/[^a-z0-9._-]/g, '_');
      for (const rawAtt of safeMetadata.attachments as Array<Record<string, unknown>>) {
        const attScope = String(rawAtt.scope || 'inside-chat');
        const attEntityId = String(rawAtt.entityId || '');
        const attId = String(rawAtt.id || '');
        if (!attId || (attScope !== 'inside-chat' && attScope !== 'chat')) continue;
        if (expectedPrefix && attEntityId && !attEntityId.toLowerCase().startsWith(expectedPrefix)) continue;
        const stored = await listScopeAttachments(db, attScope, attEntityId).catch(() => []);
        const hit = stored.find((s) => s.id === attId && (!s.uploadedBy || s.uploadedBy === auth.user.id || auth.user.isOwner));
        if (hit) {
          verifiedAttachments.push({
            id: hit.id,
            name: hit.name,
            scope: hit.scope,
            entityId: hit.entityId,
            mimeType: hit.mimeType,
            sizeBytes: hit.sizeBytes,
            uploadedAt: hit.uploadedAt,
            downloadUrl: normalizeAttachmentUrl(hit),
          });
        }
      }
      if (verifiedAttachments.length > 0) {
        safeMetadata.attachments = verifiedAttachments;
      } else {
        delete safeMetadata.attachments;
      }
    }

    const hasAttachments = Array.isArray(safeMetadata.attachments) && safeMetadata.attachments.length > 0;
    if (!safeBody && !hasAttachments) {
      return NextResponse.json({ error: 'Message body or attachment required' }, { status: 400 });
    }

    const safeKind = body.messageKind && USER_ALLOWED_KINDS.has(body.messageKind) ? body.messageKind : 'TEXT';
    const finalBody = safeBody || 'Shared attachment(s)';

    if (!hasAttachments) {
      const dupSince = new Date(Date.now() - 5_000).toISOString();
      const { data: recentDup } = await db
        .from('chat_messages')
        .select('*')
        .eq('channel', channel)
        .eq('sender_id', auth.user.id)
        .eq('body', finalBody)
        .gte('created_at', dupSince)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (recentDup) {
        return NextResponse.json({ ok: true, message: recentDup, deduplicated: true }, { status: 200 });
      }
    }

    const { data, error } = await db
      .from('chat_messages')
      .insert({
        channel,
        sender_id: auth.user.id,
        sender_name: auth.user.name,
        sender_role: auth.user.role,
        sender_avatar: auth.user.avatarUrl || '',
        message_kind: safeKind,
        body: finalBody,
        metadata: safeMetadata,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    // Sending implies the sender has read the thread up to their own message.
    await markChannelRead(auth.user.id, channel, data.created_at).catch(() => undefined);
    await setTyping(channel, auth.user.id, auth.user.name, false).catch(() => undefined);
    // Await synchronously (internally bounded to 3.2s) so AWS Amplify Lambda never drops Realtime pings, DB notifications, or Expo push.
    await notifyNewChatMessage(data);
    return NextResponse.json(
      { ok: true, message: data },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Message send failed' }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as { messageId?: string; emoji?: string };
    const messageId = clampString(body.messageId, 80);
    const emoji = clampString(body.emoji, 16);
    if (!messageId || !emoji || FORBIDDEN_EMOJI_KEYS.has(emoji)) {
      return NextResponse.json({ error: 'Valid messageId and emoji are required' }, { status: 400 });
    }

    const db = await getSupabaseAdmin();
    const lockId = messageId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);

    const outcome = await withSharedLock(`chat_react_${lockId}`, async () => {
      const { data: existing, error: fetchErr } = await db
        .from('chat_messages')
        .select('id,channel,metadata')
        .eq('id', messageId)
        .single();

      if (fetchErr || !existing) {
        return { error: NextResponse.json({ error: 'Message not found' }, { status: 404 }) } as const;
      }

      // Critical IDOR fix: verify channel access before mutating or returning reaction state
      const existingChannel = canonicalizeChannel(String(existing.channel || ''), '');
      const access = canAccessChannel(existingChannel, auth.user);
      if (!access.ok) {
        return { error: NextResponse.json({ error: access.reason }, { status: 403 }) } as const;
      }
      if (existingChannel.toLowerCase().startsWith('grp:')) {
        const grpAccess = await canUserAccessCustomGroup(existingChannel, auth.user);
        if (!grpAccess.ok) {
          return { error: NextResponse.json({ error: grpAccess.reason }, { status: 403 }) } as const;
        }
      }

      const meta = (existing.metadata && typeof existing.metadata === 'object' ? existing.metadata : {}) as Record<
        string,
        unknown
      >;
      const reactions: Record<string, string[]> = Object.create(null);
      const rawReactions = meta.reactions && typeof meta.reactions === 'object' ? (meta.reactions as Record<string, unknown>) : {};
      for (const [k, v] of Object.entries(rawReactions)) {
        if (FORBIDDEN_EMOJI_KEYS.has(k) || !Array.isArray(v)) continue;
        reactions[k] = v.filter((u): u is string => typeof u === 'string').slice(0, 100);
      }

      if (!Object.prototype.hasOwnProperty.call(reactions, emoji) && Object.keys(reactions).length >= 30) {
        return { error: NextResponse.json({ error: 'Maximum unique reaction limit reached on this message.' }, { status: 400 }) } as const;
      }

      const currentUsers = reactions[emoji] ? [...reactions[emoji]] : [];
      const idx = currentUsers.indexOf(auth.user.id);
      if (idx >= 0) {
        currentUsers.splice(idx, 1);
      } else {
        currentUsers.push(auth.user.id);
      }
      if (currentUsers.length === 0) {
        delete reactions[emoji];
      } else {
        reactions[emoji] = currentUsers;
      }

      const nextReactions = { ...reactions };
      const nextMeta = { ...meta, reactions: nextReactions };
      const { error: updErr } = await db
        .from('chat_messages')
        .update({ metadata: nextMeta })
        .eq('id', messageId);

      if (updErr) throw new Error(updErr.message);
      return { ok: true, id: existing.id, channelName: String(existing.channel || ''), reactions: nextReactions } as const;
    });

    if ('error' in outcome) return outcome.error;

    try {
      const { data: users } = await db.from('users').select('id,role').eq('active', true);
      const recipients = await resolveAuthorizedChannelRecipients(
        outcome.channelName,
        auth.user.id,
        (users ?? []) as Array<{ id: string; role: string }>,
      );
      await broadcastLive([...recipients, auth.user.id], 'chat', { channel: outcome.channelName });
    } catch {
      /* best-effort live refresh */
    }
    return NextResponse.json({ ok: true, id: outcome.id, reactions: outcome.reactions });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Reaction failed' }, { status: 400 });
  }
}
