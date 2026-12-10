import crypto from 'node:crypto';
import { newReference } from '@/lib/security/reference-codes';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SessionUser, UserRole } from '@/lib/domain/types';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import { usesSharedDatabase } from '@/lib/supabase/configured';
import { deleteSetting, listSettings, readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import { clampString } from '@/lib/security/guards';

function parseFiniteNonNeg(val: unknown): number {
  const n = Number(val ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export type LeadLifecycleStatus =
  | 'New'
  | 'In Process'
  | 'Ongoing'
  | 'Enquiry'
  | 'Proposal Sent'
  | 'Logged In'
  | 'Pre-Approved'
  | 'Converted'
  | 'Cancelled'
  | 'Lost';

export const LEAD_STATUS_LIST: readonly LeadLifecycleStatus[] = [
  'New',
  'In Process',
  'Ongoing',
  'Enquiry',
  'Proposal Sent',
  'Logged In',
  'Pre-Approved',
  'Converted',
  'Cancelled',
  'Lost',
] as const;

export type LeadStatusHighlight = 'ONGOING' | 'CANCELLED_LOST' | 'NEW_FOLLOWUP';

export interface UnifiedLeadRecord {
  id: string;
  /** Permanent, immutable Betterway Reference Number carried across Lead → Enquiry → Case Login. */
  reference_code: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  source_channel: string;
  source_cold_call_id?: string;
  referrer_name: string;
  community: string;
  property_price_aed: number;
  monthly_income_aed: number;
  borrower_profile: string;
  notes: string;
  status: LeadLifecycleStatus;
  /** Visible highlight notice on dashboard & leads list (especially for Cancelled/Lost alerts or active process note). */
  status_notice: string;
  /** Mandatory explanation shown in RED alert banner when status is Cancelled or Lost. */
  cancellation_reason: string;
  /** Highlighted follow-up condition shown across leads & dashboard. */
  follow_up_condition: string;
  next_follow_up_date: string;
  created_by_user_id: string;
  created_by_name: string;
  created_by_role: string;
  assigned_to: string;
  assigned_to_name: string;
  case_login_ref_id?: string;
  received_date_dubai: string;
  created_at: string;
  updated_at: string;
}

export interface CreateUnifiedLeadInput {
  contactName: string;
  contactPhone: string;
  contactEmail?: string;
  sourceChannel?: string;
  sourceColdCallId?: string;
  referrerName?: string;
  community?: string;
  propertyPriceAed?: number;
  monthlyIncomeAed?: number;
  borrowerProfile?: string;
  notes?: string;
  status?: LeadLifecycleStatus;
  statusNotice?: string;
  cancellationReason?: string;
  followUpCondition?: string;
  nextFollowUpDate?: string;
  assignedTo?: string;
}

export interface UpdateUnifiedLeadPatch {
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  sourceChannel?: string;
  community?: string;
  propertyPriceAed?: number;
  monthlyIncomeAed?: number;
  borrowerProfile?: string;
  notes?: string;
  status?: LeadLifecycleStatus;
  statusNotice?: string;
  cancellationReason?: string;
  followUpCondition?: string;
  nextFollowUpDate?: string;
  assignedTo?: string;
  caseLoginRefId?: string;
}

const SETTING_KEY = 'bw_unified_leads_v1';
const LOCAL_STORE_PATH = path.join(os.tmpdir(), 'betterway-os-unified-leads-v1.json');

const isSupabaseConfigured = usesSharedDatabase;

export function dubaiTodayIsoLead(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(d);
}

/** Classifies a lead status into glossy GREEN ongoing, RED alert cancelled/lost, or GOLD new/follow-up. */
export function classifyLeadStatus(status: string | undefined | null): LeadStatusHighlight {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'cancelled' || s === 'canceled' || s === 'lost' || s === 'rejected' || s === 'declined') {
    return 'CANCELLED_LOST';
  }
  if (
    s === 'in process' ||
    s === 'ongoing' ||
    s === 'enquiry' ||
    s === 'proposal sent' ||
    s === 'logged in' ||
    s === 'pre-approved' ||
    s === 'converted' ||
    s === 'qualified' ||
    s === 'contacted'
  ) {
    return 'ONGOING';
  }
  return 'NEW_FOLLOWUP';
}

/** Owners & Main Managers see every lead status across the company; Creators/Advisors see their own created or assigned leads. */
export function canViewAllLeadStatuses(role: UserRole | string | undefined): boolean {
  return role === 'OWNER' || role === 'TEAM_MANAGER' || role === 'OPERATIONS_MANAGER' || role === 'OFFICE_ADMIN';
}

function resolveStaffName(userId?: string, fallback = 'Unassigned'): string {
  if (!userId) return fallback;
  const hit = OFFICIAL_ROSTER.find((s) => s.id === userId);
  return hit?.name ?? fallback;
}

export function generatePermanentLeadRef(existingRefs: Set<string>): string {
  return newReference('BW-REF', dubaiTodayIsoLead().slice(0, 4), existingRefs);
}

function buildSeedLeads(): UnifiedLeadRecord[] {
  const today = dubaiTodayIsoLead();
  const now = new Date().toISOString();
  const yesterday = dubaiTodayIsoLead(new Date(Date.now() - 86_400_000));
  const twoDaysAgo = dubaiTodayIsoLead(new Date(Date.now() - 2 * 86_400_000));
  const tomorrow = dubaiTodayIsoLead(new Date(Date.now() + 86_400_000));

  return [
    {
      id: 'lead_bw_1001',
      reference_code: 'BW-REF-2026-1001',
      contact_name: 'Tariq Al-Mansoori',
      contact_phone: '+971 50 482 1190',
      contact_email: 'tariq.mansoori@emiratesgroup.ae',
      source_channel: 'Website',
      referrer_name: 'Direct Inbound',
      community: 'Dubai Hills Estate',
      property_price_aed: 3_850_000,
      monthly_income_aed: 68_000,
      borrower_profile: 'salaried',
      notes: 'Looking for 25-year 3-year fixed buyout + equity top-up. ENBD & ADIB shortlisted.',
      status: 'Ongoing',
      status_notice: 'Pre-approval file under active credit underwriting at ENBD & ADIB.',
      cancellation_reason: '',
      follow_up_condition: 'Bank Valuation Scheduled — Follow up tomorrow 11:00 AM',
      next_follow_up_date: tomorrow,
      created_by_user_id: 'USR-03',
      created_by_name: 'Daniel Xavier',
      created_by_role: 'TEAM_MANAGER',
      assigned_to: 'USR-03',
      assigned_to_name: 'Daniel Xavier',
      received_date_dubai: today,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'lead_bw_1002',
      reference_code: 'BW-REF-2026-1002',
      contact_name: 'Rami Haddad',
      contact_phone: '+971 52 910 4421',
      contact_email: 'rami.haddad@dubaitech.ae',
      source_channel: 'Cold Calling',
      source_cold_call_id: 'cc_seed_04',
      referrer_name: 'Cold Calling Desk',
      community: 'Dubai Marina',
      property_price_aed: 2_650_000,
      monthly_income_aed: 48_000,
      borrower_profile: 'salaried',
      notes: 'Generated from Cold Calling outreach — ready to refinance 5.49% revert rate to 3.89% fixed.',
      status: 'In Process',
      status_notice: 'Enquiry math verified (DBR 38.4%). Ready for Case Login with same Ref #.',
      cancellation_reason: '',
      follow_up_condition: 'Collecting 6m bank statements & liability letter',
      next_follow_up_date: today,
      created_by_user_id: 'USR-07',
      created_by_name: 'Asif Khan',
      created_by_role: 'ADVISOR',
      assigned_to: 'USR-07',
      assigned_to_name: 'Asif Khan',
      received_date_dubai: today,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'lead_bw_1003',
      reference_code: 'BW-REF-2026-1003',
      contact_name: 'Nadia Al-Suwaidi',
      contact_phone: '+971 55 771 3308',
      contact_email: 'nadia.suwaidi@holding.ae',
      source_channel: 'Referral',
      referrer_name: 'Warda Kapadia',
      community: 'Palm Jumeirah',
      property_price_aed: 6_200_000,
      monthly_income_aed: 115_000,
      borrower_profile: 'self_employed_full',
      notes: '2-year audited financials ready. Golden Visa HNW purchase.',
      status: 'Logged In',
      status_notice: 'Case Login active with permanent Ref # BW-REF-2026-1003.',
      cancellation_reason: '',
      follow_up_condition: 'Awaiting FOL signature & DLD Trustee booking',
      next_follow_up_date: tomorrow,
      created_by_user_id: 'USR-01',
      created_by_name: 'Warda Kapadia',
      created_by_role: 'OWNER',
      assigned_to: 'USR-04',
      assigned_to_name: 'Elton Frank',
      case_login_ref_id: 'BW-REF-2026-1003',
      received_date_dubai: yesterday,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'lead_bw_1004',
      reference_code: 'BW-REF-2026-1004',
      contact_name: 'Vikram Menon',
      contact_phone: '+971 58 209 6150',
      contact_email: 'vikram.menon@logistics.ae',
      source_channel: 'Bayut',
      referrer_name: 'Bayut Portal',
      community: 'Jumeirah Village Circle',
      property_price_aed: 1_950_000,
      monthly_income_aed: 22_000,
      borrower_profile: 'salaried',
      notes: 'Requested 80% LTV on AED 1.95M townhouse.',
      status: 'Cancelled',
      status_notice: 'RED ALERT: Application cancelled after CBUAE stress test breach (DBR 58.2%).',
      cancellation_reason: 'Total credit card limits (AED 180K) pushed CBUAE stressed DBR to 58.2% (above 50% cap). Client declined card closure.',
      follow_up_condition: 'Re-engage in 90 days if credit card limits are reduced',
      next_follow_up_date: '',
      created_by_user_id: 'USR-07',
      created_by_name: 'Asif Khan',
      created_by_role: 'ADVISOR',
      assigned_to: 'USR-07',
      assigned_to_name: 'Asif Khan',
      received_date_dubai: yesterday,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'lead_bw_1005',
      reference_code: 'BW-REF-2026-1005',
      contact_name: 'Claire Beaumont',
      contact_phone: '+971 54 630 8820',
      contact_email: 'claire.beaumont@consult.co.uk',
      source_channel: 'Property Finder',
      referrer_name: 'Property Finder',
      community: 'Downtown Dubai',
      property_price_aed: 3_100_000,
      monthly_income_aed: 52_000,
      borrower_profile: 'non_resident',
      notes: 'Non-resident UK investor looking at Downtown 2BR.',
      status: 'Lost',
      status_notice: 'LOST LEAD NOTICE: Client opted for cash purchase with developer post-handover plan.',
      cancellation_reason: 'Developer offered 3-year 0% post-handover payment plan; client paused bank financing.',
      follow_up_condition: 'Closed — revisit at handover equity release',
      next_follow_up_date: '',
      created_by_user_id: 'USR-03',
      created_by_name: 'Daniel Xavier',
      created_by_role: 'TEAM_MANAGER',
      assigned_to: 'USR-03',
      assigned_to_name: 'Daniel Xavier',
      received_date_dubai: twoDaysAgo,
      created_at: now,
      updated_at: now,
    },
  ];
}

function readLocalLeads(): UnifiedLeadRecord[] | null {
  try {
    if (!fs.existsSync(LOCAL_STORE_PATH)) return null;
    const raw = fs.readFileSync(LOCAL_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UnifiedLeadRecord[]) : null;
  } catch {
    return null;
  }
}

function writeLocalLeads(records: UnifiedLeadRecord[]): void {
  try {
    fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(records, null, 2), 'utf8');
  } catch {
    /* ignore in read-only edge envs */
  }
}

const LEAD_PREFIX = 'bw_unified_lead:';

async function migrateLegacyLeadsIfNeeded(actorId = 'USR-01'): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const legacy = await readSetting<UnifiedLeadRecord[]>(SETTING_KEY, []);
    if (!Array.isArray(legacy) || legacy.length === 0) return;
    const perRecord = await listSettings<UnifiedLeadRecord>(LEAD_PREFIX);
    for (const r of legacy) {
      if (r?.id && !perRecord[r.id]) {
        await writeSetting(`${LEAD_PREFIX}${r.id}`, r, actorId);
      }
    }
    await deleteSetting(SETTING_KEY);
  } catch {
    /* ignore migration error */
  }
}

