/**
 * Betterway mortgage playbook — the single, editable source of truth for how a case moves.
 *
 *   Lead → where is the property? → resident / national / non-resident? → salaried / self-employed?
 *        → profile rules (LTV, pre-approval fee, statements, CTO) → document list + WhatsApp template
 *        → proposal from 2–4 banks (best payout first) → bank login & pre-approval → valuation → FOL
 *        → trustee & transfer → disbursal → commission.
 *
 * Every list here (profiles, documents, templates, stages, tasks, banks, custom fields) is data. The Owner
 * edits, adds, reorders and deletes them on the Playbook page; DEFAULT_PLAYBOOK is only the starting point
 * and the "reset to default". Pure functions only — no React, no database.
 */
import { PROPOSAL_BANKS, type LoanProfile } from '@/lib/domain/proposal-rates';

export type Residency = 'expat' | 'national' | 'non_resident';
export type Employment = 'salaried' | 'self_employed';
export type Transaction = 'resale' | 'handover' | 'off_plan' | 'buyout' | 'equity' | 'buyout_equity' | 'handover_equity';

/** Conditions a task, document or rule can be limited to. Empty list = applies to every case. */
export type Condition = Residency | Employment | 'purchase' | 'refinance' | 'resale' | 'ready_property' | 'off_plan_or_handover' | 'first_property' | 'second_property';

export const RESIDENCY_LABEL: Record<Residency, string> = { expat: 'UAE resident (expat)', national: 'UAE national', non_resident: 'Non-resident' };
export const EMPLOYMENT_LABEL: Record<Employment, string> = { salaried: 'Salaried', self_employed: 'Self-employed' };
export const TRANSACTION_LABEL: Record<Transaction, string> = {
  resale: 'Resale (ready property)',
  handover: 'Handover payment',
  off_plan: 'Off-plan',
  buyout: 'Buyout',
  equity: 'Equity release',
  buyout_equity: 'Buyout + equity',
  handover_equity: 'Handover + equity',
};
export const CONDITION_LABEL: Record<Condition, string> = {
  ...RESIDENCY_LABEL,
  ...EMPLOYMENT_LABEL,
  purchase: 'Purchase',
  refinance: 'Buyout / equity',
  resale: 'Resale',
  ready_property: 'Ready property (resale / buyout / equity)',
  off_plan_or_handover: 'Off-plan / handover',
  first_property: 'First property',
  second_property: 'Second property',
};
export const EMIRATES = ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Ras Al Khaimah', 'Umm Al Quwain', 'Fujairah'] as const;
export const LEAD_SOURCES = ['WhatsApp', 'Website', 'Phone call', 'Referral', 'Property Finder', 'Bayut', 'Social media', 'Walk-in', 'Agent partner'] as const;

export interface DocItem {
  id: string;
  label: string;
  required: boolean;
  /** Only asked for when the case matches all of these (e.g. buyout, off-plan). Empty = always. */
  only?: Condition[];
}

export interface ProfileRule {
  id: string;
  label: string;
  residency: Residency;
  employment: Employment;
  /** Rate sheet column used for the proposal (STL, SE_FULL, NR …). */
  loanProfile: LoanProfile;
  /** Max LTV for a first property up to AED 5M / above AED 5M, and for a second property. */
  ltvFirstPct: number;
  ltvAbove5mPct: number;
  ltvSecondPct: number;
  /** Bank pre-approval fee the client pays at login (0 = none). */
  preApprovalFeeAed: number;
  /** Months of personal bank statements needed. */
  personalStatementMonths: number;
  /** Months of company statements needed (self-employed), 0 = not needed. */
  companyStatementMonths: number;
  /** Credit turnover (CTO) and average balance check on statements. */
  ctoCheck: boolean;
  /** Message template sent to ask for documents. */
  docsTemplateId: string;
  documents: DocItem[];
  notes: string;
}

export interface MessageTemplate {
  id: string;
  name: string;
  body: string;
}

export interface StageTask {
  id: string;
  label: string;
  /** Only shown when the case matches all of these. */
  only: Condition[];
}

export interface Stage {
  id: string;
  label: string;
  /** Hours before the case is flagged as stuck in this stage (0 = no limit). */
  slaHours: number;
  color: string;
  tasks: StageTask[];
}

export interface PlaybookBank {
  code: string;
  name: string;
  active: boolean;
  /** Our payout from the bank, % of the loan amount. null = not entered yet. */
  payoutPct: number | null;
  /** Lowest loan amount the bank accepts. */
  minLoanAed: number;
  emirates: string[];
  notes: string;
}

export type CustomFieldType = 'text' | 'number' | 'date' | 'select' | 'textarea';
export interface CustomField {
  id: string;
  label: string;
  type: CustomFieldType;
  options: string[];
}

/** One step of the proposal tracker on a case (pre-approval, valuation, FOL … title deed). */
export interface Milestone {
  id: string;
  label: string;
  /** Show an amount box for this step. */
  amount: boolean;
}
export type MilestoneStatus = '' | 'Pending' | 'In progress' | 'Done' | 'Repeat' | 'N/A';
export const MILESTONE_STATUSES: MilestoneStatus[] = ['', 'Pending', 'In progress', 'Done', 'Repeat', 'N/A'];
export interface MilestoneEntry {
  status: MilestoneStatus;
  date: string;
  amountAed: number;
  note: string;
}

export type FormFieldType = 'text' | 'textarea' | 'date' | 'checkbox';
export interface FormField {
  id: string;
  label: string;
  type: FormFieldType;
}
export interface FormSection {
  id: string;
  title: string;
  fields: FormField[];
}
/** Printable form filled per case (information sheets, forms to sign). */
export interface FormDef {
  id: string;
  name: string;
  /** Only offered for this employment type; '' = every case. */
  employment: Employment | '';
  sections: FormSection[];
}

/** Built-in case fields the Owner can rename or hide. */
export const CASE_FIELD_KEYS = {
  clientName: 'Main applicant',
  phone: 'Mobile 1',
  phone2: 'Mobile 2',
  email: 'Email 1',
  email2: 'Email 2',
  dob: 'Date of birth',
  nationality: 'Nationality',
  source: 'Lead source',
  advisor: 'Advisor',
  emirate: 'Emirate',
  community: 'Property location / community',
  residency: 'Residency',
  employment: 'Profile (salaried / self-employed)',
  transaction: 'Transaction',
  loanType: 'Loan type',
  firstProperty: 'First / second property',
  propertyValueAed: 'Property price (AED)',
  ltvPct: 'LTV wanted (%)',
  loanAmountAed: 'Loan amount (AED)',
  tenureMonths: 'Tenure (months)',
  monthlyIncomeAed: 'Monthly income (AED)',
  cardLimitAed: 'Total credit card limits (AED)',
  personalLoanEmiAed: 'Personal loan EMI (AED)',
  autoLoanEmiAed: 'Auto loan EMI (AED)',
  mortgageEmiAed: 'Mortgage EMI (AED)',
  otherEmiAed: 'Other loan EMI (AED)',
} as const;
export type CaseFieldKey = keyof typeof CASE_FIELD_KEYS;
export interface FieldOverride {
  label?: string;
  hidden?: boolean;
}

export interface Company {
  name: string;
  email: string;
  phone: string;
  defaultBanksInProposal: number;
}

