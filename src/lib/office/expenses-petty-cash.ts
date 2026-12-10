/**
 * Betterway Mortgages OS — Home Expense Sheet & Petty Cash Domain Engine
 *
 * Isolation & Governance Rules:
 * - Every authenticated staff member enters their own Expense Claims & Petty Cash Vouchers
 *   on their profile Home Page (`/os`) with receipt proof and/or description.
 * - Non-Owners can strictly view ONLY their own submitted claims (`submittedById === user.id`).
 * - ONLY Owners (`OWNER`: Warda Kapadia & Shabib Siraj) can view everyone's claims all together,
 *   approve/reject/reimburse staff claims, and inspect per-staff consolidated totals.
 * - Company Expense Sheet & Company Petty Cash Cashbook live alongside on the Home Page
 *   for Owners & Office Admin, with automatic Petty Cash Cash-in-Hand reconciliation when
 *   staff claims or company expenses are settled from the Petty Cash Float.
 */

import type { UserRole } from '@/lib/domain/types';

export type StaffClaimLedger = 'EXPENSE_CLAIM' | 'PETTY_CASH';
export type StaffClaimStatus = 'Submitted' | 'Approved' | 'Reimbursed' | 'Rejected';
export type VatMode = 'NONE' | 'ADD_5_PCT' | 'INCLUSIVE_5_PCT';
export type CompanyExpenseStatus = 'Paid' | 'Pending Payment' | 'Approved';
export type PettyCashEntryType = 'TOP_UP' | 'DISBURSEMENT';

export const STAFF_EXPENSE_CATEGORIES = [
  'Client Coffee & Hospitality',
  'Fuel, Parking & Salik',
  'Courier & Bank / DLD Delivery',
  'Valuation & Trustee Visit Transport',
  'Printing & Office Stationery',
  'Mobile, SIM & Telecom',
  'Client Advisory & Events',
  'Pantry & Refreshments',
  'Software & Tools',
  'Other Staff Expense',
] as const;

export const COMPANY_EXPENSE_CATEGORIES = [
  'Office Rent & Facilities (Oud Metha HQ)',
  'DEWA, Etisalat Fiber & Utilities',
  'DET Licence, Visa & MOHRE Fees',
  'CRM, Cloud & Software Subscriptions',
  'Digital Marketing & Lead Campaigns',
  'Office Pantry & Hospitality',
  'Courier, Printing & Stationery',
  'Legal, Audit & Compliance',
  'Bank Charges & Corporate Fees',
  'Office Maintenance & IT Equipment',
  'Other Company Operating Expense',
] as const;

export const PETTY_CASH_CATEGORIES = [
  'Opening Float / Cash Replenishment',
  'Office Pantry & Refreshments',
  'Courier & Document Attestation',
  'Printing & Stationery',
  'Local Transport, Parking & Salik',
  'Office Repairs & Maintenance',
  'Staff Claim Cash Settlement',
  'Guest & Bank Officer Hospitality',
  'Miscellaneous Petty Cash',
] as const;

export const STAFF_PAYMENT_METHODS = [
  'Personal Cash',
  'Personal Card',
  'Petty Cash Float',
  'Company Card',
] as const;

export const COMPANY_PAYMENT_CHANNELS = [
  'Corporate Bank Transfer',
  'Company Card',
  'Petty Cash Float',
  'Corporate Cheque',
] as const;

export const ALLOWED_PROOF_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
]);

export const MAX_PROOFS_PER_ENTRY = 3;
export const MAX_PROOF_DATA_URL_LENGTH = 750_000; // ~550 KB binary
export const PETTY_CASH_LOW_BALANCE_AED = 1_000;

export interface ExpenseProofAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl?: string;
  url?: string;
  uploadedAt: string;
}

