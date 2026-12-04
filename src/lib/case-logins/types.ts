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
}

/** Client-safe view returned to /portal (never includes hashes or other clients' data). */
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
  portalActivated: boolean;
  portalActivatedAt?: string;
  isolationPolicy: 'STRICT_SINGLE_APPLICATION_BY_REF_ID';
}

export interface CreateCaseLoginInput {
  sourceLeadId?: string;
  /** Optional permanent Lead Ref # (e.g. BW-REF-2026-1002) carried verbatim into the Case Login. */
  preferredRefId?: string;
  leadChannel?: string;
  pipelineStage?: StageCode;
  propertyDetails: CaseLoginPropertyDetails;
  mainApplicant: ApplicantProfile;
  hasCoBorrower?: boolean;
  coBorrower?: CoBorrowerProfile | null;
  initialNote?: string;
}