export interface Playbook {
  version: number;
  updatedAt: string;
  company: Company;
  profiles: ProfileRule[];
  templates: MessageTemplate[];
  stages: Stage[];
  banks: PlaybookBank[];
  customFields: CustomField[];
  /** Proposal tracker steps shown on every case. */
  milestones: Milestone[];
  /** Printable forms (information sheets, forms to sign). */
  forms: FormDef[];
  /** Dropdown lists the Owner edits. */
  lists: { loanTypes: string[]; leadSources: string[] };
  /** Rename or hide built-in case fields. */
  fieldOverrides: Partial<Record<CaseFieldKey, FieldOverride>>;
}

// -------------------------------------------------------------------------------------------------
// Default playbook — the document lists and messages are copied word for word from the advisor scripts.
// -------------------------------------------------------------------------------------------------

const d = (id: string, label: string, required = true, only: Condition[] = []): DocItem => ({ id, label, required, only });

/** Property papers, asked for by transaction type; added to every profile. */
const PROPERTY_DOCS: DocItem[] = [
  d('mou_form_f', 'MOU / Form F (signed sale agreement)', true, ['resale']),
  d('spa_oqood', 'SPA / Oqood and developer payment plan', true, ['off_plan_or_handover']),
  d('developer_soa', 'Developer statement of account (SOA)', true, ['off_plan_or_handover']),
  d('title_deed', 'Title deed copy', true, ['ready_property']),
  d('seller_id', 'Seller passport / Emirates ID copy', true, ['resale']),
  d('liability_letter', 'Liability letter and last 6 months loan statement from the current bank', true, ['refinance']),
  d('aecb_report', 'AECB credit report (optional — the bank pulls it with consent)', false),
];

const SALARIED_DOCS: DocItem[] = [
  d('passport_visa_eid', 'Passport copy, visa page, Emirates ID front/back'),
  d('salary_certificate', 'Recent date salary certificate'),
  d('payslips_6m', 'Last 6 months payslips'),
  d('bank_statements_6m', "Last 6 months' bank statements"),
];

const SELF_EMPLOYED_DOCS: DocItem[] = [
  d('passport_visa_eid', 'Copy of passport, visa page, Emirates ID'),
  d('trade_license', 'Copy of trade license (all pages)'),
  d('mou_amendments', 'Copy of MOU and all amendments'),
  d('personal_statements_6m', 'Copy of latest 6 months personal statements'),
  d('company_statements_12m', 'Copy of latest 12 months company statements'),
  d('audit_report_2y', 'Copy of last 2 years audit report', false),
  d('vat_4q', 'Copy of last 4 quarter VAT'),
  d('office_ejari', 'Copy of office Ejari'),
  d('liabilities', 'Liabilities: total credit card limit and monthly instalments of any loans'),
];

const NR_SALARIED_DOCS: DocItem[] = [
  d('passport_national_id', 'Copy of passport (all colour pages) and national ID copy'),
  d('personal_statements_6m_en', 'Copy of latest 6 months personal statements in English (all accounts)'),
  d('salary_certificate', 'Latest salary certificate'),
  d('payslips_6m', 'Last 6 months payslips'),
  d('residence_proof', 'Residence proof (electricity bill)'),
  d('credit_report', 'Credit report copy, recent date'),
  d('liabilities', 'Liabilities: total credit card limit and monthly instalments of any loans'),
];

const NR_SELF_EMPLOYED_DOCS: DocItem[] = [
  d('passport_national_id', 'Copy of passport (all colour pages) and national ID copy'),
  d('incorporation_certificate', 'Copy of company incorporation certificate'),
  d('personal_statements_6m', 'Last 6 months personal bank statements'),
  d('residence_proof', 'Residence proof (electricity bill)'),
  d('credit_report', 'Credit report copy, recent date'),
  d('liabilities', 'Liabilities: total credit card limit and monthly instalments of any loans'),
];

const NOTE = 'Note: Documents can share by WhatsApp or by email: {{companyEmail}}';
const LIABILITIES = `Liabilities details
1) Total credit card limit?
2) If any personal/Auto/Mortgage loan, Monthly instalment?`;

export const DEFAULT_TEMPLATES: MessageTemplate[] = [
  {
    id: 'greeting',
    name: 'First reply to a new lead',
    body: `Thank you for contacting {{companyName}}.

My name is {{advisorName}}, and I am a {{advisorTitle}} at {{companyName}}.

We work directly with multiple banks across the UAE to help you obtain mortgage pre-approval and compare the best available options based on your profile and requirements.

May I know your requirements so I can guide you with the most suitable mortgage options?

Looking forward to assisting you. Thank you!`,
  },
  {
    id: 'docs_salaried',
    name: 'Documents — Salaried',
    body: `Kindly share your documents to process the Mortgage loan

1) Passport copy, Visa page, Emirates id front/ back copies,
2) Recent date salary certificate,
3) Last 6 months payslips,
4) Last 6 months' bank statements.

${NOTE}`,
  },
  {
    id: 'docs_self_employed',
    name: 'Documents — Self-employed',
    body: `Kindly find the list of below Document required to process of Mortgage loan,

• Copy of passport, Visa page, Emirates id.
• Copy of trade license (all pages),
• Copy of MOU and all Amendments.
• Copy of latest 6 months personal statements.
• Copy of latest 12 months company statements.
• Copy of Last 2 years Audit report (Optional)
• Copy of last 4 quarter Vat.
• Copy of Office Ejari.

${LIABILITIES}

${NOTE}`,
  },
  {
    id: 'docs_nr_salaried',
    name: 'Documents — Non-resident salaried',
    body: `Kindly find the list of below Document required to process of Mortgage loan,

For "Salaried" Non-Resident:

• Copy of passport, (all colour pages.) and National Id copy,
• Copy of latest 6 months personal statements in English (All Accounts)
• Latest Salary Certificate
• Last 6 Months payslips
• Residence proof (Electricity bill)
• Credit Report copy Recent Date.

${LIABILITIES}

${NOTE}`,
  },
  {
    id: 'docs_nr_self_employed',
    name: 'Documents — Non-resident self-employed',
    body: `For "Self Employed" Non-Resident:

Kindly find the list of below Document required to process of Mortgage loan,

• Copy of passport, (all color pages.) and National Id copy,
• Copy of company incorporation certificate
• Last 6 months personal bank statements.
• Residence proof (Electricity bill)
• Credit Report copy Recent Date.

${LIABILITIES}

${NOTE}`,
  },
  {
    id: 'preapproval_fee',
    name: 'Pre-approval fee request',
    body: `Dear {{clientName}},

To log in your file with {{bankName}} for pre-approval, the bank charges a pre-approval fee of AED {{preApprovalFee}}. Kindly arrange the payment and share the confirmation so we can submit your application today.

Thank you.`,
  },
  {
    id: 'proposal_cover',
    name: 'Proposal cover message',
    body: `Dear {{clientName}},

As discussed, please find the mortgage comparison for your property in {{location}} from {{bankCount}} banks. The recommended option is {{bankName}}.

Let me know a suitable time to go through it together.

Thank you.`,
  },
  {
    id: 'docs_reminder',
    name: 'Reminder — documents still needed',
    body: `Dear {{clientName}},

Thank you for the documents shared so far. To move your mortgage application forward, we still need:

{{missingDocs}}

You can share them by WhatsApp or by email: {{companyEmail}}

Thank you.`,
  },
  {
    id: 'docs_received',
    name: 'Documents received',
    body: `Dear {{clientName}},

We have received your documents, thank you. We are now checking your eligibility with the banks and will share the best options with you shortly.

Thank you.`,
  },
  {
    id: 'pre_approval_received',
    name: 'Pre-approval received',
    body: `Dear {{clientName}},

Good news — {{bankName}} has pre-approved your mortgage for AED {{preApprovalAmount}}. The pre-approval is valid until {{preApprovalExpiry}}.

Next step: once the MOU / Form F is signed we will apply for the bank valuation.

Thank you.`,
  },
  {
    id: 'valuation_booked',
    name: 'Valuation booked',
    body: `Dear {{clientName}},

{{bankName}} has asked for the property valuation. The valuer will contact the seller / agent to arrange access. The valuation fee is payable as advised by the bank.

We will update you as soon as the valuation report is received.

Thank you.`,
  },
  {
    id: 'fol_ready',
    name: 'Final offer letter ready',
    body: `Dear {{clientName}},

Your final offer letter (FOL) from {{bankName}} is ready for signing. Before signing, please review with us the fixed rate and period, the rate after the fixed period, the fees, insurance and early settlement terms in the key facts statement.

Please let us know a convenient time to sign.

Thank you.`,
  },
  {
    id: 'trustee_appointment',
    name: 'Trustee / transfer appointment',
    body: `Dear {{clientName}},

Your transfer appointment is booked for {{transferDate}} at the trustee office.

Please bring your original passport and Emirates ID. The manager's cheques will be arranged with the bank and the seller before the appointment.

Thank you.`,
  },
  {
    id: 'disbursed',
    name: 'Congratulations — loan disbursed',
    body: `Dear {{clientName}},

Congratulations on your new property! Your mortgage with {{bankName}} has been disbursed and the transfer is complete.

It was a pleasure helping you. If you were happy with our service, a short review or a referral to friends and family would mean a lot to us.

Thank you.`,
  },
  {
    id: 'rate_reset',
    name: 'Fixed rate ending — review',
    body: `Dear {{clientName}},

Your fixed rate with {{bankName}} ends soon. After that, the rate moves to the bank's variable rate (margin + EIBOR), which may increase your monthly payment.

We can compare buyout and switch options across banks for you, free of charge. Shall we review it this week?

Thank you.`,
  },
  {
    id: 'partner_thanks',
    name: 'Thank you to referral partner',
    body: `Dear partner,

Thank you for referring {{clientName}} to {{companyName}}. We have started the mortgage process and will keep you updated at each step.

Thank you.`,
  },
];

