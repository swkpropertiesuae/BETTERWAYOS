/**
 * Office suite records: custom tax invoices, agent commissions with payment records, the warning register,
 * sticky notes / alerts / alarms, owner-defined form layouts and the company-wide UI theme.
 * Client-safe (no server imports). Stored as JSON in `app_settings` by src/lib/office/store.ts.
 */

import type { AttachmentItem, TaskFollowUpEntry, TaskFollowUpStage } from '@/lib/workspace/attachments-types';

export const OFFICE_COLLECTIONS = ['invoices', 'commissions', 'warnings', 'notes'] as const;
export type OfficeCollection = (typeof OFFICE_COLLECTIONS)[number];

export const ADMIN_ROLES = new Set(['OWNER', 'OFFICE_ADMIN']);
/** Roles that may post notes / alerts / alarms to the whole team or to another person. */
export const SUPERVISOR_ROLES = new Set(['OWNER', 'TEAM_MANAGER', 'OPERATIONS_MANAGER', 'HR_MANAGER', 'OFFICE_ADMIN']);

/* ------------------------------------------------------------------ custom fields */

export type CustomFieldType = 'text' | 'number' | 'date' | 'textarea' | 'select';

export interface CustomField {
  key: string;
  label: string;
  type: CustomFieldType;
  options?: string[];
  /** Section heading the field appears under; a new name creates a new section on the form. */
  section: string;
}

export interface FormLayout {
  /** Extra fields / columns the Owner added. */
  fields: CustomField[];
  /** Built-in field and column keys the Owner hid. */
  hidden: string[];
}

export type FormLayouts = Record<string, FormLayout>;

export const EMPTY_LAYOUT: FormLayout = { fields: [], hidden: [] };

/**
 * Owner-customisable screens on existing pages (CRM, pipeline, HR, accounts) and who may read / write the
 * values of their extra fields. Values live in app_settings `office:extras:<scope>`.
 */
const PIPELINE_ROLES = ['OWNER', 'OFFICE_ADMIN', 'TEAM_MANAGER', 'OPERATIONS_MANAGER', 'ADVISOR'];
const PIPELINE_FULL_ROLES = ['OWNER', 'OFFICE_ADMIN', 'TEAM_MANAGER', 'OPERATIONS_MANAGER'];

export const PAGE_SCOPES: Record<string, { label: string; roles: string[] | 'all'; ownRows?: { table: string; column: string; fullRoles: string[] } }> = {
  'page:crm_leads': { label: 'CRM · daily enquiries', roles: PIPELINE_ROLES, ownRows: { table: 'leads', column: 'assigned_to', fullRoles: PIPELINE_FULL_ROLES } },
  'page:crm_contacts': { label: 'CRM · contacts & clients', roles: PIPELINE_ROLES, ownRows: { table: 'contacts', column: 'assigned_advisor_id', fullRoles: PIPELINE_FULL_ROLES } },
  'page:crm_vault': { label: 'CRM · client vault', roles: PIPELINE_ROLES, ownRows: { table: 'vault_leads', column: 'assigned_to', fullRoles: PIPELINE_FULL_ROLES } },
  'page:crm_followups': { label: 'CRM · follow-ups & calls', roles: PIPELINE_ROLES, ownRows: { table: 'tasks', column: 'assigned_to', fullRoles: PIPELINE_FULL_ROLES } },
  'page:pipeline_cases': { label: 'Deals board · mortgage cases', roles: PIPELINE_ROLES, ownRows: { table: 'mortgage_cases', column: 'advisor_id', fullRoles: PIPELINE_FULL_ROLES } },
  'page:hr_staff': { label: 'HR · staff records', roles: ['OWNER', 'HR_MANAGER', 'OFFICE_ADMIN'] },
  // staff fill extra fields on their own leave requests; HR sees and edits all of them
  'page:hr_leaves': { label: 'HR · leave requests', roles: 'all', ownRows: { table: 'hr_leave_requests', column: 'user_id', fullRoles: ['OWNER', 'HR_MANAGER', 'OFFICE_ADMIN'] } },
  'page:hr_visas': { label: 'HR · visas & Emirates IDs', roles: ['OWNER', 'HR_MANAGER', 'OFFICE_ADMIN'] },
  'page:acc_invoices': { label: 'Accounts · tax invoices', roles: ['OWNER', 'OFFICE_ADMIN'] },
  'page:acc_receipts': { label: 'Accounts · receipts', roles: ['OWNER', 'OFFICE_ADMIN'] },
  'page:acc_expenses': { label: 'Accounts · supplier bills', roles: ['OWNER', 'OFFICE_ADMIN'] },
  'page:acc_payouts': { label: 'Accounts · payments', roles: ['OWNER', 'OFFICE_ADMIN'] },
  'page:acc_matching': { label: 'Accounts · bank matching', roles: ['OWNER', 'OFFICE_ADMIN'] },
  'page:acc_reports': { label: 'Accounts · profit, balance & VAT', roles: ['OWNER', 'OFFICE_ADMIN'] },
};

