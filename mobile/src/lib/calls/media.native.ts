import InCallManager from 'react-native-incall-manager';
import { mediaDevices, MediaStream, RTCIceCandidate, RTCPeerConnection, RTCSessionDescription } from 'react-native-webrtc';

import { api } from '../api';
import type { CallMedia, CallMediaHandlers, CallPeer, CallRecord, IceServer } from './types';

export const callsSupported = true;

interface Participant {
  peerId: string;
  userId: string;
  name: string;
}
interface Signal {
  fromPeerId: string;
  type: 'offer' | 'answer' | 'ice';
  payload: unknown;
}
interface Link {
  pc: RTCPeerConnection;
  pendingIce: unknown[];
  offeredAt: number;
  connected: boolean;
  streamUrl: string | null;
}

/** Ringtone for an incoming call shown in the app (the system notification rings when it is closed). */
export const ringtone = {
  start: () => InCallManager.startRingtone('_DEFAULT_', [0, 800, 600], 'playback', 45),
  stop: () => InCallManager.stopRingtone(),
};

/**
 * One member's side of a call over the in-house meeting signalling (/api/v1/meetings/<room>/signal).
 * 1:1 and group calls are the same mesh: one connection per other person, and for each pair the lower
 * peerId sends the offer (the rule the web meetings page uses, so phones and web can share a call).
 * Offers/answers go out once ICE gathering finishes, so one lost trickle message cannot break a link.
 */
