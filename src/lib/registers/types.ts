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
  /** Date columns: highlight when the date is this many days away or already past. */
  alertDays?: number;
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

export const REGISTER_GROUPS = ['Daily desk', 'Deal desk', 'Operations', 'Banks', 'Compliance', 'HR & team', 'Custom'] as const;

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
    columns: [c('Parameter', 'text', { id: 'parameter' }), c('Description', 'textarea', { id: 'description', hidden: id !== 'matrix_salaried' && id !== 'matrix_rates_today' }), ...m.banks.map((b) => c(b, 'textarea', { id: slug(b), wide: true }))],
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
  matrixRegister(
    'matrix_rates_today',
    'Bank rates — today',
    'Current rates, fees, settlement terms and insurance per bank from the Updated Bank Rates sheet (Dec 2026). Follow-on rates use EIBOR — today’s fixing is on Owner → Live bank rates. Confirm with the RM before quoting.',
  ),
  matrixRegister('matrix_salaried', 'Bank matrix — Salaried', 'Policy per bank for salaried clients. Rate, fee, settlement and insurance rows are updated from the Dec 2026 rate sheet; rows marked ⚠ are still 2023 figures — verify with the RM.'),
  matrixRegister('matrix_self_employed', 'Bank matrix — Self-employed', 'Policy per bank for self-employed clients. Rates from the Dec 2026 rate sheet; ⚠ = 2023 figure, verify.'),
  matrixRegister('matrix_non_resident', 'Bank matrix — Non-resident', 'Policy per bank for non-resident clients. Rates from the Dec 2026 rate sheet; ⚠ = 2023 figure, verify.'),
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
  // ---------------------------------------------------------------------------------------------
  // Deal desk — the closing work around each case (was the old Sales & services page).
  {
    id: 'mandates',
    title: 'Client mandate & KFS',
    group: 'Deal desk',
    description: 'Signed broker mandate, fee disclosure and the bank key facts statement (KFS) given to the client before they sign.',
    layout: 'table',
    builtin: true,
    dateColumn: 'date',
    columns: [
      c('Date', 'date'),
      c('Client'),
      c('Case ref', 'text', { id: 'case_ref' }),
      c('Advisor'),
      sel('Mandate signed', YES_NO, { id: 'mandate_signed' }),
      c('Broker fee to client', 'text', { id: 'client_fee', options: [] }),
      c('KFS bank', 'text', { id: 'kfs_bank' }),
      c('KFS given on', 'date', { id: 'kfs_date' }),
      sel('Data consent signed', YES_NO, { id: 'consent' }),
      c('Files', 'files'),
    ],
  },
  {
    id: 'valuations',
    title: 'Valuations',
    group: 'Deal desk',
    description: 'Bank valuation requests, fee, inspection, value and repeat valuations.',
    layout: 'table',
    builtin: true,
    dateColumn: 'requested',
    columns: [
      c('Requested', 'date'),
      c('Client'),
      c('Bank'),
      c('Valuer / company', 'text', { id: 'valuer' }),
      c('Property / unit', 'text', { id: 'property' }),
      aed('Valuation fee', { id: 'fee' }),
      sel('Fee paid by', ['Client', 'Bank', 'Broker'], { id: 'paid_by' }),
      c('Inspection date', 'date', { id: 'inspection' }),
      aed('Purchase price', { id: 'price', total: false }),
      aed('Valuation amount', { id: 'value', total: false }),
      c('Gap (price − value)', 'formula', { id: 'gap', formula: '{price}-{value}' }),
      sel('Repeat valuation', ['No', 'Requested', 'Done'], { id: 'repeat' }),
      sel('Report', ['Pending', 'Received'], { id: 'report' }),
      c('Files', 'files'),
    ],
  },
  {
    id: 'developer_noc',
    title: 'Developer NOC & SOA',
    group: 'Deal desk',
    description: 'Statement of account and no-objection certificate from the developer for handover, off-plan and resale in projects.',
    layout: 'table',
    builtin: true,
    columns: [
      c('Client'),
      c('Developer'),
      c('Project / unit', 'text', { id: 'unit' }),
      aed('SOA outstanding', { id: 'soa_outstanding' }),
      c('NOC requested', 'date', { id: 'noc_requested' }),
      aed('NOC fee', { id: 'noc_fee' }),
      c('NOC issued', 'date', { id: 'noc_issued' }),
      c('NOC valid until', 'date', { id: 'noc_valid', alertDays: 7 }),
      sel('Status', ['Requested', 'Issued', 'Expired', 'Liability letter instead']),
      c('Files', 'files'),
    ],
  },
  {
    id: 'transfers',
    title: 'Trustee & transfer',
    group: 'Deal desk',
    description: 'Trustee office appointments, DLD fees and title deed. DLD transfer 4% of price + AED 580; mortgage registration 0.25% of loan + AED 290 (no VAT); trustee AED 4,200 from AED 500k (2,100 below), incl. VAT.',
    layout: 'table',
    builtin: true,
    dateColumn: 'date',
    columns: [
      c('Date', 'date'),
      c('Time'),
      c('Trustee office', 'text', { id: 'trustee' }),
      c('Client'),
      c('Seller'),
      c('Buyer bank', 'text', { id: 'buyer_bank' }),
      c('Seller bank (buyout)', 'text', { id: 'seller_bank' }),
      aed('Property price', { id: 'price', total: false }),
      aed('Loan amount', { id: 'loan_amount' }),
      c('DLD transfer fee', 'formula', { id: 'dld_fee', formula: '{price}*4/100+580', total: true }),
      c('Mortgage registration', 'formula', { id: 'mortgage_reg', formula: '{loan_amount}*0.25/100+290', total: true }),
      sel('Manager’s cheques ready', YES_NO, { id: 'cheques_ready' }),
      sel('Status', ['Booked', 'Done', 'Rescheduled', 'Cancelled']),
      c('Title deed no.', 'text', { id: 'title_deed' }),
      c('Files', 'files'),
    ],
  },
  {
    id: 'managers_cheques',
    title: 'Manager’s cheques',
    group: 'Deal desk',
    description: 'Every manager’s cheque for transfer day: payee, amount, bank and where it is.',
    layout: 'table',
    builtin: true,
    columns: [
      c('Date', 'date'),
      c('Client'),
      sel('Payee', ['Seller', 'Seller’s bank', 'DLD', 'Developer', 'Trustee', 'Other']),
      aed('Amount'),
      c('Issuing bank', 'text', { id: 'bank' }),
      c('Cheque no.', 'text', { id: 'cheque_no' }),
      sel('Status', ['Requested', 'Collected', 'Handed over', 'Cancelled']),
      c('Files', 'files'),
    ],
  },
  {
    id: 'rate_reset',
    title: 'Rate-reset & buyout watch',
    group: 'Deal desk',
    description: 'Closed loans whose fixed period ends: contact the client about 90 days before for a buyout or switch.',
    layout: 'table',
    builtin: true,
    columns: [
      c('Client'),
      c('Bank'),
      aed('Loan amount', { id: 'loan_amount' }),
      c('Fixed rate', 'percent', { id: 'fixed_rate' }),
      c('Fixed period ends', 'date', { id: 'fixed_end' }),
      c('Rate after fixed', 'text', { id: 'follow_on' }),
      c('Call client on', 'date', { id: 'review', alertDays: 14 }),
      sel('Outcome', ['', 'Stays', 'Buyout to another bank', 'Rate switch with same bank', 'Not reachable']),
      c('Notes', 'textarea'),
    ],
  },
  {
    id: 'partners',
    title: 'Referral partners',
    group: 'Deal desk',
    description: 'Real estate agencies and agents who refer clients, their RERA details and agreed share.',
    layout: 'table',
    builtin: true,
    columns: [
      c('Agency'),
      c('Agent name', 'text', { id: 'agent' }),
      c('RERA ORN (office)', 'text', { id: 'orn' }),
      c('RERA BRN (agent)', 'text', { id: 'brn' }),
      c('Phone', 'phone'),
      c('Email', 'email'),
      sel('Agreement signed', YES_NO, { id: 'agreement' }),
      c('Share %', 'percent', { id: 'share' }),
      num('Referrals'),
      c('Notes', 'textarea'),
      c('Files', 'files'),
    ],
  },
  {
    id: 'refunds',
    title: 'Withdrawals & refunds',
    group: 'Deal desk',
    description: 'Cases withdrawn and any money returned. Refunds need the Owner’s approval.',
    layout: 'table',
    builtin: true,
    dateColumn: 'date',
    columns: [
      c('Date', 'date'),
      c('Client'),
      c('Reason', 'textarea'),
      aed('Amount'),
      sel('Paid by', ['Bank transfer', 'Cheque', 'Not applicable'], { id: 'paid_by' }),
      sel('Owner approved', ['Pending', 'Approved', 'Rejected'], { id: 'approved' }),
      sel('Status', ['Open', 'Refunded', 'Closed']),
    ],
  },

  // ---------------------------------------------------------------------------------------------
  // Compliance — what a UAE mortgage brokerage keeps on file.
  {
    id: 'statutory_calendar',
    title: 'Licences & statutory calendar',
    group: 'Compliance',
    description: 'Every licence, registration and filing the company must keep current, with expiry or due dates. Pre-filled with the usual UAE items — confirm each one with your licensing authority, auditor or tax agent.',
    layout: 'table',
    builtin: true,
    columns: [
      c('Item'),
      c('Authority'),
      c('Number / reference', 'text', { id: 'ref' }),
      c('Issue date', 'date', { id: 'issued' }),
      c('Expiry / due date', 'date', { id: 'due', alertDays: 60 }),
      c('Responsible'),
      sel('Status', ['', 'Current', 'Renewal in progress', 'Due soon', 'Expired', 'Not applicable']),
      c('Notes', 'textarea'),
      c('Files', 'files'),
    ],
    seedRows: [
      ['Trade licence — mortgage brokerage', 'Dubai Department of Economy & Tourism (DET)', 'Renew yearly. The trade licence alone does not authorise brokering.'],
      ['Broker practice cards (each advisor)', 'Dubai Land Department / RERA', 'Track per person in Staff licences & training.'],
      ['Office Ejari', 'Dubai Land Department', 'Needed for licence renewal.'],
      ['Establishment card', 'ICP / GDRFA', 'Needed for staff visas.'],
      ['MOHRE registration & WPS salary payments', 'Ministry of Human Resources & Emiratisation', 'Salaries through WPS every month.'],
      ['Emiratisation targets', 'MOHRE / Nafis', '50+ staff: 2% yearly increase (half by 30 June). 20–49 staff in covered sectors (incl. finance and real estate): hiring targets apply. Check your company on Nafis.'],
      ['Staff health insurance', 'DHA (Dubai)', 'Mandatory for every employee.'],
      ['Unemployment insurance (ILOE)', 'MOHRE', 'Every employee must subscribe.'],
      ['Corporate tax registration & annual return', 'Federal Tax Authority (FTA)', '9% above AED 375,000 taxable income. Return and payment due 9 months after the financial year ends. Late filing: AED 500 a month (first 12 months).'],
      ['VAT registration & returns', 'Federal Tax Authority (FTA)', '5% VAT on brokerage income invoiced to banks. File each tax period by the FTA deadline.'],
      ['goAML registration', 'UAE Financial Intelligence Unit', 'Needed to file suspicious transaction reports.'],
      ['AML/CFT policy, risk assessment & MLRO', 'Ministry of Economy (supervisor for real-estate DNFBPs)', 'Federal Decree-Law 10 of 2025 (in force 14 Oct 2025) and Cabinet Resolution 134 of 2025. Review the policy and enterprise risk assessment every year.'],
      ['Ultimate beneficial owner (UBO) register', 'DET', 'Keep owner details current; update within the set period after any change.'],
      ['Professional indemnity insurance', 'Insurer', 'Renew yearly.'],
      ['Bank broker / DSA agreements', 'Each partner bank', 'One row per bank if you like: agreement date, payout and expiry.'],
      ['Personal data (PDPL) privacy notice & records', 'UAE Data Office', 'Federal Decree-Law 45 of 2021. Consent and data requests in the Data consent register.'],
      ['Dubai Chamber membership', 'Dubai Chambers', 'Renew with the trade licence.'],
    ].map(([item, authority, notes]) => ({ item, authority, notes, status: '' })),
  },
  {
    id: 'kyc_cdd',
    title: 'Client KYC & due diligence',
    group: 'Compliance',
    description: 'Identify every client and co-applicant, check sanctions, record source of funds and a risk rating. High risk or PEP = enhanced due diligence and MLRO approval. Keep for at least 5 years.',
    layout: 'table',
    builtin: true,
    dateColumn: 'date',
    columns: [
      c('Date', 'date'),
      c('Client'),
      c('Case ref', 'text', { id: 'case_ref' }),
      c('Nationality'),
      sel('ID type', ['Emirates ID', 'Passport', 'National ID'], { id: 'id_type' }),
      c('ID number', 'text', { id: 'id_no' }),
      c('ID expiry', 'date', { id: 'id_expiry', alertDays: 30 }),
      sel('Residency', ['Resident', 'Non-resident']),
      c('Occupation / business', 'text', { id: 'occupation' }),
      c('Source of funds', 'text', { id: 'source_funds' }),
      c('Source of wealth', 'text', { id: 'source_wealth' }),
      sel('PEP', ['No', 'Yes', 'Family / close associate'], { id: 'pep' }),
      c('Sanctions screened on', 'date', { id: 'screened' }),
      sel('Screening result', ['No match', 'Potential match', 'Confirmed match'], { id: 'screen_result' }),
      sel('Risk rating', ['Low', 'Medium', 'High'], { id: 'risk' }),
      sel('Enhanced due diligence', ['Not needed', 'Done', 'Pending'], { id: 'edd' }),
      c('Approved by (MLRO)', 'text', { id: 'approved_by' }),
      c('Next review', 'date', { id: 'next_review', alertDays: 30 }),
      c('Files', 'files'),
    ],
  },
  {
    id: 'sanctions_log',
    title: 'Sanctions screening log',
    group: 'Compliance',
    description: 'Screen clients, co-applicants, sellers and third parties against the UAE Local Terrorist List and the UN Consolidated List. A confirmed match: freeze without delay and report through goAML; a partial match: report and hold until cleared.',
    layout: 'table',
    builtin: true,
    dateColumn: 'date',
    columns: [
      c('Date', 'date'),
      c('Name screened', 'text', { id: 'name' }),
      sel('Party', ['Client', 'Co-applicant', 'Seller', 'Referral partner', 'Other']),
      c('Lists checked', 'text', { id: 'lists' }),
      sel('Result', ['No match', 'Partial name match', 'Confirmed match']),
      sel('Action', ['None', 'Partial name match report (goAML)', 'Freeze & funds freeze report (goAML)'], { id: 'action' }),
      c('goAML reference', 'text', { id: 'goaml_ref' }),
      c('Screened by', 'text', { id: 'by' }),
    ],
  },
  {
    id: 'str_reports',
    title: 'Suspicious transaction reports',
    group: 'Compliance',
    description: 'MLRO only. Report suspicion to the UAE FIU through goAML without delay. Never tell the client (tipping-off is an offence). Keep at least 5 years.',
    layout: 'table',
    builtin: true,
    columns: [
      c('Date detected', 'date', { id: 'detected' }),
      c('Client / case', 'text', { id: 'client' }),
      c('Red flags', 'textarea', { id: 'flags' }),
      c('Raised by', 'text', { id: 'raised_by' }),
      sel('MLRO decision', ['Under review', 'File STR / SAR', 'No report — reason recorded'], { id: 'decision' }),
      c('Reason / notes', 'textarea', { id: 'reason' }),
      c('Filed on', 'date', { id: 'filed' }),
      c('goAML reference', 'text', { id: 'goaml_ref' }),
    ],
  },
  {
    id: 'data_consent',
    title: 'Data consent & requests',
    group: 'Compliance',
    description: 'Client consent to share their data with banks, marketing opt-in, and data requests (access, correction, deletion) under the UAE PDPL.',
    layout: 'table',
    builtin: true,
    columns: [
      c('Client'),
      c('Consent date', 'date', { id: 'consent_date' }),
      c('Shared with (banks)', 'text', { id: 'shared_with' }),
      sel('Marketing opt-in', YES_NO, { id: 'marketing' }),
      c('Consent withdrawn', 'date', { id: 'withdrawn' }),
      sel('Request', ['', 'Access', 'Correction', 'Deletion', 'Objection', 'Restriction']),
      c('Request date', 'date', { id: 'request_date' }),
      c('Completed', 'date'),
      c('Notes', 'textarea'),
    ],
  },
  {
    id: 'complaints',
    title: 'Complaints',
    group: 'Compliance',
    description: 'Every client complaint, who owns it, and how and when it was closed.',
    layout: 'table',
    builtin: true,
    dateColumn: 'date',
    columns: [
      c('Date', 'date'),
      c('Client'),
      sel('Channel', ['Phone', 'WhatsApp', 'Email', 'In person', 'Bank', 'Social media']),
      sel('Category', ['Service', 'Fees', 'Bank decision', 'Delay', 'Staff conduct', 'Data privacy', 'Other']),
      c('Details', 'textarea'),
      c('Owner'),
      c('Acknowledged', 'date'),
      c('Resolved', 'date'),
      c('Outcome', 'textarea'),
      sel('Escalated to', ['', 'Owner', 'Bank', 'Regulator']),
    ],
  },
  {
    id: 'staff_licences',
    title: 'Staff licences & training',
    group: 'Compliance',
    description: 'Broker cards, AML training and document expiries for every staff member.',
    layout: 'table',
    builtin: true,
    columns: [
      c('Staff'),
      c('Role'),
      c('Broker card no.', 'text', { id: 'card_no' }),
      c('Broker card expiry', 'date', { id: 'card_expiry', alertDays: 30 }),
      c('AML training done', 'date', { id: 'aml_done' }),
      c('Next AML training', 'date', { id: 'aml_next', alertDays: 30 }),
      c('Passport expiry', 'date', { id: 'passport_expiry', alertDays: 60 }),
      c('Visa expiry', 'date', { id: 'visa_expiry', alertDays: 30 }),
      c('Emirates ID expiry', 'date', { id: 'eid_expiry', alertDays: 30 }),
      c('Health insurance expiry', 'date', { id: 'health_expiry', alertDays: 30 }),
      sel('ILOE subscribed', YES_NO, { id: 'iloe' }),
      c('Files', 'files'),
    ],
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
      c('EID expiry date', 'date', { id: 'eid_expiry', alertDays: 30 }),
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

/** 'overdue' | 'soon' | null for a date cell with an alert window. */
export function dateAlert(col: RegColumn, v: CellValue, now = new Date()): 'overdue' | 'soon' | null {
  if (col.type !== 'date' || !col.alertDays || !v) return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) return null;
  const days = (d.getTime() - now.getTime()) / 86_400_000;
  if (days < 0) return 'overdue';
  return days <= col.alertDays ? 'soon' : null;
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
        alertDays: typeof x.alertDays === 'number' && x.alertDays > 0 ? Math.min(365, Math.round(x.alertDays)) : undefined,
      })),
  };
}
