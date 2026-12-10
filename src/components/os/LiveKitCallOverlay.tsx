'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ConnectionState,
  Room,
  RoomEvent,
  Track,
  type RemoteParticipant,
  type RemoteTrack,
} from 'livekit-client';
import {
  AlertTriangle,
  Mic,
  MicOff,
  Monitor,
  Phone,
  PhoneCall,
  PhoneOff,
  Settings,
  Video,
  VideoOff,
  X,
} from '@/components/ui/icons';
import { onLivePing } from '@/lib/live/client';
import type { SessionUser } from '@/lib/domain/types';
import type { CallRecord } from '@/lib/calls/logic';

export interface StartLiveKitCallRequest {
  calleeId?: string;
  channel?: string;
  userIds?: string[];
  video: boolean;
}

const LIVEKIT_CALL_EVENT = 'bw:livekit-call';

/** Triggers a real LiveKit voice or video call from anywhere in Betterway OS Web. */
export function startLiveKitCall(req: StartLiveKitCallRequest): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<StartLiveKitCallRequest>(LIVEKIT_CALL_EVENT, { detail: req }));
}

interface LiveKitJoinPayload {
  url: string;
  token: string;
}

interface RemoteTile {
  sid: string;
  identity: string;
  name: string;
  videoTrack: RemoteTrack | null;
  audioMuted: boolean;
}

function isTerminal(status?: string): boolean {
  return Boolean(status && status !== 'ringing' && status !== 'accepted');
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function TrackVideo({ track, mirror = false }: { track: { attach: (el: HTMLMediaElement) => HTMLMediaElement; detach: (el: HTMLMediaElement) => HTMLMediaElement }; mirror?: boolean }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={mirror}
      className={`h-full w-full object-cover ${mirror ? '-scale-x-100' : ''}`}
    />
  );
}

function RemoteAudioSink({ room }: { room: Room | null }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!room || !container) return;
    const attached = new Map<string, HTMLMediaElement>();

    const attachAudio = (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio) return;
      const key = track.sid || track.mediaStreamTrack.id;
      if (attached.has(key)) return;
      const el = track.attach();
      el.autoplay = true;
      container.appendChild(el);
      attached.set(key, el);
    };

    const detachAudio = (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio) return;
      const key = track.sid || track.mediaStreamTrack.id;
      const el = attached.get(key);
      if (el) {
        track.detach(el);
        el.remove();
        attached.delete(key);
      }
    };

    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.audioTrackPublications.values()) {
        if (pub.track && pub.isSubscribed) attachAudio(pub.track);
      }
    }

    room.on(RoomEvent.TrackSubscribed, attachAudio);
    room.on(RoomEvent.TrackUnsubscribed, detachAudio);

    return () => {
      room.off(RoomEvent.TrackSubscribed, attachAudio);
      room.off(RoomEvent.TrackUnsubscribed, detachAudio);
      for (const el of attached.values()) el.remove();
      attached.clear();
    };
  }, [room]);

  return <div ref={containerRef} className="hidden" aria-hidden="true" />;
}