export async function loadAllUnifiedLeads(): Promise<UnifiedLeadRecord[]> {
  const allowTestSeed = process.env.VITEST === 'true';
  if (isSupabaseConfigured()) {
    const [legacy, rowsMap] = await Promise.all([
      readSetting<UnifiedLeadRecord[]>(SETTING_KEY, []),
      listSettings<UnifiedLeadRecord>(LEAD_PREFIX),
    ]);
    const byId = new Map<string, UnifiedLeadRecord>();
    if (Array.isArray(legacy)) {
      for (const r of legacy) if (r?.id) byId.set(r.id, r);
    }
    for (const r of Object.values(rowsMap)) {
      if (r?.id) byId.set(r.id, r);
    }
    if (byId.size > 0) return [...byId.values()];
    if (!allowTestSeed) return [];
    const seeded = buildSeedLeads();
    for (const r of seeded) {
      await writeSetting(`${LEAD_PREFIX}${r.id}`, r, 'USR-01');
    }
    return seeded;
  }
  const local = readLocalLeads();
  if (local && local.length > 0) return local;
  if (!allowTestSeed) return [];
  const seeded = buildSeedLeads();
  writeLocalLeads(seeded);
  return seeded;
}

async function writeSingleUnifiedLead(record: UnifiedLeadRecord, updatedBy = 'USR-01'): Promise<void> {
  if (isSupabaseConfigured()) {
    await migrateLegacyLeadsIfNeeded(updatedBy);
    await writeSetting(`${LEAD_PREFIX}${record.id}`, record, updatedBy);
    return;
  }
  const local = readLocalLeads() ?? [];
  const nextLocal = local.some((r) => r.id === record.id)
    ? local.map((r) => (r.id === record.id ? record : r))
    : [record, ...local];
  writeLocalLeads(nextLocal);
}