const t = (id: string, label: string, only: Condition[] = []): StageTask => ({ id, label, only });

export const DEFAULT_STAGES: Stage[] = [
  {
    id: 'lead',
    label: 'New lead',
    slaHours: 2,
    color: '#56736a',
    tasks: [
      t('greet', 'Send first reply message'),
      t('ask_location', 'Ask where the property is (emirate & community)'),
      t('ask_profile', 'Ask residency and employment (salaried / self-employed)'),
      t('ask_property', 'Ask property value, ready or off-plan, purchase or buyout'),
      t('ask_liabilities', 'Ask credit card limit and loan instalments'),
      t('consent_mandate', 'Data consent and broker mandate signed'),
    ],
  },
  {
    id: 'documents',
    label: 'Documents',
    slaHours: 48,
    color: '#226b80',
    tasks: [
      t('send_doc_list', 'Send the document list for this profile'),
      t('docs_received', 'All required documents received'),
      t('property_docs', 'Property documents received (MOU / title deed / SOA / liability letter)'),
      t('kyc', 'KYC done: IDs checked, sanctions screening logged'),
    ],
  },
  {
    id: 'eligibility',
    label: 'Eligibility & CTO',
    slaHours: 24,
    color: '#1d4ed8',
    tasks: [
      t('dbr_ltv', 'Check DBR (50%) and LTV for the profile'),
      t('cto_avg', '6-month credit turnover and average balance', ['self_employed']),
      t('cto_avg_nr', 'Minimum 6 months balances and transactions', ['non_resident']),
      t('credit_report', 'Review credit report / AECB'),
    ],
  },
  {
    id: 'proposal',
    label: 'Proposal sent',
    slaHours: 24,
    color: '#7c3aed',
    tasks: [
      t('pick_banks', 'Pick 2–4 banks (best payout first)'),
      t('send_proposal', 'Send proposal to client'),
      t('client_choice', 'Client confirms the bank'),
    ],
  },
  {
    id: 'login',
    label: 'Bank login',
    slaHours: 24,
    color: '#b06d0a',
    tasks: [
      t('fee_paid', 'Pre-approval fee paid (AED 1,050)', ['self_employed']),
      t('fee_paid_nr', 'Pre-approval fee paid (AED 1,050)', ['non_resident']),
      t('bank_docs', 'Documents submitted as per the bank list'),
      t('sign_forms', 'Bank application form, KFS and consent forms signed'),
      t('logged_in', 'File logged in with the bank — reference noted'),
    ],
  },
  {
    id: 'pre_approval',
    label: 'Pre-approval',
    slaHours: 96,
    color: '#0d8a6a',
    tasks: [t('pa_received', 'Pre-approval letter received'), t('pa_expiry', 'Expiry date noted'), t('pa_shared', 'Pre-approval shared with client')],
  },
  {
    id: 'valuation',
    label: 'Valuation',
    slaHours: 72,
    color: '#c2410c',
    tasks: [
      t('form_f', 'MOU / Form F signed', ['purchase']),
      t('val_applied', 'Valuation applied & fee paid'),
      t('val_report', 'Valuation report received'),
    ],
  },
  {
    id: 'fol',
    label: 'FOL',
    slaHours: 72,
    color: '#9333ea',
    tasks: [
      t('fol_applied', 'Final offer letter applied'),
      t('fol_issued', 'FOL issued'),
      t('fol_explained', 'FOL and KFS explained (rate, follow-on, fees, early settlement)'),
      t('insurance', 'Life and property insurance arranged'),
      t('fol_signed', 'Client signed FOL and KFS'),
    ],
  },
  {
    id: 'transfer',
    label: 'Trustee & transfer',
    slaHours: 120,
    color: '#15803d',
    tasks: [
      t('noc', 'Developer NOC / liability letter', ['off_plan_or_handover']),
      t('clearance', 'Current bank liability and clearance letters', ['refinance']),
      t('trustee_booked', 'Trustee appointment booked'),
      t('cheques', "Manager's cheques ready"),
      t('transfer_done', 'Transfer done, mortgage registered'),
    ],
  },
  {
    id: 'disbursed',
    label: 'Disbursed',
    slaHours: 0,
    color: '#136e56',
    tasks: [
      t('disbursal_confirmed', 'Bank disbursal confirmed'),
      t('title_deed_received', 'Title deed with mortgage registered received'),
      t('rate_watch', 'Added to rate-reset watch'),
      t('review_request', 'Asked client for a review / referral'),
    ],
  },
  {
    id: 'commission',
    label: 'Commission',
    slaHours: 0,
    color: '#8a681c',
    tasks: [t('invoice_bank', 'VAT tax invoice (5%) sent to bank'), t('payout_received', 'Payout received'), t('advisor_paid', 'Advisor share paid')],
  },
];

