/**
 * Registers — owner-editable tables used for the daily office work (CRM requirement sheet, bank matrix,
 * sticky boards). The Owner can add, rename, retype, hide, reorder and delete columns, edit dropdown options,
 * add formula columns and create new registers; staff add, edit and delete rows.
 *
 * Built-in registers below are only defaults: once saved, the stored schema wins. Pure module — no React.
 */
import MATRIX from './bank-matrix-seed.json';

export type ColType = 'text' | 'textarea' | 'number' | 'aed' | 'percent' | 'date' | 'select' | 'checkbox' | 'phone' | 'email' | 'formula' | 'files';
export const COL_TYPE_LABEL: Record<ColType, string> = {
  text: 'Text',
  textarea: 'Long text',
  number: 'Number',
  aed: 'Amount (AED)',
  percent: 'Percent',
  date: 'Date',
  select: 'Dropdown',
  checkbox: 'Tick box',
  phone: 'Phone',
  email: 'Email',
  formula: 'Formula',
  files: 'Files (any format)',
};

export interface RegColumn {
  id: string;
  label: string;
  type: ColType;
  /** Dropdown choices (select). */
  options: string[];
  /** Formula using other column ids in braces, e.g. "{basic}+{housing}" (formula). */
  formula?: string;
  hidden?: boolean;
  /** Sum this column in the footer. */
  total?: boolean;
  /** Wide column (long text, matrix cells). */
  wide?: boolean;
}

export type CellValue = string | number | boolean | null;
export interface RegRow {
  id: string;
  cells: Record<string, CellValue>;
  color?: string;
  createdAt: string;
  createdBy?: string;
  updatedAt?: string;
}

export type RegLayout = 'table' | 'sticky' | 'matrix';

export interface RegisterSchema {
  id: string;
  title: string;
  group: string;
  description: string;
  layout: RegLayout;
  columns: RegColumn[];
  /** Sticky boards: compare numbers against the row of this register with the same advisor. */
  targetRegisterId?: string;
  /** Column used to pick "today" rows (sticky boards filter by it). */
  dateColumn?: string;
  hidden?: boolean;
  builtin?: boolean;
  /** Rows the register starts with when nothing is saved yet (matrix seeds). */
  seedRows?: Array<Record<string, CellValue>>;
  updatedAt?: string;
}

export const REGISTER_GROUPS = ['Daily desk', 'Operations', 'Banks', 'HR & team', 'Custom'] as const;

// -------------------------------------------------------------------------------------------------

export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40) || 'col';

export function uniqueId(base: string, taken: string[]): string {
  let id = slug(base);
  for (let i = 2; taken.includes(id); i++) id = `${slug(base)}_${i}`;
  return id;
}

const c = (label: string, type: ColType = 'text', extra: Partial<RegColumn> = {}): RegColumn => ({ id: extra.id ?? slug(label), label, type, options: [], ...extra });
const sel = (label: string, options: string[], extra: Partial<RegColumn> = {}) => c(label, 'select', { options, ...extra });
const num = (label: string, extra: Partial<RegColumn> = {}) => c(label, 'number', { total: true, ...extra });
const aed = (label: string, extra: Partial<RegColumn> = {}) => c(label, 'aed', { total: true, ...extra });

/** Dropdown lists shared by the defaults (from the CRM requirement sheet). Each register keeps its own copy. */
export const TX_TYPES = ['Resale', 'Handover', 'Buyout', 'Equity', 'Buy+EQ', 'Handover + Equity', 'Buyout + Equity'];
export const LOAN_TYPES = ['Residence', 'Commercial', 'Retail', 'Plots', 'Construction', 'Land / plot', 'Project finance', 'Title deed loan'];
export const PROFILE_TYPES = ['Salaried', 'Self-employed'];
export const RESIDENCY_TYPES = ['Resident', 'Non-resident'];
const YES_NO = ['Yes', 'No'];

