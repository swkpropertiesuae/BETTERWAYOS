export interface ChannelSummary {
  id: string;
  sender_name: string;
  body: string;
  created_at: string;
  count: number;
  unread?: number;
  muted?: boolean;
}
export interface ChatAttachment {
  id: string;
  name: string;
  scope?: string;
  entityId?: string;
  mimeType?: string;
  sizeBytes?: number;
  downloadUrl?: string | null;
}
export interface ChatMessage {
  metadata?: { attachments?: ChatAttachment[] } | null;
  id: string;
  channel: string;
  sender_id: string;
  sender_name: string;
  message_kind: 'TEXT' | 'CHECKIN_CARD' | 'ALERT' | 'SOS';
  body: string;
  created_at: string;
}
export interface ExternalThread {
  phoneKey: string;
  phoneE164: string;
  displayName: string;
  lastMessageAt: string;
  lastMessagePreview: string;
  unreadCount: number;
  caseRef?: string;
  vaultId?: string;
  vaultLocked?: boolean;
  status: 'OPEN' | 'FOLLOW_UP' | 'CLOSED';
}
export interface ExternalMessage {
  id: string;
  channel: 'WHATSAPP' | 'PBX_CALL' | 'PBX_SMS' | 'INTERNAL_NOTE';
  direction: 'INBOUND' | 'OUTBOUND' | 'INTERNAL';
  body: string;
  senderName: string;
  createdAt: string;
  status?: string;
}
export interface PbxCdr {
  id: string;
  direction: string;
  callerNumber?: string;
  destinationNumber?: string;
  matchedContactName?: string;
  startedAt?: string;
  durationSec?: number;
  disposition?: string;
  vaultLocked?: boolean;
}
export const LEAD_STAGES = ['New', 'Contacted', 'Qualified', 'Docs Requested', 'Pre-Approval', 'Closed', 'Archived'] as const;
export interface VaultLead {
  id: string;
  vaultCode: string;
  masked: boolean;
  unmasked: boolean;
  revealed?: boolean;
  revealedPhone?: string;
  displayName: string;
  phoneDisplay: string;
  community: string;
  propertyType: string;
  borrowerProfile: string;
  loanRangeLabel: string;
  stage: (typeof LEAD_STAGES)[number];
  advisorBrief: string;
  activityLog: { id: string; at: string; actorName: string; action: string; note: string }[];
}
export const DAY_KINDS = [
  ['BRIEFING', 'Briefing'],
  ['PRESENTATION', 'Presentation'],
  ['B2B_TIEUP', 'B2B tie-up'],
  ['DOCS_COLLECTED', 'Documents'],
  ['LOGIN', 'Case login'],
  ['VISIT', 'Visit'],
  ['CALL', 'Call'],
  ['NEW_CONTACT', 'New contact'],
] as const;
export interface DayEntry {
  id: string;
  userName: string;
  date: string;
  kind: string;
  title: string;
  contactName: string;
  contactPhone: string;
  company: string;
  context: string;
}
export interface TeamMember {
  userId: string;
  name: string;
  designation?: string;
}
