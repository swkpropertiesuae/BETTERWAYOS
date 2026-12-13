import type { AttachmentItem } from '@/lib/workspace/attachments-types';

export interface InsideChannelDef {
  id: string;
  label: string;
  desc: string;
  badge: string;
  ownerOnly?: boolean;
}

export const INSIDE_CHANNELS: InsideChannelDef[] = [
  {
    id: 'attendance-checkin',
    label: 'attendance-checkin',
    desc: 'Live feed populated automatically when staff scan the Al Nasr Plaza Oud Metha Reception QR.',
    badge: 'Live QR',
  },
  {
    id: 'general',
    label: 'general-desk',
    desc: 'Daily Betterway Dubai desk announcements, team huddles, and leadership updates.',
    badge: 'Company',
  },
  {
    id: 'bank-desk',
    label: 'bank-rm-updates',
    desc: '2026 UAE bank rate drops, zero-PF promos, APL developer approvals & RM desk changes.',
    badge: '18 Banks',
  },
  {
    id: 'pre-approvals',
    label: 'pre-approvals',
    desc: 'Steps 01–06 submissions, credit queries, AECB flags & pre-approval letter sign-offs.',
    badge: 'Credit',
  },
  {
    id: 'progression',
    label: 'valuations-and-fol',
    desc: 'Steps 07–09 valuation panel bookings, Final Offer Letters (FOL) & developer NOCs.',
    badge: 'Operations',
  },
  {
    id: 'disbursals',
    label: 'disbursals-payouts',
    desc: 'Steps 10–12 DLD Trustee transfers, Manager Cheques & bank DSA invoice confirmations.',
    badge: 'Closing',
  },
  {
    id: 'urgent-alerts',
    label: 'urgent-alerts-sos',
    desc: 'Time-critical SLA escalations, Form F expiry warnings & live Field GPS SOS dispatches.',
    badge: 'SLA / SOS',
  },
  {
    id: 'owners-private',
    label: 'owners-private',
    desc: 'Strictly private channel for Warda Kapadia & Shabib Siraj only.',
    badge: 'Owners Only',
    ownerOnly: true,
  },
];

export interface InsideCustomGroupDto {
  id: string;
  name: string;
  description: string;
  memberIds: string[];
  createdBy: string;
  createdAt: string;
  caseRef?: string;
}

export interface ChatMsgDto {
  id: string;
  channel: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  sender_avatar?: string;
  message_kind: 'TEXT' | 'CHECKIN_CARD' | 'ALERT' | 'SOS';
  body: string;
  metadata?: {
    reactions?: Record<string, string[]>;
    cardType?: 'LOCATION' | 'CASE_CARD' | 'VOICE_NOTE';
    voiceNote?: { durationSec: number; mimeType: string };
    mapsLink?: string;
    lat?: number;
    lng?: number;
    caseCode?: string;
    bankName?: string;
    loanAmount?: string;
    replyTo?: { id: string; senderName: string; excerpt: string };
    attachments?: AttachmentItem[];
  };
  created_at: string;
}

export interface ChannelSummaryDto {
  id?: string;
  sender_id?: string;
  sender_name: string;
  body: string;
  created_at: string;
  count: number;
  unread?: number;
  muted?: boolean;
}

export interface PbxExtensionMapItem {
  userId: string;
  ext: string;
  sipLogin?: string;
  did?: string;
  displayName?: string;
  webrtcEnabled?: boolean;
  recordCalls?: boolean;
}

export interface PbxConfigDto {
  configured: boolean;
  source: 'env' | 'settings' | 'none';
  envLocked: boolean;
  apiKeyPreview: string;
  pbxId: string;
  defaultDid: string;
  smsCallerId: string;
  defaultFallbackExt: string;
  autoRouteToAdvisor: boolean;
  autoCreateLeadOnUnknownCall: boolean;
  autoRecordDefault: boolean;
  pdplMaskDefault: boolean;
  extensionMap: Record<string, PbxExtensionMapItem>;
  blacklist: string[];
  cachedPbxExtensions: string[];
  cachedDirectNumbers: string[];
  cachedBalance: { balance: number; currency: string; checkedAt: string } | null;
  updatedAt: string | null;
  canEdit: boolean;
  webhookPath: string;
  myExtension: {
    ext: string;
    sipLogin: string;
    did: string;
    displayName: string;
    webrtcEnabled: boolean;
    assigned?: boolean;
  };
}

export interface PbxActiveCallDto {
  pbxCallId: string;
  direction: 'INBOUND' | 'OUTBOUND' | 'INTERNAL';
  callerNumber: string;
  destinationNumber: string;
  calledDid?: string;
  extension: string;
  staffUserId?: string;
  staffName?: string;
  state: 'RINGING' | 'ANSWERED';
  matchedContactName?: string;
  matchedLeadId?: string;
  matchedCaseRef?: string;
  vaultId?: string;
  vaultLocked?: boolean;
  startedAt: string;
  answeredAt?: string;
}