export interface StaffExpenseClaim {
  id: string;
  voucherNo: string;
  date: string; // YYYY-MM-DD (Dubai)
  ledger: StaffClaimLedger;
  category: string;
  vendor: string;
  description: string;
  proofRef: string;
  proofs: ExpenseProofAttachment[];
  netAmountAed: number;
  vatAed: number;
  amountAed: number; // gross total in AED
  vatMode: VatMode;
  paymentMethod: string;
  caseRef: string;
  status: StaffClaimStatus;
  submittedById: string;
  submittedByName: string;
  submittedByEmpCode: string;
  submittedByRole: string;
  submittedByDepartment: string;
  ownerNote: string;
  decidedById: string;
  decidedByName: string;
  decidedAt: string;
  reimbursedChannel: string;
  linkedPettyCashId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyExpenseRecord {
  id: string;
  refNo: string;
  date: string;
  category: string;
  vendor: string;
  invoiceNo: string;
  description: string;
  proofRef: string;
  proofs: ExpenseProofAttachment[];
  netAmountAed: number;
  vatAed: number;
  amountAed: number; // gross total in AED
  vatMode: VatMode;
  paymentChannel: string;
  status: CompanyExpenseStatus;
  recordedById: string;
  recordedByName: string;
  linkedPettyCashId: string;
  createdAt: string;
  updatedAt: string;
}

export interface PettyCashEntry {
  id: string;
  voucherNo: string;
  date: string;
  entryType: PettyCashEntryType;
  category: string;
  partyName: string; // Custodian, staff recipient, or merchant
  description: string;
  proofRef: string;
  proofs: ExpenseProofAttachment[];
  amountAed: number;
  recordedById: string;
  recordedByName: string;
  linkedClaimId: string;
  linkedCompanyExpenseId: string;
  createdAt: string;
  updatedAt: string;
}

export interface PettyCashLedgerRow extends PettyCashEntry {
  cashInAed: number;
  cashOutAed: number;
  runningBalanceAed: number;
}

export interface PettyCashSummary {
  cashInAed: number;
  cashOutAed: number;
  balanceAed: number;
  monthOutAed: number;
  voucherCount: number;
  lowBalanceAlert: boolean;
}

export interface StaffClaimMemberBreakdown {
  userId: string;
  name: string;
  empCode: string;
  department: string;
  role: string;
  totalCount: number;
  pendingCount: number;
  totalClaimedAed: number;
  pendingAed: number;
  approvedAed: number;
  reimbursedAed: number;
  pettyCashAed: number;
}

export interface StaffClaimsSummary {
  totalCount: number;
  totalClaimedAed: number;
  pendingCount: number;
  pendingAed: number;
  approvedCount: number;
  approvedAed: number;
  reimbursedCount: number;
  reimbursedAed: number;
  rejectedCount: number;
  pettyCashClaimsAed: number;
  byStaff: StaffClaimMemberBreakdown[];
}

export interface CompanyExpensesSummary {
  totalCount: number;
  totalNetAed: number;
  totalVatAed: number;
  totalGrossAed: number;
  paidAed: number;
  pendingAed: number;
  pendingCount: number;
  pettyCashFundedAed: number;
  byCategory: Array<{ category: string; totalAed: number; count: number }>;
}

export interface ExpenseHubStoreState {
  version: number;
  seededDemo: boolean;
  staffClaims: StaffExpenseClaim[];
  companyExpenses: CompanyExpenseRecord[];
  pettyCash: PettyCashEntry[];
}

export interface ExpenseHubPayload {
  todayDubai: string;
  permissions: {
    canSubmitOwnClaim: boolean;
    /** STRICTLY OWNER ONLY (Warda Kapadia & Shabib Siraj) */
    canViewAllStaffClaims: boolean;
    /** STRICTLY OWNER ONLY */
    canDecideStaffClaims: boolean;
    /** OWNER & OFFICE_ADMIN */
    canManageCompanyLedger: boolean;
  };
  myClaims: StaffExpenseClaim[];
  mySummary: StaffClaimsSummary;
  /** Strictly omitted/undefined for non-Owners */
  allStaffClaims?: StaffExpenseClaim[];
  /** Strictly omitted/undefined for non-Owners */
  allStaffSummary?: StaffClaimsSummary;
  /** Strictly omitted/undefined for non-Owner / non-Office-Admin roles */
  companyExpenses?: CompanyExpenseRecord[];
  companySummary?: CompanyExpensesSummary;
  pettyCashLedger?: PettyCashLedgerRow[];
  pettyCashSummary?: PettyCashSummary;
}

/** STRICTLY OWNER ONLY: Only Warda Kapadia & Shabib Siraj can view everyone's staff claims together. */
export function canViewAllStaffClaims(role: UserRole | string | undefined): boolean {
  return role === 'OWNER';
}

/** Owners & Office Admin manage the Company Expense Sheet and Company Petty Cash Cashbook. */
export function canManageCompanyLedger(role: UserRole | string | undefined): boolean {
  return role === 'OWNER' || role === 'OFFICE_ADMIN';
}

export function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function dubaiTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
}