function profile(
  id: string,
  label: string,
  residency: Residency,
  employment: Employment,
  extra: Partial<ProfileRule> & Pick<ProfileRule, 'docsTemplateId' | 'documents' | 'loanProfile'>,
): ProfileRule {
  const national = residency === 'national';
  const nr = residency === 'non_resident';
  return {
    id,
    label,
    residency,
    employment,
    ltvFirstPct: nr ? 60 : national ? 85 : 80,
    ltvAbove5mPct: nr ? 60 : national ? 75 : 70,
    ltvSecondPct: nr ? 60 : national ? 65 : 60,
    preApprovalFeeAed: employment === 'self_employed' || nr ? 1050 : 0,
    personalStatementMonths: 6,
    companyStatementMonths: employment === 'self_employed' && !nr ? 12 : 0,
    ctoCheck: employment === 'self_employed' || nr,
    notes: '',
    ...extra,
  };
}

export const DEFAULT_PROFILES: ProfileRule[] = [
  profile('expat_salaried', 'Salaried — UAE resident', 'expat', 'salaried', { loanProfile: 'STL', docsTemplateId: 'docs_salaried', documents: [...SALARIED_DOCS, ...PROPERTY_DOCS] }),
  profile('expat_self_employed', 'Self-employed — UAE resident', 'expat', 'self_employed', {
    loanProfile: 'SE_FULL',
    docsTemplateId: 'docs_self_employed',
    documents: [...SELF_EMPLOYED_DOCS, ...PROPERTY_DOCS],
  }),
  profile('national_salaried', 'Salaried — UAE national', 'national', 'salaried', { loanProfile: 'STL', docsTemplateId: 'docs_salaried', documents: [...SALARIED_DOCS, ...PROPERTY_DOCS] }),
  profile('national_self_employed', 'Self-employed — UAE national', 'national', 'self_employed', {
    loanProfile: 'SE_FULL',
    docsTemplateId: 'docs_self_employed',
    documents: [...SELF_EMPLOYED_DOCS, ...PROPERTY_DOCS],
  }),
  profile('nr_salaried', 'Salaried — non-resident', 'non_resident', 'salaried', {
    loanProfile: 'NR',
    docsTemplateId: 'docs_nr_salaried',
    documents: [...NR_SALARIED_DOCS, ...PROPERTY_DOCS],
    notes: 'Minimum 6 months balances and transactions on all personal accounts.',
  }),
  profile('nr_self_employed', 'Self-employed — non-resident', 'non_resident', 'self_employed', {
    loanProfile: 'NR',
    docsTemplateId: 'docs_nr_self_employed',
    documents: [...NR_SELF_EMPLOYED_DOCS, ...PROPERTY_DOCS],
    notes: 'Minimum 6 months balances and transactions on all personal accounts.',
  }),
];

export const DEFAULT_BANKS: PlaybookBank[] = PROPOSAL_BANKS.map((b) => ({
  code: b.code,
  name: b.name,
  active: true,
  payoutPct: null,
  minLoanAed: 0,
  emirates: b.locationsText
    .split('/')
    .map((s) => s.trim())
    .filter((s) => (EMIRATES as readonly string[]).includes(s)),
  notes: '',
}));

const m = (id: string, label: string, amount = false): Milestone => ({ id, label, amount });
export const DEFAULT_MILESTONES: Milestone[] = [
  m('pre_approval', 'Pre-approval', true),
  m('pre_approval_loan', 'Pre-approval loan amount', true),
  m('property_documents', 'Property documents'),
  m('valuation', 'Valuation', true),
  m('valuation_repeat', 'Valuation repeat', true),
  m('valuation_report', 'Valuation report'),
  m('fol', 'FOL (final offer letter)', true),
  m('mortgage', 'Mortgage registration'),
  m('disbursement', 'Disbursement', true),
  m('transfer', 'Transfer'),
  m('title_deed', 'Title deed'),
];

const f = (id: string, label: string, type: FormFieldType = 'text'): FormField => ({ id, label, type });
const PERSONAL: FormSection = {
  id: 'personal',
  title: 'Personal details',
  fields: [
    f('marital_status', 'Marital status'),
    f('spouse', 'Spouse name and mobile no'),
    f('spouse_email', 'Spouse email ID'),
    f('dependents', 'Number of dependents'),
    f('qualification', 'Qualification of the applicant'),
    f('mobile', 'Mobile no'),
    f('personal_email', 'Personal email address'),
    f('mother_maiden', 'Mother’s maiden name'),
    f('uae_address', 'UAE residence address with PO Box', 'textarea'),
    f('owned_rented', 'Current residence — owned or rented'),
    f('years_uae', 'How long you are in U.A.E.'),
    f('stay_current', 'Length of stay at current address'),
  ],
};
const HOME: FormSection = {
  id: 'home',
  title: 'Home country details',
  fields: [f('home_address', 'Home country address', 'textarea'), f('home_mobile', 'Home country mobile no')],
};
const REFS: FormSection = {
  id: 'references',
  title: 'References',
  fields: [f('uae_ref_1', 'UAE reference 1 (name & mobile)'), f('uae_ref_2', 'UAE reference 2 (name & mobile)'), f('home_ref_1', 'Home country reference 1 (name & mobile)'), f('home_ref_2', 'Home country reference 2 (name & mobile)')],
};
const LIABS: FormSection = {
  id: 'liabilities',
  title: 'Liabilities',
  fields: [f('cards', 'Details of credit cards with bank names and limits', 'textarea'), f('loans', 'Details of personal loan / auto loan / mortgage', 'textarea')],
};
export const DEFAULT_FORMS: FormDef[] = [
  {
    id: 'info_salaried',
    name: 'Information sheet — Salaried',
    employment: 'salaried',
    sections: [
      PERSONAL,
      {
        id: 'professional',
        title: 'Professional details',
        fields: [
          f('years_occupation', 'Total number of years in occupation in UAE'),
          f('joining_date', 'Date of joining in current organization'),
          f('official_email', 'Official email ID'),
          f('office_tel', 'Office tel no'),
          f('office_address', 'Office address with P. O. Box', 'textarea'),
          f('hr_email', 'HR email ID for employee verification (as per salary certificate)'),
        ],
      },
      HOME,
      REFS,
      LIABS,
    ],
  },
  {
    id: 'info_self_employed',
    name: 'Information sheet — Self-employed',
    employment: 'self_employed',
    sections: [
      { ...PERSONAL, fields: PERSONAL.fields.map((x) => (x.id === 'uae_address' ? { ...x, label: 'UAE residence address' } : x)) },
      {
        id: 'professional',
        title: 'Professional details',
        fields: [
          f('years_occupation', 'Total number of years in occupation in UAE'),
          f('official_email', 'Official email ID'),
          f('office_tel', 'Office tel no'),
          f('office_address', 'Office address with P. O. Box', 'textarea'),
          f('employees', 'Number of employees in company'),
        ],
      },
      HOME,
      REFS,
      LIABS,
    ],
  },
  {
    id: 'sign_forms',
    name: 'Forms to sign',
    employment: '',
    sections: [
      {
        id: 'bank',
        title: 'Bank forms',
        fields: [
          f('application_form', 'Bank application form signed', 'checkbox'),
          f('information_sheet', 'Information sheet signed', 'checkbox'),
          f('kfs', 'Key facts statement (KFS) signed', 'checkbox'),
          f('aecb_consent', 'AECB / credit bureau consent signed', 'checkbox'),
          f('salary_transfer', 'Salary transfer / undertaking letter', 'checkbox'),
          f('life_insurance', 'Life insurance form', 'checkbox'),
          f('property_insurance', 'Property insurance form', 'checkbox'),
        ],
      },
      {
        id: 'broker',
        title: 'Broker forms',
        fields: [f('mandate', 'Client mandate / service agreement signed', 'checkbox'), f('signed_on', 'Signed on', 'date'), f('notes', 'Notes', 'textarea')],
      },
    ],
  },
];

