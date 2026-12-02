export type MeetingProvider = 'inhouse' | 'google_meet' | 'zoom';
export type MeetingKind = 'direct' | 'team';

export interface MeetingParticipant {
  peerId: string;
  userId: string;
  name: string;
  designation: string;
  audioMuted: boolean;
  videoOff: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  joinedAt: string;
  lastSeenAt: string;
}

export interface MeetingChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  sentAt: string;
}

export interface MeetingRoom {
  id: string;
  code: string;
  title: string;
  kind: MeetingKind;
  provider: MeetingProvider;
  hostId: string;
  hostName: string;
  externalUrl?: string;
  passcode?: string;
  scheduledFor?: string;
  notes?: string;
  status: 'live' | 'scheduled' | 'ended';
  invitedUserIds: string[];
  activeParticipants: MeetingParticipant[];
  chat: MeetingChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface IceServerEntry {
  urls: string;
  username?: string;
  credential?: string;
}

export interface MeetingConnectorConfig {
  inhouseLanOnly: boolean;
  inhouseIceServers: IceServerEntry[];
  googleMeetDefaultUrl: string;
  googleWorkspaceDomain: string;
  zoomPersonalRoomUrl: string;
  zoomDefaultPasscode: string;
  zoomAccountLabel: string;
}

export interface WebRtcSignalEnvelope {
  id: string;
  fromPeerId: string;
  fromUserId: string;
  fromName: string;
  toPeerId: string;
  type: 'offer' | 'answer' | 'ice';
  payload: unknown;
  at: string;
}

export const DEFAULT_MEETING_CONNECTORS: MeetingConnectorConfig = {
  inhouseLanOnly: false,
  inhouseIceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
  googleMeetDefaultUrl: '',
  googleWorkspaceDomain: 'betterwaymortgages.com',
  zoomPersonalRoomUrl: '',
  zoomDefaultPasscode: '',
  zoomAccountLabel: 'Betterway Advisory Zoom',
};

export function sanitizeExternalMeetingUrl(raw: string, provider: MeetingProvider): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    if (provider === 'google_meet' && !/(^|\.)meet\.google\.com$/i.test(u.hostname)) return '';
    if (provider === 'zoom' && !/(^|\.)zoom\.us$/i.test(u.hostname)) return '';
    return u.toString().slice(0, 400);
  } catch {
    return '';
  }
}

export function generateRoomCode(): string {
  const seg = () => Math.random().toString(36).slice(2, 5).toUpperCase();
  return `BW-${seg()}-${seg()}`;
}