/**
 * Computes UAE 5% FTA VAT split from an entered AED figure.
 * - NONE: 0% VAT (net = amount, total = amount)
 * - ADD_5_PCT: amount is net, adds 5% VAT
 * - INCLUSIVE_5_PCT: amount already includes 5% VAT (net = amount / 1.05)
 */
export function computeVatSplit(amountAed: number, vatMode: VatMode): {
  netAed: number;
  vatAed: number;
  totalAed: number;
} {
  const safe = Number.isFinite(amountAed) && amountAed > 0 ? round2(amountAed) : 0;
  if (vatMode === 'ADD_5_PCT') {
    const vatAed = round2(safe * 0.05);
    return { netAed: safe, vatAed, totalAed: round2(safe + vatAed) };
  }
  if (vatMode === 'INCLUSIVE_5_PCT') {
    const netAed = round2(safe / 1.05);
    const vatAed = round2(safe - netAed);
    return { netAed, vatAed, totalAed: safe };
  }
  return { netAed: safe, vatAed: 0, totalAed: safe };
}

/**
 * Enforces the user rule: every entry must include at least a proof (file or receipt reference)
 * OR a clear description (or both).
 */
export function validateProofOrDescription(input: {
  description?: string | null;
  proofRef?: string | null;
  proofs?: unknown[] | null;
}): { ok: true } | { ok: false; error: string } {
  const hasDesc = String(input.description ?? '').trim().length >= 2;
  const hasRef = String(input.proofRef ?? '').trim().length >= 2;
  const hasFiles = Array.isArray(input.proofs) && input.proofs.length > 0;
  if (!hasDesc && !hasRef && !hasFiles) {
    return {
      ok: false,
      error: 'Please attach a receipt proof (photo/PDF or receipt reference) or enter a description.',
    };
  }
  return { ok: true };
}