const yes = (id: string, label: string) => f(id, label, 'checkbox');
DEFAULT_FORMS.push(
  {
    id: 'mandate',
    name: 'Client mandate & service agreement',
    employment: '',
    sections: [
      {
        id: 'client',
        title: 'Client',
        fields: [f('applicants', 'Applicant(s) full name as per passport'), f('mobile', 'Mobile'), f('email', 'Email'), f('property', 'Property / location')],
      },
      {
        id: 'service',
        title: 'Service',
        fields: [
          f('scope', 'Service: compare mortgage options, prepare and submit the application, follow up to disbursal', 'textarea'),
          f('client_fee', 'Fee payable by the client (write “None” if the bank pays us)'),
          f('banks_authorised', 'Banks the client authorises us to approach'),
          yes('accurate', 'Client confirms the information and documents given are true and complete'),
          yes('not_advice_guarantee', 'Client understands approval and rates are decided by the bank'),
        ],
      },
      { id: 'sign', title: 'Signatures', fields: [f('client_sign', 'Client signature'), f('advisor_sign', 'Advisor signature'), f('date', 'Date', 'date')] },
    ],
  },
  {
    id: 'data_consent',
    name: 'Data consent (PDPL)',
    employment: '',
    sections: [
      {
        id: 'consent',
        title: 'Consent to use and share personal data',
        fields: [
          yes('share_banks', 'I agree that my personal and financial data may be shared with the banks listed below for my mortgage application'),
          f('banks', 'Banks'),
          yes('credit_check', 'I agree to the banks checking my credit report (AECB)'),
          yes('marketing', 'I agree to receive offers and updates (optional)'),
          f('withdraw', 'How to withdraw consent: email the company at any time', 'textarea'),
          f('client_sign', 'Client signature'),
          f('date', 'Date', 'date'),
        ],
      },
    ],
  },
  {
    id: 'liabilities',
    name: 'Liabilities declaration',
    employment: '',
    sections: [
      {
        id: 'cards',
        title: 'Credit cards',
        fields: [f('card_1', 'Bank & limit (card 1)'), f('card_2', 'Bank & limit (card 2)'), f('card_3', 'Bank & limit (card 3)'), f('card_total', 'Total card limits (AED)')],
      },
      {
        id: 'loans',
        title: 'Loans',
        fields: [
          f('personal_loan', 'Personal loan — bank, outstanding, monthly instalment'),
          f('auto_loan', 'Auto loan — bank, outstanding, monthly instalment'),
          f('mortgage', 'Existing mortgage — bank, outstanding, monthly instalment'),
          f('other', 'Other loans / guarantees / overdrafts', 'textarea'),
          yes('declare', 'I declare these are all my liabilities in the UAE and abroad'),
          f('client_sign', 'Client signature'),
          f('date', 'Date', 'date'),
        ],
      },
    ],
  },
  {
    id: 'company_profile',
    name: 'Company profile (self-employed)',
    employment: 'self_employed',
    sections: [
      {
        id: 'company',
        title: 'Company',
        fields: [
          f('company_name', 'Company name'),
          f('licence_no', 'Trade licence no. & issuing authority'),
          f('licence_dates', 'Licence issue and expiry dates'),
          f('activity', 'Business activity'),
          f('shareholding', 'Client shareholding %'),
          f('years', 'Years in business'),
          f('turnover', 'Annual turnover (AED)'),
          f('net_profit', 'Net profit last year (AED)'),
          f('employees', 'Number of employees'),
          f('main_bank', 'Main company bank'),
          f('office', 'Office address & Ejari', 'textarea'),
          f('auditor', 'Auditor (if audited)'),
          f('vat_trn', 'VAT TRN'),
        ],
      },
    ],
  },
  {
    id: 'info_non_resident',
    name: 'Information sheet — Non-resident',
    employment: '',
    sections: [
      {
        id: 'personal',
        title: 'Personal details',
        fields: [
          f('marital_status', 'Marital status'),
          f('dependents', 'Number of dependents'),
          f('mobile', 'Mobile no (home country)'),
          f('email', 'Personal email address'),
          f('mother_maiden', 'Mother’s maiden name'),
          f('home_address', 'Home country address', 'textarea'),
          f('owned_rented', 'Current residence — owned or rented'),
        ],
      },
      {
        id: 'income',
        title: 'Income',
        fields: [
          f('employer', 'Employer / company name'),
          f('designation', 'Designation'),
          f('years_employment', 'Years with employer / in business'),
          f('income', 'Monthly income and currency'),
          f('accounts', 'Bank accounts (bank & country)', 'textarea'),
          f('hr_email', 'HR email for verification (salaried)'),
        ],
      },
      { ...REFS, id: 'references' },
      LIABS,
    ],
  },
  {
    id: 'property_details',
    name: 'Property details',
    employment: '',
    sections: [
      {
        id: 'property',
        title: 'Property',
        fields: [
          f('developer', 'Developer / project'),
          f('unit', 'Unit / plot no. and building'),
          f('community', 'Community, emirate'),
          f('type', 'Type (apartment / villa / townhouse / plot / commercial)'),
          f('size', 'Size (sq ft)'),
          f('status', 'Ready / off-plan / handover date'),
          f('title_no', 'Title deed / Oqood no.'),
          f('price', 'Agreed price (AED)'),
          f('mou_date', 'MOU / Form F signed on', 'date'),
          f('seller', 'Seller name & contact'),
          f('agent', 'Agent / agency & RERA BRN'),
          f('access', 'Contact for valuation access'),
        ],
      },
    ],
  },
  {
    id: 'valuation_request',
    name: 'Valuation request',
    employment: '',
    sections: [
      {
        id: 'valuation',
        title: 'Valuation',
        fields: [
          f('bank', 'Bank'),
          f('property', 'Property (unit, building, community)'),
          f('access', 'Access contact (name & mobile)'),
          f('preferred', 'Preferred date / time', 'date'),
          f('fee', 'Valuation fee (AED)'),
          yes('fee_paid', 'Valuation fee paid'),
          f('notes', 'Notes', 'textarea'),
        ],
      },
    ],
  },
  {
    id: 'buyout_request',
    name: 'Buyout / liability letter request',
    employment: '',
    sections: [
      {
        id: 'buyout',
        title: 'Current loan',
        fields: [
          f('current_bank', 'Current bank'),
          f('loan_account', 'Loan account no.'),
          f('outstanding', 'Outstanding amount (AED)'),
          f('rate', 'Current rate and fixed period end'),
          f('early_fee', 'Early settlement fee (AED)'),
          yes('liability_requested', 'Liability letter requested'),
          yes('liability_received', 'Liability letter received'),
          yes('clearance_received', 'Clearance letter received after settlement'),
          f('notes', 'Notes', 'textarea'),
        ],
      },
    ],
  },
  {
    id: 'transfer_checklist',
    name: 'Transfer day checklist',
    employment: '',
    sections: [
      {
        id: 'before',
        title: 'Before the appointment',
        fields: [
          yes('fol_signed', 'FOL signed'),
          yes('noc', 'Developer NOC (if needed)'),
          yes('cheques', 'Manager’s cheques ready (seller, seller’s bank, DLD)'),
          yes('poa', 'Power of attorney checked (if a party is absent)'),
          yes('ids', 'Original passports / Emirates IDs'),
          f('appointment', 'Trustee office, date and time'),
        ],
      },
      {
        id: 'after',
        title: 'After transfer',
        fields: [yes('title_deed', 'New title deed received'), yes('mortgage_registered', 'Mortgage registered'), yes('keys', 'Keys handed over'), f('notes', 'Notes', 'textarea')],
      },
    ],
  },
);

