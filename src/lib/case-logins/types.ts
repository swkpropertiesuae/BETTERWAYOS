import type { CbuaeBorrowerProfile, CbuaeResidency, SelfEmployedMethod } from '@/lib/domain/cbuae-math';
import type { StageCode } from '@/lib/domain/types';

/**
 * Identical Applicant Profile Schema used for BOTH Main Applicant and Co-Borrower (1:1 parity).
 * Corporate Work Email is strictly mandatory for both parties.
 */
export interface ApplicantProfile {
  fullName: string;
  workEmail: string;
  personalEmail: string;
  phone: string;
  nationality: string;
  emiratesId: string;
  passportNo: string;
  ageYears: number;
  residency: CbuaeResidency;
  employmentType: CbuaeBorrowerProfile;
  selfEmployedMethod?: SelfEmployedMethod;
  employerOrCompanyName: string;
  designationOrActivity: string;
  companySharePct: number;
  monthlyIncomeAed: number;
  annualTurnover12mAed: number;
  industryMarginPct: number;
  existingEmisAed: number;
  creditCardLimitsAed: number;
  lengthOfServiceOrBusinessYears: number;
}

export interface CoBorrowerProfile extends ApplicantProfile {
  relationshipToMain: 'Spouse' | 'Business Partner' | 'Parent' | 'Sibling' | 'Child' | 'Co-Investor';
}

export interface CaseLoginPropertyDetails {
  emirate: string;
  community: string;
  projectOrBuilding: string;
  propertyType: 'Apartment' | 'Villa' | 'Townhouse' | 'Commercial' | 'Land';
  transactionType:
    | 'Resale Purchase (Secondary)'
    | 'Handover Payment (SOA)'
    | 'Equity Refinance'
    | 'Buy-Out (Refinance)'
    | 'Buy-Out + Equity'
    | 'Off-Plan Finance'
    | 'Non-Resident Purchase';
  isFirstHome: boolean;
  isOffPlan: boolean;
  propertyValueAed: number;
  requestedLoanAed: number;
  ltvPct: number;
  tenureYears: number;
  preferredBanks: string[];
}

export interface CaseLoginDocument {
  id: string;
  owner: 'main_applicant' | 'co_borrower' | 'property';
  category: string;
  name: string;
  mandatory: boolean;
  status: 'pending' | 'uploaded' | 'verified' | 'rejected';
  fileName?: string;
  fileSizeBytes?: number;
  mimeType?: string;
  uploadedAt?: string;
  uploadedBy?: 'staff' | 'client';
  notes?: string;
  /** Private storage object key (Supabase bucket `client-vault`). Never sent to the client portal. */
  storagePath?: string;
}

export interface CaseLoginStageEvent {
  stage: StageCode;
  updatedAt: string;
  updatedBy: string;
  note?: string;
}

export interface CaseLoginNote {
  id: string;
  authorType: 'staff' | 'client';
  authorName: string;
  message: string;
  createdAt: string;
}

export interface CaseLoginPortalCredentials {
  refId: string;
  activated: boolean;
  activatedAt?: string;
  tempPasswordHash: string;
  /** Cleared permanently as soon as the client completes signup & sets their own password. */
  tempPasswordIssuedOnce?: string;
  passwordHash?: string;
  lastLoginAt?: string;
}

// ======================================================================================
// CORPORATE PIPELINE TYPES (TEAM MANAGER -> OPS MANAGER / COORDINATOR -> BANK MAIL -> OWNERS)
// ======================================================================================

export type CorporatePipelineStage =
  | 'CASE_LOGIN_OPENED'
  | 'DOCS_UPDATED_TO_OPS'
  | 'OPS_REVIEWING'
  | 'DOCS_QUERY_TO_TEAM_MANAGER'
  | 'READY_FOR_BANK_LOGIN'
  | 'BANK_LOGIN_EMAILED'
  | 'BANK_REVERT_DOCS_REQUESTED'
  | 'BANK_REVERT_REPLIED'
  | 'BANK_APPROVED_STAGE';

export interface CaseInformationSheet {
  /** Strictly locked to the exact same permanent Case Reference Number. */
  caseRefId: string;
  preparedBy: string;
  preparedAt: string;
  updatedAt: string;
  clientSummary: string;
  coBorrowerSummary: string;
  propertySummary: string;
  cbuaeMetrics: {
    assessedMonthlyIncomeAed: number;
    existingEmisAed: number;
    cardMonthly5PctAed: number;
    stressedRatePct: number;
    stressedMonthlyEmiAed: number;
    stressedDbrPct: number;
    maxLtvPct: number;
    actualLtvPct: number;
    eligible: boolean;
  };
  liabilitiesBreakdown: string;
  bankingRelationship: string;
  sourceOfDownPayment: string;
  targetBanks: string[];
  specialConditions: string;
  signedByClient: boolean;
  informationSheetReady: boolean;
  reviewedByOps: boolean;
  reviewedByName?: string;
  reviewedAt?: string;
  opsReviewNotes?: string;
}