/** Validates and normalizes proof attachments, stripping unsafe MIME types or oversized payloads. */
export function sanitizeProofAttachments(raw: unknown): ExpenseProofAttachment[] {
  if (!Array.isArray(raw)) return [];
  const out: ExpenseProofAttachment[] = [];
  for (const item of raw) {
    if (out.length >= MAX_PROOFS_PER_ENTRY) break;
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = String(obj.name ?? '').trim().replace(/[\r\n<>"]/g, '').slice(0, 140);
    const mimeType = String(obj.mimeType ?? '').trim().toLowerCase();
    if (!name || !ALLOWED_PROOF_MIMES.has(mimeType)) continue;

    let dataUrl: string | undefined;
    if (typeof obj.dataUrl === 'string' && obj.dataUrl.startsWith(`data:${mimeType};base64,`)) {
      if (obj.dataUrl.length <= MAX_PROOF_DATA_URL_LENGTH) {
        dataUrl = obj.dataUrl;
      }
    }
    let url: string | undefined;
    if (typeof obj.url === 'string' && /^(\/api\/v1\/attachments\?|https?:\/\/)/i.test(obj.url.trim())) {
      url = obj.url.trim().slice(0, 500);
    }
    if (!dataUrl && !url) continue;

    const sizeBytes = Number.isFinite(Number(obj.sizeBytes)) && Number(obj.sizeBytes) >= 0
      ? Math.min(Number(obj.sizeBytes), 25 * 1024 * 1024)
      : 0;

    out.push({
      id: String(obj.id ?? `prf_${Date.now()}_${out.length}`).replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 64) || `prf_${out.length}`,
      name,
      mimeType,
      sizeBytes,
      dataUrl,
      url,
      uploadedAt: typeof obj.uploadedAt === 'string' && obj.uploadedAt ? obj.uploadedAt.slice(0, 40) : new Date().toISOString(),
    });
  }
  return out;
}

export function computePettyCashLedger(
  entries: PettyCashEntry[],
  monthPrefix = dubaiTodayIso().slice(0, 7),
): { rows: PettyCashLedgerRow[]; summary: PettyCashSummary } {
  const chronological = [...entries].sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate !== 0) return byDate;
    return a.createdAt.localeCompare(b.createdAt);
  });

  let running = 0;
  let cashInAed = 0;
  let cashOutAed = 0;
  let monthOutAed = 0;

  const computed: PettyCashLedgerRow[] = chronological.map((entry) => {
    const amt = round2(Math.max(0, Number(entry.amountAed || 0)));
    const isTopUp = entry.entryType === 'TOP_UP';
    const cashIn = isTopUp ? amt : 0;
    const cashOut = isTopUp ? 0 : amt;
    running = round2(running + cashIn - cashOut);
    cashInAed = round2(cashInAed + cashIn);
    cashOutAed = round2(cashOutAed + cashOut);
    if (!isTopUp && entry.date.startsWith(monthPrefix)) {
      monthOutAed = round2(monthOutAed + cashOut);
    }
    return {
      ...entry,
      amountAed: amt,
      cashInAed: cashIn,
      cashOutAed: cashOut,
      runningBalanceAed: running,
    };
  });

  // Display newest first while preserving accurate chronological running balance per row
  const rows = [...computed].reverse();

  return {
    rows,
    summary: {
      cashInAed,
      cashOutAed,
      balanceAed: running,
      monthOutAed,
      voucherCount: entries.length,
      lowBalanceAlert: entries.length > 0 && running < PETTY_CASH_LOW_BALANCE_AED,
    },
  };
}

export function computeStaffClaimsSummary(claims: StaffExpenseClaim[]): StaffClaimsSummary {
  let totalClaimedAed = 0;
  let pendingCount = 0;
  let pendingAed = 0;
  let approvedCount = 0;
  let approvedAed = 0;
  let reimbursedCount = 0;
  let reimbursedAed = 0;
  let rejectedCount = 0;
  let pettyCashClaimsAed = 0;

  const byStaffMap = new Map<string, StaffClaimMemberBreakdown>();

  for (const c of claims) {
    const amt = round2(Math.max(0, Number(c.amountAed || 0)));
    const active = c.status !== 'Rejected';
    if (active) totalClaimedAed = round2(totalClaimedAed + amt);
    if (c.status === 'Submitted') {
      pendingCount += 1;
      pendingAed = round2(pendingAed + amt);
    } else if (c.status === 'Approved') {
      approvedCount += 1;
      approvedAed = round2(approvedAed + amt);
    } else if (c.status === 'Reimbursed') {
      reimbursedCount += 1;
      reimbursedAed = round2(reimbursedAed + amt);
    } else if (c.status === 'Rejected') {
      rejectedCount += 1;
    }
    if (c.ledger === 'PETTY_CASH' && active) {
      pettyCashClaimsAed = round2(pettyCashClaimsAed + amt);
    }

    const cur = byStaffMap.get(c.submittedById) ?? {
      userId: c.submittedById,
      name: c.submittedByName,
      empCode: c.submittedByEmpCode,
      department: c.submittedByDepartment,
      role: c.submittedByRole,
      totalCount: 0,
      pendingCount: 0,
      totalClaimedAed: 0,
      pendingAed: 0,
      approvedAed: 0,
      reimbursedAed: 0,
      pettyCashAed: 0,
    };
    cur.totalCount += 1;
    if (active) cur.totalClaimedAed = round2(cur.totalClaimedAed + amt);
    if (c.status === 'Submitted') {
      cur.pendingCount += 1;
      cur.pendingAed = round2(cur.pendingAed + amt);
    } else if (c.status === 'Approved') {
      cur.approvedAed = round2(cur.approvedAed + amt);
    } else if (c.status === 'Reimbursed') {
      cur.reimbursedAed = round2(cur.reimbursedAed + amt);
    }
    if (c.ledger === 'PETTY_CASH' && active) {
      cur.pettyCashAed = round2(cur.pettyCashAed + amt);
    }
    byStaffMap.set(c.submittedById, cur);
  }

  const byStaff = [...byStaffMap.values()].sort((a, b) => b.totalClaimedAed - a.totalClaimedAed);

  return {
    totalCount: claims.length,
    totalClaimedAed,
    pendingCount,
    pendingAed,
    approvedCount,
    approvedAed,
    reimbursedCount,
    reimbursedAed,
    rejectedCount,
    pettyCashClaimsAed,
    byStaff,
  };
}