export function createCallMedia(call: CallRecord, iceServers: IceServer[], meId: string, h: CallMediaHandlers): CallMedia {
  const room = encodeURIComponent(call.roomId);
  const peerId = `m_${meId.replace(/[^\w-]/g, '').slice(0, 30)}_${Math.random().toString(36).slice(2, 8)}`;
  const links = new Map<string, Link>();
  let participants: Participant[] = [];
  let local: MediaStream | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  let everConnected = false;

  const report = () => {
    const peers: CallPeer[] = participants
      .filter((p) => p.peerId !== peerId && p.userId !== meId)
      .map((p) => ({ ...p, streamUrl: links.get(p.peerId)?.streamUrl ?? null, connected: !!links.get(p.peerId)?.connected }));
    h.onPeers(peers);
    const anyUp = peers.some((p) => p.connected);
    if (anyUp) h.onState('connected');
    else if (everConnected) h.onState('reconnecting');
  };

  const signal = (toPeerId: string, type: Signal['type'], payload: unknown) =>
    api(`/meetings/${room}/signal`, { body: { action: 'signal', peerId, toPeerId, type, payload } });

  const gathered = (p: RTCPeerConnection) =>
    new Promise<void>((resolve) => {
      if (p.iceGatheringState === 'complete') return resolve();
      const done = () => {
        p.removeEventListener('icegatheringstatechange', check);
        resolve();
      };
      const check = () => p.iceGatheringState === 'complete' && done();
      p.addEventListener('icegatheringstatechange', check);
      setTimeout(done, 2_500); // send what we have; STUN/TURN candidates usually arrive well before
    });

  const drop = (remote: string) => {
    links.get(remote)?.pc.close();
    links.delete(remote);
  };

  const link = (remote: string): Link => {
    const existing = links.get(remote);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers });
    local?.getTracks().forEach((t) => pc.addTrack(t, local!));
    const l: Link = { pc, pendingIce: [], offeredAt: 0, connected: false, streamUrl: null };
    pc.addEventListener('track', (ev) => {
      const stream = ev.streams?.[0];
      if (stream) {
        l.streamUrl = stream.toURL();
        report();
      }
    });
    pc.addEventListener('connectionstatechange', () => {
      const s = pc.connectionState;
      l.connected = s === 'connected';
      if (l.connected && !everConnected) {
        everConnected = true;
        InCallManager.stopRingback();
      }
      if (s === 'failed' && links.get(remote) === l) drop(remote); // the next tick renegotiates if they are still here
      report();
    });
    links.set(remote, l);
    return l;
  };

  const sendDescription = async (pc: RTCPeerConnection, to: string, type: 'offer' | 'answer') => {
    await gathered(pc);
    if (pc.localDescription) await signal(to, type, { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
  };

  const applyIce = async (l: Link) => {
    for (const c of l.pendingIce.splice(0)) await l.pc.addIceCandidate(new RTCIceCandidate(c as object)).catch(() => {});
  };

  const tick = async () => {
    if (stopped) return;
    try {
      await api(`/meetings/${room}/signal`, { body: { action: 'heartbeat', peerId, videoOff: !call.video } });
      const res = await api<{ room: { activeParticipants: Participant[] }; signals: Signal[] }>(
        `/meetings/${room}/signal?peerId=${encodeURIComponent(peerId)}`,
      );
      participants = res.room.activeParticipants;
      const present = new Set(participants.map((p) => p.peerId));
      for (const remote of [...links.keys()]) if (!present.has(remote)) drop(remote); // they left

      for (const p of participants) {
        if (p.peerId === peerId || p.userId === meId || peerId > p.peerId) continue;
        const existing = links.get(p.peerId);
        // No answer within 8 s (a lost signal): start that link over with a fresh offer.
        if (existing && !existing.connected && existing.pc.signalingState === 'have-local-offer' && Date.now() - existing.offeredAt > 8_000) drop(p.peerId);
        if (links.has(p.peerId)) continue;
        const l = link(p.peerId);
        l.offeredAt = Date.now();
        await l.pc.setLocalDescription(await l.pc.createOffer({}));
        await sendDescription(l.pc, p.peerId, 'offer');
      }

      for (const s of res.signals) {
        if (s.type === 'offer') {
          // Every offer comes from a brand-new connection on their side, so answer on a fresh one too.
          if (!links.get(s.fromPeerId)?.connected) drop(s.fromPeerId);
          const l = link(s.fromPeerId);
          await l.pc.setRemoteDescription(new RTCSessionDescription(s.payload as { type: string; sdp: string }));
          await applyIce(l);
          await l.pc.setLocalDescription(await l.pc.createAnswer());
          await sendDescription(l.pc, s.fromPeerId, 'answer');
        } else if (s.type === 'answer') {
          const l = links.get(s.fromPeerId);
          if (l && l.pc.signalingState === 'have-local-offer') {
            await l.pc.setRemoteDescription(new RTCSessionDescription(s.payload as { type: string; sdp: string }));
            await applyIce(l);
          }
        } else if (s.type === 'ice') {
          // The web client trickles candidates; hold them until the remote description is set.
          const l = links.get(s.fromPeerId);
          if (l?.pc.remoteDescription) await l.pc.addIceCandidate(new RTCIceCandidate(s.payload as object)).catch(() => {});
          else if (l) l.pendingIce.push(s.payload);
        }
      }
      report();
    } catch {
      /* transient network hiccup: the next tick retries */
    }
    // Fast while anyone is still connecting, slow once every link is up.
    const settled = everConnected && [...links.values()].every((l) => l.connected);
    if (!stopped) timer = setTimeout(tick, settled ? 3_000 : 1_000);
  };

  return {
    async start() {
      h.onState('connecting');
      local = await mediaDevices.getUserMedia({ audio: true, video: call.video ? { facingMode: 'user' } : false });
      h.onLocalStream(call.video ? local.toURL() : null);
      InCallManager.start({ media: call.video ? 'video' : 'audio' });
      InCallManager.setForceSpeakerphoneOn(call.video);
      if (!call.video) InCallManager.startProximitySensor();
      InCallManager.setKeepScreenOn(true);
      void tick();
    },
    setMuted(muted) {
      local?.getAudioTracks().forEach((t) => (t.enabled = !muted));
    },
    setVideoOff(off) {
      local?.getVideoTracks().forEach((t) => (t.enabled = !off));
    },
    setSpeaker(on) {
      InCallManager.setForceSpeakerphoneOn(on);
    },
    flipCamera() {
      local?.getVideoTracks().forEach((t) => t._switchCamera());
    },
    async stop() {
      if (stopped) return;
      stopped = true;
      if (timer) clearTimeout(timer);
      for (const remote of [...links.keys()]) drop(remote);
      h.onPeers([]);
      local?.getTracks().forEach((t) => t.stop());
      local?.release?.();
      local = null;
      InCallManager.stopProximitySensor();
      InCallManager.setKeepScreenOn(false);
      InCallManager.stop();
      await api(`/meetings/${room}/signal`, { body: { action: 'leave', peerId } }).catch(() => {});
    },
  };
}