const ACTIVITY = [num('Calls'), num('Visits'), num('Docs received', { id: 'docs_received' }), num('Logins'), num('Follow-ups', { id: 'follow_ups' }), num('Disbursals')];
const SOCIAL = ['WhatsApp', 'Facebook', 'Instagram', 'TikTok', 'Snapchat', 'Reddit', 'LinkedIn', 'X'].map((s) => num(s));

function matrixRegister(id: keyof typeof MATRIX, title: string, description: string): RegisterSchema {
  const m = MATRIX[id] as { banks: string[]; rows: Array<Record<string, string>> };
  return {
    id,
    title,
    group: 'Banks',
    description,
    layout: 'matrix',
    builtin: true,
    columns: [c('Parameter', 'text', { id: 'parameter' }), c('Description', 'textarea', { id: 'description', hidden: id !== 'matrix_salaried' }), ...m.banks.map((b) => c(b, 'textarea', { id: slug(b), wide: true }))],
    seedRows: m.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k === 'parameter' || k === 'description' ? k : slug(k), v]))),
  };
}

export const DEFAULT_REGISTERS: RegisterSchema[] = [
  {
    id: 'sales_activity',
    title: 'Sales team — daily activity',
    group: 'Daily desk',
    description: 'One sticky note per advisor per day: calls, visits, documents received, logins, follow-ups and disbursals. Tap + / − to count.',
    layout: 'sticky',
    builtin: true,
    targetRegisterId: 'sales_targets',
    dateColumn: 'date',
    columns: [c('Date', 'date'), c('Advisor'), ...ACTIVITY, c('Notes', 'textarea')],
  },
  {
    id: 'sales_targets',
    title: 'Sales targets',
    group: 'Daily desk',
    description: 'Daily target per advisor. The activity notes show progress against these numbers.',
    layout: 'table',
    builtin: true,
    columns: [c('Advisor'), ...ACTIVITY.map((x) => ({ ...x, total: false }))],
  },
  {
    id: 'logins',
    title: 'Logins & pre-approvals',
    group: 'Daily desk',
    description: 'Sticky note per bank login: client, bank, loan amount, pre-approved amount and conditions, and what the bank still needs.',
    layout: 'sticky',
    builtin: true,
    dateColumn: 'date',
    columns: [
      num('No.', { id: 'no', total: false }),
      c('Date', 'date'),
      c('Advisor'),
      c('Client name', 'text', { id: 'client' }),
      sel('Type', TX_TYPES),
      sel('Loan type', LOAN_TYPES),
      c('Bank name', 'text', { id: 'bank' }),
      aed('Loan amount', { id: 'loan_amount' }),
      aed('Pre-approved amount', { id: 'pre_approved_amount' }),
      c('Pre-approval condition', 'textarea', { id: 'pre_approval_condition' }),
      c('Bank required', 'textarea', { id: 'bank_required' }),
      sel('Status', ['Logged in', 'Pre-approved', 'Declined', 'On hold']),
      c('Files', 'files'),
    ],
  },
  {
    id: 'proposals_today',
    title: 'Proposals of the day',
    group: 'Daily desk',
    description: 'Every proposal sent today and its outcome.',
    layout: 'table',
    builtin: true,
    dateColumn: 'date',
    columns: [
      c('Date', 'date'),
      c('Advisor'),
      c('Client', 'text'),
      sel('Profile', PROFILE_TYPES),
      sel('Loan type', ['Bank proposal', 'Land / plot', 'Construction', 'Project finance', 'Title deed loan', ...LOAN_TYPES.slice(0, 3)]),
      aed('Property value', { id: 'property_value', total: false }),
      aed('Loan amount', { id: 'loan_amount' }),
      c('Banks proposed', 'text', { id: 'banks' }),
      sel('Status', ['Sent', 'Client reviewing', 'Accepted', 'Rejected']),
      c('Notes', 'textarea'),
    ],
  },
  {
    id: 'next_day_plan',
    title: 'Next-day plan',
    group: 'Daily desk',
    description: 'What each advisor plans for tomorrow (CRM requirement sheet).',
    layout: 'table',
    builtin: true,
    dateColumn: 'date',
    columns: [c('Date', 'date'), c('Advisor'), num('Calls'), num('Visits'), num('Real estate tie-ups', { id: 'tie_ups' }), ...SOCIAL, c('Other', 'textarea')],
  },
  {
    id: 'daily_report',
    title: 'Daily report',
    group: 'Daily desk',
    description: 'End-of-day numbers per advisor (CRM requirement sheet).',
    layout: 'table',
    builtin: true,
    dateColumn: 'date',
    columns: [
      c('Date', 'date'),
      c('Advisor'),
      num('Calls'),
      num('Visits'),
      num('Follow-ups', { id: 'follow_ups' }),
      num('Real estate tie-ups', { id: 'tie_ups' }),
      num('Other meeting', { id: 'other_meeting' }),
      num('Documents received', { id: 'docs_received' }),
      num('Logins'),
      num('Pre-approval', { id: 'pre_approval' }),
      num('Valuation'),
      num('FOL', { id: 'fol' }),
      num('Disbursed'),
      ...SOCIAL,
      c('Other', 'textarea'),
    ],
  },
  {
    id: 'coordinator',
    title: 'Coordinator — documents & logins',
    group: 'Operations',
    description: 'Every file from documents received to title deed (CRM requirement sheet, Coordinator tab).',
    layout: 'table',
    builtin: true,
    dateColumn: 'date',
    columns: [
      num('No.', { id: 'no', total: false }),
      c('Date', 'date'),
      sel('Documents', ['Received full', 'Incomplete']),
      c('Missing documents', 'textarea', { id: 'missing_docs' }),
      c('Advisor'),
      c('3rd party name', 'text', { id: 'third_party' }),
      c('3rd party number', 'phone', { id: 'third_party_phone' }),
      c('Other RE name', 'text', { id: 'other_re' }),
      c('Client'),
      c('Number', 'phone'),
      c('Email', 'email'),
      sel('Type', TX_TYPES),
      sel('Loan type', LOAN_TYPES),
      aed('Loan amount', { id: 'loan_amount' }),
      sel('With personal loan', YES_NO, { id: 'with_personal_loan' }),
      sel('Salary / self-employed', PROFILE_TYPES, { id: 'profile' }),
      sel('Residence / non-res', RESIDENCY_TYPES, { id: 'residency' }),
      c('Bank 1', 'text', { id: 'bank_1' }),
      c('Bank 2', 'text', { id: 'bank_2' }),
      c('Bank 3', 'text', { id: 'bank_3' }),
      c('Other bank', 'text', { id: 'other_bank' }),
      c('Pre-approval date', 'date', { id: 'pa_date' }),
      aed('Pre-approval amount', { id: 'pa_amount' }),
      c('Valuation date', 'date', { id: 'val_date' }),
      aed('Valuation amount', { id: 'val_amount', total: false }),
      sel('Property mortgaged', YES_NO, { id: 'property_mortgaged' }),
      sel('FOL', ['Pending', 'Issued', 'Signed'], { id: 'fol' }),
      aed('Disbursed amount', { id: 'disbursed_amount' }),
      sel('Transferred', ['Pending', 'Done']),
      sel('Title deed received', ['Pending', 'Received'], { id: 'title_deed' }),
      c('Files', 'files'),
    ],
  },
  {
    id: 'disbursed',
    title: 'Disbursed',
    group: 'Operations',
    description: 'Disbursals by month.',
    layout: 'table',
    builtin: true,
    columns: [c('Month', 'text'), c('Client name', 'text', { id: 'client' }), c('Bank'), aed('Amount'), c('Advisor'), c('Other', 'textarea')],
  },
  {
    id: 'payouts',
    title: 'Bank payouts',
    group: 'Operations',
    description: 'Payout from the bank and what goes to the advisor and the 3rd party.',
    layout: 'table',
    builtin: true,
    columns: [
      c('Client name', 'text', { id: 'client' }),
      c('Bank'),
      aed('Loan amount', { id: 'loan_amount' }),
      c('Payout %', 'percent', { id: 'payout_pct' }),
      c('Payout amount', 'formula', { id: 'payout_amount', formula: '{loan_amount}*{payout_pct}/100', total: true }),
      aed('Pay advisor', { id: 'pay_advisor' }),
      aed('Pay 3rd party', { id: 'pay_third_party' }),
      c('Net to company', 'formula', { id: 'net', formula: '{payout_amount}-{pay_advisor}-{pay_third_party}', total: true }),
      sel('Status', ['Invoiced', 'Received', 'Paid out']),
    ],
  },
  matrixRegister('matrix_salaried', 'Bank matrix — Salaried', 'Bank policy matrix for salaried clients (from the Bank Matrix workbook). Rates in the workbook are dated — check "Last Verified" and update.'),
  matrixRegister('matrix_self_employed', 'Bank matrix — Self-employed', 'Bank policy matrix for self-employed clients.'),
  matrixRegister('matrix_non_resident', 'Bank matrix — Non-resident', 'Bank policy matrix for non-resident clients.'),
  matrixRegister('matrix_commercial', 'Bank matrix — Commercial', 'Commercial property lending by bank.'),
  {
    id: 'bank_contacts',
    title: 'Bank contacts',
    group: 'Banks',
    description: 'RM and escalation contacts per bank, and submission emails.',
    layout: 'table',
    builtin: true,
    columns: [c('Bank'), c('Team / desk', 'text', { id: 'team' }), c('RM name', 'text', { id: 'rm' }), c('Number', 'phone'), c('Email', 'email'), c('Escalation contact', 'text', { id: 'escalation' }), c('Escalation number', 'phone', { id: 'escalation_phone' }), c('Escalation email', 'email', { id: 'escalation_email' })],
  },
  {
    id: 'employees',
    title: 'Employees',
    group: 'HR & team',
    description: 'Staff records (CRM requirement sheet, Employee tab).',
    layout: 'table',
    builtin: true,
    columns: [
      c('Name'),
      c('Designation'),
      c('Joining date', 'date', { id: 'joining' }),
      sel('Labour contract', ['Yes', 'No', 'In progress'], { id: 'labour_contract' }),
      sel('NOC', ['Yes', 'No', 'N/A'], { id: 'noc' }),
      sel('Undertaking', ['Yes', 'No', 'N/A'], { id: 'undertaking' }),
      c('Emirates ID no.', 'text', { id: 'eid' }),
      c('EID issue date', 'date', { id: 'eid_issue' }),
      c('EID expiry date', 'date', { id: 'eid_expiry' }),
      c('Visa no.', 'text', { id: 'visa' }),
      c('Other'),
      c('Comments', 'textarea'),
      c('Files', 'files'),
    ],
  },
  {
    id: 'leave',
    title: 'Leave',
    group: 'HR & team',
    description: 'Annual, medical and off days.',
    layout: 'table',
    builtin: true,
    columns: [c('Employee'), sel('Type', ['Annual', 'Medical', 'Off']), c('From', 'date'), c('To', 'date'), num('Days'), sel('Status', ['Requested', 'Approved', 'Rejected'])],
  },
  {
    id: 'attendance',
    title: 'Attendance',
    group: 'HR & team',
    description: 'Check-in, check-out, absence and medical certificate.',
    layout: 'table',
    builtin: true,
    dateColumn: 'date',
    columns: [c('Date', 'date'), c('Employee'), c('Check-in', 'text', { id: 'check_in' }), c('Check-out', 'text', { id: 'check_out' }), sel('Absence', ['', 'Absent', 'Half day', 'Late']), sel('Medical certificate', ['', 'Yes', 'No'], { id: 'medical_certificate' })],
  },
  {
    id: 'salary',
    title: 'Salary',
    group: 'HR & team',
    description: 'Monthly salary: total and net worked out from the parts.',
    layout: 'table',
    builtin: true,
    columns: [
      c('Employee'),
      c('Month'),
      aed('Basic'),
      aed('Housing allowance', { id: 'housing' }),
      aed('Transport'),
      aed('Other'),
      c('Total salary', 'formula', { id: 'total_salary', formula: '{basic}+{housing}+{transport}+{other}', total: true }),
      aed('Deduction'),
      aed('Airfare'),
      aed('Leave salary', { id: 'leave_salary' }),
      c('Net pay', 'formula', { id: 'net_pay', formula: '{total_salary}-{deduction}+{airfare}+{leave_salary}', total: true }),
    ],
  },
];

