import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { deleteSetting, listSettings, readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import {
  DEFAULT_MEETING_CONNECTORS,
  generateRoomCode,
  sanitizeExternalMeetingUrl,
  type MeetingConnectorConfig,
  type MeetingKind,
  type MeetingProvider,
  type MeetingRoom,
} from '@/lib/meetings/types';

const ROOM_PREFIX = 'office:meetings:';
const SIGNAL_PREFIX = 'office:meeting_signals:';
const CONNECTOR_KEY = 'office:meeting_connectors';

const roomKey = (id: string) => `${ROOM_PREFIX}${id.replace(/[^\w-]/g, '').slice(0, 64)}`;
const signalKey = (id: string) => `${SIGNAL_PREFIX}${id.replace(/[^\w-]/g, '').slice(0, 64)}`;
const roomLockName = (id: string) => `meeting_${id.replace(/[^\w-]/g, '').slice(0, 48)}_room`;

function canViewMeetingRoom(room: MeetingRoom, userId: string, role: string): boolean {
  if (role === 'OWNER') return true;
  if (room.kind !== 'direct') return true;
  if (room.hostId === userId) return true;
  return Array.isArray(room.invitedUserIds) && room.invitedUserIds.includes(userId);
}

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const db = await getSupabaseAdmin();
  const [roomsMap, connectors, staffRes] = await Promise.all([
    listSettings<MeetingRoom>(ROOM_PREFIX, 200),
    readSetting<Partial<MeetingConnectorConfig> | null>(CONNECTOR_KEY, null),
    db.from('users').select('id,name,designation,department,email,avatar_url,initials').eq('active', true).order('name'),
  ]);

  const now = Date.now();
  const rooms = Object.values(roomsMap)
    .filter((r): r is MeetingRoom => Boolean(r && r.id) && canViewMeetingRoom(r, auth.user.id, auth.user.role))
    .map((r) => ({
      ...r,
      activeParticipants: (r.activeParticipants ?? []).filter(
        (p) => now - new Date(p.lastSeenAt).getTime() < 25_000,
      ),
    }))
    .sort((a, b) => String(b.updatedAt ?? b.createdAt).localeCompare(String(a.updatedAt ?? a.createdAt)));

  return NextResponse.json({
    rooms,
    connectors: { ...DEFAULT_MEETING_CONNECTORS, ...(connectors ?? {}) },
    staff: staffRes.data ?? [],
  });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action ?? 'create');

    if (action === 'save_connectors') {
      if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
        return NextResponse.json({ error: 'FORBIDDEN: Meeting connector settings are restricted to Owners & Office Admin.' }, { status: 403 });
      }
      const cur = {
        ...DEFAULT_MEETING_CONNECTORS,
        ...((await readSetting<Partial<MeetingConnectorConfig> | null>(CONNECTOR_KEY, null)) ?? {}),
      };
      const rawIce = Array.isArray(body.inhouseIceServers) ? body.inhouseIceServers : cur.inhouseIceServers;
      const cleanIce = rawIce
        .filter((x): x is { urls: string; username?: string; credential?: string } => Boolean(x && typeof x.urls === 'string' && /^(stuns?|turns?):/i.test(x.urls.trim())))
        .slice(0, 8)
        .map((x) => ({
          urls: x.urls.trim().slice(0, 200),
          username: x.username ? String(x.username).slice(0, 120) : undefined,
          credential: x.credential ? String(x.credential).slice(0, 200) : undefined,
        }));

      const next: MeetingConnectorConfig = {
        inhouseLanOnly: typeof body.inhouseLanOnly === 'boolean' ? body.inhouseLanOnly : cur.inhouseLanOnly,
        inhouseIceServers: cleanIce.length > 0 ? cleanIce : DEFAULT_MEETING_CONNECTORS.inhouseIceServers,
        googleMeetDefaultUrl:
          typeof body.googleMeetDefaultUrl === 'string'
            ? sanitizeExternalMeetingUrl(body.googleMeetDefaultUrl, 'google_meet')
            : cur.googleMeetDefaultUrl,
        googleWorkspaceDomain:
          typeof body.googleWorkspaceDomain === 'string'
            ? body.googleWorkspaceDomain.trim().slice(0, 120)
            : cur.googleWorkspaceDomain,
        zoomPersonalRoomUrl:
          typeof body.zoomPersonalRoomUrl === 'string'
            ? sanitizeExternalMeetingUrl(body.zoomPersonalRoomUrl, 'zoom')
            : cur.zoomPersonalRoomUrl,
        zoomDefaultPasscode:
          typeof body.zoomDefaultPasscode === 'string'
            ? body.zoomDefaultPasscode.trim().slice(0, 40)
            : cur.zoomDefaultPasscode,
        zoomAccountLabel:
          typeof body.zoomAccountLabel === 'string'
            ? body.zoomAccountLabel.trim().slice(0, 120)
            : cur.zoomAccountLabel,
      };
      await writeSetting(CONNECTOR_KEY, next, auth.user.id);
      return NextResponse.json({ ok: true, connectors: next });
    }

    if (action === 'create') {
      const provider: MeetingProvider =
        body.provider === 'google_meet' || body.provider === 'zoom' ? body.provider : 'inhouse';
      const kind: MeetingKind = body.kind === 'direct' ? 'direct' : 'team';
      const title =
        String(body.title ?? '').trim().slice(0, 140) ||
        (kind === 'direct' ? `Video Call with ${auth.user.name}` : `${auth.user.name}'s Team Video Meet`);
      const id = `meet_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const code = generateRoomCode();
      const now = new Date().toISOString();

      let externalUrl = '';
      if (provider === 'google_meet') {
        externalUrl = sanitizeExternalMeetingUrl(String(body.externalUrl ?? ''), 'google_meet') || 'https://meet.google.com/new';
      } else if (provider === 'zoom') {
        externalUrl = sanitizeExternalMeetingUrl(String(body.externalUrl ?? ''), 'zoom') || 'https://zoom.us/start/videomeeting';
      }

      const invitedUserIds = Array.isArray(body.invitedUserIds)
        ? [...new Set(body.invitedUserIds.map((x) => String(x).trim()).filter(Boolean))].slice(0, 40)
        : [];

      const room: MeetingRoom = {
        id,
        code,
        title,
        kind,
        provider,
        hostId: auth.user.id,
        hostName: auth.user.name,
        externalUrl: externalUrl || undefined,
        passcode: body.passcode ? String(body.passcode).trim().slice(0, 40) : undefined,
        scheduledFor: body.scheduledFor ? String(body.scheduledFor).trim().slice(0, 40) : undefined,
        notes: body.notes ? String(body.notes).trim().slice(0, 600) : undefined,
        status: body.scheduledFor ? 'scheduled' : 'live',
        invitedUserIds,
        activeParticipants: [],
        chat: [],
        createdAt: now,
        updatedAt: now,
      };

      await writeSetting(roomKey(id), room, auth.user.id);

      // Dispatch instant OS notifications to invited team members
      if (invitedUserIds.length > 0) {
        const db = await getSupabaseAdmin();
        const providerLabel =
          provider === 'google_meet' ? 'Google Meet' : provider === 'zoom' ? 'Zoom' : 'Betterway In-House Video';
        await Promise.all(
          invitedUserIds
            .filter((uid) => uid !== auth.user.id)
            .map((uid) =>
              db
                .from('notifications')
                .insert({
                  recipient_user_id: uid,
                  severity: 'info',
                  title: `${auth.user.name} invited you to ${title}`,
                  body: `${providerLabel} · Room ${code}`,
                  href: `/os/meetings?room=${encodeURIComponent(id)}`,
                })
                .then(() => undefined, () => undefined),
            ),
        );
      }

      return NextResponse.json({ ok: true, room }, { status: 201 });
    }

    if (action === 'end' || action === 'delete') {
      const roomId = String(body.roomId ?? '').trim();
      if (!roomId) return NextResponse.json({ error: 'roomId required' }, { status: 400 });
      return await withSharedLock(roomLockName(roomId), async () => {
        const existing = await readSetting<MeetingRoom | null>(roomKey(roomId), null);
        if (!existing) return NextResponse.json({ error: 'Meeting not found' }, { status: 404 });
        if (existing.hostId !== auth.user.id && auth.user.role !== 'OWNER') {
          return NextResponse.json({ error: `FORBIDDEN: Only the meeting host or Owner can ${action} this meeting.` }, { status: 403 });
        }
        await deleteSetting(signalKey(roomId)).catch(() => undefined);
        if (action === 'delete') {
          await deleteSetting(roomKey(roomId));
          return NextResponse.json({ ok: true });
        }
        const ended: MeetingRoom = {
          ...existing,
          status: 'ended',
          activeParticipants: [],
          updatedAt: new Date().toISOString(),
        };
        await writeSetting(roomKey(roomId), ended, auth.user.id);
        return NextResponse.json({ ok: true, room: ended });
      });
    }

    return NextResponse.json({ error: 'Unknown meetings action.' }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Meetings error' }, { status: 400 });
  }
}
