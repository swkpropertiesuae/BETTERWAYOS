'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Hand,
  Link2,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Plus,
  ScreenShare,
  Send,
  Settings2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Wifi,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { PageHeader, StatusPill } from '@/components/os/UiKit';
import {
  DEFAULT_MEETING_CONNECTORS,
  type MeetingConnectorConfig,
  type MeetingParticipant,
  type MeetingRoom,
  type WebRtcSignalEnvelope,
} from '@/lib/meetings/types';

interface StaffOption {
  id: string;
  name: string;
  designation: string;
  department: string;
  email: string;
}

function RemoteVideoTile({
  participant,
  stream,
}: {
  participant: MeetingParticipant;
  stream: MediaStream | null;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <div className="relative aspect-video overflow-hidden rounded-[20px] border border-white/15 bg-[#0a2921] shadow-lg flex items-center justify-center">
      {stream && !participant.videoOff ? (
        <video ref={videoRef} autoPlay playsInline className="h-full w-full object-cover" />
      ) : (
        <div className="flex flex-col items-center gap-2 text-center px-4">
          <div className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-[#179373] to-[#D7B158] text-white font-display text-xl font-extrabold shadow-md">
            {participant.name
              .split(' ')
              .map((w) => w[0])
              .slice(0, 2)
              .join('')
              .toUpperCase()}
          </div>
          <div className="text-sm font-bold text-white">{participant.name}</div>
          <div className="text-[11px] text-[#9be4cd]">{participant.designation}</div>
        </div>
      )}
      <div className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 backdrop-blur-md px-2.5 py-1 text-[11px] font-semibold text-white">
          <span className="size-1.5 rounded-full bg-[#179373]" />
          {participant.name}
          {participant.screenSharing && ' · Presenting'}
        </span>
        <div className="flex items-center gap-1">
          {participant.handRaised && (
            <span className="rounded-full bg-[#D4AE52] px-2 py-0.5 text-[10px] font-bold text-[#053B2E]">✋ Hand</span>
          )}
          {participant.audioMuted && (
            <span className="grid size-6 place-items-center rounded-full bg-red-600/90 text-white">
              <MicOff size={12} />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export default function MeetingsPage() {
  const { user, toast } = useOs();
  const router = useRouter();
  const sp = useSearchParams();
  const initialRoomId = sp?.get('room') || '';

  const [tab, setTab] = useState<'inhouse' | 'connectors' | 'rooms'>('inhouse');
  const [rooms, setRooms] = useState<MeetingRoom[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [connectors, setConnectors] = useState<MeetingConnectorConfig>(DEFAULT_MEETING_CONNECTORS);
  const [busy, setBusy] = useState(false);

  // Create room composer
  const [newTitle, setNewTitle] = useState('');
  const [newKind, setNewKind] = useState<'team' | 'direct'>('team');
  const [newProvider, setNewProvider] = useState<'inhouse' | 'google_meet' | 'zoom'>('inhouse');
  const [newExternalUrl, setNewExternalUrl] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [newScheduledFor, setNewScheduledFor] = useState('');
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);

  // Active in-house WebRTC call state
  const [activeRoom, setActiveRoom] = useState<MeetingRoom | null>(null);
  const autoJoinedRoomRef = useRef<string | null>(null);
  const [peerId] = useState(() => `peer_${Math.random().toString(36).slice(2, 10)}`);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [mediaNotice, setMediaNotice] = useState('');
  const [chatText, setChatText] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [elapsedSec, setElapsedSec] = useState(0);

  // Connector editor drafts
  const [lanOnlyDraft, setLanOnlyDraft] = useState(false);
  const [stunUrlDraft, setStunUrlDraft] = useState('stun:stun.l.google.com:19302');
  const [turnUrlDraft, setTurnUrlDraft] = useState('');
  const [turnUserDraft, setTurnUserDraft] = useState('');
  const [turnPassDraft, setTurnPassDraft] = useState('');
  const [gmeetDraft, setGmeetDraft] = useState('');
  const [gdomainDraft, setGdomainDraft] = useState('betterwaymortgages.com');
  const [zoomUrlDraft, setZoomUrlDraft] = useState('');
  const [zoomPassDraft, setZoomPassDraft] = useState('');

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const activeRoomIdRef = useRef<string | null>(null);
  const autoJoinedRef = useRef<string | null>(null);

  const loadRooms = useCallback(async () => {
    const res = await fetch('/api/v1/meetings', { cache: 'no-store' });
    if (!res.ok) return;
    const data = (await res.json()) as {
      rooms: MeetingRoom[];
      connectors: MeetingConnectorConfig;
      staff: StaffOption[];
    };
    setRooms(data.rooms ?? []);
    setStaff(data.staff ?? []);
    if (data.connectors) {
      setConnectors(data.connectors);
      setLanOnlyDraft(Boolean(data.connectors.inhouseLanOnly));
      setStunUrlDraft(data.connectors.inhouseIceServers?.[0]?.urls ?? 'stun:stun.l.google.com:19302');
      setTurnUrlDraft(data.connectors.inhouseIceServers?.[1]?.urls?.startsWith('turn') ? data.connectors.inhouseIceServers[1].urls : '');
      setTurnUserDraft(data.connectors.inhouseIceServers?.[1]?.username ?? '');
      setTurnPassDraft(data.connectors.inhouseIceServers?.[1]?.credential ?? '');
      setGmeetDraft(data.connectors.googleMeetDefaultUrl ?? '');
      setGdomainDraft(data.connectors.googleWorkspaceDomain ?? 'betterwaymortgages.com');
      setZoomUrlDraft(data.connectors.zoomPersonalRoomUrl ?? '');
      setZoomPassDraft(data.connectors.zoomDefaultPasscode ?? '');
    }
  }, []);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  const sendSignal = useCallback(
    async (roomId: string, toPeerId: string, type: 'offer' | 'answer' | 'ice', payload: unknown) => {
      await fetch(`/api/v1/meetings/${encodeURIComponent(roomId)}/signal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'signal', peerId, toPeerId, type, payload }),
      }).catch(() => undefined);
    },
    [peerId],
  );

  const getIceConfig = useCallback((): RTCConfiguration => {
    if (connectors.inhouseLanOnly) return { iceServers: [] };
    return {
      iceServers:
        connectors.inhouseIceServers?.length > 0
          ? connectors.inhouseIceServers
          : DEFAULT_MEETING_CONNECTORS.inhouseIceServers,
    };
  }, [connectors]);

  const ensurePeerConnection = useCallback(
    (roomId: string, remotePeerId: string): RTCPeerConnection => {
      const existing = pcsRef.current.get(remotePeerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(getIceConfig());
      pcsRef.current.set(remotePeerId, pc);

      const stream = localStreamRef.current;
      if (stream) {
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          void sendSignal(roomId, remotePeerId, 'ice', ev.candidate.toJSON());
        }
      };

      pc.ontrack = (ev) => {
        const remote = ev.streams[0];
        if (remote) {
          setRemoteStreams((prev) => ({ ...prev, [remotePeerId]: remote }));
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          pcsRef.current.delete(remotePeerId);
          setRemoteStreams((prev) => {
            const next = { ...prev };
            delete next[remotePeerId];
            return next;
          });
        }
      };

      return pc;
    },
    [getIceConfig, sendSignal],
  );

  const cleanupCall = useCallback(
    async (clearQuery = true) => {
      const rid = activeRoomIdRef.current;
      activeRoomIdRef.current = null;
      pcsRef.current.forEach((pc) => pc.close());
      pcsRef.current.clear();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setRemoteStreams({});
      setScreenSharing(false);
      setActiveRoom(null);
      setElapsedSec(0);
      if (clearQuery && typeof window !== 'undefined' && window.location.search.includes('room=')) {
        router.replace('/os/meetings', { scroll: false });
      }
      if (rid) {
        await fetch(`/api/v1/meetings/${encodeURIComponent(rid)}/signal`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'leave', peerId }),
        }).catch(() => undefined);
        void loadRooms();
      }
    },
    [peerId, loadRooms, router],
  );

  useEffect(() => {
    return () => {
      void cleanupCall(false);
    };
  }, [cleanupCall]);

  const joinInhouseRoom = useCallback(
    async (room: MeetingRoom) => {
      if (room.provider !== 'inhouse') {
        if (room.externalUrl) window.open(room.externalUrl, '_blank', 'noopener,noreferrer');
        return;
      }
      await cleanupCall(false);
      setMediaNotice('');
      setAudioMuted(false);
      setVideoOff(false);
      setHandRaised(false);

      // Acquire camera/mic if available on this device (graceful fallback to avatar/chat mode)
      try {
        if (navigator.mediaDevices?.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
          localStreamRef.current = stream;
          if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        } else {
          setVideoOff(true);
          setMediaNotice('Joined in audio/chat mode (browser media devices unavailable).');
        }
      } catch {
        setVideoOff(true);
        setMediaNotice('Camera/microphone permission unavailable — joined in Avatar & Screen-Share mode.');
      }

      activeRoomIdRef.current = room.id;
      setActiveRoom(room);
      setTab('inhouse');

      await fetch(`/api/v1/meetings/${encodeURIComponent(room.id)}/signal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'join',
          peerId,
          audioMuted: false,
          videoOff: !localStreamRef.current,
          screenSharing: false,
          handRaised: false,
        }),
      }).catch(() => undefined);
    },
    [cleanupCall, peerId],
  );

  const activeRoomId = activeRoom?.id ?? null;

  // Auto-join room from ?room=<id> notification link (once per room id so leaving never loops)
  useEffect(() => {
    if (!initialRoomId || activeRoomId || rooms.length === 0) return;
    if (autoJoinedRoomRef.current === initialRoomId) return; // one attempt per link; no retry loop on failure
    const target = rooms.find((r) => r.id === initialRoomId);
    if (target && target.provider === 'inhouse') {
      autoJoinedRoomRef.current = initialRoomId;
      void joinInhouseRoom(target);
    }
  }, [initialRoomId, rooms, activeRoomId, joinInhouseRoom]);

  const mediaFlagsRef = useRef({ audioMuted, videoOff, screenSharing, handRaised });
  useEffect(() => {
    mediaFlagsRef.current = { audioMuted, videoOff, screenSharing, handRaised };
  }, [audioMuted, videoOff, screenSharing, handRaised]);

  // Attach local stream to video element when mounted (never clobber active screen share)
  useEffect(() => {
    if (activeRoomId && !screenSharing && localVideoRef.current && localStreamRef.current) {
      if (localVideoRef.current.srcObject !== localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
    }
  }, [activeRoomId, videoOff, screenSharing]);

  // Call timer (keyed on activeRoomId so 2.5s presence refreshes do not reset the 1s interval)
  useEffect(() => {
    if (!activeRoomId) return;
    const iv = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(iv);
  }, [activeRoomId]);

  // WebRTC Signaling & Presence Poll Loop (every 2.5s while in a call)
  useEffect(() => {
    if (!activeRoomId) return;
    const roomId = activeRoomId;
    let alive = true;
    let inFlight = false;

    const tick = async () => {
      if (!alive || inFlight || activeRoomIdRef.current !== roomId) return;
      inFlight = true;
      try {
        const flags = mediaFlagsRef.current;
        // 1. Heartbeat our presence
        await fetch(`/api/v1/meetings/${encodeURIComponent(roomId)}/signal`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'heartbeat',
            peerId,
            audioMuted: flags.audioMuted,
            videoOff: flags.videoOff,
            screenSharing: flags.screenSharing,
            handRaised: flags.handRaised,
          }),
        });

        // 2. Pull peers + queued WebRTC offers/answers/ICE + chat
        const res = await fetch(
          `/api/v1/meetings/${encodeURIComponent(roomId)}/signal?peerId=${encodeURIComponent(peerId)}`,
          { cache: 'no-store' },
        );
        if (!res.ok || !alive) return;
        const data = (await res.json()) as { room: MeetingRoom; signals: WebRtcSignalEnvelope[] };
        setActiveRoom(data.room);

        // Initiate WebRTC offers toward peers with lexicographically greater peerId (prevents glare)
        for (const p of data.room.activeParticipants ?? []) {
          if (p.peerId === peerId) continue;
          if (!pcsRef.current.has(p.peerId) && peerId < p.peerId) {
            const pc = ensurePeerConnection(roomId, p.peerId);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await sendSignal(roomId, p.peerId, 'offer', offer);
          }
        }

        // Handle incoming WebRTC signals
        for (const sig of data.signals ?? []) {
          const pc = ensurePeerConnection(roomId, sig.fromPeerId);
          if (sig.type === 'offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await sendSignal(roomId, sig.fromPeerId, 'answer', answer);
          } else if (sig.type === 'answer') {
            if (pc.signalingState === 'have-local-offer') {
              await pc.setRemoteDescription(new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit));
            }
          } else if (sig.type === 'ice') {
            await pc.addIceCandidate(new RTCIceCandidate(sig.payload as RTCIceCandidateInit)).catch(() => undefined);
          }
        }
      } catch {
        /* ignore transient poll hiccup */
      } finally {
        inFlight = false;
      }
    };

    void tick();
    const iv = setInterval(() => void tick(), 2500);
    return () => {
      alive = false;
      clearInterval(iv);
    };
  }, [activeRoomId, peerId, ensurePeerConnection, sendSignal]);

  const toggleMic = () => {
    const next = !audioMuted;
    setAudioMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCam = () => {
    const next = !videoOff;
    setVideoOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleScreenShare = async () => {
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenSharing(false);
      const camTrack = localStreamRef.current?.getVideoTracks()[0];
      if (camTrack) {
        pcsRef.current.forEach((pc) => {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) void sender.replaceTrack(camTrack);
        });
        if (localVideoRef.current && localStreamRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
        }
      }
      return;
    }

    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = display.getVideoTracks()[0];
      screenStreamRef.current = display;
      setScreenSharing(true);
      if (localVideoRef.current) localVideoRef.current.srcObject = display;
      pcsRef.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender && screenTrack) void sender.replaceTrack(screenTrack);
      });
      screenTrack.onended = () => {
        screenStreamRef.current = null;
        setScreenSharing(false);
        const camTrack = localStreamRef.current?.getVideoTracks()[0];
        if (camTrack) {
          pcsRef.current.forEach((pc) => {
            const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
            if (sender) void sender.replaceTrack(camTrack);
          });
        }
        if (localVideoRef.current && localStreamRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
        }
      };
    } catch {
      toast('Screen sharing cancelled or blocked by browser.', 'info');
    }
  };

  async function createAndLaunchRoom(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const invitedCount = selectedStaffIds.length;
      const res = await fetch('/api/v1/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          title: newTitle.trim() || undefined,
          kind: newKind,
          provider: newProvider,
          externalUrl: newExternalUrl.trim() || undefined,
          passcode: newPasscode.trim() || undefined,
          scheduledFor: newScheduledFor || undefined,
          invitedUserIds: selectedStaffIds,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not create meeting');
      const created = data.room as MeetingRoom;
      setNewTitle('');
      setNewExternalUrl('');
      setNewPasscode('');
      setNewScheduledFor('');
      setSelectedStaffIds([]);
      await loadRooms();
      toast(`Meeting "${created.title}" created${invitedCount ? ` & ${invitedCount} invited` : ''}`);
      if (created.provider === 'inhouse' && !created.scheduledFor) {
        await joinInhouseRoom(created);
      } else if (created.externalUrl && !created.scheduledFor) {
        window.open(created.externalUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Unable to start meeting', 'err');
    } finally {
      setBusy(false);
    }
  }

  async function quickInstantCall(target?: StaffOption) {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          title: target ? `1:1 Video Call · ${user?.name?.split(' ')[0]} & ${target.name.split(' ')[0]}` : 'Betterway Team Huddle',
          kind: target ? 'direct' : 'team',
          provider: 'inhouse',
          invitedUserIds: target ? [target.id] : staff.filter((s) => s.id !== user?.id).map((s) => s.id),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not start call');
      await loadRooms();
      toast(target ? `Ringing ${target.name} in Betterway OS…` : 'Team video room live — invited whole team!');
      await joinInhouseRoom(data.room as MeetingRoom);
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Unable to start call', 'err');
    } finally {
      setBusy(false);
    }
  }

  async function saveConnectors(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const ice = [{ urls: stunUrlDraft.trim() || 'stun:stun.l.google.com:19302' }];
      if (turnUrlDraft.trim()) {
        ice.push({
          urls: turnUrlDraft.trim(),
          ...(turnUserDraft.trim() ? { username: turnUserDraft.trim() } : {}),
          ...(turnPassDraft.trim() ? { credential: turnPassDraft.trim() } : {}),
        } as { urls: string; username?: string; credential?: string });
      }
      const res = await fetch('/api/v1/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_connectors',
          inhouseLanOnly: lanOnlyDraft,
          inhouseIceServers: ice,
          googleMeetDefaultUrl: gmeetDraft,
          googleWorkspaceDomain: gdomainDraft,
          zoomPersonalRoomUrl: zoomUrlDraft,
          zoomDefaultPasscode: zoomPassDraft,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save connectors');
      setConnectors(data.connectors);
      toast('Video network & external connectors saved permanently.');
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : 'Could not save connectors', 'err');
    } finally {
      setBusy(false);
    }
  }

  async function sendRoomChat(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom || !chatText.trim()) return;
    const txt = chatText.trim();
    setChatText('');
    await fetch(`/api/v1/meetings/${encodeURIComponent(activeRoom.id)}/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'chat', text: txt }),
    }).catch(() => undefined);
  }

  function copyInvite(room: MeetingRoom) {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const link = room.provider === 'inhouse' ? `${origin}/os/meetings?room=${room.id}` : room.externalUrl || '';
    const text = `${room.title}\nJoin: ${link}${room.passcode ? `\nPasscode: ${room.passcode}` : ''}`;
    void navigator.clipboard?.writeText(text);
    setCopiedId(room.id);
    toast('Meeting invite copied to clipboard');
    setTimeout(() => setCopiedId(''), 2200);
  }

  const remoteParticipants = useMemo(
    () => (activeRoom?.activeParticipants ?? []).filter((p) => p.peerId !== peerId),
    [activeRoom, peerId],
  );

  const callClock = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(elapsedSec % 60).padStart(2, '0')}`;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="In-House WebRTC Network · Google Meet & Zoom External Connectors"
        title="Video Calls &"
        accent="Team Meetings"
        subtitle="Host encrypted 1-on-1 & multi-person team video calls over Betterway's own in-house WebRTC network, or launch and schedule external Google Meet & Zoom sessions."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void quickInstantCall()}
              className="bw-btn bw-btn-primary"
            >
              <Video size={15} /> Instant Team Video Call
            </button>
            <a
              href={connectors.googleMeetDefaultUrl || 'https://meet.google.com/new'}
              target="_blank"
              rel="noreferrer noopener noreferrer"
              className="bw-btn bw-btn-outline no-underline"
            >
              <Globe size={14} /> Google Meet <ExternalLink size={12} />
            </a>
            <a
              href={connectors.zoomPersonalRoomUrl || 'https://zoom.us/start/videomeeting'}
              target="_blank"
              rel="noreferrer noopener noreferrer"
              className="bw-btn bw-btn-outline no-underline"
            >
              <Video size={14} /> Zoom <ExternalLink size={12} />
            </a>
          </div>
        }
      />

      {/* Mode Switcher Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['inhouse', 'In-House Video Studio', Video],
            ['connectors', 'Google Meet & Zoom Connectors', Link2],
            ['rooms', `All Rooms & Schedule (${rooms.length})`, CalendarClock],
          ] as const
        ).map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              tab === k
                ? 'bg-[var(--bw-primary-hover)] text-white border-[var(--bw-primary-hover)]'
                : 'bg-[var(--bw-card)] border-[var(--bw-line)]'
            }`}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {/* LIVE IN-HOUSE VIDEO CALL STAGE */}
      {activeRoom && (
        <section className="rounded-[26px] border border-[#119C78]/35 bg-[#061c17] text-white p-4 sm:p-5 shadow-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <span className="size-2.5 rounded-full bg-[#179373] animate-pulse" />
              <div>
                <h2 className="m-0 font-display text-base font-bold text-white">{activeRoom.title}</h2>
                <div className="text-[11px] text-[#9be4cd] flex flex-wrap items-center gap-2">
                  <span>In-House WebRTC Network</span>
                  <span>·</span>
                  <span className="font-mono-num">{activeRoom.code}</span>
                  <span>·</span>
                  <span className="font-mono-num">{callClock}</span>
                  <span>·</span>
                  <span>{remoteParticipants.length + 1} in room</span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => copyInvite(activeRoom)}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/12 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer border-0"
              >
                {copiedId === activeRoom.id ? <Check size={13} /> : <Copy size={13} />} Copy Join Link
              </button>
              <button
                type="button"
                onClick={() => void cleanupCall()}
                className="inline-flex items-center gap-1.5 rounded-full bg-red-600 hover:bg-red-700 px-4 py-1.5 text-xs font-bold text-white cursor-pointer border-0"
              >
                <PhoneOff size={13} /> Leave Call
              </button>
            </div>
          </div>

          {mediaNotice && (
            <div className="rounded-xl bg-white/10 border border-[#D4AE52]/40 px-3.5 py-2 text-xs text-[#ECD9A2]">
              {mediaNotice}
            </div>
          )}

          <div className="grid lg:grid-cols-4 gap-4">
            {/* Multi-Peer Video Grid */}
            <div className="lg:col-span-3 grid gap-3 sm:grid-cols-2">
              {/* Local User Tile */}
              <div className="relative aspect-video overflow-hidden rounded-[20px] border-2 border-[#179373]/55 bg-[#0a2921] shadow-lg flex items-center justify-center">
                {!videoOff && localStreamRef.current ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-center px-4">
                    <div className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-[#179373] to-[#D4AE52] text-[#053B2E] font-display text-xl font-extrabold">
                      {user?.initials || 'ME'}
                    </div>
                    <div className="text-sm font-bold text-white">{user?.name} (You)</div>
                    <div className="text-[11px] text-[#9be4cd]">{screenSharing ? 'Sharing Screen' : 'Camera Off'}</div>
                  </div>
                )}
                <div className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 backdrop-blur-md px-2.5 py-1 text-[11px] font-semibold text-white">
                    <span className="size-1.5 rounded-full bg-[#179373]" />
                    {user?.name} (You){screenSharing ? ' · Presenting' : ''}
                  </span>
                  <div className="flex items-center gap-1">
                    {handRaised && (
                      <span className="rounded-full bg-[#D4AE52] px-2 py-0.5 text-[10px] font-bold text-[#053B2E]">✋ Raised</span>
                    )}
                    {audioMuted && (
                      <span className="grid size-6 place-items-center rounded-full bg-red-600/90 text-white">
                        <MicOff size={12} />
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Remote Team Participants */}
              {remoteParticipants.map((p) => (
                <RemoteVideoTile key={p.peerId} participant={p} stream={remoteStreams[p.peerId] ?? null} />
              ))}

              {remoteParticipants.length === 0 && (
                <div className="aspect-video rounded-[20px] border border-dashed border-white/20 bg-white/5 flex flex-col items-center justify-center p-6 text-center space-y-2">
                  <Users size={28} className="text-[#179373]" />
                  <div className="text-sm font-bold text-white">Waiting for team members to join…</div>
                  <p className="m-0 text-xs text-white/70 max-w-xs">
                    Share the internal room link or invite colleagues — WebRTC peer video connects automatically over Betterway&apos;s network.
                  </p>
                  <button
                    type="button"
                    onClick={() => copyInvite(activeRoom)}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[#119C78] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer border-0"
                  >
                    <Copy size={12} /> Copy Internal Room Link
                  </button>
                </div>
              )}
            </div>

            {/* In-Room Live Chat Sidebar */}
            <div className="rounded-[20px] border border-white/12 bg-white/5 p-3.5 flex flex-col h-[340px] lg:h-auto">
              <div className="flex items-center gap-1.5 pb-2 border-b border-white/10 text-xs font-bold text-[#ECD9A2]">
                <MessageSquare size={14} /> Room Chat ({activeRoom.chat?.length ?? 0})
              </div>
              <div className="flex-1 overflow-y-auto py-2.5 space-y-2 text-xs">
                {(activeRoom.chat ?? []).map((m) => (
                  <div key={m.id} className="rounded-xl bg-white/10 px-2.5 py-2">
                    <div className="flex items-center justify-between gap-1 text-[10px] text-[#9be4cd]">
                      <b>{m.senderName}</b>
                      <span>{new Date(m.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <div className="mt-0.5 text-white/95">{m.text}</div>
                  </div>
                ))}
                {(activeRoom.chat ?? []).length === 0 && (
                  <div className="text-center text-[11px] text-white/50 py-8">No messages yet.</div>
                )}
              </div>
              <form onSubmit={sendRoomChat} className="flex items-center gap-1.5 pt-2 border-t border-white/10">
                <input
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Message room…"
                  className="flex-1 min-w-0 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs text-white placeholder:text-white/50 outline-none"
                />
                <button
                  type="submit"
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-[#119C78] text-white cursor-pointer border-0"
                  aria-label="Send chat"
                >
                  <Send size={13} />
                </button>
              </form>
            </div>
          </div>

          {/* Studio Bottom Controls Bar */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={toggleMic}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold cursor-pointer border-0 ${
                audioMuted ? 'bg-red-600 text-white' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {audioMuted ? <MicOff size={15} /> : <Mic size={15} />}
              {audioMuted ? 'Unmute Mic' : 'Mute Mic'}
            </button>
            <button
              type="button"
              onClick={toggleCam}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold cursor-pointer border-0 ${
                videoOff ? 'bg-red-600 text-white' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {videoOff ? <VideoOff size={15} /> : <Video size={15} />}
              {videoOff ? 'Camera On' : 'Camera Off'}
            </button>
            <button
              type="button"
              onClick={() => void toggleScreenShare()}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold cursor-pointer border-0 ${
                screenSharing ? 'bg-[#179373] text-[#053B2E]' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              <ScreenShare size={15} />
              {screenSharing ? 'Stop Sharing' : 'Share Screen'}
            </button>
            <button
              type="button"
              onClick={() => setHandRaised((h) => !h)}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold cursor-pointer border-0 ${
                handRaised ? 'bg-[#D4AE52] text-[#053B2E]' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              <Hand size={15} />
              {handRaised ? 'Lower Hand' : 'Raise Hand'}
            </button>
          </div>
        </section>
      )}

      {tab === 'inhouse' && (
        <div className="grid lg:grid-cols-3 gap-5">
          {/* Quick 1-on-1 & Team Video Launcher */}
          <form onSubmit={createAndLaunchRoom} className="bw-card p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="m-0 text-sm font-extrabold flex items-center gap-1.5">
                <Plus size={15} className="text-[var(--bw-primary)]" /> Start or Schedule Video Call
              </h2>
              <StatusPill label={connectors.inhouseLanOnly ? 'LAN Private' : 'WebRTC P2P'} tone="emerald" />
            </div>

            <div className="space-y-1 text-xs">
              <label className="font-semibold text-[var(--bw-muted)]">Meeting Title</label>
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Daily Pre-Approval Desk Huddle"
                className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-[var(--bw-muted)]">Call Type</span>
                <select
                  value={newKind}
                  onChange={(e) => setNewKind(e.target.value as 'team' | 'direct')}
                  className="w-full rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-2.5 py-2 text-xs"
                >
                  <option value="team">Team Video Call</option>
                  <option value="direct">1-on-1 Direct Video</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[var(--bw-muted)]">Network / Connector</span>
                <select
                  value={newProvider}
                  onChange={(e) => setNewProvider(e.target.value as 'inhouse' | 'google_meet' | 'zoom')}
                  className="w-full rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-2.5 py-2 text-xs"
                >
                  <option value="inhouse">In-House Network (WebRTC)</option>
                  <option value="google_meet">Google Meet (External)</option>
                  <option value="zoom">Zoom (External)</option>
                </select>
              </label>
            </div>

            {newProvider !== 'inhouse' && (
              <div className="space-y-2 text-xs">
                <input
                  value={newExternalUrl}
                  onChange={(e) => setNewExternalUrl(e.target.value)}
                  placeholder={
                    newProvider === 'google_meet'
                      ? 'https://meet.google.com/xxx-xxxx-xxx (or leave blank for new)'
                      : 'https://zoom.us/j/1234567890 (or leave blank for instant)'
                  }
                  className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs font-mono-num"
                />
                {newProvider === 'zoom' && (
                  <input
                    value={newPasscode}
                    onChange={(e) => setNewPasscode(e.target.value)}
                    placeholder="Zoom Passcode (optional)"
                    className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs font-mono-num"
                  />
                )}
              </div>
            )}

            <div className="space-y-1 text-xs">
              <label className="font-semibold text-[var(--bw-muted)]">Schedule (leave empty to start immediately)</label>
              <input
                type="datetime-local"
                value={newScheduledFor}
                onChange={(e) => setNewScheduledFor(e.target.value)}
                className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs"
              />
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="font-semibold text-[var(--bw-muted)]">Invite Team Members (notified live in OS)</div>
              <div className="max-h-36 overflow-y-auto rounded-xl border border-[var(--bw-line)] p-2 space-y-1">
                {staff
                  .filter((s) => s.id !== user?.id)
                  .map((s) => {
                    const checked = selectedStaffIds.includes(s.id);
                    return (
                      <label key={s.id} className="flex items-center gap-2 text-xs cursor-pointer py-0.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedStaffIds((prev) =>
                              checked ? prev.filter((id) => id !== s.id) : [...prev, s.id],
                            )
                          }
                        />
                        <span className="font-semibold">{s.name}</span>
                        <span className="text-[10.5px] text-[var(--bw-muted)] truncate">· {s.designation}</span>
                      </label>
                    );
                  })}
              </div>
            </div>

            <button disabled={busy} className="w-full bw-btn bw-btn-primary">
              <Video size={14} /> {newScheduledFor ? 'Schedule Meeting' : 'Launch Video Room Now'}
            </button>
          </form>

          {/* 1-Click Direct Video Call Team Directory + Live Rooms */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bw-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="m-0 text-sm font-extrabold flex items-center gap-1.5">
                  <UserPlus size={15} className="text-[var(--bw-primary)]" /> 1-Click Direct Video Call (In-House Network)
                </h3>
                <span className="text-[11px] text-[var(--bw-muted)]">Instant peer-to-peer ring</span>
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {staff
                  .filter((s) => s.id !== user?.id)
                  .map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{s.name}</div>
                        <div className="text-[10.5px] text-[var(--bw-muted)] truncate">{s.designation}</div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void quickInstantCall(s)}
                        className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[var(--bw-primary)] hover:bg-[var(--bw-primary-hover)] text-white px-3 py-1.5 text-[11px] font-bold cursor-pointer border-0"
                      >
                        <Video size={12} /> Call
                      </button>
                    </div>
                  ))}
              </div>
            </div>

            <div className="bw-card p-5 space-y-3">
              <h3 className="m-0 text-sm font-extrabold">Active In-House Video Rooms</h3>
              <div className="space-y-2.5">
                {rooms
                  .filter((r) => r.provider === 'inhouse' && r.status !== 'ended')
                  .slice(0, 6)
                  .map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3.5 text-xs"
                    >
                      <div>
                        <div className="font-bold text-sm">{r.title}</div>
                        <div className="text-[11px] text-[var(--bw-muted)]">
                          Host: {r.hostName} · Code <span className="font-mono-num">{r.code}</span> ·{' '}
                          {r.activeParticipants.length} active
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyInvite(r)}
                          className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-1.5 text-[11px] font-bold cursor-pointer"
                        >
                          <Copy size={12} className="inline me-1" /> Invite
                        </button>
                        <button
                          type="button"
                          onClick={() => void joinInhouseRoom(r)}
                          className="rounded-full bg-[var(--bw-primary)] text-white px-4 py-1.5 text-[11px] font-bold cursor-pointer border-0"
                        >
                          Join Room
                        </button>
                      </div>
                    </div>
                  ))}
                {rooms.filter((r) => r.provider === 'inhouse' && r.status !== 'ended').length === 0 && (
                  <div className="py-5 text-center text-xs text-[var(--bw-muted)]">
                    No active in-house rooms right now. Start one on the left or click <b>Instant Team Video Call</b>.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'connectors' && (
        <form onSubmit={saveConnectors} className="grid lg:grid-cols-3 gap-5">
          {/* In-House Network WebRTC Settings */}
          <div className="bw-card p-5 space-y-3.5 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="m-0 text-sm font-extrabold flex items-center gap-1.5">
                <Wifi size={15} className="text-[var(--bw-primary)]" /> In-House Network (WebRTC)
              </h2>
              <StatusPill label="Internal" tone="emerald" />
            </div>
            <p className="m-0 text-[11px] text-[var(--bw-muted)]">
              Peer-to-peer video &amp; audio directly over your Betterway office LAN or custom STUN/TURN server.
            </p>
            <label className="flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={lanOnlyDraft} onChange={(e) => setLanOnlyDraft(e.target.checked)} />
              Strict In-House LAN Mode (zero external STUN)
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-[var(--bw-muted)]">STUN Server URI</span>
              <input
                value={stunUrlDraft}
                onChange={(e) => setStunUrlDraft(e.target.value)}
                placeholder="stun:stun.l.google.com:19302"
                className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-[var(--bw-muted)]">Optional In-House TURN Server</span>
              <input
                value={turnUrlDraft}
                onChange={(e) => setTurnUrlDraft(e.target.value)}
                placeholder="turn:192.168.1.10:3478"
                className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={turnUserDraft}
                onChange={(e) => setTurnUserDraft(e.target.value)}
                placeholder="TURN username"
                className="rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2"
              />
              <input
                type="password"
                value={turnPassDraft}
                onChange={(e) => setTurnPassDraft(e.target.value)}
                placeholder="TURN credential"
                className="rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2"
              />
            </div>
          </div>

          {/* Google Meet Connector */}
          <div className="bw-card p-5 space-y-3.5 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="m-0 text-sm font-extrabold flex items-center gap-1.5">
                <Globe size={15} className="text-[#0b8043]" /> Google Meet Connector
              </h2>
              <StatusPill label="External" tone="gold" />
            </div>
            <p className="m-0 text-[11px] text-[var(--bw-muted)]">
              Connect your Google Workspace domain or standing Meet room for external client &amp; bank RM consultations.
            </p>
            <label className="block space-y-1">
              <span className="font-semibold text-[var(--bw-muted)]">Google Workspace Domain</span>
              <input
                value={gdomainDraft}
                onChange={(e) => setGdomainDraft(e.target.value)}
                placeholder="betterwaymortgages.com"
                className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-[var(--bw-muted)]">Default Standing Meet URL (optional)</span>
              <input
                value={gmeetDraft}
                onChange={(e) => setGmeetDraft(e.target.value)}
                placeholder="https://meet.google.com/abc-defg-hij"
                className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
              />
            </label>
            <a
              href={/^https:\/\//i.test(gmeetDraft.trim()) ? gmeetDraft.trim() : 'https://meet.google.com/new'}
              target="_blank"
              rel="noreferrer noopener noreferrer"
              className="w-full bw-btn bw-btn-outline no-underline"
            >
              <ExternalLink size={13} /> Open Instant Google Meet
            </a>
          </div>

          {/* Zoom Connector */}
          <div className="bw-card p-5 space-y-3.5 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="m-0 text-sm font-extrabold flex items-center gap-1.5">
                <Settings2 size={15} className="text-[#2D8CFF]" /> Zoom Connector
              </h2>
              <StatusPill label="External" tone="navy" />
            </div>
            <p className="m-0 text-[11px] text-[var(--bw-muted)]">
              Link your corporate Zoom Personal Meeting Room (PMI) &amp; passcode for external client and developer calls.
            </p>
            <label className="block space-y-1">
              <span className="font-semibold text-[var(--bw-muted)]">Zoom Personal Meeting URL (PMI)</span>
              <input
                value={zoomUrlDraft}
                onChange={(e) => setZoomUrlDraft(e.target.value)}
                placeholder="https://zoom.us/j/1234567890"
                className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-[var(--bw-muted)]">Default Meeting Passcode</span>
              <input
                value={zoomPassDraft}
                onChange={(e) => setZoomPassDraft(e.target.value)}
                placeholder="e.g. BW2026"
                className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
              />
            </label>
            <a
              href={/^https:\/\//i.test(zoomUrlDraft.trim()) ? zoomUrlDraft.trim() : 'https://zoom.us/start/videomeeting'}
              target="_blank"
              rel="noreferrer noopener noreferrer"
              className="w-full bw-btn bw-btn-outline no-underline"
            >
              <ExternalLink size={13} /> Launch Zoom Meeting
            </a>
          </div>

          <div className="lg:col-span-3 flex items-center justify-between gap-3 bw-card p-4">
            <span className="inline-flex items-center gap-2 text-xs text-[var(--bw-muted)]">
              <ShieldCheck size={15} className="text-[var(--bw-primary)]" />
              Connector configuration is saved permanently in the database and shared across all devices.
            </span>
            <button type="submit" disabled={busy} className="bw-btn bw-btn-primary">
              Save All Connectors
            </button>
          </div>
        </form>
      )}

      {tab === 'rooms' && (
        <div className="bw-card p-5 space-y-3">
          <h3 className="m-0 text-sm font-extrabold">All Meetings (In-House · Google Meet · Zoom)</h3>
          <div className="space-y-2.5">
            {rooms.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3.5 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm">{r.title}</span>
                    <StatusPill
                      label={
                        r.provider === 'inhouse' ? 'In-House WebRTC' : r.provider === 'google_meet' ? 'Google Meet' : 'Zoom'
                      }
                      tone={r.provider === 'inhouse' ? 'emerald' : r.provider === 'google_meet' ? 'gold' : 'navy'}
                    />
                    <StatusPill label={r.kind === 'direct' ? '1:1' : 'Team'} tone="slate" />
                  </div>
                  <div className="text-[11px] text-[var(--bw-muted)]">
                    Host: {r.hostName} · Code <span className="font-mono-num">{r.code}</span>
                    {r.scheduledFor ? ` · Scheduled: ${r.scheduledFor.replace('T', ' ')}` : ''}
                    {r.passcode ? ` · Passcode: ${r.passcode}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyInvite(r)}
                    className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-1.5 text-[11px] font-bold cursor-pointer"
                  >
                    <Copy size={12} className="inline me-1" /> Copy Invite
                  </button>
                  <button
                    type="button"
                    onClick={() => void joinInhouseRoom(r)}
                    className="rounded-full bg-[var(--bw-primary)] text-white px-4 py-1.5 text-[11px] font-bold cursor-pointer border-0"
                  >
                    {r.provider === 'inhouse' ? 'Join Call' : 'Open External'}
                  </button>
                  {(r.hostId === user?.id || user?.role === 'OWNER') && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await fetch('/api/v1/meetings', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'delete', roomId: r.id }),
                          });
                          const data = await res.json().catch(() => ({}));
                          if (!res.ok) throw new Error(data.error || 'Could not remove meeting');
                          await loadRooms();
                          toast('Meeting removed');
                        } catch (err: unknown) {
                          toast(err instanceof Error ? err.message : 'Could not remove meeting', 'err');
                        }
                      }}
                      className="grid size-8 place-items-center rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-danger)] cursor-pointer"
                      aria-label="Delete meeting"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {rooms.length === 0 && (
              <div className="py-8 text-center text-xs text-[var(--bw-muted)]">No meetings created yet.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
