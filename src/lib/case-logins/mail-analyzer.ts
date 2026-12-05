import type {
  BankAdditionalDocRequest,
  BankConversationIntelligence,
  BankLoginApplication,
  BankMailAnalysis,
  BankMailIntent,
  BankMailMessage,
  BankMailNextActor,
  BankMailUrgency,
  CaseLoginRecord,
} from './types';

/** Default UAE Partner Bank Mortgage Submission Desks for quick Bank Login Mail composition. */
export const DEFAULT_BANK_SUBMISSION_EMAILS: Record<string, string> = {
  'Emirates NBD': 'mortgages@emiratesnbd.com',
  ADIB: 'homefinance@adib.ae',
  DIB: 'homefinance@dib.ae',
  FAB: 'mortgages@bankfab.com',
  'First Abu Dhabi Bank': 'mortgages@bankfab.com',
  ADCB: 'mortgages@adcb.com',
  'Mashreq Bank': 'mortgages@mashreq.com',
  CBD: 'mortgages@cbd.ae',
  'HSBC UAE': 'uaemortgages@hsbc.com',
  'Emirates Islamic': 'homefinance@emiratesislamic.ae',
  RAKBank: 'mortgages@rakbank.ae',
  SIB: 'homefinance@sib.ae',
  'Arab Bank': 'mortgages.uae@arabbank.com',
};

const BANK_ALIAS_GROUPS: ReadonlyArray<{ canonical: string; aliases: string[]; domains: string[] }> = [
  { canonical: 'Emirates NBD', aliases: ['Emirates NBD', 'ENBD'], domains: ['emiratesnbd.com', 'enbd.com', 'enbd.ae'] },
  { canonical: 'ADIB', aliases: ['Abu Dhabi Islamic Bank', 'ADIB'], domains: ['adib.ae', 'adib.com'] },
  { canonical: 'DIB', aliases: ['Dubai Islamic Bank', 'DIB'], domains: ['dib.ae'] },
  { canonical: 'FAB', aliases: ['First Abu Dhabi Bank', 'FAB'], domains: ['bankfab.com', 'nbad.com'] },
  { canonical: 'ADCB', aliases: ['Abu Dhabi Commercial Bank', 'ADCB'], domains: ['adcb.com'] },
  { canonical: 'Mashreq Bank', aliases: ['Mashreq Bank', 'Mashreq'], domains: ['mashreq.com', 'mashreqbank.com'] },
  { canonical: 'CBD', aliases: ['Commercial Bank of Dubai', 'CBD'], domains: ['cbd.ae'] },
  { canonical: 'HSBC UAE', aliases: ['HSBC UAE', 'HSBC Middle East', 'HSBC'], domains: ['hsbc.com', 'hsbc.ae'] },
  { canonical: 'Emirates Islamic', aliases: ['Emirates Islamic', 'EIB'], domains: ['emiratesislamic.ae'] },
  { canonical: 'RAKBank', aliases: ['RAKBank', 'RAK Bank'], domains: ['rakbank.ae'] },
  { canonical: 'SIB', aliases: ['Sharjah Islamic Bank', 'SIB'], domains: ['sib.ae'] },
  { canonical: 'Arab Bank', aliases: ['Arab Bank'], domains: ['arabbank.com'] },
];

const FREEMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'me.com',
  'live.com',
  'proton.me',
  'protonmail.com',
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function canonicalBankKey(name: string): string {
  const lower = String(name || '').trim().toLowerCase();
  if (!lower) return '';
  for (const grp of BANK_ALIAS_GROUPS) {
    if (grp.canonical.toLowerCase() === lower || grp.aliases.some((a) => a.toLowerCase() === lower)) {
      return grp.canonical.toLowerCase();
    }
  }
  return lower;
}

function extractEmailDomain(email: string): string {
  const trimmed = String(email || '').trim().toLowerCase();
  const at = trimmed.lastIndexOf('@');
  return at >= 0 ? trimmed.slice(at + 1) : '';
}

