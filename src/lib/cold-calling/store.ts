import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SessionUser } from '@/lib/domain/types';
import { readSetting, writeSetting } from '@/lib/office/store';
import { clampString } from '@/lib/security/guards';
import { canViewAllLeadStatuses, createUnifiedLead, dubaiTodayIsoLead, type UnifiedLeadRecord } from '@/lib/leads/store';
import { COLD_CALL_STATUSES, type ColdCallRecord, type ColdCallStatus } from './types';

export { COLD_CALL_STATUSES, type ColdCallRecord, type ColdCallStatus };

const SETTING_KEY = 'bw_cold_calling_v1';
const LOCAL_STORE_PATH = path.join(os.tmpdir(), 'betterway-os-cold-calling-v1.json');

function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

function buildSeedColdCalls(): ColdCallRecord[] {
  const today = dubaiTodayIsoLead();
  const yesterday = dubaiTodayIsoLead(new Date(Date.now() - 86_400_000));
  const tomorrow = dubaiTodayIsoLead(new Date(Date.now() + 86_400_000));
  const now = new Date().toISOString();

  return [
    {
      id: 'cc_seed_01',
      phoneNumber: '+971 50 318 9044',
      contactName: 'Faisal Al-Rashid',
      companyOrSource: 'Dubai Hills Owners List',
      listName: 'Q4 Villa Refinance',
      status: 'Follow-Up Required',
      remarks: 'Currently paying 5.75% variable with DIB. Wants 3-bank buyout comparison after 4 PM.',
      followUpDate: today,
      followUpTime: '16:00',
      followUpCondition: 'Hot Callback Today — Send Buyout Savings Quote',
      followUpNotes: 'Confirm remaining principal balance (~AED 2.9M) & salary bank.',
      attemptCount: 2,
      lastCalledAt: now,
      createdByUserId: 'USR-07',
      createdByName: 'Asif Khan',
      assignedToUserId: 'USR-07',
      assignedToName: 'Asif Khan',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cc_seed_02',
      phoneNumber: '+971 55 884 2219',
      contactName: 'Sonia Kapoor',
      companyOrSource: 'Emaar Handover Database',
      listName: 'Dubai Creek Handover',
      status: 'Callback Later',
      remarks: 'Handover due next month (AED 2.4M 2BR). Missed call yesterday — requested urgent callback.',
      followUpDate: yesterday,
      followUpTime: '11:30',
      followUpCondition: 'OVERDUE FOLLOW-UP — Handover SOA Financing',
      followUpNotes: 'Ask for Developer SOA and Passport/EID to lock pre-approval.',
      attemptCount: 3,
      lastCalledAt: now,
      createdByUserId: 'USR-03',
      createdByName: 'Daniel Xavier',
      assignedToUserId: 'USR-03',
      assignedToName: 'Daniel Xavier',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cc_seed_03',
      phoneNumber: '+971 56 402 7710',
      contactName: 'Omar Farooq',
      companyOrSource: 'Business Bay Investors',
      listName: 'Investor Equity Release',
      status: 'Follow-Up Required',
      remarks: 'Owns 2 debt-free apartments in Business Bay; interested in 60% equity release.',
      followUpDate: tomorrow,
      followUpTime: '10:30',
      followUpCondition: 'Scheduled Tomorrow — Equity Release Structuring',
      followUpNotes: 'Prepare Mashreq & ADCB equity release rates.',
      attemptCount: 1,
      lastCalledAt: now,
      createdByUserId: 'USR-07',
      createdByName: 'Asif Khan',
      assignedToUserId: 'USR-07',
      assignedToName: 'Asif Khan',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cc_seed_04',
      phoneNumber: '+971 52 910 4421',
      contactName: 'Rami Haddad',
      companyOrSource: 'Marina Towers Owners',
      listName: 'Q4 Villa Refinance',
      status: 'Interested - Lead Generated',
      remarks: 'Qualified on call #2 — converted to Leads page with permanent Ref # BW-REF-2026-1002.',
      followUpDate: '',
      followUpTime: '',
      followUpCondition: 'Converted to Lead (BW-REF-2026-1002)',
      followUpNotes: 'Proceeding to Enquiry & Case Login with same Ref #.',
      attemptCount: 2,
      lastCalledAt: now,
      generatedLeadId: 'lead_bw_1002',
      generatedLeadRef: 'BW-REF-2026-1002',
      createdByUserId: 'USR-07',
      createdByName: 'Asif Khan',
      assignedToUserId: 'USR-07',
      assignedToName: 'Asif Khan',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cc_seed_05',
      phoneNumber: '+971 50 773 5109',
      contactName: 'Khalid Al-Maktoum Office',
      companyOrSource: 'Palm Resale Registry',
      listName: 'Prime Dubai Resale',
      status: 'New',
      remarks: 'Fresh number — verify buyer financing requirement for Palm 3BR.',
      followUpDate: '',
      followUpTime: '',
      followUpCondition: 'Pending First Dial',
      followUpNotes: '',
      attemptCount: 0,
      lastCalledAt: '',
      createdByUserId: 'USR-03',
      createdByName: 'Daniel Xavier',
      assignedToUserId: 'USR-03',
      assignedToName: 'Daniel Xavier',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cc_seed_06',
      phoneNumber: '+971 58 612 0093',
      contactName: 'Mark Henderson',
      companyOrSource: 'JVC Prospects',
      listName: 'General Outbound',
      status: 'Not Interested / DNC',
      remarks: 'Already closed cash purchase last week. Do not call again.',
      followUpDate: '',
      followUpTime: '',
      followUpCondition: 'Closed / DNC',
      followUpNotes: '',
      attemptCount: 1,
      lastCalledAt: now,
      createdByUserId: 'USR-07',
      createdByName: 'Asif Khan',
      assignedToUserId: 'USR-07',
      assignedToName: 'Asif Khan',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function readLocalColdCalls(): ColdCallRecord[] | null {
  try {
    if (!fs.existsSync(LOCAL_STORE_PATH)) return null;
    const raw = fs.readFileSync(LOCAL_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ColdCallRecord[]) : null;
  } catch {
    return null;
  }
}

function writeLocalColdCalls(rows: ColdCallRecord[]): void {
  try {
    fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(rows, null, 2), 'utf8');
  } catch {
    /* ignore */
  }
}

export async function loadAllColdCalls(): Promise<ColdCallRecord[]> {
  const allowTestSeed = process.env.VITEST === 'true';
  if (isSupabaseConfigured()) {
    try {
      const saved = await readSetting<ColdCallRecord[]>(SETTING_KEY, []);
      if (Array.isArray(saved) && saved.length > 0) return saved;
      if (!allowTestSeed) return [];
      const seeded = buildSeedColdCalls();
      await writeSetting(SETTING_KEY, seeded, 'USR-01');
      return seeded;
    } catch {
      /* fallback */
    }
  }
  const local = readLocalColdCalls();
  if (local && local.length > 0) return local;
  if (!allowTestSeed) return [];
  const seeded = buildSeedColdCalls();
  writeLocalColdCalls(seeded);
  return seeded;
}

async function saveAllColdCalls(rows: ColdCallRecord[], actorId = 'USR-01'): Promise<void> {
  writeLocalColdCalls(rows);
  if (isSupabaseConfigured()) {
    try {
      await writeSetting(SETTING_KEY, rows, actorId);
    } catch {
      /* ignore */
    }
  }
}

export async function listColdCallsForUser(user: SessionUser): Promise<ColdCallRecord[]> {
  const all = await loadAllColdCalls();
  const seeAll = canViewAllLeadStatuses(user.role);
  return all
    .filter((r) => seeAll || r.createdByUserId === user.id || r.assignedToUserId === user.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function isFollowUpColdCall(r: ColdCallRecord): boolean {
  if (r.status === 'Interested - Lead Generated' || r.status === 'Not Interested / DNC' || r.status === 'Cancelled') {
    return false;
  }
  return Boolean(
    r.followUpDate ||
      r.status === 'Follow-Up Required' ||
      r.status === 'Callback Later' ||
      r.status === 'No Answer',
  );
}

export async function addColdCallRow(
  input: {
    phoneNumber: string;
    contactName?: string;
    companyOrSource?: string;
    listName?: string;
    status?: ColdCallStatus;
    remarks?: string;
    followUpDate?: string;
    followUpTime?: string;
    followUpCondition?: string;
    followUpNotes?: string;
  },
  actor: SessionUser,
): Promise<ColdCallRecord> {
  const phone = clampString(input.phoneNumber, 40);
  if (phone.replace(/\D/g, '').length < 6) {
    throw new Error('Enter a valid phone number (at least 6 digits).');
  }
  const all = await loadAllColdCalls();
  const now = new Date().toISOString();
  const status: ColdCallStatus =
    input.status && COLD_CALL_STATUSES.includes(input.status)
      ? input.status
      : input.followUpDate
        ? 'Follow-Up Required'
        : 'New';

  const row: ColdCallRecord = {
    id: `cc_${crypto.randomBytes(6).toString('hex')}`,
    phoneNumber: phone,
    contactName: clampString(input.contactName ?? '', 120) || 'Prospect',
    companyOrSource: clampString(input.companyOrSource ?? 'Cold Calling List', 100),
    listName: clampString(input.listName ?? 'General Outbound', 80),
    status,
    remarks: clampString(input.remarks ?? '', 600),
    followUpDate: clampString(input.followUpDate ?? '', 20),
    followUpTime: clampString(input.followUpTime ?? '', 10),
    followUpCondition:
      clampString(input.followUpCondition ?? '', 180) ||
      (status === 'Follow-Up Required' ? 'Follow-Up Scheduled' : 'Ready to Dial'),
    followUpNotes: clampString(input.followUpNotes ?? '', 500),
    attemptCount: 0,
    lastCalledAt: '',
    createdByUserId: actor.id,
    createdByName: actor.name,
    assignedToUserId: actor.id,
    assignedToName: actor.name,
    createdAt: now,
    updatedAt: now,
  };

  await saveAllColdCalls([row, ...all], actor.id);
  return row;
}

/** Parses multi-line paste: `phone | name | remarks` or `phone, name, remarks` or `phone\tname\tremarks` or just `phone`. */
export async function bulkAddColdCallRows(
  rawLines: string,
  listName: string,
  actor: SessionUser,
): Promise<ColdCallRecord[]> {
  const lines = String(rawLines || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) throw new Error('Paste at least one phone number.');

  const all = await loadAllColdCalls();
  const now = new Date().toISOString();
  const created: ColdCallRecord[] = [];

  for (const line of lines.slice(0, 200)) {
    const parts = line.includes('|')
      ? line.split('|')
      : line.includes('\t')
        ? line.split('\t')
        : line.split(',');
    const phone = clampString(parts[0] ?? '', 40);
    if (phone.replace(/\D/g, '').length < 6) continue;
    const contactName = clampString(parts[1] ?? '', 120) || 'Prospect';
    const remarks = clampString(parts.slice(2).join(' — '), 600);
    created.push({
      id: `cc_${crypto.randomBytes(6).toString('hex')}`,
      phoneNumber: phone,
      contactName,
      companyOrSource: clampString(listName || 'Bulk Cold List', 100),
      listName: clampString(listName || 'Bulk Cold List', 80),
      status: 'New',
      remarks,
      followUpDate: '',
      followUpTime: '',
      followUpCondition: 'Pending First Dial',
      followUpNotes: '',
      attemptCount: 0,
      lastCalledAt: '',
      createdByUserId: actor.id,
      createdByName: actor.name,
      assignedToUserId: actor.id,
      assignedToName: actor.name,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (created.length === 0) {
    throw new Error('No valid phone numbers found in pasted text.');
  }

  await saveAllColdCalls([...created, ...all], actor.id);
  return created;
}

export async function updateColdCallRow(
  id: string,
  patch: Partial<{
    phoneNumber: string;
    contactName: string;
    companyOrSource: string;
    listName: string;
    status: ColdCallStatus;
    remarks: string;
    followUpDate: string;
    followUpTime: string;
    followUpCondition: string;
    followUpNotes: string;
    incrementAttempt: boolean;
  }>,
  actor: SessionUser,
): Promise<ColdCallRecord> {
  const all = await loadAllColdCalls();
  const idx = all.findIndex((r) => r.id === id);
  if (idx < 0) throw new Error('Cold calling row not found.');
  const cur = all[idx];
  const canAll = canViewAllLeadStatuses(actor.role);
  if (!canAll && cur.createdByUserId !== actor.id && cur.assignedToUserId !== actor.id) {
    throw new Error('FORBIDDEN: You can only edit your own cold calling entries.');
  }

  const now = new Date().toISOString();
  const nextStatus: ColdCallStatus =
    patch.status && COLD_CALL_STATUSES.includes(patch.status) ? patch.status : cur.status;

  const updated: ColdCallRecord = {
    ...cur,
    phoneNumber: patch.phoneNumber !== undefined ? clampString(patch.phoneNumber, 40) || cur.phoneNumber : cur.phoneNumber,
    contactName: patch.contactName !== undefined ? clampString(patch.contactName, 120) || cur.contactName : cur.contactName,
    companyOrSource:
      patch.companyOrSource !== undefined ? clampString(patch.companyOrSource, 100) : cur.companyOrSource,
    listName: patch.listName !== undefined ? clampString(patch.listName, 80) : cur.listName,
    status: nextStatus,
    remarks: patch.remarks !== undefined ? clampString(patch.remarks, 600) : cur.remarks,
    followUpDate: patch.followUpDate !== undefined ? clampString(patch.followUpDate, 20) : cur.followUpDate,
    followUpTime: patch.followUpTime !== undefined ? clampString(patch.followUpTime, 10) : cur.followUpTime,
    followUpCondition:
      patch.followUpCondition !== undefined ? clampString(patch.followUpCondition, 180) : cur.followUpCondition,
    followUpNotes: patch.followUpNotes !== undefined ? clampString(patch.followUpNotes, 500) : cur.followUpNotes,
    attemptCount: patch.incrementAttempt ? cur.attemptCount + 1 : cur.attemptCount,
    lastCalledAt: patch.incrementAttempt ? now : cur.lastCalledAt,
    updatedAt: now,
  };

  const next = [...all];
  next[idx] = updated;
  await saveAllColdCalls(next, actor.id);
  return updated;
}

export async function convertColdCallToLead(
  id: string,
  extras: {
    contactName?: string;
    contactEmail?: string;
    community?: string;
    propertyPriceAed?: number;
    monthlyIncomeAed?: number;
    borrowerProfile?: string;
    notes?: string;
  },
  actor: SessionUser,
): Promise<{ coldCall: ColdCallRecord; lead: UnifiedLeadRecord }> {
  const all = await loadAllColdCalls();
  const idx = all.findIndex((r) => r.id === id);
  if (idx < 0) throw new Error('Cold calling row not found.');
  const cur = all[idx];

  const lead = await createUnifiedLead(
    {
      contactName: clampString(extras.contactName || cur.contactName || 'Cold Call Lead', 140),
      contactPhone: cur.phoneNumber,
      contactEmail: extras.contactEmail ?? '',
      sourceChannel: 'Cold Calling',
      sourceColdCallId: cur.id,
      referrerName: cur.companyOrSource || cur.listName || 'Cold Calling Desk',
      community: extras.community || 'Dubai',
      propertyPriceAed: Number(extras.propertyPriceAed || 2_500_000),
      monthlyIncomeAed: Number(extras.monthlyIncomeAed || 40_000),
      borrowerProfile: extras.borrowerProfile || 'salaried',
      notes: [cur.remarks, cur.followUpNotes, extras.notes].filter(Boolean).join(' · '),
      status: 'In Process',
      statusNotice: `Lead generated from Cold Calling (${cur.phoneNumber}) — permanent Ref # created.`,
      followUpCondition: 'New Cold-Call Lead — Proceed to Enquiry & Case Login',
    },
    actor,
  );

  const now = new Date().toISOString();
  const updated: ColdCallRecord = {
    ...cur,
    contactName: lead.contact_name,
    status: 'Interested - Lead Generated',
    generatedLeadId: lead.id,
    generatedLeadRef: lead.reference_code,
    followUpCondition: `Converted to Lead (${lead.reference_code})`,
    remarks: cur.remarks
      ? `${cur.remarks} [Lead Ref: ${lead.reference_code}]`
      : `Converted to Lead (${lead.reference_code})`,
    updatedAt: now,
  };

  const next = [...all];
  next[idx] = updated;
  await saveAllColdCalls(next, actor.id);
  return { coldCall: updated, lead };
}

export async function deleteColdCallRow(id: string, actor: SessionUser): Promise<void> {
  const all = await loadAllColdCalls();
  const cur = all.find((r) => r.id === id);
  if (!cur) throw new Error('Cold calling row not found.');
  const canAll = canViewAllLeadStatuses(actor.role);
  if (!canAll && cur.createdByUserId !== actor.id) {
    throw new Error('FORBIDDEN: Only the creator, manager or owner can remove this entry.');
  }
  await saveAllColdCalls(
    all.filter((r) => r.id !== id),
    actor.id,
  );
}