// -------------------------------------------------------------------------------------------------

export function newRow(schema: RegisterSchema, by = '', now = new Date(), cells: Record<string, CellValue> = {}): RegRow {
  const today = now.toISOString().slice(0, 10);
  const base: Record<string, CellValue> = {};
  for (const col of schema.columns) {
    if (col.type === 'date' && col.id === schema.dateColumn) base[col.id] = today;
    else if (col.id === 'advisor' && by) base[col.id] = by;
  }
  return { id: `r_${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 7)}`, cells: { ...base, ...cells }, createdAt: now.toISOString(), createdBy: by };
}

export function seedRows(schema: RegisterSchema): RegRow[] {
  return (schema.seedRows ?? []).map((cells, i) => ({ id: `seed_${i}`, cells, createdAt: '' }));
}

export const asNumber = (v: CellValue | undefined): number => {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = Number(String(v ?? '').replace(/[,\s%]|AED/gi, ''));
  return Number.isFinite(n) ? n : 0;
};

/**
 * Evaluate a formula like "{loan}*{pct}/100". Only numbers, + - * / ( ) and column references are allowed,
 * so nothing typed into a formula can run code. Formulas may use other formula columns (up to 10 deep).
 */
export function evalFormula(formula: string, row: Record<string, CellValue>, columns: RegColumn[], depth = 0): number | null {
  if (depth > 10) return null;
  const expr = formula.replace(/\{\s*([a-z0-9_]+)\s*\}/gi, (_, id: string) => {
    const col = columns.find((x) => x.id === id);
    const v = col?.type === 'formula' && col.formula ? evalFormula(col.formula, row, columns, depth + 1) ?? 0 : asNumber(row[id]);
    return `(${v})`;
  });
  if (!/^[\d\s+\-*/().eE]*$/.test(expr) || !expr.trim()) return null;
  try {
    const out = parse(expr);
    return Number.isFinite(out) ? Math.round(out * 100) / 100 : null;
  } catch {
    return null;
  }
}