export interface OpsHandoffState {
  status:
    | 'ALERTED_TO_OPS'
    | 'UNDER_OPS_REVIEW'
    | 'CHANGES_REQUESTED'
    | 'APPROVED_FOR_BANK_LOGIN'
    | 'BANK_LOGGED_IN'
    | 'BANK_REVERT_ACTION_REQUIRED';
  lastAlertedAt?: string;
  lastAlertedBy?: string;
  alertCount: number;
  unreadByOps: boolean;
  latestDocumentSummary: string;
  missingMandatoryDocs: string[];
  teamManagerUpdateNote?: string;
  opsAcknowledgedAt?: string;
  opsReviewStatus: 'PENDING' | 'IN_REVIEW' | 'NEEDS_DOCS' | 'APPROVED';
  opsReviewRemarks?: string;
}

export type BankLoginStatus =
  | 'Emailed to Bank'
  | 'Bank Revert — Docs Requested'
  | 'Underwriting'
  | 'Pre-Approved'
  | 'Valuation'
  | 'FOL Issued'
  | 'Disbursed'
  | 'Declined';

export interface BankLoginApplication {
  id: string;
  /** Strictly locked to the exact same Case Reference Number as Lead & Case Login. */
  caseRefId: string;
  bankName: string;
  bankRmName?: string;
  bankEmail: string;
  productType: string;
  ratePct: number;
  loanAmountAed: number;
  bankPortalRef?: string;
  informationSheetAttached: boolean;
  documentsSnapshotCount: number;
  appliedViaMailId?: string;
  appliedByUserId: string;
  appliedByName: string;
  appliedAt: string;
  status: BankLoginStatus;
  notes?: string;
}

export type BankMailIntent =
  | 'BANK_LOGIN_APPLICATION'
  | 'ADDITIONAL_DOCS_REQUESTED'
  | 'CLARIFICATION_QUERY'
  | 'PRE_APPROVAL_ISSUED'
  | 'VALUATION_SCHEDULED'
  | 'FOL_ISSUED'
  | 'DISBURSAL_CONFIRMED'
  | 'DECLINED_OR_RISK'
  | 'OPS_REPLY_SENT';

export type BankMailUrgency = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type BankMailNextActor =
  | 'TEAM_MANAGER'
  | 'OPERATIONS_MANAGER'
  | 'BANK_UNDERWRITING'
  | 'OWNER_ATTENTION'
  | 'COMPLETED';

export interface BankMailAnalysis {
  intent: BankMailIntent;
  urgency: BankMailUrgency;
  sentiment: 'POSITIVE' | 'NEUTRAL' | 'ACTION_REQUIRED' | 'RISK';
  nextActor: BankMailNextActor;
  nextActorLabel: string;
  requestedDocuments: string[];
  actionItems: string[];
  ownerBriefingHeadline: string;
  ownerBriefingSummary: string;
  analyzedAt: string;
}

export interface BankMailAttachment {
  name: string;
  kind: 'INFORMATION_SHEET' | 'CASE_DOCUMENT' | 'BANK_ATTACHMENT';
}

export interface BankMailMessage {
  id: string;
  caseLoginId: string;
  caseRefId: string;
  bankLoginId?: string;
  bankName: string;
  direction: 'OUTBOUND_TO_BANK' | 'INBOUND_FROM_BANK';
  fromName: string;
  fromEmail: string;
  toEmail: string;
  ccEmails: string[];
  /** Always contains [BW-REF-...] so the entire bank thread stays bound to the exact same Case Ref #. */
  subject: string;
  body: string;
  attachments: BankMailAttachment[];
  deliveryMode: 'PLATFORM_MAILBOX' | 'RESEND_LIVE' | 'INBOUND_WEBHOOK';
  externalMessageId?: string;
  sentByUserId?: string;
  sentByName?: string;
  sentAt: string;
  analysis: BankMailAnalysis;
}