export interface PbxCdrDto {
  id: string;
  pbxCallId: string;
  callIdWithRec?: string;
  direction: 'INBOUND' | 'OUTBOUND' | 'INTERNAL';
  callerNumber: string;
  destinationNumber: string;
  remoteNumber: string;
  remoteName: string;
  calledDid?: string;
  extension: string;
  staffUserId?: string;
  staffName?: string;
  disposition: string;
  status: 'ANSWERED' | 'MISSED' | 'BUSY' | 'FAILED' | 'VOICEMAIL' | 'INITIATED';
  durationSec: number;
  hasRecording: boolean;
  startedAt: string;
  endedAt?: string;
  matchedLeadId?: string;
  matchedCaseRef?: string;
  vaultId?: string;
  vaultLocked?: boolean;
  outcome?: string;
  notes?: string;
  source: 'WEBHOOK' | 'CALLBACK' | 'WEBRTC' | 'PBX_SYNC';
}

export type ExternalLineChannelDto = 'WHATSAPP' | 'PBX_CALL' | 'PBX_SMS' | 'INTERNAL_NOTE';

export interface ExternalLineMessageDto {
  id: string;
  channel: ExternalLineChannelDto;
  direction: 'INBOUND' | 'OUTBOUND' | 'INTERNAL';
  body: string;
  senderName: string;
  senderUserId?: string;
  externalId?: string;
  status?: 'sent' | 'delivered' | 'read' | 'failed' | 'queued' | 'missed' | 'answered';
  createdAt: string;
  callMeta?: {
    pbxCallId?: string;
    callIdWithRec?: string;
    extension?: string;
    durationSec?: number;
    disposition?: string;
    calledDid?: string;
    hasRecording?: boolean;
  };
}

export interface ExternalThreadSummaryDto {
  phoneKey: string;
  phoneE164: string;
  displayName: string;
  channelsUsed: ExternalLineChannelDto[];
  lastChannel: ExternalLineChannelDto;
  lastMessageAt: string;
  lastMessagePreview: string;
  unreadCount: number;
  assignedUserId?: string;
  leadId?: string;
  caseRef?: string;
  vaultId?: string;
  vaultLocked?: boolean;
  status: 'OPEN' | 'FOLLOW_UP' | 'CLOSED';
  pinned?: boolean;
  createdAt: string;
}

export interface ExternalThreadDetailDto extends ExternalThreadSummaryDto {
  messages: ExternalLineMessageDto[];
}

export interface WhatsAppConfigDto {
  configured: boolean;
  source: 'env' | 'settings' | 'none';
  envLocked: boolean;
  phoneNumberId: string;
  wabaId: string;
  accessTokenPreview: string;
  verifyTokenConfigured: boolean;
  appSecretConfigured: boolean;
  displayPhoneNumber: string;
  businessName: string;
  updatedAt: string | null;
  canEdit: boolean;
  webhookPath: string;
}

export interface VaultLeadActivityDto {
  id: string;
  at: string;
  actorId: string;
  actorName: string;
  action: string;
  note: string;
}

export interface VaultLeadDto {
  id: string;
  vaultCode: string;
  masked: boolean;
  unmasked: boolean;
  displayName: string;
  maskedPreviewName?: string;
  clientName?: string;
  rawPhone?: string;
  altPhone?: string;
  rawEmail?: string;
  emiratesId?: string;
  employerOrCompany?: string;
  exactAddress?: string;
  monthlySalaryAed?: number | null;
  privateOwnerNotes?: string;
  safeAlias?: string;
  phoneDisplay: string;
  emailDisplay: string;
  emiratesIdDisplay?: string;
  employerDisplay?: string;
  addressDisplay?: string;
  salaryDisplay?: string;
  community: string;
  propertyType: string;
  borrowerProfile: 'Salaried' | 'Self-Employed' | 'Non-Resident';
  loanRangeLabel: string;
  sourceChannel: string;
  stage: 'New' | 'Contacted' | 'Qualified' | 'Docs Requested' | 'Pre-Approval' | 'Closed' | 'Archived';
  advisorBrief: string;
  assignedTo: string | null;
  sharedWithUserIds?: string[];
  unmaskedUserIds?: string[];
  revealed?: boolean;
  revealedPhone?: string;
  sharedWithCount: number;
  sharedAt: string | null;
  sharedByName: string | null;
  activityLog: VaultLeadActivityDto[];
  createdBy?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export function makeDmChannelId(userA: string, userB: string): string {
  const [first, second] = [userA, userB].sort();
  return `dm:${first}:${second}`;
}

export function formatDubaiTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
      .format(new Date(iso))
      .toUpperCase();
  } catch {
    return '';
  }
}

export function formatDubaiDayLabel(iso: string): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' });
    const dStr = fmt.format(new Date(iso));
    const todayStr = fmt.format(new Date());
    const yestStr = fmt.format(new Date(Date.now() - 86_400_000));
    if (dStr === todayStr) return 'Today · Dubai GST';
    if (dStr === yestStr) return 'Yesterday';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return 'Today';
  }
}

export function formatDurationClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function maskPhonePdpl(raw: string, mask: boolean): string {
  if (!mask) return raw;
  const trimmed = raw.trim();
  if (trimmed.includes('•')) return trimmed;
  if (/^ext\s*\d+$/i.test(trimmed) || trimmed.length <= 6) return trimmed;
  const digits = trimmed.replace(/[^\d+]/g, '');
  if (digits.length < 8) return trimmed;
  return `${digits.slice(0, 6)} ••• ${digits.slice(-3)}`;
}
