import type {
  BankAdditionalDocRequest,
  BankConversationIntelligence,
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
  const isPreApproved =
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
  } else if (isPreApproved && !asksDocs) {
    intent = 'PRE_APPROVAL_ISSUED';
    urgency = 'LOW';
    sentiment = 'POSITIVE';
    nextActor = 'OPERATIONS_MANAGER';
    nextActorLabel = 'Operations Manager (Proceed to Property Valuation)';
    actionItems = [
      'Share Pre-Approval confirmation with Team Manager & client.',
      'Initiate property valuation instruction under the same Case Ref #.',
    ];
    ownerBriefingHeadline = `Pre-Approval issued by ${input.bankName} on ${input.caseRefId} (${input.clientName})`;
    ownerBriefingSummary = `${input.bankName} reverted with Pre-Approval for ${input.clientName}${loanLabel} under ${input.caseRefId}. Next milestone is property valuation booking.`;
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
  const openDocs = docReqs.filter((d) => d && d.status !== 'SENT_TO_BANK');
  const resolvedDocs = docReqs.filter((d) => d && d.status === 'SENT_TO_BANK');
  const inbound = msgs.filter((m) => m && m.direction === 'INBOUND_FROM_BANK');
  const outbound = msgs.filter((m) => m && m.direction === 'OUTBOUND_TO_BANK');
  const applicantName = record.mainApplicant?.fullName || 'Client';

  if (msgs.length === 0) {
    return {
      totalMessages: 0,
      inboundBankReverts: 0,
      outboundOpsReplies: 0,
      openAdditionalDocRequests: openDocs.length,
      resolvedAdditionalDocRequests: resolvedDocs.length,
      latestUrgency: 'LOW',
      overallHealth: 'NOT_EMAILED',
      whoHoldsAction: record.opsHandoff?.opsReviewStatus === 'NEEDS_DOCS' ? 'Team Manager (Docs Query)' : 'Operations Manager (Review & Email Bank)',
      ownerExecutiveSummary: `Case ${record.refId} (${applicantName}) is in internal review before Bank Login email submission.`,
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
  let overallHealth: BankConversationIntelligence['overallHealth'] = 'ON_TRACK';
  if (latestIntent === 'DECLINED_OR_RISK') {
    overallHealth = 'AT_RISK';
  } else if (openDocs.length > 0 || latestIntent === 'ADDITIONAL_DOCS_REQUESTED') {
    overallHealth = 'DOCS_PENDING';
  } else if (latestIntent === 'CLARIFICATION_QUERY') {
    overallHealth = 'CLARIFICATION_OPEN';
  } else if (
    latestIntent === 'PRE_APPROVAL_ISSUED' ||
    latestIntent === 'VALUATION_SCHEDULED' ||
    latestIntent === 'FOL_ISSUED' ||
    latestIntent === 'DISBURSAL_CONFIRMED'
  ) {
    overallHealth = 'APPROVED_PROGRESS';
  }

  const uploadedWaitingOps = openDocs.filter((d) => d.status === 'UPLOADED_BY_TM').length;
  const stillPendingTm = openDocs.filter((d) => d.status === 'PENDING').length;

  let whoHoldsAction = latestAnalysis.nextActorLabel || 'Operations Manager';
  if (stillPendingTm > 0) {
    whoHoldsAction = `Team Manager (${stillPendingTm} bank-requested doc${stillPendingTm > 1 ? 's' : ''} pending)`;
  } else if (uploadedWaitingOps > 0) {
    whoHoldsAction = `Operations Manager (${uploadedWaitingOps} uploaded doc${uploadedWaitingOps > 1 ? 's' : ''} ready to email bank)`;
  }

  return {
    totalMessages: msgs.length,
    inboundBankReverts: inbound.length,
    outboundOpsReplies: outbound.length,
    openAdditionalDocRequests: openDocs.length,
    resolvedAdditionalDocRequests: resolvedDocs.length,
    latestIntent,
    latestUrgency: latestAnalysis.urgency || 'LOW',
    overallHealth,
    whoHoldsAction,
    ownerExecutiveSummary: latestAnalysis.ownerBriefingSummary || `Active bank correspondence on ${record.refId}.`,
    lastBankActivityAt: latest?.sentAt,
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
