import InCallManager from 'react-native-incall-manager';
import { mediaDevices, MediaStream, RTCIceCandidate, RTCPeerConnection, RTCSessionDescription } from 'react-native-webrtc';

import { api } from '../api';
import type { CallMedia, CallMediaHandlers, CallRecord, IceServer } from './types';

export const callsSupported = true;

interface Participant {
  peerId: string;
  userId: string;
}
interface Signal {
  fromPeerId: string;
  type: 'offer' | 'answer' | 'ice';
  payload: unknown;
}

/** Ringtone for an incoming call shown in the app (the system notification rings when it is closed). */
export const ringtone = {
  start: () => InCallManager.startRingtone('_DEFAULT_', [0, 800, 600], 'playback', 45),
  stop: () => InCallManager.stopRingtone(),
};

/**
 * One side of a 1:1 call over the in-house meeting signalling (/api/v1/meetings/<room>/signal),
 * using the same rules as the web meetings page, so phone and web can call each other:
 * the lower peerId sends the offer. Offers/answers are sent once ICE gathering finishes, so a
 * lost trickle message cannot break the call.
 */
export function createCallMedia(call: CallRecord, iceServers: IceServer[], meId: string, h: CallMediaHandlers): CallMedia {
  const room = encodeURIComponent(call.roomId);
  const peerId = `m_${meId.replace(/[^\w-]/g, '').slice(0, 30)}_${Math.random().toString(36).slice(2, 8)}`;
  let pc: RTCPeerConnection | null = null;
  let remotePeer: string | null = null;
  let local: MediaStream | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  let connected = false;
  let pendingIce: unknown[] = [];
  let offeredAt = 0;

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
      setTimeout(done, 2_500); // send what we have; TURN/STUN candidates usually arrive well before
    });

  const resetPeer = () => {
    pc?.close();
    pc = null;
    remotePeer = null;
    pendingIce = [];
    h.onRemoteStream(null);
  };

  const ensurePeer = (to: string) => {
    if (pc && remotePeer === to) return pc;
    resetPeer();
    remotePeer = to;
    const p = new RTCPeerConnection({ iceServers });
    local?.getTracks().forEach((t) => p.addTrack(t, local!));
    p.addEventListener('track', (ev) => {
      const stream = ev.streams?.[0];
      if (stream) h.onRemoteStream(stream.toURL());
    });
    p.addEventListener('connectionstatechange', () => {
      const s = p.connectionState;
      if (s === 'connected') {
        connected = true;
        InCallManager.stopRingback();
        h.onState('connected');
      } else if (s === 'disconnected') {
        h.onState('reconnecting');
      } else if (s === 'failed') {
        h.onState(connected ? 'reconnecting' : 'failed');
        if (pc === p) resetPeer(); // the next tick renegotiates if the other side is still here
      }
    });
    pc = p;
    return p;
  };

  const sendDescription = async (p: RTCPeerConnection, to: string, type: 'offer' | 'answer') => {
    await gathered(p);
    if (p.localDescription) await signal(to, type, { type: p.localDescription.type, sdp: p.localDescription.sdp });
  };

  const tick = async () => {
    if (stopped) return;
    try {
      await api(`/meetings/${room}/signal`, { body: { action: 'heartbeat', peerId, videoOff: !call.video } });
      const res = await api<{ room: { activeParticipants: Participant[]; status: string }; signals: Signal[] }>(
        `/meetings/${room}/signal?peerId=${encodeURIComponent(peerId)}`,
      );
      const other = res.room.activeParticipants.find((p) => p.userId !== meId);
      if (!other && remotePeer) resetPeer();
      // No answer within 8 s (a lost signal): start over with a fresh offer.
      if (pc && !connected && pc.signalingState === 'have-local-offer' && Date.now() - offeredAt > 8_000) resetPeer();
      if (other && other.peerId !== remotePeer && peerId < other.peerId) {
        const p = ensurePeer(other.peerId);
        offeredAt = Date.now();
        await p.setLocalDescription(await p.createOffer({}));
        await sendDescription(p, other.peerId, 'offer');
      }
      for (const s of res.signals) {
        if (s.type === 'offer') {
          // Every offer comes from a brand-new connection on the other side, so answer on a fresh one too.
          if (!connected) resetPeer();
          const p = ensurePeer(s.fromPeerId);
          await p.setRemoteDescription(new RTCSessionDescription(s.payload as { type: string; sdp: string }));
          for (const c of pendingIce.splice(0)) await p.addIceCandidate(new RTCIceCandidate(c as object)).catch(() => {});
          await p.setLocalDescription(await p.createAnswer());
          await sendDescription(p, s.fromPeerId, 'answer');
        } else if (s.type === 'answer' && pc && remotePeer === s.fromPeerId && pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(s.payload as { type: string; sdp: string }));
          for (const c of pendingIce.splice(0)) await pc.addIceCandidate(new RTCIceCandidate(c as object)).catch(() => {});
        } else if (s.type === 'ice') {
          // The web client trickles candidates; hold them until the remote description is set.
          if (pc?.remoteDescription) await pc.addIceCandidate(new RTCIceCandidate(s.payload as object)).catch(() => {});
          else pendingIce.push(s.payload);
        }
      }
    } catch {
      /* transient network hiccup: the next tick retries */
    }
    if (!stopped) timer = setTimeout(tick, connected ? 4_000 : 1_000);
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
      resetPeer();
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