export async function listUnifiedLeadsForUser(
  user: SessionUser,
  dateFilter?: string,
): Promise<UnifiedLeadRecord[]> {
  const all = await loadAllUnifiedLeads();
  const seeAll = canViewAllLeadStatuses(user.role);
  return all
    .filter((l) => {
      if (!seeAll && l.created_by_user_id !== user.id && l.assigned_to !== user.id) return false;
      if (dateFilter && l.received_date_dubai !== dateFilter) return false;
      return true;
    })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export async function findUnifiedLeadByRef(refCode: string): Promise<UnifiedLeadRecord | null> {
  const needle = refCode.trim().toUpperCase();
  if (!needle) return null;
  const all = await loadAllUnifiedLeads();
  return all.find((l) => l.reference_code.toUpperCase() === needle || l.id === refCode) ?? null;
}

async function createUnifiedLeadUnlocked(
  input: CreateUnifiedLeadInput,
  actor: SessionUser,
): Promise<UnifiedLeadRecord> {
  const name = clampString(input.contactName, 140);
  const phone = clampString(input.contactPhone, 40);
  if (name.length < 2) throw new Error('Lead full name is required.');
  if (phone.length < 6) throw new Error('Valid contact phone number is required.');

  const all = await loadAllUnifiedLeads();
  const existingRefs = new Set(all.map((l) => l.reference_code));
  const reference_code = generatePermanentLeadRef(existingRefs);

  const now = new Date().toISOString();
  const today = dubaiTodayIsoLead();
  const status: LeadLifecycleStatus =
    input.status && LEAD_STATUS_LIST.includes(input.status) ? input.status : 'In Process';
  const assignedTo = clampString(input.assignedTo || actor.id, 40) || actor.id;

  const record: UnifiedLeadRecord = {
    id: `lead_${crypto.randomBytes(6).toString('hex')}`,
    reference_code,
    contact_name: name,
    contact_phone: phone,
    contact_email: clampString(input.contactEmail ?? '', 140),
    source_channel: clampString(input.sourceChannel || 'Website', 60) || 'Website',
    source_cold_call_id: input.sourceColdCallId ? clampString(input.sourceColdCallId, 60) : undefined,
    referrer_name: clampString(input.referrerName ?? '', 100),
    community: clampString(input.community || 'Dubai', 100) || 'Dubai',
    property_price_aed: parseFiniteNonNeg(input.propertyPriceAed),
    monthly_income_aed: parseFiniteNonNeg(input.monthlyIncomeAed),
    borrower_profile: clampString(input.borrowerProfile || 'salaried', 40) || 'salaried',
    notes: clampString(input.notes ?? '', 1200),
    status,
    status_notice:
      clampString(input.statusNotice ?? '', 300) ||
      (classifyLeadStatus(status) === 'ONGOING'
        ? `Lead ${reference_code} active & in process — ready for Enquiry and Case Login.`
        : ''),
    cancellation_reason: clampString(input.cancellationReason ?? '', 400),
    follow_up_condition: clampString(input.followUpCondition ?? 'Initial qualification & document review', 200),
    next_follow_up_date: clampString(input.nextFollowUpDate ?? today, 20),
    created_by_user_id: actor.id,
    created_by_name: actor.name,
    created_by_role: actor.role,
    assigned_to: assignedTo,
    assigned_to_name: resolveStaffName(assignedTo, actor.name),
    received_date_dubai: today,
    created_at: now,
    updated_at: now,
  };

  await writeSingleUnifiedLead(record, actor.id);
  return record;
}

async function updateUnifiedLeadUnlocked(
  idOrRef: string,
  patch: UpdateUnifiedLeadPatch,
  actor: SessionUser,
): Promise<UnifiedLeadRecord> {
  const all = await loadAllUnifiedLeads();
  const idx = all.findIndex(
    (l) => l.id === idOrRef || l.reference_code.toUpperCase() === idOrRef.trim().toUpperCase(),
  );
  if (idx < 0) throw new Error('Lead not found.');

  const cur = all[idx];
  const canEditAll = canViewAllLeadStatuses(actor.role);
  if (!canEditAll && cur.created_by_user_id !== actor.id && cur.assigned_to !== actor.id) {
    throw new Error('FORBIDDEN: You can only update leads you created or own.');
  }

  const nextStatus: LeadLifecycleStatus =
    patch.status && LEAD_STATUS_LIST.includes(patch.status) ? patch.status : cur.status;
  const nextReason =
    patch.cancellationReason !== undefined ? clampString(patch.cancellationReason, 400) : cur.cancellation_reason;

  if ((nextStatus === 'Cancelled' || nextStatus === 'Lost') && nextReason.trim().length < 3) {
    throw new Error('Please provide a clear reason when marking a lead Cancelled or Lost.');
  }

  const actorCaps = getCapabilitiesForRole(actor.role);
  const requestedAssigned = patch.assignedTo ? clampString(patch.assignedTo, 40) : '';
  if (actorCaps.pipelineScope === 'OWN' && requestedAssigned && requestedAssigned !== cur.assigned_to) {
    throw new Error('FORBIDDEN: Advisors cannot reassign leads to another staff member.');
  }
  const nextAssignedTo =
    actorCaps.pipelineScope === 'OWN' ? cur.assigned_to : requestedAssigned || cur.assigned_to;

  const updated: UnifiedLeadRecord = {
    ...cur,
    // reference_code is ALWAYS PERMANENT and IMMUTABLE
    reference_code: cur.reference_code,
    contact_name: patch.contactName !== undefined ? clampString(patch.contactName, 140) || cur.contact_name : cur.contact_name,
    contact_phone: patch.contactPhone !== undefined ? clampString(patch.contactPhone, 40) || cur.contact_phone : cur.contact_phone,
    contact_email: patch.contactEmail !== undefined ? clampString(patch.contactEmail, 140) : cur.contact_email,
    source_channel: patch.sourceChannel !== undefined ? clampString(patch.sourceChannel, 60) || cur.source_channel : cur.source_channel,
    community: patch.community !== undefined ? clampString(patch.community, 100) : cur.community,
    property_price_aed:
      patch.propertyPriceAed !== undefined ? parseFiniteNonNeg(patch.propertyPriceAed) : cur.property_price_aed,
    monthly_income_aed:
      patch.monthlyIncomeAed !== undefined ? parseFiniteNonNeg(patch.monthlyIncomeAed) : cur.monthly_income_aed,
    borrower_profile: patch.borrowerProfile !== undefined ? clampString(patch.borrowerProfile, 40) : cur.borrower_profile,
    notes: patch.notes !== undefined ? clampString(patch.notes, 1200) : cur.notes,
    status: nextStatus,
    status_notice:
      patch.statusNotice !== undefined
        ? clampString(patch.statusNotice, 300)
        : nextStatus === 'Cancelled' || nextStatus === 'Lost'
          ? `ALERT (${nextStatus.toUpperCase()}): ${nextReason}`
          : cur.status_notice,
    cancellation_reason: nextReason,
    follow_up_condition:
      patch.followUpCondition !== undefined ? clampString(patch.followUpCondition, 200) : cur.follow_up_condition,
    next_follow_up_date:
      patch.nextFollowUpDate !== undefined ? clampString(patch.nextFollowUpDate, 20) : cur.next_follow_up_date,
    assigned_to: nextAssignedTo,
    assigned_to_name: resolveStaffName(nextAssignedTo, cur.assigned_to_name),
    case_login_ref_id:
      patch.caseLoginRefId !== undefined ? clampString(patch.caseLoginRefId, 60) : cur.case_login_ref_id,
    updated_at: new Date().toISOString(),
  };

  await writeSingleUnifiedLead(updated, actor.id);
  return updated;
}

export async function markLeadCaseLoggedIn(refCode: string, actor: SessionUser): Promise<UnifiedLeadRecord | null> {
  const existing = await findUnifiedLeadByRef(refCode);
  if (!existing) return null;
  return updateUnifiedLead(
    existing.id,
    {
      status: 'Logged In',
      caseLoginRefId: existing.reference_code,
      statusNotice: `Case Login created carrying permanent Ref # ${existing.reference_code}.`,
      followUpCondition: 'Active Case Login — Client Portal & Document Vault live',
    },
    actor,
  );
}

/** Serialised across server instances: see withSharedLock. */
export function createUnifiedLead(...args: Parameters<typeof createUnifiedLeadUnlocked>): ReturnType<typeof createUnifiedLeadUnlocked> {
  return withSharedLock('leads', () => createUnifiedLeadUnlocked(...args));
}

/** Serialised across server instances: see withSharedLock. */
export function updateUnifiedLead(...args: Parameters<typeof updateUnifiedLeadUnlocked>): ReturnType<typeof updateUnifiedLeadUnlocked> {
  return withSharedLock('leads', () => updateUnifiedLeadUnlocked(...args));
}