function registrableDomain(domain: string): string {
  const parts = domain.split('.').filter(Boolean);
  if (parts.length <= 2) return domain;
  const lastTwo = parts.slice(-2).join('.');
  if (/^(?:co|com|org|net|ac|gov)\.[a-z]{2}$/.test(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

function domainsMatch(domainA: string, domainB: string): boolean {
  if (!domainA || !domainB) return false;
  if (domainA === domainB) return true;
  if (domainA.endsWith(`.${domainB}`) || domainB.endsWith(`.${domainA}`)) return true;
  const rootA = registrableDomain(domainA);
  const rootB = registrableDomain(domainB);
  return Boolean(rootA && rootA === rootB && !FREEMAIL_DOMAINS.has(rootA));
}

function pickBestMatchingBankLogin(matches: BankLoginApplication[]): BankLoginApplication | undefined {
  if (matches.length === 0) return undefined;
  return matches.find((b) => b.status !== 'Declined') ?? matches[0];
}

function aliasesForBankName(bankName: string): string[] {
  const key = canonicalBankKey(bankName);
  const out = new Set<string>([bankName.trim()]);
  for (const grp of BANK_ALIAS_GROUPS) {
    if (grp.canonical.toLowerCase() === key) {
      out.add(grp.canonical);
      for (const alias of grp.aliases) out.add(alias);
    }
  }
  return Array.from(out).filter(Boolean);
}

/**
 * Matches an outbound/inbound bank email to the right BankLoginApplication when a case has
 * multiple bank logins, using ID -> explicit bank name -> exact email -> email domain -> subject/body.
 * Never blindly falls back to `bankLogins[0]` when 2+ banks exist and the sender is ambiguous.
 */
export function matchBankLoginForEmail(params: {
  bankLogins: BankLoginApplication[];
  bankLoginId?: string;
  bankName?: string;
  fromEmail?: string;
  subject?: string;
  body?: string;
}): { bankLogin?: BankLoginApplication; bankName: string } {
  const bankLogins = Array.isArray(params.bankLogins) ? params.bankLogins : [];

  // 1. Explicit bankLoginId
  const explicitId = (params.bankLoginId || '').trim();
  if (explicitId) {
    const byId = bankLogins.find((b) => b.id === explicitId);
    if (byId) return { bankLogin: byId, bankName: byId.bankName };
  }

  // 2. Explicit bankName
  const explicitName = (params.bankName || '').trim();
  if (explicitName) {
    const explicitLower = explicitName.toLowerCase();
    const exactNameMatches = bankLogins.filter((b) => b.bankName.trim().toLowerCase() === explicitLower);
    const exactHit = pickBestMatchingBankLogin(exactNameMatches);
    if (exactHit) return { bankLogin: exactHit, bankName: exactHit.bankName };

    const explicitKey = canonicalBankKey(explicitName);
    const aliasMatches = bankLogins.filter((b) => canonicalBankKey(b.bankName) === explicitKey);
    const aliasHit = pickBestMatchingBankLogin(aliasMatches);
    if (aliasHit) return { bankLogin: aliasHit, bankName: aliasHit.bankName };

    return { bankLogin: undefined, bankName: explicitName };
  }

  // 3. Exact email match
  const fromEmail = (params.fromEmail || '').trim().toLowerCase();
  if (fromEmail) {
    const emailMatches = bankLogins.filter((b) => b.bankEmail.trim().toLowerCase() === fromEmail);
    const emailHit = pickBestMatchingBankLogin(emailMatches);
    if (emailHit) return { bankLogin: emailHit, bankName: emailHit.bankName };
  }

  // 4. Email domain match (against applied bank emails & known UAE bank domains)
  const fromDomain = extractEmailDomain(fromEmail);
  if (fromDomain) {
    const domainMatches = bankLogins.filter((b) => domainsMatch(fromDomain, extractEmailDomain(b.bankEmail)));
    const domainHit = pickBestMatchingBankLogin(domainMatches);
    if (domainHit) return { bankLogin: domainHit, bankName: domainHit.bankName };

    for (const grp of BANK_ALIAS_GROUPS) {
      if (grp.domains.some((d) => domainsMatch(fromDomain, d))) {
        const grpKey = grp.canonical.toLowerCase();
        const canonicalMatches = bankLogins.filter((b) => canonicalBankKey(b.bankName) === grpKey);
        const canonicalHit = pickBestMatchingBankLogin(canonicalMatches);
        if (canonicalHit) return { bankLogin: canonicalHit, bankName: canonicalHit.bankName };
      }
    }
    for (const [knownBank, knownEmail] of Object.entries(DEFAULT_BANK_SUBMISSION_EMAILS)) {
      if (domainsMatch(fromDomain, extractEmailDomain(knownEmail))) {
        const knownKey = canonicalBankKey(knownBank);
        const canonicalMatches = bankLogins.filter((b) => canonicalBankKey(b.bankName) === knownKey);
        const canonicalHit = pickBestMatchingBankLogin(canonicalMatches);
        if (canonicalHit) return { bankLogin: canonicalHit, bankName: canonicalHit.bankName };
      }
    }
  }

  // 5. Subject then Body bank-name / alias match (longest term first so ADIB precedes DIB)
  const appliedCandidates: Array<{ bankLogin: BankLoginApplication; term: string }> = [];
  for (const b of bankLogins) {
    for (const term of aliasesForBankName(b.bankName)) {
      appliedCandidates.push({ bankLogin: b, term });
    }
  }
  appliedCandidates.sort((a, b) => b.term.length - a.term.length);

  const subject = String(params.subject || '');
  const body = String(params.body || '');

  const matchInText = (text: string): BankLoginApplication | undefined => {
    if (!text.trim()) return undefined;
    const matchedBanks: BankLoginApplication[] = [];
    for (const candidate of appliedCandidates) {
      const re = new RegExp(`\\b${escapeRegex(candidate.term)}\\b`, 'i');
      if (re.test(text) && !matchedBanks.some((m) => m.id === candidate.bankLogin.id)) {
        matchedBanks.push(candidate.bankLogin);
      }
    }
    return pickBestMatchingBankLogin(matchedBanks);
  };

  const subjHit = matchInText(subject);
  if (subjHit) return { bankLogin: subjHit, bankName: subjHit.bankName };

  const bodyHit = matchInText(body);
  if (bodyHit) return { bankLogin: bodyHit, bankName: bodyHit.bankName };

  // Check known banks in subject even if not yet in bankLogins
  if (subject.trim()) {
    const knownTerms: Array<{ canonical: string; term: string }> = [];
    for (const grp of BANK_ALIAS_GROUPS) {
      for (const term of grp.aliases) knownTerms.push({ canonical: grp.canonical, term });
    }
    for (const k of Object.keys(DEFAULT_BANK_SUBMISSION_EMAILS)) {
      knownTerms.push({ canonical: k, term: k });
    }
    knownTerms.sort((a, b) => b.term.length - a.term.length);
    for (const item of knownTerms) {
      const re = new RegExp(`\\b${escapeRegex(item.term)}\\b`, 'i');
      if (re.test(subject)) {
        return { bankLogin: undefined, bankName: item.canonical };
      }
    }
  }

  // 6. Safe fallback
  if (bankLogins.length === 1) {
    return { bankLogin: bankLogins[0], bankName: bankLogins[0].bankName };
  }
  return { bankLogin: undefined, bankName: 'Partner Bank' };
}

/**
 * Returns true when an additional document request belongs exclusively to a bank login that
 * has already been marked Declined while at least one other bank remains active on the case.
 */
export function isDocRequestForDeclinedOnlyBank(
  req: BankAdditionalDocRequest,
  bankLogins: BankLoginApplication[],
): boolean {
  if (!Array.isArray(bankLogins) || bankLogins.length === 0) return false;
  if (bankLogins.every((b) => b.status === 'Declined')) return false;
  if (req.bankLoginId) {
    const bl = bankLogins.find((b) => b.id === req.bankLoginId);
    return Boolean(bl && bl.status === 'Declined');
  }
  const reqBankCanon = canonicalBankKey(req.bankName);
  if (!reqBankCanon) return false;
  const matches = bankLogins.filter((b) => canonicalBankKey(b.bankName) === reqBankCanon);
  return matches.length > 0 && matches.every((b) => b.status === 'Declined');
}

export function resolveDefaultBankEmail(bankName: string): string {
  const trimmed = String(bankName || '').trim();
  if (!trimmed) return 'mortgages@emiratesnbd.com';
  if (DEFAULT_BANK_SUBMISSION_EMAILS[trimmed]) return DEFAULT_BANK_SUBMISSION_EMAILS[trimmed];
  const lower = trimmed.toLowerCase();
  for (const [k, v] of Object.entries(DEFAULT_BANK_SUBMISSION_EMAILS)) {
    if (lower.includes(k.toLowerCase()) || k.toLowerCase().includes(lower)) return v;
  }
  const slug = lower.replace(/[^a-z0-9]/g, '') || 'bank';
  return `mortgages@${slug}.ae`;
}

/** Ensures every email subject in the case thread carries the exact locked Case Reference Number `[BW-REF-...]`. */
export function formatBankMailSubject(
  caseRefId: string,
  bankName: string,
  clientName: string,
  customTopic?: string,
): string {
  const refTag = `[${caseRefId.trim().toUpperCase()}]`;
  const cleanTopic = (customTopic || '').trim();
  if (cleanTopic) {
    return cleanTopic.toUpperCase().includes(caseRefId.trim().toUpperCase())
      ? cleanTopic
      : `${refTag} ${cleanTopic}`;
  }
  return `${refTag} Bank Login Application — ${bankName} — ${clientName}`;
}

/** Extracts a Betterway permanent Reference Number (BW-REF-... or BW-LGN-...) from an email subject or body. */
export function extractRefIdFromText(text: string): string | null {
  const match = String(text || '').match(/\bBW-(?:REF|LGN)-\d{4}-[A-Z0-9-]+\b/i);
  return match ? match[0].toUpperCase() : null;
}

const DOC_EXTRACTION_RULES: ReadonlyArray<{ label: string; patterns: RegExp[] }> = [
  {
    label: '6-Month Personal Bank Statements (Stamped)',
    patterns: [/bank\s*statement/i, /\b6\s*m(?:onth)?s?\s*statement/i, /salary\s*account\s*statement/i],
  },
  {
    label: 'Updated Salary Certificate (Addressed to Bank)',
    patterns: [/salary\s*cert/i, /employment\s*letter/i, /hr\s*letter/i],
  },
  {
    label: 'Latest 3-Month Payslips',
    patterns: [/pay\s*slip/i, /salary\s*slip/i],
  },
  {
    label: 'Updated AECB Credit Bureau Report',
    patterns: [/\baecb\b/i, /credit\s*bureau/i, /credit\s*report/i],
  },
  {
    label: 'Credit Card Closure / Limit Reduction Letter',
    patterns: [/credit\s*card\s*(?:closure|cancel|statement|limit|reduction)/i, /card\s*limit\s*proof/i],
  },
  {
    label: 'Existing Liability / Settlement Letter',
    patterns: [/liability\s*letter/i, /settlement\s*letter/i, /loan\s*statement/i, /auto\s*loan/i, /personal\s*loan\s*proof/i],
  },
  {
    label: 'Clear Passport, Visa & Emirates ID Copies',
    patterns: [/passport/i, /emirates\s*id/i, /\beid\b/i, /residence\s*visa/i, /kyc\s*id/i],
  },
  {
    label: 'Trade License, MOA & Shareholding Certificate',
    patterns: [/trade\s*licen[cs]e/i, /\bmoa\b/i, /memorandum\s*of\s*association/i, /share\s*cert/i],
  },
  {
    label: '2-Year Audited Financials & Company Bank Statements',
    patterns: [/audited\s*financial/i, /audit\s*report/i, /company\s*bank\s*statement/i, /\bvat\s*return/i, /corporate\s*tax/i],
  },
  {
    label: 'Signed Form F / MOU & Title Deed / Oqood',
    patterns: [/form\s*f/i, /\bmou\b/i, /title\s*deed/i, /oqood/i, /\bspa\b/i, /sales?\s*purchase\s*agreement/i],
  },
  {
    label: 'Source of Down Payment / Liquid Equity Proof',
    patterns: [/down\s*payment/i, /source\s*of\s*funds/i, /equity\s*proof/i, /savings\s*statement/i, /gift\s*letter/i],
  },
  {
    label: 'Property Valuation Access Contact & Fee Payment',
    patterns: [/valuation\s*access/i, /valuation\s*fee/i, /inspector\s*contact/i],
  },
  {
    label: 'Signed Corporate Information Sheet & Application Form',
    patterns: [/information\s*sheet/i, /application\s*form/i, /signed\s*kfs/i, /consent\s*form/i],
  },
];

export function extractRequestedDocuments(text: string): string[] {
  const found: string[] = [];
  for (const rule of DOC_EXTRACTION_RULES) {
    if (rule.patterns.some((re) => re.test(text))) {
      found.push(rule.label);
    }
  }
  return found;
}

/**
 * Automated Corporate Bank Mail Conversation Intelligence Engine.
 * Analyses every outbound bank submission, inbound bank revert, and operations reply inside the platform,
 * extracting requested additional documents, urgency, next accountable actor, and an Owner-ready executive briefing.
 */
export function analyzeBankMailMessage(input: {
  direction: 'OUTBOUND_TO_BANK' | 'INBOUND_FROM_BANK';
  bankName: string;
  caseRefId: string;
  clientName: string;
  subject: string;
  body: string;
  loanAmountAed?: number;
  attachmentsCount?: number;
  isInitialSubmission?: boolean;
}): BankMailAnalysis {
  const combined = `${input.subject}\n${input.body}`;
  const lower = combined.toLowerCase();
  const analyzedAt = new Date().toISOString();
  const loanLabel = input.loanAmountAed ? ` (AED ${Math.round(input.loanAmountAed).toLocaleString('en-US')})` : '';

  if (input.direction === 'OUTBOUND_TO_BANK') {
    if (input.isInitialSubmission) {
      return {
        intent: 'BANK_LOGIN_APPLICATION',
        urgency: 'LOW',
        sentiment: 'POSITIVE',
        nextActor: 'BANK_UNDERWRITING',
        nextActorLabel: `${input.bankName} Underwriting Desk`,
        requestedDocuments: [],
        actionItems: [
          `Track ${input.bankName} initial acknowledgement & underwriting SLA for ${input.caseRefId}.`,
          'Monitor inbound mail thread for any additional document or clarification revert.',
        ],
        ownerBriefingHeadline: `Bank Login emailed to ${input.bankName} under ${input.caseRefId} for ${input.clientName}`,
        ownerBriefingSummary: `Operations submitted the formal Bank Login email for ${input.clientName}${loanLabel} to ${input.bankName} carrying locked Case Ref ${input.caseRefId} with Information Sheet and ${input.attachmentsCount ?? 0} verified attachment(s). File is now with ${input.bankName} underwriting.`,
        analyzedAt,
      };
    }

    return {
      intent: 'OPS_REPLY_SENT',
      urgency: 'LOW',
      sentiment: 'POSITIVE',
      nextActor: 'BANK_UNDERWRITING',
      nextActorLabel: `${input.bankName} Underwriting Desk`,
      requestedDocuments: [],
      actionItems: [
        `Await ${input.bankName} confirmation following Operations reply on ${input.caseRefId}.`,
      ],
      ownerBriefingHeadline: `Operations replied to ${input.bankName} on ${input.caseRefId} (${input.clientName})`,
      ownerBriefingSummary: `Operations responded to ${input.bankName} on ${input.caseRefId} for ${input.clientName}${loanLabel}${
        input.attachmentsCount ? ` attaching ${input.attachmentsCount} supporting document(s)` : ''
      }. Awaiting updated credit decision from the bank.`,
      analyzedAt,
    };
  }

  // INBOUND FROM BANK — classify intent, urgency, requested docs, and Owner escalation
  const requestedDocuments = extractRequestedDocuments(combined);

  const isDeclined =
    /\b(declin(?:ed|e)|reject(?:ed|ion)|unable\s*to\s*proceed|cannot\s*approve|dbr\s*exceed|policy\s*breach|not\s*eligible)\b/i.test(
      lower,
    );
  const isDisbursed = /\b(disburs(?:ed|al\s*complete)|funds\s*released|manager\s*cheque\s*issued|transfer\s*completed)\b/i.test(
    lower,
  );
  const isFol = /\b(final\s*offer\s*letter|\bfol\b\s*(?:issued|attached|ready)|facility\s*offer\s*letter)\b/i.test(lower);
  const isPreApprovalNegated = /\b(?:before|prior\s+to|pending|for\s+initial|to\s+proceed\s+to|towards)\s+pre-?approv/i.test(lower);
  const isExplicitlyPreApproved =
    !isPreApprovalNegated &&
    /\b(is\s+pre-?approved|has\s+been\s+pre-?approved|pre-?approval\s+(?:letter\s+)?(?:issued|granted|approved|attached|ready)|in-?principle\s+approv(?:al|ed)|sanction\s+letter\s+(?:issued|attached)|approved\s+in\s+principle)\b/i.test(
      lower,
    );
  const isPreApproved =
    !isPreApprovalNegated &&
    /\b(pre-?approv(?:al|ed)|in-?principle\s*approv|sanction\s*letter|approved\s*in\s*principle)\b/i.test(lower);
  const isValuation = /\b(valuation\s*(?:order|instruct|scheduled|report|approved)|property\s*inspection)\b/i.test(lower);
  const asksDocs =
    requestedDocuments.length > 0 ||
    /\b(please\s*(?:provide|share|send|submit|upload)|kindly\s*(?:provide|share|send|submit)|additional\s*doc|missing\s*doc|pending\s*doc|require(?:d|s)?\s*(?:below|following|additional)|revert\s*with)\b/i.test(
      lower,
    );

  let intent: BankMailIntent = 'CLARIFICATION_QUERY';
  let urgency: BankMailUrgency = 'MEDIUM';
  let sentiment: BankMailAnalysis['sentiment'] = 'ACTION_REQUIRED';
  let nextActor: BankMailNextActor = 'OPERATIONS_MANAGER';
  let nextActorLabel = 'Operations Manager (Review & Reply to Bank)';
  let actionItems: string[] = [];
  let ownerBriefingHeadline = '';
  let ownerBriefingSummary = '';

  if (isDeclined) {
    intent = 'DECLINED_OR_RISK';
    urgency = 'CRITICAL';
    sentiment = 'RISK';
    nextActor = 'OWNER_ATTENTION';
    nextActorLabel = 'Owners & Operations Manager (Escalation / Alternate Bank)';
    actionItems = [
      `Review ${input.bankName} decline/policy exception remarks immediately.`,
      `Prepare alternate lender bank login under the exact same Case Ref ${input.caseRefId}.`,
    ];
    ownerBriefingHeadline = `ALERT: ${input.bankName} flagged risk/decline on ${input.caseRefId} (${input.clientName})`;
    ownerBriefingSummary = `${input.bankName} reverted with a decline or policy exception on ${input.caseRefId} for ${input.clientName}${loanLabel}. Immediate Owner and Operations review is recommended to restructure or pivot to a backup panel lender under the same Case Ref.`;
  } else if (isDisbursed) {
    intent = 'DISBURSAL_CONFIRMED';
    urgency = 'LOW';
    sentiment = 'POSITIVE';
    nextActor = 'COMPLETED';
    nextActorLabel = 'Owners / Accounts (DSA Commission Reconciliation)';
    actionItems = [
      `Update Case ${input.caseRefId} stage to 10_DISBURSAL and reconcile DSA bank payout.`,
    ];
    ownerBriefingHeadline = `Disbursal confirmed by ${input.bankName} on ${input.caseRefId} (${input.clientName})`;
    ownerBriefingSummary = `${input.bankName} confirmed disbursal/transfer completion for ${input.clientName}${loanLabel} under ${input.caseRefId}. Ready for DSA commission invoicing and closing audit.`;
  } else if (isFol) {
    intent = 'FOL_ISSUED';
    urgency = 'MEDIUM';
    sentiment = 'POSITIVE';
    nextActor = 'OPERATIONS_MANAGER';
    nextActorLabel = 'Operations Manager & Team Manager (Client FOL Signing)';
    actionItems = [
      'Verify FOL terms, rate, and fee schedule against Information Sheet.',
      'Coordinate client FOL signing and Developer NOC request.',
    ];
    ownerBriefingHeadline = `Final Offer Letter (FOL) issued by ${input.bankName} on ${input.caseRefId}`;
    ownerBriefingSummary = `${input.bankName} issued the Final Offer Letter (FOL) for ${input.clientName}${loanLabel} under ${input.caseRefId}. Operations and Team Manager can proceed to client signing and Developer NOC.`;
  } else if (isExplicitlyPreApproved || (isPreApproved && !asksDocs)) {
    intent = 'PRE_APPROVAL_ISSUED';
    urgency = 'LOW';
    sentiment = 'POSITIVE';
    nextActor = 'OPERATIONS_MANAGER';
    nextActorLabel = 'Operations Manager (Proceed to Property Valuation)';
    actionItems = [
      'Share Pre-Approval confirmation with Team Manager & client.',
      'Initiate property valuation instruction under the same Case Ref #.',
      ...requestedDocuments.map((d) => `Satisfy Pre-Approval condition prior to FOL: ${d}`),
    ];
    ownerBriefingHeadline = `Pre-Approval issued by ${input.bankName} on ${input.caseRefId} (${input.clientName})`;
    ownerBriefingSummary = `${input.bankName} reverted with Pre-Approval for ${input.clientName}${loanLabel} under ${input.caseRefId}${requestedDocuments.length > 0 ? ` (conditional upon: ${requestedDocuments.join(', ')})` : ''}. Next milestone is property valuation booking.`;
  } else if (asksDocs) {
    intent = 'ADDITIONAL_DOCS_REQUESTED';
    urgency = 'HIGH';
    sentiment = 'ACTION_REQUIRED';
    nextActor = 'TEAM_MANAGER';
    nextActorLabel = 'Team Manager (Collect Requested Docs → Update Ops)';
    const docsList =
      requestedDocuments.length > 0
        ? requestedDocuments
        : ['Additional underwriting documentation (see bank email body)'];
    actionItems = [
      ...docsList.map((d) => `Collect & upload: ${d}`),
      `Operations Manager to reply inside ${input.caseRefId} mail thread once docs are uploaded.`,
    ];
    ownerBriefingHeadline = `${input.bankName} requested ${docsList.length} additional doc(s) on ${input.caseRefId} (${input.clientName})`;
    ownerBriefingSummary = `${input.bankName} reverted on ${input.caseRefId} for ${input.clientName}${loanLabel} requesting: ${docsList.join(', ')}. Team Manager has been alerted to collect the documents and hand back to Operations Manager for bank reply.`;
  } else if (isValuation) {
    intent = 'VALUATION_SCHEDULED';
    urgency = 'MEDIUM';
    sentiment = 'POSITIVE';
    nextActor = 'OPERATIONS_MANAGER';
    nextActorLabel = 'Operations Manager (Coordinate Valuation Access)';
    actionItems = ['Confirm property valuation access contact and fee receipt with bank panel.'];
    ownerBriefingHeadline = `Valuation update from ${input.bankName} on ${input.caseRefId} (${input.clientName})`;
    ownerBriefingSummary = `${input.bankName} sent a property valuation update for ${input.clientName}${loanLabel} under ${input.caseRefId}. Operations Manager is coordinating inspection access and report issuance.`;
  } else {
    intent = 'CLARIFICATION_QUERY';
    urgency = 'HIGH';
    sentiment = 'ACTION_REQUIRED';
    nextActor = 'OPERATIONS_MANAGER';
    nextActorLabel = 'Operations Manager & Team Manager (Clarify with Bank)';
    actionItems = [
      `Review ${input.bankName}'s underwriting question on ${input.caseRefId} and send formal reply via platform mail.`,
    ];
    ownerBriefingHeadline = `${input.bankName} sent an underwriting query on ${input.caseRefId} (${input.clientName})`;
    ownerBriefingSummary = `${input.bankName} reverted with a clarification query on ${input.caseRefId} for ${input.clientName}${loanLabel}. Operations Manager and Team Manager should review and reply inside the case mail thread.`;
  }

  return {
    intent,
    urgency,
    sentiment,
    nextActor,
    nextActorLabel,
    requestedDocuments,
    actionItems,
    ownerBriefingHeadline,
    ownerBriefingSummary,
    analyzedAt,
  };
}

/** Computes a live case-level Bank Conversation Intelligence rollup for Owners & Operations. */
export function summarizeCaseBankConversation(record: CaseLoginRecord): BankConversationIntelligence {
  const msgs: BankMailMessage[] = Array.isArray(record.bankMailThread) ? record.bankMailThread : [];
  const docReqs: BankAdditionalDocRequest[] = Array.isArray(record.bankAdditionalDocRequests)
    ? record.bankAdditionalDocRequests
    : [];
  const bankLogins: BankLoginApplication[] = Array.isArray(record.bankLogins) ? record.bankLogins : [];
  const openDocs = docReqs.filter((d) => d && d.status !== 'SENT_TO_BANK');
  const activeOpenDocs = openDocs.filter((d) => !isDocRequestForDeclinedOnlyBank(d, bankLogins));
  const resolvedDocs = docReqs.filter((d) => d && d.status === 'SENT_TO_BANK');
  const inbound = msgs.filter((m) => m && m.direction === 'INBOUND_FROM_BANK');
  const outbound = msgs.filter((m) => m && m.direction === 'OUTBOUND_TO_BANK');
  const applicantName = record.mainApplicant?.fullName || 'Client';

  const approvedStatusSet = new Set(['Pre-Approved', 'Valuation', 'FOL Issued', 'Disbursed']);
  const approvedBanks = bankLogins.filter((b) => approvedStatusSet.has(b.status));
  const declinedBanks = bankLogins.filter((b) => b.status === 'Declined');
  const activeBanks = bankLogins.filter((b) => b.status !== 'Declined');

  if (msgs.length === 0) {
    return {
      totalMessages: 0,
      inboundBankReverts: 0,
      outboundOpsReplies: 0,
      openAdditionalDocRequests: activeOpenDocs.length,
      resolvedAdditionalDocRequests: resolvedDocs.length,
      latestUrgency: 'LOW',
      overallHealth: 'NOT_EMAILED',
      whoHoldsAction:
        record.opsHandoff?.opsReviewStatus === 'NEEDS_DOCS'
          ? 'Team Manager (Docs Query)'
          : 'Operations Manager (Review & Email Bank)',
      ownerExecutiveSummary: `Case ${record.refId} (${applicantName}) is in internal review before Bank Login email submission.`,
      totalBanksApplied: bankLogins.length,
      activeBanksCount: activeBanks.length,
      approvedBankNames: approvedBanks.map((b) => b.bankName),
      declinedBankNames: declinedBanks.map((b) => b.bankName),
    };
  }

  const latest = msgs[0];
  const latestAnalysis =
    latest?.analysis ??
    analyzeBankMailMessage({
      direction: latest?.direction === 'INBOUND_FROM_BANK' ? 'INBOUND_FROM_BANK' : 'OUTBOUND_TO_BANK',
      bankName: latest?.bankName || 'Partner Bank',
      caseRefId: record.refId,
      clientName: applicantName,
      subject: latest?.subject || `[${record.refId}] Bank Correspondence`,
      body: latest?.body || '',
      loanAmountAed: record.propertyDetails?.requestedLoanAed,
      attachmentsCount: Array.isArray(latest?.attachments) ? latest.attachments.length : 0,
    });
  const latestIntent = latestAnalysis.intent;

  const activeLatestMsgs: BankMailMessage[] =
    bankLogins.length > 0
      ? activeBanks
          .map((bl) =>
            msgs.find(
              (m) =>
                m.bankLoginId === bl.id ||
                (!m.bankLoginId && canonicalBankKey(m.bankName) === canonicalBankKey(bl.bankName)),
            ),
          )
          .filter((m): m is BankMailMessage => Boolean(m))
      : latest
        ? [latest]
        : [];

  const anyActiveBankNeedsDocs =
    activeBanks.some((b) => b.status === 'Bank Revert — Docs Requested') ||
    activeLatestMsgs.some((m) => m.direction === 'INBOUND_FROM_BANK' && m.analysis?.intent === 'ADDITIONAL_DOCS_REQUESTED');
  const anyActiveBankClarification = activeLatestMsgs.some(
    (m) => m.direction === 'INBOUND_FROM_BANK' && m.analysis?.intent === 'CLARIFICATION_QUERY',
  );

  let overallHealth: BankConversationIntelligence['overallHealth'] = 'ON_TRACK';
  if (approvedBanks.length > 0) {
    const approvedBankHasOpenDocs = activeOpenDocs.some((d) =>
      approvedBanks.some((ab) =>
        d.bankLoginId
          ? d.bankLoginId === ab.id
          : canonicalBankKey(d.bankName) === canonicalBankKey(ab.bankName),
      ),
    );
    overallHealth = approvedBankHasOpenDocs ? 'DOCS_PENDING' : 'APPROVED_PROGRESS';
  } else if (
    (bankLogins.length > 0 && activeBanks.length === 0) ||
    (bankLogins.length <= 1 && latestIntent === 'DECLINED_OR_RISK')
  ) {
    overallHealth = 'AT_RISK';
  } else if (activeOpenDocs.length > 0 || anyActiveBankNeedsDocs) {
    overallHealth = 'DOCS_PENDING';
  } else if (anyActiveBankClarification) {
    overallHealth = 'CLARIFICATION_OPEN';
  } else if (
    bankLogins.length === 0 &&
    (latestIntent === 'PRE_APPROVAL_ISSUED' ||
      latestIntent === 'VALUATION_SCHEDULED' ||
      latestIntent === 'FOL_ISSUED' ||
      latestIntent === 'DISBURSAL_CONFIRMED')
  ) {
    overallHealth = 'APPROVED_PROGRESS';
  }

  const uploadedWaitingOpsDocs = activeOpenDocs.filter((d) => d.status === 'UPLOADED_BY_TM');
  const stillPendingTmDocs = activeOpenDocs.filter((d) => d.status === 'PENDING');
  const uploadedWaitingOps = uploadedWaitingOpsDocs.length;
  const stillPendingTm = stillPendingTmDocs.length;

  const pendingBankNames = Array.from(new Set(stillPendingTmDocs.map((d) => d.bankName).filter(Boolean))).join(', ');
  const uploadedBankNames = Array.from(new Set(uploadedWaitingOpsDocs.map((d) => d.bankName).filter(Boolean))).join(', ');

  let whoHoldsAction = latestAnalysis.nextActorLabel || 'Operations Manager';
  if (stillPendingTm > 0) {
    whoHoldsAction =
      bankLogins.length > 1 && pendingBankNames
        ? `Team Manager (${stillPendingTm} bank-requested doc${stillPendingTm > 1 ? 's' : ''} pending — ${pendingBankNames})`
        : `Team Manager (${stillPendingTm} bank-requested doc${stillPendingTm > 1 ? 's' : ''} pending)`;
  } else if (uploadedWaitingOps > 0) {
    whoHoldsAction =
      bankLogins.length > 1 && uploadedBankNames
        ? `Operations Manager (${uploadedWaitingOps} uploaded doc${uploadedWaitingOps > 1 ? 's' : ''} ready to email ${uploadedBankNames})`
        : `Operations Manager (${uploadedWaitingOps} uploaded doc${uploadedWaitingOps > 1 ? 's' : ''} ready to email bank)`;
  } else if (bankLogins.length > 1 && approvedBanks.length > 0) {
    whoHoldsAction = `Operations Manager (${approvedBanks.map((b) => `${b.bankName}: ${b.status}`).join(' · ')})`;
  } else if (bankLogins.length > 1 && activeBanks.length === 0) {
    whoHoldsAction = `Owners & Operations Manager (All ${bankLogins.length} banks declined — select alternate lender)`;
  }

  const baseExecSummary = latestAnalysis.ownerBriefingSummary || `Active bank correspondence on ${record.refId}.`;
  const ownerExecutiveSummary =
    bankLogins.length > 1
      ? `[${bankLogins.length} banks: ${bankLogins.map((b) => `${b.bankName} (${b.status})`).join(' · ')}] ${baseExecSummary}`
      : baseExecSummary;

  return {
    totalMessages: msgs.length,
    inboundBankReverts: inbound.length,
    outboundOpsReplies: outbound.length,
    openAdditionalDocRequests: activeOpenDocs.length,
    resolvedAdditionalDocRequests: resolvedDocs.length,
    latestIntent,
    latestUrgency: latestAnalysis.urgency || 'LOW',
    overallHealth,
    whoHoldsAction,
    ownerExecutiveSummary,
    lastBankActivityAt: latest?.sentAt,
    totalBanksApplied: bankLogins.length,
    activeBanksCount: activeBanks.length,
    approvedBankNames: approvedBanks.map((b) => b.bankName),
    declinedBankNames: declinedBanks.map((b) => b.bankName),
  };
}

/**
 * Best-effort real email dispatch via Resend when RESEND_API_KEY is configured.
 * Always falls back cleanly to in-platform mailbox storage so corporate mail workflows never fail offline.
 */
export async function dispatchPlatformEmailBestEffort(params: {
  fromName: string;
  toEmail: string;
  ccEmails?: string[];
  subject: string;
  body: string;
}): Promise<'RESEND_LIVE' | 'PLATFORM_MAILBOX'> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromAddress = process.env.BW_MAIL_FROM?.trim() || 'operations@betterwaymortgages.com';
  if (!apiKey) return 'PLATFORM_MAILBOX';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${params.fromName} — Betterway Mortgages <${fromAddress}>`,
        to: [params.toEmail],
        cc: params.ccEmails && params.ccEmails.length > 0 ? params.ccEmails : undefined,
        subject: params.subject,
        text: params.body,
      }),
    });
    return res.ok ? 'RESEND_LIVE' : 'PLATFORM_MAILBOX';
  } catch {
    return 'PLATFORM_MAILBOX';
  }
}