export interface BankAdditionalDocRequest {
  id: string;
  bankLoginId?: string;
  bankName: string;
  mailMessageId: string;
  docName: string;
  requestedAt: string;
  status: 'PENDING' | 'UPLOADED_BY_TM' | 'SENT_TO_BANK';
  fileName?: string;
  notes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface BankConversationIntelligence {
  totalMessages: number;
  inboundBankReverts: number;
  outboundOpsReplies: number;
  openAdditionalDocRequests: number;
  resolvedAdditionalDocRequests: number;
  latestIntent?: BankMailIntent;
  latestUrgency: BankMailUrgency;
  overallHealth: 'NOT_EMAILED' | 'ON_TRACK' | 'DOCS_PENDING' | 'CLARIFICATION_OPEN' | 'APPROVED_PROGRESS' | 'AT_RISK';
  whoHoldsAction: string;
  ownerExecutiveSummary: string;
  lastBankActivityAt?: string;
  totalBanksApplied?: number;
  activeBanksCount?: number;
  approvedBankNames?: string[];
  declinedBankNames?: string[];
}

export type CaseHandoffEventType =
  | 'CASE_LOGIN_OPENED'
  | 'DOCUMENT_UPDATED'
  | 'INFO_SHEET_UPDATED'
  | 'HANDOFF_SENT_TO_OPS'
  | 'OPS_REVIEW_STARTED'
  | 'OPS_DOCS_QUERY'
  | 'OPS_REVIEW_APPROVED'
  | 'BANK_LOGIN_EMAILED'
  | 'BANK_REVERT_RECEIVED'
  | 'BANK_REPLY_SENT'
  | 'BANK_ADDITIONAL_DOC_UPLOADED'
  | 'BANK_LOGIN_STATUS_UPDATED'
  | 'OWNER_BRIEFING_ISSUED'
  | 'QUICK_ALERT_SENT'
  | 'STAGE_UPDATED';

export interface CaseHandoffAlertSnapshot {
  caseRefId: string;
  applicantName: string;
  coBorrowerName: string | null;
  workEmail: string;
  phone: string;
  community: string;
  propertyValueAed: number;
  requestedLoanAed: number;
  ltvPct: number;
  stressedDbrPct: number;
  preferredBanks: string[];
  docsVerifiedCount: number;
  docsUploadedCount: number;
  docsPendingCount: number;
  docsTotalCount: number;
  missingMandatoryDocs: string[];
  informationSheetReady: boolean;
  pipelineStage: StageCode;
  latestChange: string;
}

export interface CaseHandoffAlert {
  id: string;
  caseLoginId: string;
  caseRefId: string;
  eventType: CaseHandoffEventType;
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  /** Optional explicit audience tag so Owners & Operations Team both receive relevant briefings. */
  audience?: 'OPS_TEAM' | 'TEAM_MANAGER' | 'OWNERS';
  severity: 'info' | 'warning' | 'success';
  title: string;
  summary: string;
  fullCaseSnapshot: CaseHandoffAlertSnapshot;
  readByRecipient: boolean;
  readByUserIds?: string[];
  createdAt: string;
}

export interface CaseLoginRecord {
  id: string;
  refId: string;
  createdByUserId: string;
  createdByName: string;
  createdByRole: string;
  createdDateDubai: string; // YYYY-MM-DD in Asia/Dubai
  createdAt: string;
  updatedAt: string;
  sourceLeadId?: string;
  leadChannel: string;
  /** Approved partner (agent) code that referred this client, e.g. BWP-7K3Q. */
  partnerRef?: string;
  /** Consents captured when the client applied online (who, what and when). */
  onlineConsent?: OnlineApplicationConsent;
  lifecycleStage: 'CLIENT_CASE_LOGIN';
  pipelineStage: StageCode;
  stageHistory: CaseLoginStageEvent[];
  propertyDetails: CaseLoginPropertyDetails;
  mainApplicant: ApplicantProfile;
  /** Co-Borrower is optional — may be omitted / neglected for single-applicant applications. */
  coBorrower?: CoBorrowerProfile | null;
  documents: CaseLoginDocument[];
  clientPortal: CaseLoginPortalCredentials;
  notes: CaseLoginNote[];
  /** Corporate Pipeline: Team Manager (Customer Handling & Case Login) -> Operations Manager / Coordinator -> Bank Login via Mail -> Owner Briefings */
  teamManagerUserId?: string;
  teamManagerName?: string;
  operationsManagerId?: string;
  operationsManagerName?: string;
  corporateStage?: CorporatePipelineStage;
  informationSheet?: CaseInformationSheet;
  opsHandoff?: OpsHandoffState;
  bankLogins?: BankLoginApplication[];
  bankMailThread?: BankMailMessage[];
  bankAdditionalDocRequests?: BankAdditionalDocRequest[];
  bankConversationIntel?: BankConversationIntelligence;
  handoffAlerts?: CaseHandoffAlert[];
}

/** Client-safe view returned to /portal (never includes hashes, internal mail threads, Owner briefings, or other clients' data). */
export interface ClientSafeCaseLogin {
  id: string;
  refId: string;
  createdDateDubai: string;
  createdAt: string;
  updatedAt: string;
  advisorName: string;
  pipelineStage: StageCode;
  stageHistory: CaseLoginStageEvent[];
  propertyDetails: CaseLoginPropertyDetails;
  mainApplicant: ApplicantProfile;
  coBorrower?: CoBorrowerProfile | null;
  documents: CaseLoginDocument[];
  notes: CaseLoginNote[];
  bankApplications: ClientBankApplicationView[];
  portalActivated: boolean;
  portalActivatedAt?: string;
  isolationPolicy: 'STRICT_SINGLE_APPLICATION_BY_REF_ID';
}

export interface OnlineApplicationConsent {
  creditCheck: boolean;
  shareWithBanks: boolean;
  privacyNotice: boolean;
  acceptedAt: string;
  ip?: string;
  userAgent?: string;
  sourcePage?: string;
}

/** What the client portal may show about each bank application: the bank and its status, never the rate or terms. */
export interface ClientBankApplicationView {
  bankName: string;
  status: BankLoginStatus;
  appliedAt: string;
}

export interface CreateCaseLoginInput {
  sourceLeadId?: string;
  partnerRef?: string;
  onlineConsent?: OnlineApplicationConsent;
  /** Optional permanent Lead Ref # (e.g. BW-REF-2026-1002) carried verbatim into the Case Login & Bank Login Mail. */
  preferredRefId?: string;
  leadChannel?: string;
  pipelineStage?: StageCode;
  propertyDetails: CaseLoginPropertyDetails;
  mainApplicant: ApplicantProfile;
  hasCoBorrower?: boolean;
  coBorrower?: CoBorrowerProfile | null;
  initialNote?: string;
  informationSheet?: {
    liabilitiesBreakdown?: string;
    bankingRelationship?: string;
    sourceOfDownPayment?: string;
    specialConditions?: string;
    signedByClient?: boolean;
    informationSheetReady?: boolean;
  };
  teamManagerUpdateNote?: string;
}

export interface UpdateCaseLoginStaffPatch {
  pipelineStage?: StageCode;
  stageNote?: string;
  allowStageRollback?: boolean;
  documentUpdate?: {
    docId: string;
    status: CaseLoginDocument['status'];
    fileName?: string;
    notes?: string;
  };
  staffNote?: string;
  /** Team Manager alerts Operations Manager (Elton) & Coordinator team with full Case ID + latest documents. */
  alertOpsUpdate?: {
    note?: string;
  };
  /** Update Corporate Information Sheet (auto-alerts Elton / Ops team). */
  informationSheetUpdate?: {
    liabilitiesBreakdown?: string;
    bankingRelationship?: string;
    sourceOfDownPayment?: string;
    specialConditions?: string;
    signedByClient?: boolean;
    informationSheetReady?: boolean;
  };
  /** Operations Manager (Elton) / Coordinator team / Owner reviews case + Information Sheet. */
  opsReview?: {
    decision: 'IN_REVIEW' | 'NEEDS_DOCS' | 'APPROVED';
    remarks?: string;
  };
  /** Operations Manager / Team applies for Bank Login via Platform Mail carrying exact same Case Ref #. */
  bankLoginViaMail?: {
    bankName: string;
    bankRmName?: string;
    bankEmail: string;
    ccEmails?: string[];
    productType?: string;
    ratePct?: number;
    loanAmountAed?: number;
    bankPortalRef?: string;
    subject?: string;
    body?: string;
    notes?: string;
  };
  /** Record / ingest an inbound revert email from the Bank inside the platform thread (auto-analyzed & informs Owners). */
  recordBankRevertMail?: {
    bankName: string;
    bankLoginId?: string;
    fromName?: string;
    fromEmail: string;
    subject: string;
    body: string;
    attachments?: string[];
    deliveryMode?: 'PLATFORM_MAILBOX' | 'INBOUND_WEBHOOK';
    externalMessageId?: string;
  };
  /** Operations Manager / Team replies to Bank inside the exact same mail thread (auto-analyzed & informs Owners). */
  replyBankMail?: {
    bankName: string;
    bankLoginId?: string;
    toEmail: string;
    ccEmails?: string[];
    subject?: string;
    body: string;
    attachedDocNames?: string[];
    resolveAdditionalDocIds?: string[];
  };
  /** Team Manager uploads a bank-requested additional document so Ops Manager can reply to the Bank. */
  resolveAdditionalDoc?: {
    requestId: string;
    fileName: string;
    notes?: string;
  };
  /** Update status on an existing Bank Login submission. */
  bankLoginStatusUpdate?: {
    bankLoginId: string;
    status: BankLoginStatus;
    bankPortalRef?: string;
    notes?: string;
  };
  /** Mark unread alerts addressed to the current user as read. */
  acknowledgeAlerts?: boolean;
  /** One-click "Alert concerned person": pings Ops (Elton), the Team Manager, or both Owners with the full case snapshot. */
  notifyPerson?: {
    target: 'OPS_TEAM' | 'TEAM_MANAGER' | 'OWNERS';
    message?: string;
  };
}