export function computeCompanyExpensesSummary(expenses: CompanyExpenseRecord[]): CompanyExpensesSummary {
  let totalNetAed = 0;
  let totalVatAed = 0;
  let totalGrossAed = 0;
  let paidAed = 0;
  let pendingAed = 0;
  let pendingCount = 0;
  let pettyCashFundedAed = 0;
  const catMap = new Map<string, { totalAed: number; count: number }>();

  for (const e of expenses) {
    const net = round2(Math.max(0, Number(e.netAmountAed || 0)));
    const vat = round2(Math.max(0, Number(e.vatAed || 0)));
    const gross = round2(Math.max(0, Number(e.amountAed || 0)));
    totalNetAed = round2(totalNetAed + net);
    totalVatAed = round2(totalVatAed + vat);
    totalGrossAed = round2(totalGrossAed + gross);
    if (e.status === 'Paid') {
      paidAed = round2(paidAed + gross);
    } else {
      pendingAed = round2(pendingAed + gross);
      pendingCount += 1;
    }
    if (e.status === 'Paid' && e.paymentChannel === 'Petty Cash Float') {
      pettyCashFundedAed = round2(pettyCashFundedAed + gross);
    }
    const prev = catMap.get(e.category) ?? { totalAed: 0, count: 0 };
    catMap.set(e.category, { totalAed: round2(prev.totalAed + gross), count: prev.count + 1 });
  }

  return {
    totalCount: expenses.length,
    totalNetAed,
    totalVatAed,
    totalGrossAed,
    paidAed,
    pendingAed,
    pendingCount,
    pettyCashFundedAed,
    byCategory: [...catMap.entries()]
      .map(([category, v]) => ({ category, ...v }))
      .sort((a, b) => b.totalAed - a.totalAed),
  };
}

