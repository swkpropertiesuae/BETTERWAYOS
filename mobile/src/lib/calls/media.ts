import type { CallMedia, CallMediaHandlers, CallRecord, IceServer } from './types';

/** Web preview: calls run in the phone app only. */
export const callsSupported = false;

export function createCallMedia(_call: CallRecord, _ice: IceServer[], _meId: string, h: CallMediaHandlers): CallMedia {
  return {
    start: async () => h.onState('failed'),
    setMuted: () => {},
    setVideoOff: () => {},
    setSpeaker: () => {},
    flipCamera: () => {},
    stop: async () => {},
  };
}

export const ringtone = { start: () => {}, stop: () => {} };