export function canUseScope(scope: string, role: string | undefined): boolean {
  if (scope.startsWith('master:')) return ADMIN_ROLES.has(role ?? '');
  const def = PAGE_SCOPES[scope];
  if (!def || !role) return false;
  return def.roles === 'all' || def.roles.includes(role);
}

/** Forms whose layout the Owner can change from the "Customise form" panel. */
export const CUSTOMISABLE_FORMS: Record<string, string> = {
  invoice: 'Tax invoice',
  commission: 'Agent commission',
  warning: 'Warning letter',
  note: 'Sticky note / alarm',
  board: 'Home board columns',
};

/* ------------------------------------------------------------------ invoices */

export interface InvoiceParty {
  name: string;
  company: string;
  trn: string;
  address: string;
  contactPerson: string;
  phone: string;
  email: string;
}

export interface BankDetails {
  accountName: string;
  bankName: string;
  branch: string;
  accountNumber: string;
  iban: string;
  swift: string;
  /** India only: IFSC branch code. */
  ifsc: string;
  country: string;
  currency: string;
}

export interface InvoiceLine {
  id: string;
  description: string;
  qty: number;
  rate: number;
  vatPct: number;
}

export type InvoiceStatus = 'Draft' | 'Issued' | 'Paid' | 'Cancelled';
export type InvoiceKind = 'Tax Invoice' | 'Proforma Invoice' | 'Credit Note' | 'Commission Invoice';

