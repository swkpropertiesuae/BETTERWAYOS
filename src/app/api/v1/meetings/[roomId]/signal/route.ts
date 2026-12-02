import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { readSetting, writeSetting } from '@/lib/office/store';
import type { MeetingParticipant, MeetingRoom, WebRtcSignalEnvelope } from '@/lib/meetings/types';

const roomKey = (id: string) => `office:meetings:${id.replace(/[^\w-]/g, '').slice(0, 64)}`;
const signalKey = (id: string) => `office:meeting_signals:${id.replace(/[^\w-]/g, '').slice(0, 64)}`;
const STALE_PEER_MS = 22_000;
const STALE_SIGNAL_MS = 60_000;

export async function GET(req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const { roomId } = await ctx.params;
  const peerId = new URL(req.url).searchParams.get('peerId')?.trim() || '';
  const room = await readSetting<MeetingRoom | null>(roomKey(roomId), null);
  if (!room) return NextResponse.json({ error: 'Meeting room not found.' }, { status: 404 });

  const now = Date.now();
  const activeParticipants = (room.activeParticipants ?? []).filter(
    (p) => now - new Date(p.lastSeenAt).getTime() < STALE_PEER_MS,
  );

  // Pull & consume pending WebRTC signaling messages for this peer
  let signals: WebRtcSignalEnvelope[] = [];
  if (peerId) {
    const queue = await readSetting<WebRtcSignalEnvelope[]>(signalKey(roomId), []);
    const fresh = queue.filter((s) => now - new Date(s.at).getTime() < STALE_SIGNAL_MS);
    signals = fresh.filter((s) => s.toPeerId === peerId);
    const remaining = fresh.filter((s) => s.toPeerId !== peerId);
    if (signals.length > 0 || remaining.length !== queue.length) {
      await writeSetting(signalKey(roomId), remaining.slice(-200), auth.user.id);
    }
  }

  return NextResponse.json({
    room: { ...room, activeParticipants },
    signals,
  });
}

export async function POST(req: Request, ctx: { params: Promise<{ roomId: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const { roomId } = await ctx.params;
  const room = await readSetting<MeetingRoom | null>(roomKey(roomId), null);
  if (!room) return NextResponse.json({ error: 'Meeting room not found.' }, { status: 404 });

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action ?? 'heartbeat');
    const peerId = String(body.peerId ?? '').replace(/[^\w-]/g, '').slice(0, 64);
    const nowIso = new Date().toISOString();
    const now = Date.now();

    if (action === 'join' || action === 'heartbeat' || action === 'state') {
      if (!peerId) return NextResponse.json({ error: 'peerId required' }, { status: 400 });
      const active = (room.activeParticipants ?? []).filter(
        (p) => p.peerId !== peerId && now - new Date(p.lastSeenAt).getTime() < STALE_PEER_MS,
      );
      const prev = (room.activeParticipants ?? []).find((p) => p.peerId === peerId);
      const updatedPeer: MeetingParticipant = {
        peerId,
        userId: auth.user.id,
        name: auth.user.name,
        designation: auth.user.designation || auth.user.role,
        audioMuted: typeof body.audioMuted === 'boolean' ? body.audioMuted : (prev?.audioMuted ?? false),
        videoOff: typeof body.videoOff === 'boolean' ? body.videoOff : (prev?.videoOff ?? false),
        screenSharing: typeof body.screenSharing === 'boolean' ? body.screenSharing : (prev?.screenSharing ?? false),
        handRaised: typeof body.handRaised === 'boolean' ? body.handRaised : (prev?.handRaised ?? false),
        joinedAt: prev?.joinedAt ?? nowIso,
        lastSeenAt: nowIso,
      };
      const nextRoom: MeetingRoom = {
        ...room,
        status: 'live',
        activeParticipants: [...active, updatedPeer],
        updatedAt: nowIso,
      };
      await writeSetting(roomKey(roomId), nextRoom, auth.user.id);
      return NextResponse.json({ ok: true, activeParticipants: nextRoom.activeParticipants });
    }

    if (action === 'leave') {
      const nextRoom: MeetingRoom = {
        ...room,
        activeParticipants: (room.activeParticipants ?? []).filter((p) => p.peerId !== peerId),
        updatedAt: nowIso,
      };
      await writeSetting(roomKey(roomId), nextRoom, auth.user.id);
      return NextResponse.json({ ok: true });
    }

    if (action === 'signal') {
      const toPeerId = String(body.toPeerId ?? '').replace(/[^\w-]/g, '').slice(0, 64);
      const sigType = body.type === 'offer' || body.type === 'answer' || body.type === 'ice' ? body.type : null;
      if (!peerId || !toPeerId || !sigType) {
        return NextResponse.json({ error: 'peerId, toPeerId, and valid signal type required' }, { status: 400 });
      }
      const queue = await readSetting<WebRtcSignalEnvelope[]>(signalKey(roomId), []);
      const fresh = queue.filter((s) => now - new Date(s.at).getTime() < STALE_SIGNAL_MS);
      const env: WebRtcSignalEnvelope = {
        id: `sig_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
        fromPeerId: peerId,
        fromUserId: auth.user.id,
        fromName: auth.user.name,
        toPeerId,
        type: sigType,
        payload: body.payload,
        at: nowIso,
      };
      await writeSetting(signalKey(roomId), [...fresh.slice(-199), env], auth.user.id);
      return NextResponse.json({ ok: true });
    }

    if (action === 'chat') {
      const text = String(body.text ?? '').trim().slice(0, 800);
      if (!text) return NextResponse.json({ error: 'Message text required' }, { status: 400 });
      const msg = {
        id: `mchat_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
        senderId: auth.user.id,
        senderName: auth.user.name,
        text,
        sentAt: nowIso,
      };
      const nextRoom: MeetingRoom = {
        ...room,
        chat: [...(room.chat ?? []).slice(-99), msg],
        updatedAt: nowIso,
      };
      await writeSetting(roomKey(roomId), nextRoom, auth.user.id);
      return NextResponse.json({ ok: true, message: msg });
    }

    return NextResponse.json({ error: 'Unknown signaling action.' }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Signal error' }, { status: 400 });
  }
}