export const DEFAULT_LOAN_TYPES = ['Home loan', 'Commercial', 'Retail', 'Land / plot', 'Construction', 'Project finance', 'Title deed loan'];

/** Bump when new defaults should be added to playbooks saved before them (see upgradePlaybook). */
export const PLAYBOOK_VERSION = 2;

export function defaultPlaybook(): Playbook {
  return structuredClone({
    version: PLAYBOOK_VERSION,
    updatedAt: '',
    company: { name: 'Betterway Mortgage', email: 'info@betterwaymortgages.com', phone: '', defaultBanksInProposal: 3 },
    profiles: DEFAULT_PROFILES,
    templates: DEFAULT_TEMPLATES,
    stages: DEFAULT_STAGES,
    banks: DEFAULT_BANKS,
    customFields: [],
    milestones: DEFAULT_MILESTONES,
    forms: DEFAULT_FORMS,
    lists: { loanTypes: DEFAULT_LOAN_TYPES, leadSources: [...LEAD_SOURCES] },
    fieldOverrides: {},
  });
}

/**
 * Add defaults introduced after a playbook was saved (matched by id), once per version bump, so the
 * Owner's edits are kept and anything they delete later stays deleted.
 */
export function upgradePlaybook(pb: Playbook): Playbook {
  if (pb.version >= PLAYBOOK_VERSION) return pb;
  const base = defaultPlaybook();
  const addMissing = <T extends { id: string }>(cur: T[], defs: T[]) => [...cur, ...defs.filter((x) => !cur.some((y) => y.id === x.id))];
  return {
    ...pb,
    version: PLAYBOOK_VERSION,
    templates: addMissing(pb.templates, base.templates),
    forms: addMissing(pb.forms, base.forms),
    milestones: addMissing(pb.milestones, base.milestones),
    stages: pb.stages.map((st) => {
      const def = base.stages.find((x) => x.id === st.id);
      return def ? { ...st, tasks: addMissing(st.tasks, def.tasks) } : st;
    }),
    profiles: pb.profiles.map((pr) => {
      const def = base.profiles.find((x) => x.id === pr.id);
      return def ? { ...pr, documents: addMissing(pr.documents, def.documents) } : pr;
    }),
  };
}

/** Fill gaps in a stored playbook (older versions, hand edits) so the UI never meets a missing list. */
export function normalizePlaybook(raw: unknown): Playbook {
  return upgradePlaybook(normalizeRaw(raw));
}

function normalizeRaw(raw: unknown): Playbook {
  const base = defaultPlaybook();
  if (!raw || typeof raw !== 'object') return base;
  const p = raw as Partial<Playbook>;
  const arr = <T>(v: unknown, fallback: T[]): T[] => (Array.isArray(v) ? (v as T[]) : fallback);
  return {
    version: typeof p.version === 'number' ? p.version : 1,
    updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : '',
    company: { ...base.company, ...(p.company ?? {}) },
    profiles: arr<ProfileRule>(p.profiles, base.profiles).map((r) => ({ ...base.profiles[0]!, ...r, documents: arr<DocItem>(r.documents, []).map((x) => ({ ...x, only: arr(x.only, []) })) })),
    templates: arr(p.templates, base.templates),
    stages: arr<Stage>(p.stages, base.stages).map((s) => ({ ...s, tasks: arr<StageTask>(s.tasks, []).map((x) => ({ ...x, only: arr(x.only, []) })) })),
    banks: arr(p.banks, base.banks),
    customFields: arr(p.customFields, []),
    milestones: arr(p.milestones, base.milestones),
    forms: arr<FormDef>(p.forms, base.forms).map((fd) => ({ ...fd, sections: arr<FormSection>(fd.sections, []).map((sec) => ({ ...sec, fields: arr(sec.fields, []) })) })),
    lists: {
      loanTypes: arr(p.lists?.loanTypes, base.lists.loanTypes),
      leadSources: arr(p.lists?.leadSources, base.lists.leadSources),
    },
    fieldOverrides: p.fieldOverrides && typeof p.fieldOverrides === 'object' ? p.fieldOverrides : {},
  };
}

// -------------------------------------------------------------------------------------------------
// Cases
// -------------------------------------------------------------------------------------------------

export type CaseStatus = 'active' | 'on_hold' | 'lost' | 'closed';

export interface CaseNote {
  at: string;
  by: string;
  text: string;
}

export interface CoApplicant {
  name: string;
  mobile: string;
  email: string;
  relation: string;
}

export interface MortgageCase {
  id: string;
  ref: string;
  /** Main applicant. */
  clientName: string;
  phone: string;
  phone2: string;
  email: string;
  email2: string;
  dob: string;
  coApplicants: CoApplicant[];
  loanType: string;
  ltvPct: number;
  personalLoanEmiAed: number;
  autoLoanEmiAed: number;
  mortgageEmiAed: number;
  nationality: string;
  source: string;
  advisor: string;
  emirate: string;
  community: string;
  residency: Residency | '';
  employment: Employment | '';
  transaction: Transaction;
  firstProperty: boolean;
  propertyValueAed: number;
  loanAmountAed: number;
  monthlyIncomeAed: number;
  cardLimitAed: number;
  otherEmiAed: number;
  tenureMonths: number;
  stageId: string;
  stageEnteredAt: string;
  status: CaseStatus;
  /** Task id → ISO time it was ticked. */
  tasksDone: Record<string, string>;
  /** Document id → ISO time it was received. */
  docsReceived: Record<string, string>;
  /** Banks in the proposal, in the order shown to the client. */
  proposalBanks: string[];
  chosenBank: string;
  bankRef: string;
  preApprovalExpiry: string;
  custom: Record<string, string>;
  /** Proposal tracker: milestone id → status, date, amount. */
  milestones: Record<string, MilestoneEntry>;
  /** Filled forms: form id → field id → value. */
  forms: Record<string, Record<string, string>>;
  notes: CaseNote[];
  createdAt: string;
  updatedAt: string;
}