/** Tiny recursive-descent parser for + - * / and parentheses. */
function parse(src: string): number {
  let i = 0;
  const s = src.replace(/\s+/g, '');
  const peek = () => s[i];
  const num = (): number => {
    if (peek() === '(') {
      i++;
      const v = expr();
      if (s[i++] !== ')') throw new Error('paren');
      return v;
    }
    if (peek() === '-') {
      i++;
      return -num();
    }
    const m = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(s.slice(i));
    if (!m) throw new Error('num');
    i += m[0].length;
    return Number(m[0]);
  };
  const term = (): number => {
    let v = num();
    while (peek() === '*' || peek() === '/') {
      const op = s[i++];
      const r = num();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  };
  const expr = (): number => {
    let v = term();
    while (peek() === '+' || peek() === '-') {
      const op = s[i++];
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  const v = expr();
  if (i !== s.length) throw new Error('trailing');
  return v;
}

export function cellValue(col: RegColumn, row: RegRow, columns: RegColumn[]): CellValue {
  if (col.type === 'formula') return col.formula ? evalFormula(col.formula, row.cells, columns) : null;
  return row.cells[col.id] ?? null;
}

export function formatCell(col: RegColumn, v: CellValue): string {
  if (v == null || v === '') return '';
  switch (col.type) {
    case 'aed':
    case 'formula':
      return typeof v === 'number' || /^-?[\d.,]+$/.test(String(v)) ? asNumber(v).toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(v);
    case 'percent':
      return `${asNumber(v)}%`;
    case 'checkbox':
      return v ? 'Yes' : '';
    case 'files': {
      const n = parseFiles(v).length;
      return n ? `${n} file${n > 1 ? 's' : ''}` : '';
    }
    case 'date': {
      const d = new Date(String(v));
      return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-GB');
    }
    default:
      return String(v);
  }
}

/** Files are stored in the cell as a JSON list of uploaded attachments. */
export interface CellFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  scope: string;
  entityId: string;
  downloadUrl?: string | null;
  dataUrl?: string | null;
  uploadedAt: string;
}
export function parseFiles(v: CellValue | undefined): CellFile[] {
  if (typeof v !== 'string' || !v.startsWith('[')) return [];
  try {
    const arr = JSON.parse(v) as CellFile[];
    return Array.isArray(arr) ? arr.filter((x) => x && typeof x.id === 'string') : [];
  } catch {
    return [];
  }
}

export function columnTotal(col: RegColumn, rows: RegRow[], columns: RegColumn[]): number {
  return Math.round(rows.reduce((s, r) => s + asNumber(cellValue(col, r, columns)), 0) * 100) / 100;
}

export function toCsv(schema: RegisterSchema, rows: RegRow[]): string {
  const cols = schema.columns.filter((x) => !x.hidden);
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [cols.map((x) => esc(x.label)).join(','), ...rows.map((r) => cols.map((x) => esc(String(cellValue(x, r, schema.columns) ?? ''))).join(','))].join('\n');
}

/** Merge a stored schema over the built-in default: stored wins; the seed rows always come from code. */
export function resolveSchema(id: string, stored: RegisterSchema | null | undefined): RegisterSchema | null {
  const def = DEFAULT_REGISTERS.find((r) => r.id === id);
  if (!stored) return def ?? null;
  return { ...(def ?? {}), ...stored, seedRows: def?.seedRows, builtin: Boolean(def) };
}

export function normalizeSchema(raw: unknown): RegisterSchema | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<RegisterSchema>;
  if (!s.id || !/^[\w-]{1,60}$/.test(s.id) || !Array.isArray(s.columns)) return null;
  const types = Object.keys(COL_TYPE_LABEL);
  return {
    id: s.id,
    title: String(s.title ?? s.id).slice(0, 120),
    group: String(s.group ?? 'Custom').slice(0, 60),
    description: String(s.description ?? '').slice(0, 600),
    layout: s.layout === 'sticky' || s.layout === 'matrix' ? s.layout : 'table',
    targetRegisterId: s.targetRegisterId,
    dateColumn: s.dateColumn,
    hidden: Boolean(s.hidden),
    columns: s.columns
      .filter((x) => x && typeof x.id === 'string' && /^[\w-]{1,60}$/.test(x.id))
      .slice(0, 120)
      .map((x) => ({
        id: x.id,
        label: String(x.label ?? x.id).slice(0, 120),
        type: (types.includes(x.type) ? x.type : 'text') as ColType,
        options: Array.isArray(x.options) ? x.options.map(String).slice(0, 200) : [],
        formula: x.formula ? String(x.formula).slice(0, 400) : undefined,
        hidden: Boolean(x.hidden),
        total: Boolean(x.total),
        wide: Boolean(x.wide),
      })),
  };
}