export function LiveKitCallOverlay({
  user,
  onToast,
}: {
  user: SessionUser | null;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [call, setCall] = useState<CallRecord | null>(null);
  const [livekit, setLivekit] = useState<LiveKitJoinPayload | null>(null);
  const [unconfiguredNotice, setUnconfiguredNotice] = useState(false);
  const [connState, setConnState] = useState<'idle' | 'connecting' | 'connected' | 'reconnecting' | 'failed'>('idle');
  const [connError, setConnError] = useState('');
  const [remoteTiles, setRemoteTiles] = useState<RemoteTile[]>([]);
  const [localVideoTrack, setLocalVideoTrack] = useState<{ attach: (el: HTMLMediaElement) => HTMLMediaElement; detach: (el: HTMLMediaElement) => HTMLMediaElement } | null>(null);
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const roomRef = useRef<Room | null>(null);
  const connectedRoomIdRef = useRef<string | null>(null);
  const activeCallIdRef = useRef<string | null>(null);
  activeCallIdRef.current = call?.id ?? null;

  const disconnectRoom = useCallback(async () => {
    const r = roomRef.current;
    roomRef.current = null;
    connectedRoomIdRef.current = null;
    setRemoteTiles([]);
    setLocalVideoTrack(null);
    setMuted(false);
    setVideoOff(false);
    setScreenSharing(false);
    setConnState('idle');
    setConnError('');
    if (r) {
      await r.disconnect().catch(() => undefined);
    }
  }, []);

  const syncParticipants = useCallback((room: Room) => {
    const tiles: RemoteTile[] = [];
    for (const p of room.remoteParticipants.values()) {
      const camPub = p.getTrackPublication(Track.Source.Camera);
      const screenPub = p.getTrackPublication(Track.Source.ScreenShare);
      const micPub = p.getTrackPublication(Track.Source.Microphone);
      const preferred =
        screenPub?.track && !screenPub.isMuted
          ? screenPub.track
          : camPub?.track && !camPub.isMuted
            ? camPub.track
            : null;
      tiles.push({
        sid: p.sid,
        identity: p.identity,
        name: (p as RemoteParticipant).name || p.identity,
        videoTrack: preferred as RemoteTrack | null,
        audioMuted: Boolean(micPub?.isMuted),
      });
    }
    setRemoteTiles(tiles);
    const localCam = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track ?? null;
    setLocalVideoTrack(localCam && !room.localParticipant.getTrackPublication(Track.Source.Camera)?.isMuted ? localCam : null);
  }, []);

  const connectToLiveKit = useCallback(
    async (c: CallRecord, lk: LiveKitJoinPayload) => {
      if (connectedRoomIdRef.current === c.roomId && roomRef.current) return;
      await disconnectRoom();
      connectedRoomIdRef.current = c.roomId;
      setConnState('connecting');
      setConnError('');
      setUnconfiguredNotice(false);

      const room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;

      const onUpdate = () => {
        if (roomRef.current !== room) return;
        syncParticipants(room);
        if (room.state === ConnectionState.Reconnecting || room.state === ConnectionState.SignalReconnecting) {
          setConnState('reconnecting');
        } else if (room.state === ConnectionState.Connected) {
          setConnState('connected');
        }
      };

      room
        .on(RoomEvent.ParticipantConnected, onUpdate)
        .on(RoomEvent.ParticipantDisconnected, onUpdate)
        .on(RoomEvent.TrackSubscribed, onUpdate)
        .on(RoomEvent.TrackUnsubscribed, onUpdate)
        .on(RoomEvent.TrackMuted, onUpdate)
        .on(RoomEvent.TrackUnmuted, onUpdate)
        .on(RoomEvent.LocalTrackPublished, onUpdate)
        .on(RoomEvent.LocalTrackUnpublished, onUpdate)
        .on(RoomEvent.Reconnecting, () => setConnState('reconnecting'))
        .on(RoomEvent.Reconnected, onUpdate)
        .on(RoomEvent.Disconnected, () => {
          if (roomRef.current === room) setConnState('failed');
        });

      try {
        await room.connect(lk.url, lk.token);
        if (roomRef.current !== room) {
          await room.disconnect().catch(() => undefined);
          return;
        }
        await room.localParticipant.setMicrophoneEnabled(true);
        if (c.video) {
          await room.localParticipant.setCameraEnabled(true);
        } else {
          setVideoOff(true);
        }
        setConnState('connected');
        syncParticipants(room);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to connect to LiveKit server.';
        setConnState('failed');
        setConnError(msg);
      }
    },
    [disconnectRoom, syncParticipants],
  );

  const pollCall = useCallback(
    async (explicitId?: string | null) => {
      if (!user) return;
      const targetId = explicitId ?? activeCallIdRef.current;
      const url = targetId ? `/api/v1/calls?id=${encodeURIComponent(targetId)}` : '/api/v1/calls';
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          call: CallRecord | null;
          livekit?: LiveKitJoinPayload | null;
        };
        if (!data.call) {
          if (targetId) {
            await disconnectRoom();
            setCall(null);
            setLivekit(null);
          }
          return;
        }
        if (isTerminal(data.call.status)) {
          await disconnectRoom();
          setCall(null);
          setLivekit(null);
          setUnconfiguredNotice(false);
          return;
        }
        setCall(data.call);
        if (data.livekit) setLivekit(data.livekit);
      } catch {
        /* ignore transient network errors */
      }
    },
    [user, disconnectRoom],
  );

  // Listen for outgoing calls started from Inside Chat or other pages
  useEffect(() => {
    if (!user) return;
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<StartLiveKitCallRequest>).detail;
      if (!detail) return;
      void (async () => {
        try {
          const res = await fetch('/api/v1/calls', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'start',
              video: detail.video,
              ...(detail.calleeId ? { calleeId: detail.calleeId } : {}),
              ...(detail.channel ? { channel: detail.channel } : {}),
              ...(detail.userIds ? { userIds: detail.userIds } : {}),
            }),
          });
          const data = (await res.json()) as {
            call?: CallRecord;
            livekit?: LiveKitJoinPayload | null;
            error?: string;
          };
          if (!res.ok || !data.call) {
            onToast(data.error || 'Could not start call', 'err');
            return;
          }
          setCall(data.call);
          setLivekit(data.livekit ?? null);
          if (!data.livekit) {
            setUnconfiguredNotice(true);
            onToast('LiveKit server is not connected yet. Configure it in Settings → LiveKit Real Calling.', 'info');
          }
        } catch (err: unknown) {
          onToast(err instanceof Error ? err.message : 'Could not start call', 'err');
        }
      })();
    };
    window.addEventListener(LIVEKIT_CALL_EVENT, handler);
    return () => window.removeEventListener(LIVEKIT_CALL_EVENT, handler);
  }, [user, onToast]);

  const activeCallId = call?.id ?? null;
  const activeCallStatus = call?.status ?? null;
  const hasActiveCall = Boolean(activeCallId);

  // Listen for live call pings + initial check once per user session
  useEffect(() => {
    if (!user) return;
    void pollCall(null);
    const off = onLivePing((p) => {
      if (p.event === 'call') void pollCall(typeof p.callId === 'string' ? p.callId : null);
    });
    return () => {
      off();
    };
  }, [user, pollCall]);

  // Fallback poll interval without re-triggering on every call object identity change
  useEffect(() => {
    if (!user) return;
    const interval = setInterval(() => void pollCall(), hasActiveCall ? 3_000 : 12_000);
    return () => clearInterval(interval);
  }, [user, hasActiveCall, pollCall]);

  // Timer tick while call is active
  useEffect(() => {
    if (!activeCallId || isTerminal(activeCallStatus ?? undefined)) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(id);
  }, [activeCallId, activeCallStatus]);

  // Auto-join LiveKit room once user is in the call and we have a token
  const isCaller = Boolean(call && user && call.callerId === user.id);
  const inCall = Boolean(
    call &&
      user &&
      (call.group ? call.group.joined.includes(user.id) : isCaller || call.status === 'accepted'),
  );
  const incoming = Boolean(
    call &&
      user &&
      !isTerminal(call.status) &&
      (call.group ? !inCall && !call.group.declined.includes(user.id) : call.status === 'ringing' && !isCaller),
  );

  useEffect(() => {
    if (call && inCall && livekit) {
      void connectToLiveKit(call, livekit);
    } else if (call && inCall && !livekit) {
      setUnconfiguredNotice(true);
    }
  }, [call, inCall, livekit, connectToLiveKit]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      void disconnectRoom();
    };
  }, [disconnectRoom]);

  const sendAction = async (action: 'accept' | 'decline' | 'end') => {
    if (!call) return;
    try {
      const res = await fetch('/api/v1/calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, callId: call.id }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        call?: CallRecord;
        livekit?: LiveKitJoinPayload | null;
      };
      if (action === 'end' || action === 'decline') {
        await disconnectRoom();
        setCall(null);
        setLivekit(null);
        setUnconfiguredNotice(false);
        return;
      }
      if (data.call) setCall(data.call);
      if (data.livekit) {
        setLivekit(data.livekit);
        setUnconfiguredNotice(false);
      } else {
        setUnconfiguredNotice(true);
      }
    } catch {
      if (action !== 'accept') {
        await disconnectRoom();
        setCall(null);
        setLivekit(null);
      }
    }
  };

  const toggleMute = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !muted;
    await room.localParticipant.setMicrophoneEnabled(!next).catch(() => undefined);
    setMuted(next);
  };

  const toggleVideo = async () => {
    const room = roomRef.current;
    if (!room) return;
    const nextOff = !videoOff;
    await room.localParticipant.setCameraEnabled(!nextOff).catch(() => undefined);
    setVideoOff(nextOff);
    syncParticipants(room);
  };

  const toggleScreenShare = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !screenSharing;
    try {
      await room.localParticipant.setScreenShareEnabled(next);
      setScreenSharing(next);
    } catch {
      setScreenSharing(false);
    }
  };

  if (!user || !call) return null;

  const peerLabel = call.group
    ? call.group.title
    : isCaller
      ? call.calleeName
      : call.callerName;

  // 1. Incoming Call Ring Card (top-right floating banner, mobile-safe)
  if (incoming) {
    return (
      <div className="fixed inset-x-3 sm:inset-x-auto sm:end-5 top-[68px] z-[135] sm:w-[360px] rounded-2xl bg-[#070E1A] text-white border border-[#D7B158]/50 shadow-2xl p-4 space-y-3 no-print">
        <div className="flex items-center gap-3">
          <div className="size-11 rounded-2xl bg-[#0E6954] text-white flex items-center justify-center shrink-0">
            {call.video ? <Video size={20} /> : <PhoneCall size={20} />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#D7B158]">
              Incoming LiveKit {call.group ? 'Group ' : ''}
              {call.video ? 'Video' : 'Voice'} Call
            </div>
            <div className="font-display font-extrabold text-sm truncate">{peerLabel}</div>
            <div className="text-[11px] text-slate-300 truncate">From {call.callerName}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void sendAction('decline')}
            className="flex-1 h-9 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <PhoneOff size={14} /> Decline
          </button>
          <button
            type="button"
            onClick={() => void sendAction('accept')}
            className="flex-1 h-9 rounded-full bg-[#0E6954] hover:bg-[#179373] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {call.video ? <Video size={14} /> : <Phone size={14} />} Answer
          </button>
        </div>
      </div>
    );
  }

  // 2. Active Call Modal / Dock
  const statusLabel = unconfiguredNotice
    ? 'LiveKit server not configured'
    : connState === 'failed'
      ? connError || 'Connection failed'
      : connState === 'reconnecting'
        ? 'Reconnecting to LiveKit…'
        : call.status === 'ringing' && remoteTiles.length === 0
          ? 'Ringing…'
          : call.answeredAt
            ? formatTimer((now - Date.parse(call.answeredAt)) / 1000)
            : connState === 'connected'
              ? 'Connected · Waiting for teammate'
              : 'Connecting to LiveKit…';

  return (
    <div className="fixed inset-0 z-[135] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 no-print">
      <RemoteAudioSink room={roomRef.current} />
      <div className="w-full max-w-3xl rounded-3xl bg-[#070E1A] text-white border border-[#D7B158]/35 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#D7B158] flex items-center gap-1.5">
              <span className={`size-2 rounded-full ${connState === 'connected' ? 'bg-[#179373]' : 'bg-[#D7B158]'}`} />
              LiveKit Real-Time {call.video ? 'Video' : 'Voice'} · {call.group ? 'Desk Group' : 'Direct'}
            </div>
            <div className="font-display font-extrabold text-base truncate">{peerLabel}</div>
            <div className="text-xs text-slate-300 truncate">{statusLabel}</div>
          </div>
          <button
            type="button"
            onClick={() => void sendAction('end')}
            className="size-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
            aria-label="End call"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body / Stage */}
        <div className="flex-1 overflow-y-auto p-5 flex flex-col items-center justify-center min-h-[260px] gap-4">
          {unconfiguredNotice ? (
            <div className="max-w-md text-center space-y-3 bg-white/5 border border-[#D7B158]/30 rounded-2xl p-5">
              <AlertTriangle size={28} className="text-[#D7B158] mx-auto" />
              <div className="font-display font-extrabold text-sm">Connect LiveKit to enable live audio &amp; video</div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Add your LiveKit Cloud (<code>wss://…livekit.cloud</code>) or self-hosted LiveKit URL, API Key, and API Secret in <strong>Settings → LiveKit Real Calling</strong>, click <strong>Test Connection</strong>, and all Web &amp; Mobile calls go live instantly.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Link
                  href="/os/settings#livekit"
                  onClick={() => void sendAction('end')}
                  className="px-4 py-2 rounded-full bg-[#D7B158] text-[#070E1A] text-xs font-extrabold inline-flex items-center gap-1.5 no-underline"
                >
                  <Settings size={13} /> Open LiveKit Settings
                </Link>
              </div>
            </div>
          ) : connState === 'failed' ? (
            <div className="max-w-md text-center space-y-2 bg-red-950/50 border border-red-500/40 rounded-2xl p-5">
              <AlertTriangle size={24} className="text-red-400 mx-auto" />
              <div className="font-bold text-sm">Could not connect to LiveKit</div>
              <p className="text-xs text-red-200">{connError || 'Check camera/microphone permissions and LiveKit server settings.'}</p>
            </div>
          ) : remoteTiles.length > 0 ? (
            <div className={`w-full grid gap-3 ${remoteTiles.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
              {remoteTiles.map((tile) => (
                <div
                  key={tile.sid}
                  className="relative aspect-video rounded-2xl overflow-hidden bg-[#0c1c28] border border-white/10 flex items-center justify-center"
                >
                  {tile.videoTrack ? (
                    <TrackVideo track={tile.videoTrack} />
                  ) : (
                    <div className="flex flex-col items-center gap-2">
                      <div className="size-16 rounded-full bg-gradient-to-br from-[#0E6954] to-[#D7B158] flex items-center justify-center text-white font-display font-extrabold text-xl">
                        {tile.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="text-sm font-bold">{tile.name}</div>
                    </div>
                  )}
                  <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full bg-black/60 text-[11px] font-semibold">
                      {tile.name}
                    </span>
                    {tile.audioMuted && (
                      <span className="size-6 rounded-full bg-red-600 flex items-center justify-center">
                        <MicOff size={12} />
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <div className="size-20 rounded-full bg-gradient-to-br from-[#0E6954] to-[#D7B158] flex items-center justify-center text-white font-display font-extrabold text-2xl shadow-lg">
                {peerLabel.slice(0, 2).toUpperCase()}
              </div>
              <div className="font-display font-extrabold text-lg">{peerLabel}</div>
              <div className="text-xs text-slate-300">{statusLabel}</div>
            </div>
          )}

          {localVideoTrack && !videoOff && (
            <div className="w-40 aspect-video rounded-xl overflow-hidden border border-[#D7B158]/50 bg-black self-end">
              <TrackVideo track={localVideoTrack} mirror />
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="px-5 py-4 border-t border-white/10 flex flex-wrap items-center justify-center gap-2.5">
          {!unconfiguredNotice && (
            <>
              <button
                type="button"
                onClick={() => void toggleMute()}
                className={`h-10 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  muted ? 'bg-white text-[#070E1A]' : 'bg-white/12 hover:bg-white/20 text-white'
                }`}
              >
                {muted ? <MicOff size={15} /> : <Mic size={15} />}
                {muted ? 'Unmute' : 'Mute'}
              </button>
              <button
                type="button"
                onClick={() => void toggleVideo()}
                className={`h-10 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  !videoOff ? 'bg-white text-[#070E1A]' : 'bg-white/12 hover:bg-white/20 text-white'
                }`}
              >
                {videoOff ? <VideoOff size={15} /> : <Video size={15} />}
                {videoOff ? 'Camera Off' : 'Camera On'}
              </button>
              <button
                type="button"
                onClick={() => void toggleScreenShare()}
                className={`h-10 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  screenSharing ? 'bg-[#D7B158] text-[#070E1A]' : 'bg-white/12 hover:bg-white/20 text-white'
                }`}
              >
                <Monitor size={15} />
                {screenSharing ? 'Stop Share' : 'Share Screen'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void sendAction('end')}
            className="h-10 px-5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <PhoneOff size={15} />
            {call.group ? 'Leave Call' : 'End Call'}
          </button>
        </div>
      </div>
    </div>
  );
}