export function newCase(pb: Playbook, partial: Partial<MortgageCase> = {}, now = new Date()): MortgageCase {
  const iso = now.toISOString();
  const id = `case_${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    ref: `BW-${iso.slice(2, 4)}${iso.slice(5, 7)}-${id.slice(-4).toUpperCase()}`,
    clientName: '',
    phone: '',
    phone2: '',
    email: '',
    email2: '',
    dob: '',
    coApplicants: [
      { name: '', mobile: '', email: '', relation: '' },
      { name: '', mobile: '', email: '', relation: '' },
    ],
    loanType: 'Home loan',
    ltvPct: 0,
    personalLoanEmiAed: 0,
    autoLoanEmiAed: 0,
    mortgageEmiAed: 0,
    nationality: '',
    source: 'WhatsApp',
    advisor: '',
    emirate: 'Dubai',
    community: '',
    residency: '',
    employment: '',
    transaction: 'resale',
    firstProperty: true,
    propertyValueAed: 0,
    loanAmountAed: 0,
    monthlyIncomeAed: 0,
    cardLimitAed: 0,
    otherEmiAed: 0,
    tenureMonths: 300,
    stageId: pb.stages[0]?.id ?? 'lead',
    stageEnteredAt: iso,
    status: 'active',
    tasksDone: {},
    docsReceived: {},
    proposalBanks: [],
    chosenBank: '',
    bankRef: '',
    preApprovalExpiry: '',
    custom: {},
    milestones: {},
    forms: {},
    notes: [],
    createdAt: iso,
    updatedAt: iso,
    ...partial,
  };
}

/** The profile rule for a case, or null until residency and employment are known. */
export function profileFor(pb: Playbook, c: Pick<MortgageCase, 'residency' | 'employment'>): ProfileRule | null {
  if (!c.residency || !c.employment) return null;
  return pb.profiles.find((p) => p.residency === c.residency && p.employment === c.employment) ?? null;
}

export function isPurchase(tx: Transaction): boolean {
  return tx === 'resale' || tx === 'handover' || tx === 'off_plan' || tx === 'handover_equity';
}

/** Fill fields that older saved cases do not have yet. */
export function normalizeCase(raw: MortgageCase, pb: Playbook = defaultPlaybook()): MortgageCase {
  const base = newCase(pb, {}, new Date(raw.createdAt || Date.now()));
  return {
    ...base,
    ...raw,
    coApplicants: Array.isArray(raw.coApplicants) ? raw.coApplicants : base.coApplicants,
    milestones: raw.milestones && typeof raw.milestones === 'object' ? raw.milestones : {},
    forms: raw.forms && typeof raw.forms === 'object' ? raw.forms : {},
    custom: raw.custom && typeof raw.custom === 'object' ? raw.custom : {},
    tasksDone: raw.tasksDone ?? {},
    docsReceived: raw.docsReceived ?? {},
    proposalBanks: Array.isArray(raw.proposalBanks) ? raw.proposalBanks : [],
    notes: Array.isArray(raw.notes) ? raw.notes : [],
  };
}

/** Does the case meet every condition? Unknown residency/employment never matches a condition on it. */
export function matches(c: Pick<MortgageCase, 'residency' | 'employment' | 'transaction' | 'firstProperty'>, only: Condition[]): boolean {
  return only.every((cond) => {
    switch (cond) {
      case 'expat':
      case 'national':
      case 'non_resident':
        return c.residency === cond;
      case 'salaried':
      case 'self_employed':
        return c.employment === cond;
      case 'purchase':
        return isPurchase(c.transaction);
      case 'refinance':
        return !isPurchase(c.transaction);
      case 'resale':
        return c.transaction === 'resale';
      case 'ready_property':
        return c.transaction === 'resale' || !isPurchase(c.transaction);
      case 'off_plan_or_handover':
        return c.transaction === 'off_plan' || c.transaction === 'handover' || c.transaction === 'handover_equity';
      case 'first_property':
        return c.firstProperty;
      case 'second_property':
        return !c.firstProperty;
      default:
        return false;
    }
  });
}

export function tasksFor(stage: Stage, c: MortgageCase): StageTask[] {
  return stage.tasks.filter((x) => matches(c, x.only));
}

/** Max LTV % for this case under its profile rule. */
export function maxLtvFor(rule: ProfileRule, c: Pick<MortgageCase, 'propertyValueAed' | 'firstProperty'>): number {
  if (!c.firstProperty) return rule.ltvSecondPct;
  return c.propertyValueAed > 5_000_000 ? rule.ltvAbove5mPct : rule.ltvFirstPct;
}

export interface CaseRules {
  rule: ProfileRule;
  maxLtvPct: number;
  maxLoanAed: number;
  requestedLtvPct: number | null;
  ltvOk: boolean;
  /** Indicative DBR at the 50% cap: room left for a new EMI after cards (5% of limit) and loans. */
  dbrRoomAed: number | null;
  warnings: string[];
}

export const DBR_CAP_PCT = 50;

/** Every monthly instalment the client already pays (personal, auto, mortgage, other). */
export function existingEmis(c: Partial<Pick<MortgageCase, 'personalLoanEmiAed' | 'autoLoanEmiAed' | 'mortgageEmiAed' | 'otherEmiAed'>>): number {
  return (c.personalLoanEmiAed || 0) + (c.autoLoanEmiAed || 0) + (c.mortgageEmiAed || 0) + (c.otherEmiAed || 0);
}

/** Loan the case asks for: typed amount, else property price × wanted LTV, else 0 (= max). */
export function requestedLoan(c: Pick<MortgageCase, 'loanAmountAed' | 'propertyValueAed' | 'ltvPct'>): number {
  if (c.loanAmountAed > 0) return c.loanAmountAed;
  if (c.ltvPct > 0 && c.propertyValueAed > 0) return Math.round((c.propertyValueAed * c.ltvPct) / 100);
  return 0;
}

/** Whole years of age today, or null. */
export function ageFromDob(dob: string, now = new Date()): number | null {
  const d = new Date(dob);
  if (!dob || Number.isNaN(d.getTime())) return null;
  let a = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) a--;
  return a;
}

/** Banks lend to age 65 (salaried) / 70 (self-employed or UAE national) at maturity, and 25 years at most. */
export function maxTenureMonths(c: Pick<MortgageCase, 'dob' | 'employment' | 'residency'>, now = new Date()): number {
  const age = ageFromDob(c.dob, now);
  if (age == null) return 300;
  const maxAge = c.employment === 'self_employed' || c.residency === 'national' ? 70 : 65;
  return Math.max(0, Math.min(300, (maxAge - age) * 12));
}
export const CARD_LIMIT_FACTOR_PCT = 5;

export function rulesFor(pb: Playbook, c: MortgageCase): CaseRules | null {
  const rule = profileFor(pb, c);
  if (!rule) return null;
  const maxLtvPct = maxLtvFor(rule, c);
  const maxLoanAed = Math.floor((c.propertyValueAed * maxLtvPct) / 100);
  const asked = requestedLoan(c);
  const requestedLtvPct = c.propertyValueAed > 0 && asked > 0 ? Math.round((asked / c.propertyValueAed) * 10000) / 100 : null;
  const ltvOk = requestedLtvPct == null || requestedLtvPct <= maxLtvPct;
  const dbrRoomAed =
    c.monthlyIncomeAed > 0
      ? Math.round((c.monthlyIncomeAed * DBR_CAP_PCT) / 100 - (c.cardLimitAed * CARD_LIMIT_FACTOR_PCT) / 100 - existingEmis(c))
      : null;
  const warnings: string[] = [];
  if (!ltvOk) warnings.push(`Requested loan is ${requestedLtvPct}% of value — above the ${maxLtvPct}% maximum for this profile.`);
  if (dbrRoomAed != null && dbrRoomAed <= 0) warnings.push('No room left under the 50% DBR after cards and loans.');
  if (rule.preApprovalFeeAed > 0) warnings.push(`Client pays a pre-approval fee of AED ${rule.preApprovalFeeAed.toLocaleString('en-US')} at bank login.`);
  if (rule.ctoCheck) warnings.push(`Check ${rule.personalStatementMonths}-month balances, credit turnover and average balance.`);
  const tenureCap = maxTenureMonths(c);
  if (c.dob && c.tenureMonths > tenureCap) warnings.push(`By age, the longest tenure is ${Math.floor(tenureCap / 12)} years (${tenureCap} months).`);
  return { rule, maxLtvPct, maxLoanAed, requestedLtvPct, ltvOk, dbrRoomAed, warnings };
}

export interface BankPick {
  bank: PlaybookBank;
  offersProfile: boolean;
  payoutAed: number | null;
  /** Reasons the bank is not a fit for this case. */
  blockers: string[];
}

/**
 * Banks for the proposal, best payout first. Banks that do not offer the client's rate-sheet profile,
 * do not cover the emirate, are switched off or sit above the loan amount are listed last with the reason.
 */
export function rankBanks(pb: Playbook, c: MortgageCase): BankPick[] {
  const rule = profileFor(pb, c);
  const loan = requestedLoan(c) || (rule ? maxLoanFromRule(rule, c) : 0);
  const picks = pb.banks.map((bank): BankPick => {
    const sheet = PROPOSAL_BANKS.find((b) => b.code === bank.code);
    const offersProfile = !rule || !sheet ? true : sheet.profiles[rule.loanProfile] != null;
    const blockers: string[] = [];
    if (!bank.active) blockers.push('Switched off');
    if (rule && sheet && !offersProfile) blockers.push(`No ${rule.label.toLowerCase()} product`);
    if (bank.emirates.length && c.emirate && !bank.emirates.includes(c.emirate)) blockers.push(`Does not lend in ${c.emirate}`);
    if (bank.minLoanAed > 0 && loan > 0 && loan < bank.minLoanAed) blockers.push(`Minimum loan AED ${bank.minLoanAed.toLocaleString('en-US')}`);
    return { bank, offersProfile, payoutAed: bank.payoutPct != null && loan > 0 ? Math.round((loan * bank.payoutPct) / 100) : null, blockers };
  });
  return picks.sort((a, b) => {
    if (!a.blockers.length !== !b.blockers.length) return a.blockers.length ? 1 : -1;
    return (b.bank.payoutPct ?? -1) - (a.bank.payoutPct ?? -1);
  });
}

function maxLoanFromRule(rule: ProfileRule, c: MortgageCase): number {
  return Math.floor((c.propertyValueAed * maxLtvFor(rule, c)) / 100);
}

/** The first N fitting banks — the default proposal. */
export function suggestBanks(pb: Playbook, c: MortgageCase, count = pb.company.defaultBanksInProposal): string[] {
  return rankBanks(pb, c)
    .filter((p) => !p.blockers.length)
    .slice(0, Math.max(1, Math.min(4, count)))
    .map((p) => p.bank.code);
}

export interface StageProgress {
  done: number;
  total: number;
  open: StageTask[];
}

export function stageProgress(pb: Playbook, c: MortgageCase, stageId = c.stageId): StageProgress {
  const stage = pb.stages.find((s) => s.id === stageId);
  if (!stage) return { done: 0, total: 0, open: [] };
  const tasks = tasksFor(stage, c);
  const open = tasks.filter((x) => !c.tasksDone[`${stage.id}:${x.id}`]);
  return { done: tasks.length - open.length, total: tasks.length, open };
}

/** The profile's documents that apply to this case (transaction type, residency …). */
export function docsFor(rule: ProfileRule, c: Pick<MortgageCase, 'residency' | 'employment' | 'transaction' | 'firstProperty'>): DocItem[] {
  return rule.documents.filter((x) => matches(c, x.only ?? []));
}

export function docsProgress(pb: Playbook, c: MortgageCase): { received: number; required: number; missing: DocItem[] } {
  const rule = profileFor(pb, c);
  if (!rule) return { received: 0, required: 0, missing: [] };
  const req = docsFor(rule, c).filter((x) => x.required);
  const missing = req.filter((x) => !c.docsReceived[x.id]);
  return { received: req.length - missing.length, required: req.length, missing };
}

export function isOverdue(pb: Playbook, c: MortgageCase, now = new Date()): boolean {
  const stage = pb.stages.find((s) => s.id === c.stageId);
  if (!stage || !stage.slaHours || c.status !== 'active') return false;
  return now.getTime() - new Date(c.stageEnteredAt).getTime() > stage.slaHours * 3_600_000;
}

/** Move a case to another stage (used by drag & drop and the Next button). */
export function moveCase(c: MortgageCase, stageId: string, now = new Date()): MortgageCase {
  if (c.stageId === stageId) return c;
  const iso = now.toISOString();
  return { ...c, stageId, stageEnteredAt: iso, updatedAt: iso };
}

export function nextStageId(pb: Playbook, c: MortgageCase): string | null {
  const i = pb.stages.findIndex((s) => s.id === c.stageId);
  return i >= 0 && i < pb.stages.length - 1 ? pb.stages[i + 1]!.id : null;
}

/** Fill {{placeholders}} in a message template. Unknown placeholders are left as they are. */
export function fillTemplate(body: string, vars: Record<string, string | number | undefined | null>): string {
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => {
    const v = vars[k];
    return v == null || v === '' ? m : String(v);
  });
}

export function templateVars(pb: Playbook, c: MortgageCase, advisor: { name?: string; title?: string } = {}): Record<string, string | number> {
  const rule = profileFor(pb, c);
  const bank = pb.banks.find((b) => b.code === (c.chosenBank || c.proposalBanks[0]));
  return {
    companyName: pb.company.name,
    companyEmail: pb.company.email,
    companyPhone: pb.company.phone,
    advisorName: advisor.name || c.advisor || '',
    advisorTitle: advisor.title || 'Senior Advisor',
    clientName: c.clientName,
    location: [c.community, c.emirate].filter(Boolean).join(', '),
    bankName: bank?.name ?? '',
    bankCount: c.proposalBanks.length || pb.company.defaultBanksInProposal,
    preApprovalFee: (rule?.preApprovalFeeAed ?? 1050).toLocaleString('en-US'),
    ref: c.ref,
    missingDocs: docsProgress(pb, c).missing.map((x) => `• ${x.label}`).join('\n'),
    preApprovalAmount: (c.milestones?.pre_approval?.amountAed || c.loanAmountAed || 0).toLocaleString('en-US'),
    preApprovalExpiry: c.preApprovalExpiry ? new Date(c.preApprovalExpiry).toLocaleDateString('en-GB') : '',
    loanAmount: (requestedLoan(c) || 0).toLocaleString('en-US'),
    propertyValue: (c.propertyValueAed || 0).toLocaleString('en-US'),
    transferDate: c.milestones?.transfer?.date ? new Date(c.milestones.transfer.date).toLocaleDateString('en-GB') : '',
  };
}

/** Generic list helpers for the editors. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list;
  const next = list.slice();
  const [it] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, it!);
  return next;
}

export function slugId(label: string, taken: string[] = []): string {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 40) || 'item';
  let id = base;
  for (let i = 2; taken.includes(id); i++) id = `${base}_${i}`;
  return id;
}