/** Safe CSV serializer that neutralizes Excel formula injection (`=`, `+`, `-`, `@`, `\t`). */
export function buildSafeCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const esc = (val: string | number | null | undefined): string => {
    const raw = String(val ?? '');
    const neutralized = /^[\s]*[=+\-@|\t\r\n]/.test(raw) ? `'${raw}` : raw;
    if (/[",\n\r]/.test(neutralized)) {
      return `"${neutralized.replace(/"/g, '""')}"`;
    }
    return neutralized;
  };
  return [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
}

export function buildEmptyExpenseHubState(): ExpenseHubStoreState {
  return {
    version: 1,
    seededDemo: false,
    staffClaims: [],
    companyExpenses: [],
    pettyCash: [],
  };
}

/** Realistic Dubai mortgage brokerage demo seed (used only when NEXT_PUBLIC_DEMO_MODE === 'true' and empty). */
export function buildDemoExpenseHubState(): ExpenseHubStoreState {
  const today = dubaiTodayIso();
  const now = new Date().toISOString();
  const monthPrefix = today.slice(0, 7);
  const d01 = `${monthPrefix}-01`;
  const d02 = `${monthPrefix}-02`;
  const d03 = `${monthPrefix}-03`;

  return {
    version: 1,
    seededDemo: true,
    staffClaims: [
      {
        id: 'clm_demo_01',
        voucherNo: 'EXP-2026-0101',
        date: today,
        ledger: 'EXPENSE_CLAIM',
        category: 'Client Coffee & Hospitality',
        vendor: 'DIFC Gate Village — Client Advisory Meeting',
        description: 'Client mortgage structuring consultation (Emirates NBD vs ADIB fixed-rate comparison) + DIFC visitor parking.',
        proofRef: 'RCPT-DIFC-8821',
        proofs: [],
        netAmountAed: 176.19,
        vatAed: 8.81,
        amountAed: 185,
        vatMode: 'INCLUSIVE_5_PCT',
        paymentMethod: 'Personal Card',
        caseRef: 'BW-LGN-2026-0041',
        status: 'Submitted',
        submittedById: 'USR-03',
        submittedByName: 'Daniel Xavier',
        submittedByEmpCode: 'BW-003',
        submittedByRole: 'TEAM_MANAGER',
        submittedByDepartment: 'Sales & Business Development',
        ownerNote: '',
        decidedById: '',
        decidedByName: '',
        decidedAt: '',
        reimbursedChannel: '',
        linkedPettyCashId: '',
        createdAt: `${today}T06:15:00.000Z`,
        updatedAt: now,
      },
      {
        id: 'clm_demo_02',
        voucherNo: 'PC-2026-0102',
        date: today,
        ledger: 'PETTY_CASH',
        category: 'Courier & Bank / DLD Delivery',
        vendor: 'DHL Express & DLD Trustee Desk',
        description: 'Same-day FOL original dispatch to ADCB Mortgage Centre + certified NOC printout set.',
        proofRef: 'DHL-DXB-4019',
        proofs: [],
        netAmountAed: 120,
        vatAed: 0,
        amountAed: 120,
        vatMode: 'NONE',
        paymentMethod: 'Petty Cash Float',
        caseRef: 'BW-LGN-2026-0038',
        status: 'Submitted',
        submittedById: 'USR-04',
        submittedByName: 'Elton Frank',
        submittedByEmpCode: 'BW-004',
        submittedByRole: 'OPERATIONS_MANAGER',
        submittedByDepartment: 'Operations',
        ownerNote: '',
        decidedById: '',
        decidedByName: '',
        decidedAt: '',
        reimbursedChannel: '',
        linkedPettyCashId: '',
        createdAt: `${today}T06:30:00.000Z`,
        updatedAt: now,
      },
      {
        id: 'clm_demo_03',
        voucherNo: 'EXP-2026-0103',
        date: d02,
        ledger: 'EXPENSE_CLAIM',
        category: 'Fuel, Parking & Salik',
        vendor: 'ENOC Fuel & RTA Dubai Hills Parking',
        description: 'Client bank valuation site attendance — Dubai Hills Maple Villa mortgage case.',
        proofRef: 'ENOC-99412',
        proofs: [],
        netAmountAed: 138.1,
        vatAed: 6.9,
        amountAed: 145,
        vatMode: 'INCLUSIVE_5_PCT',
        paymentMethod: 'Personal Cash',
        caseRef: 'BW-LGN-2026-0035',
        status: 'Approved',
        submittedById: 'USR-07',
        submittedByName: 'Asif Khan',
        submittedByEmpCode: 'BW-007',
        submittedByRole: 'ADVISOR',
        submittedByDepartment: 'Sales & Business Development',
        ownerNote: 'Approved for weekly reimbursement batch.',
        decidedById: 'USR-01',
        decidedByName: 'Warda Kapadia',
        decidedAt: `${d03}T09:00:00.000Z`,
        reimbursedChannel: '',
        linkedPettyCashId: '',
        createdAt: `${d02}T10:20:00.000Z`,
        updatedAt: now,
      },
    ],
    companyExpenses: [
      {
        id: 'cmp_demo_01',
        refNo: 'CMP-2026-0201',
        date: d01,
        category: 'DEWA, Etisalat Fiber & Utilities',
        vendor: 'Etisalat Business Fiber — Oud Metha HQ',
        invoiceNo: 'ETIS-2026-88412',
        description: 'Monthly office dedicated fiber broadband & VoIP SIP trunk lines.',
        proofRef: 'INV-ETIS-88412',
        proofs: [],
        netAmountAed: 1499,
        vatAed: 74.95,
        amountAed: 1573.95,
        vatMode: 'ADD_5_PCT',
        paymentChannel: 'Corporate Bank Transfer',
        status: 'Paid',
        recordedById: 'USR-01',
        recordedByName: 'Warda Kapadia',
        linkedPettyCashId: '',
        createdAt: `${d01}T08:00:00.000Z`,
        updatedAt: now,
      },
      {
        id: 'cmp_demo_02',
        refNo: 'CMP-2026-0202',
        date: d02,
        category: 'CRM, Cloud & Software Subscriptions',
        vendor: 'Microsoft 365 Business & Cloud Hosting',
        invoiceNo: 'MS365-DXB-0441',
        description: 'Monthly corporate work email seats, SharePoint vault, and cloud backups.',
        proofRef: 'RCPT-MS365-0441',
        proofs: [],
        netAmountAed: 1240,
        vatAed: 62,
        amountAed: 1302,
        vatMode: 'ADD_5_PCT',
        paymentChannel: 'Company Card',
        status: 'Paid',
        recordedById: 'USR-01',
        recordedByName: 'Warda Kapadia',
        linkedPettyCashId: '',
        createdAt: `${d02}T08:30:00.000Z`,
        updatedAt: now,
      },
      {
        id: 'cmp_demo_03',
        refNo: 'CMP-2026-0203',
        date: today,
        category: 'Office Maintenance & IT Equipment',
        vendor: 'Al Nasr Office Services LLC',
        invoiceNo: 'ANOS-7712',
        description: 'Quarterly AC duct sanitization & reception printer toner bundle — Oud Metha HQ.',
        proofRef: 'QT-ANOS-7712',
        proofs: [],
        netAmountAed: 850,
        vatAed: 42.5,
        amountAed: 892.5,
        vatMode: 'ADD_5_PCT',
        paymentChannel: 'Corporate Bank Transfer',
        status: 'Pending Payment',
        recordedById: 'USR-00',
        recordedByName: 'Office Admin',
        linkedPettyCashId: '',
        createdAt: `${today}T07:10:00.000Z`,
        updatedAt: now,
      },
    ],
    pettyCash: [
      {
        id: 'pc_demo_01',
        voucherNo: 'PCF-2026-0001',
        date: d01,
        entryType: 'TOP_UP',
        category: 'Opening Float / Cash Replenishment',
        partyName: 'Oud Metha HQ Petty Cash Box (Custodian: Office Admin)',
        description: 'Monthly opening office petty cash float withdrawn from Betterway Mortgages LLC Corporate Account.',
        proofRef: 'ATM-ENBD-001',
        proofs: [],
        amountAed: 5000,
        recordedById: 'USR-01',
        recordedByName: 'Warda Kapadia',
        linkedClaimId: '',
        linkedCompanyExpenseId: '',
        createdAt: `${d01}T05:00:00.000Z`,
        updatedAt: now,
      },
      {
        id: 'pc_demo_02',
        voucherNo: 'PCV-2026-0002',
        date: d02,
        entryType: 'DISBURSEMENT',
        category: 'Office Pantry & Refreshments',
        partyName: 'Carrefour Oud Metha',
        description: 'Weekly office coffee beans, bottled water, tea, and client meeting refreshments.',
        proofRef: 'CRF-44102',
        proofs: [],
        amountAed: 245,
        recordedById: 'USR-00',
        recordedByName: 'Office Admin',
        linkedClaimId: '',
        linkedCompanyExpenseId: '',
        createdAt: `${d02}T09:15:00.000Z`,
        updatedAt: now,
      },
      {
        id: 'pc_demo_03',
        voucherNo: 'PCV-2026-0003',
        date: d03,
        entryType: 'DISBURSEMENT',
        category: 'Printing & Stationery',
        partyName: 'Desco Copy & Print — Sheikh Zayed Rd',
        description: 'Client mortgage proposal folders, embossed letterhead stock, and DLD document binders.',
        proofRef: 'DESCO-8812',
        proofs: [],
        amountAed: 165,
        recordedById: 'USR-00',
        recordedByName: 'Office Admin',
        linkedClaimId: '',
        linkedCompanyExpenseId: '',
        createdAt: `${d03}T11:00:00.000Z`,
        updatedAt: now,
      },
    ],
  };
}