export interface Invoice {
  id: string;
  kind: InvoiceKind;
  number: string;
  issueDate: string;
  supplyDate: string;
  dueDate: string;
  currency: string;
  status: InvoiceStatus;
  seller: InvoiceParty;
  client: InvoiceParty;
  /** Where the client pays (our account). */
  payTo: BankDetails;
  /** The client / party's own account, e.g. for refunds or commission payouts. */
  clientBank: BankDetails;
  lines: InvoiceLine[];
  notes: string;
  terms: string;
  extra: Record<string, string>;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const UAE_VAT_PCT = 5;

const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

export function lineAmount(l: InvoiceLine): number {
  return round2(Number(l.qty) * Number(l.rate));
}

/** UAE FTA style: VAT per line, rounded to fils, totals summed from rounded lines. */
export function invoiceTotals(lines: InvoiceLine[]) {
  let subtotal = 0;
  let vat = 0;
  const byRate = new Map<number, { taxable: number; vat: number }>();
  for (const l of lines) {
    const amt = lineAmount(l);
    const v = round2((amt * Number(l.vatPct || 0)) / 100);
    subtotal += amt;
    vat += v;
    const r = Number(l.vatPct || 0);
    const cur = byRate.get(r) ?? { taxable: 0, vat: 0 };
    byRate.set(r, { taxable: round2(cur.taxable + amt), vat: round2(cur.vat + v) });
  }
  subtotal = round2(subtotal);
  vat = round2(vat);
  return { subtotal, vat, total: round2(subtotal + vat), byRate: [...byRate.entries()].map(([rate, x]) => ({ rate, ...x })) };
}

export function emptyParty(): InvoiceParty {
  return { name: '', company: '', trn: '', address: '', contactPerson: '', phone: '', email: '' };
}

export function emptyBank(currency = 'AED', country = 'United Arab Emirates'): BankDetails {
  return { accountName: '', bankName: '', branch: '', accountNumber: '', iban: '', swift: '', ifsc: '', country, currency };
}

/** UAE IBAN: AE + 2 check digits + 3-digit bank code + 16-digit account = 23 chars. Generic mod-97 check for any country. */
export function isValidIban(raw: string): boolean {
  const iban = raw.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  if (iban.startsWith('AE') && iban.length !== 23) return false;
  const moved = iban.slice(4) + iban.slice(0, 4);
  let rem = 0;
  for (const ch of moved) {
    const v = ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

export const isValidSwift = (s: string) => /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(s.replace(/\s+/g, '').toUpperCase());
export const isValidIfsc = (s: string) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(s.replace(/\s+/g, '').toUpperCase());
/** UAE Tax Registration Number: 15 digits. */
export const isValidTrn = (s: string) => /^\d{15}$/.test(s.replace(/\s+/g, ''));

export function nextInvoiceNumber(existing: Pick<Invoice, 'number'>[], prefix = 'BW-INV', year = new Date().getFullYear()): string {
  const head = `${prefix}-${year}-`;
  const max = existing.reduce((m, i) => {
    if (!i.number?.startsWith(head)) return m;
    const n = Number(i.number.slice(head.length));
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return `${head}${String(max + 1).padStart(4, '0')}`;
}

/* ------------------------------------------------------------------ agent commissions */

export type PaymentMethod = 'Bank transfer' | 'Cheque' | 'Cash' | 'Card' | 'Other';

export interface CommissionPayment {
  id: string;
  date: string;
  amount: number;
  method: PaymentMethod;
  reference: string;
  note: string;
}

export type CommissionStatus = 'Pending' | 'Partly paid' | 'Paid' | 'On hold' | 'Cancelled';

export interface AgentCommission {
  id: string;
  agentName: string;
  agentType: 'In-house advisor' | 'External agent' | 'Referral partner' | 'Agency';
  /** Set when the agent is a staff user, so they can see their own record. */
  agentUserId: string;
  agentCompany: string;
  agentPhone: string;
  agentEmail: string;
  agentBank: BankDetails;
  clientName: string;
  caseRef: string;
  bank: string;
  loanAmount: number;
  commissionPct: number;
  /** Agreed commission before VAT; when 0 it is loanAmount x commissionPct. */
  commissionAmount: number;
  vatPct: number;
  currency: string;
  dealDate: string;
  status: CommissionStatus;
  payments: CommissionPayment[];
  notes: string;
  extra: Record<string, string>;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export function commissionFigures(c: Pick<AgentCommission, 'loanAmount' | 'commissionPct' | 'commissionAmount' | 'vatPct' | 'payments'>) {
  const base = round2(Number(c.commissionAmount) > 0 ? Number(c.commissionAmount) : (Number(c.loanAmount) * Number(c.commissionPct)) / 100);
  const vat = round2((base * Number(c.vatPct || 0)) / 100);
  const gross = round2(base + vat);
  const paid = round2((c.payments ?? []).reduce((s, p) => s + Number(p.amount || 0), 0));
  return { base, vat, gross, paid, balance: round2(gross - paid) };
}

export function deriveCommissionStatus(c: AgentCommission): CommissionStatus {
  if (c.status === 'On hold' || c.status === 'Cancelled') return c.status;
  const f = commissionFigures(c);
  if (f.paid <= 0) return 'Pending';
  return f.balance <= 0.009 ? 'Paid' : 'Partly paid';
}

/* ------------------------------------------------------------------ warnings */

export const WARNING_LEVELS = ['Verbal warning', 'First written warning', 'Second written warning', 'Final written warning', 'Suspension', 'Termination notice'] as const;
export const WARNING_CATEGORIES = ['Attendance & punctuality', 'Conduct & behaviour', 'Performance & targets', 'Policy breach', 'Compliance / CBUAE / PDPL', 'Client complaint', 'Other'] as const;

export interface WarningRecord {
  id: string;
  refNo: string;
  employeeId: string;
  employeeName: string;
  employeeDesignation: string;
  department: string;
  level: (typeof WARNING_LEVELS)[number];
  category: (typeof WARNING_CATEGORIES)[number];
  incidentDate: string;
  issuedDate: string;
  subject: string;
  details: string;
  previousWarnings: string;
  actionRequired: string;
  consequence: string;
  reviewDate: string;
  witness: string;
  acknowledged: boolean;
  acknowledgedAt: string;
  employeeResponse: string;
  status: 'Open' | 'Closed' | 'Withdrawn';
  extra: Record<string, string>;
  issuedBy: string;
  issuedByName: string;
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------------------------------------------ notes / alerts / alarms */

export type NoteKind = 'note' | 'alert' | 'alarm';
export const NOTE_COLORS = ['yellow', 'green', 'blue', 'pink', 'orange', 'violet'] as const;
export const NOTE_BG: Record<(typeof NOTE_COLORS)[number], string> = {
  yellow: '#fdf3c4',
  green: '#d9f0de',
  blue: '#dbe7fb',
  pink: '#fbdbe6',
  orange: '#fde2c4',
  violet: '#e8ddfa',
};

export interface OfficeNote {
  id: string;
  kind: NoteKind;
  title: string;
  body: string;
  color: (typeof NOTE_COLORS)[number];
  /** 'me' = private to the creator, 'all' = whole team, otherwise a user id. */
  audience: string;
  audienceName: string;
  /** Local date-time "YYYY-MM-DDTHH:mm" in Dubai time for alarms. */
  alarmAt: string;
  repeatDaily: boolean;
  pinned: boolean;
  done: boolean;
  /** Users who dismissed this alert / today's alarm ("userId" or "userId@YYYY-MM-DD" for daily alarms). */
  dismissedBy: string[];
  extra: Record<string, string>;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------------------------------------------ home board */

export interface BoardTask {
  id: string;
  title: string;
  description?: string;
  priority: string;
  status: string;
  dueDate: string;
  due_date?: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  assigned_to?: string;
  created_by?: string;
  case_id?: string | null;
  completedAt: string | null;
  completed_at?: string | null;
  followUpStage?: TaskFollowUpStage;
  nextFollowUpDate?: string | null;
  nextFollowUpTime?: string | null;
  lastFollowUpAt?: string | null;
  contactName?: string;
  contactPhone?: string;
  bankName?: string;
  attachments?: AttachmentItem[];
  followUps?: TaskFollowUpEntry[];
  attachmentCount?: number;
  followUpCount?: number;
}

export interface BoardStaff {
  id: string;
  name: string;
  designation: string;
  department: string;
  dailyTasks: number;
  completedToday: number;
  openOverdue: number;
  closingsToday: number;
  closingsMonth: number;
  closingsMonthAmount: number;
}

export interface BoardDepartment {
  key: string;
  label: string;
  staff: BoardStaff[];
  totals: { dailyTasks: number; completedToday: number; closingsToday: number; closingsMonth: number; closingsMonthAmount: number };
}

export interface BoardPayload {
  date: string;
  departments: BoardDepartment[];
  tasks: BoardTask[];
}

/** The three working departments on the home board; staff departments map onto them by keyword. */
export const BOARD_DEPARTMENTS: Array<{ key: string; label: string; match: RegExp }> = [
  { key: 'sales', label: 'Sales & Business Development', match: /sales|business|advis|management|owner/i },
  { key: 'operations', label: 'Operations & Coordination', match: /operation|coordinat|admin|credit|processing/i },
  { key: 'support', label: 'HR, Marketing & Accounts', match: /hr|human|market|digital|account|finance|it/i },
];

export function boardDepartmentFor(department: string): string {
  return BOARD_DEPARTMENTS.find((d) => d.match.test(department))?.key ?? 'support';
}

/* ------------------------------------------------------------------ helpers */

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function dubaiToday(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(d);
}

/** "YYYY-MM-DDTHH:mm" in Dubai time. */
export function dubaiNowLocal(d = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  const hh = g('hour') === '24' ? '00' : g('hour');
  return `${g('year')}-${g('month')}-${g('day')}T${hh}:${g('minute')}`;
}

/** Is this alarm due now for this user, and not yet dismissed? */
export function alarmIsDue(n: OfficeNote, userId: string, nowLocal = dubaiNowLocal()): boolean {
  if (n.kind !== 'alarm' || n.done || !n.alarmAt) return false;
  const today = nowLocal.slice(0, 10);
  if (n.repeatDaily) {
    const time = n.alarmAt.slice(11, 16);
    if (n.alarmAt.slice(0, 10) > today) return false;
    return nowLocal.slice(11, 16) >= time && !n.dismissedBy.includes(`${userId}@${today}`);
  }
  return nowLocal >= n.alarmAt && !n.dismissedBy.includes(userId);
}

/* ------------------------------------------------------------------ page sections */

/** A section the Owner added to a page (shown above or below the page's own sections). */
export interface AddedSection {
  id: string;
  title: string;
  body: string;
  position: 'top' | 'bottom';
  tone: 'plain' | 'green' | 'gold' | 'note';
}

/** Owner's layout for one page (pathname + ?tab): built-in section keys to hide, and added sections. */
export interface PageLayout {
  hidden: string[];
  added: AddedSection[];
}

/** Stable key for a built-in section: its heading with numbers blanked (so counts like "(12)" don't change it). */
export function sectionKeyFromHeading(heading: string): string {
  return heading.replace(/\d[\d,.]*/g, '#').replace(/\s+/g, ' ').trim().slice(0, 80);
}
