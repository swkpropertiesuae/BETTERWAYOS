import type { AttachmentItem } from '@/lib/workspace/attachments-types';
import { canonicalBankKey } from './mail-analyzer';
import type { BankLoginStatus, CaseLoginRecord } from './types';

function formatIsoToDubaiDate(iso: string): { date: string; month: string } {
  if (!iso) return { date: '—', month: '—' };
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) {
    return { date: iso.trim(), month: iso.trim().slice(0, 7) };
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { date: iso.slice(0, 10) || '—', month: iso.slice(0, 7) || '—' };
  }
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
  return { date, month: date.slice(0, 7) };
}

function mapCoordinatorTxType(txRaw: string): (typeof TX_TYPES)[number] {
  const lower = txRaw.toLowerCase();
  const isBuyout = lower.includes('buy-out') || lower.includes('buyout') || lower.includes('refinance');
  const isHandover = lower.includes('handover');
  const isEquity = lower.includes('equity');
  if (isBuyout && isEquity) return 'Buyout + Equity';
  if (isHandover && isEquity) return 'Handover + Equity';
  if (isBuyout) return 'Buyout';
  if (isHandover) return 'Handover';
  if (isEquity) return 'Equity';
  return 'Resale';
}

export const TX_TYPES = [
  'Resale',
  'Handover',
  'Buyout',
  'Equity',
  'Buy+EQ',
  'Handover + Equity',
  'Buyout + Equity',
] as const;

export const LOAN_TYPES = ['Residence', 'Commercial', 'Retail', 'Plots', 'Construction'] as const;

export interface CoordinatorLoginRow {
  id: string;
  no: number;
  caseLoginId?: string;
  bankLoginId?: string;
  bankStatus?: BankLoginStatus;
  caseBankIndex?: number;
  caseBankTotal?: number;
  isLeadBankForCase?: boolean;
  caseRefId?: string;
  appliedBy?: string;
  bankMailSummary?: string;
  date: string;
  docsFull: 'Yes' | 'No';
  docsIncompleteNote: string;
  advisor: string;
  thirdPartyName: string;
  thirdPartyPhone: string;
  otherPartnerName: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  txType: (typeof TX_TYPES)[number];
  loanType: (typeof LOAN_TYPES)[number];
  loanAmountAed: number;
  withPersonalLoan: 'Yes' | 'No';
  employment: 'Salaried' | 'Self-Employed';
  residency: 'Resident' | 'Non-Resident';
  bank1: string;
  bank2: string;
  bank3: string;
  otherBank: string;
  preApprovalDate: string;
  preApprovalAmountAed: number;
  valuationDate: string;
  valuationAmountAed: number;
  propertyMortgaged: string;
  folStatus: 'Pending' | 'Issued' | 'Signed';
  disbursedAmountAed: number;
  transferred: 'Pending' | 'Completed';
  titleDeedReceived: 'Pending' | 'Received';
  bankPayoutPct: number;
  payAdvisorAed: number;
  payThirdPartyAed: number;
  disbursedMonth: string;
  attachments?: AttachmentItem[];
}

export const BANK_STATUS_PRIORITY: Record<BankLoginStatus, number> = {
  Disbursed: 7,
  'FOL Issued': 6,
  Valuation: 5,
  'Pre-Approved': 4,
  Underwriting: 3,
  'Bank Revert — Docs Requested': 2,
  'Emailed to Bank': 1,
  Declined: 0,
};

export type CoordinatorCaseSource = Pick<
  CaseLoginRecord,
  | 'id'
  | 'refId'
  | 'createdAt'
  | 'updatedAt'
  | 'createdByName'
  | 'teamManagerName'
  | 'operationsManagerName'
  | 'leadChannel'
  | 'mainApplicant'
  | 'propertyDetails'
  | 'documents'
  | 'bankLogins'
  | 'bankMailThread'
  | 'bankAdditionalDocRequests'
>;

export function buildSyncedCoordinatorRows(caseLogins: CoordinatorCaseSource[]): CoordinatorLoginRow[] {
  const synced: CoordinatorLoginRow[] = [];

  for (const c of caseLogins) {
    if (!c) continue;
    const docs = Array.isArray(c.documents) ? c.documents : [];
    const prefBanks = Array.isArray(c.propertyDetails?.preferredBanks) ? c.propertyDetails.preferredBanks : [];
    const txRaw = String(c.propertyDetails?.transactionType || 'Resale');
    const empRaw = String(c.mainApplicant?.employmentType || 'salaried');
    const reqLoanFallback = Number(c.propertyDetails?.requestedLoanAed || 0);
    const propVal = Number(c.propertyDetails?.propertyValueAed || 0);
    const bankLogins = Array.isArray(c.bankLogins) ? c.bankLogins.filter(Boolean) : [];
    const caseBankTotal = bankLogins.length;

    bankLogins.forEach((bl, idx) => {
      const bankCanon = canonicalBankKey(bl.bankName);
      const missingMandatory = docs.filter((d) => d && d.mandatory && d.status === 'pending').length;

      const mailCount = (c.bankMailThread ?? []).filter((m) => {
        if (!m) return false;
        if (m.bankLoginId) return m.bankLoginId === bl.id;
        return Boolean(bankCanon) && canonicalBankKey(m.bankName) === bankCanon;
      }).length;

      const openReqs = (c.bankAdditionalDocRequests ?? []).filter((d) => {
        if (!d || d.status === 'SENT_TO_BANK') return false;
        if (d.bankLoginId) return d.bankLoginId === bl.id;
        return Boolean(bankCanon) && canonicalBankKey(d.bankName) === bankCanon;
      }).length;

      const bank1 = bl.bankName || prefBanks[0] || 'Partner Bank';
      const seenOther = new Set<string>([canonicalBankKey(bank1)]);
      const otherBanks: string[] = [];
      for (const candidate of [...bankLogins.map((b) => b.bankName), ...prefBanks]) {
        const clean = String(candidate || '').trim();
        const key = canonicalBankKey(clean);
        if (clean && key && !seenOther.has(key)) {
          seenOther.add(key);
          otherBanks.push(clean);
        }
      }

      const loanAmt = Number(bl.loanAmountAed || reqLoanFallback || 0);
      const appliedIso = String(bl.appliedAt || c.updatedAt || c.createdAt || '');
      const { date: appliedDate, month: appliedMonth } = formatIsoToDubaiDate(appliedIso);
      const bankEmailLabel = bl.bankEmail || 'Platform Mail';
      const gross = Math.round((loanAmt * 0.85) / 100);

      synced.push({
        id: `live-${c.id}-${bl.id}`,
        no: synced.length + 1,
        caseLoginId: c.id,
        bankLoginId: bl.id,
        bankStatus: bl.status,
        caseBankIndex: idx + 1,
        caseBankTotal,
        caseRefId: bl.caseRefId || c.refId,
        appliedBy: bl.appliedByName || c.operationsManagerName || 'Operations Manager',
        bankMailSummary: `${bl.status || 'Emailed to Bank'} · ${mailCount} mail(s)${openReqs > 0 ? ` · ${openReqs} doc req` : ''}`,
        date: appliedDate,
        docsFull: missingMandatory === 0 ? 'Yes' : 'No',
        docsIncompleteNote:
          missingMandatory === 0
            ? `Info Sheet + ${Number(bl.documentsSnapshotCount || 0)} docs emailed (${bankEmailLabel})`
            : `${missingMandatory} mandatory doc(s) pending · ${bankEmailLabel}`,
        advisor: c.teamManagerName || c.createdByName || 'Team Manager',
        thirdPartyName: c.leadChannel || 'Direct',
        thirdPartyPhone: '-',
        otherPartnerName: bl.appliedByName || 'Operations',
        clientName: c.mainApplicant?.fullName || 'Client',
        clientPhone: c.mainApplicant?.phone || '-',
        clientEmail: c.mainApplicant?.workEmail || '-',
        txType: mapCoordinatorTxType(txRaw),
        loanType: c.propertyDetails?.propertyType === 'Commercial' ? 'Commercial' : 'Residence',
        loanAmountAed: loanAmt,
        withPersonalLoan: Number(c.mainApplicant?.existingEmisAed || 0) > 0 ? 'Yes' : 'No',
        employment: empRaw.includes('self_employed') ? 'Self-Employed' : 'Salaried',
        residency: c.mainApplicant?.residency === 'non_resident' ? 'Non-Resident' : 'Resident',
        bank1,
        bank2: otherBanks[0] || '',
        bank3: otherBanks[1] || '',
        otherBank: bl.bankPortalRef || '',
        preApprovalDate:
          bl.status === 'Pre-Approved' || bl.status === 'Valuation' || bl.status === 'FOL Issued' || bl.status === 'Disbursed'
            ? appliedDate
            : 'Pending',
        preApprovalAmountAed:
          bl.status === 'Pre-Approved' || bl.status === 'Valuation' || bl.status === 'FOL Issued' || bl.status === 'Disbursed'
            ? loanAmt
            : 0,
        valuationDate:
          bl.status === 'Valuation' || bl.status === 'FOL Issued' || bl.status === 'Disbursed' ? appliedDate : 'Pending',
        valuationAmountAed:
          bl.status === 'Valuation' || bl.status === 'FOL Issued' || bl.status === 'Disbursed' ? propVal : 0,
        propertyMortgaged: `${c.propertyDetails?.projectOrBuilding || c.propertyDetails?.propertyType || 'Property'}, ${c.propertyDetails?.community || 'Dubai'}`,
        folStatus: bl.status === 'FOL Issued' || bl.status === 'Disbursed' ? 'Issued' : 'Pending',
        disbursedAmountAed: bl.status === 'Disbursed' ? loanAmt : 0,
        transferred: bl.status === 'Disbursed' ? 'Completed' : 'Pending',
        titleDeedReceived: bl.status === 'Disbursed' ? 'Received' : 'Pending',
        bankPayoutPct: 0.85,
        payAdvisorAed: Math.round(gross * 0.4),
        payThirdPartyAed: 0,
        disbursedMonth: bl.status === 'Disbursed' ? appliedMonth : '',
      });
    });
  }

  return synced;
}

export interface CoordinatorRowsSummary {
  uniqueCaseCount: number;
  totalBankFiles: number;
  totalLoanVol: number;
  totalDisb: number;
  totalPayout: number;
  payoutRows: CoordinatorLoginRow[];
  leadRowIds: Set<string>;
}

function rowPriority(r: CoordinatorLoginRow): number {
  return r.bankStatus ? (BANK_STATUS_PRIORITY[r.bankStatus] ?? 1) : 2;
}

export function summarizeCoordinatorRows(allRows: CoordinatorLoginRow[]): CoordinatorRowsSummary {
  const groups = new Map<string, CoordinatorLoginRow[]>();
  for (const r of allRows) {
    const key = r.caseLoginId || r.caseRefId || r.id;
    const list = groups.get(key);
    if (list) list.push(r);
    else groups.set(key, [r]);
  }

  let totalLoanVol = 0;
  let totalDisb = 0;
  let totalPayout = 0;
  const payoutRows: CoordinatorLoginRow[] = [];
  const leadRowIds = new Set<string>();

  for (const group of groups.values()) {
    let lead = group[0];
    for (let i = 1; i < group.length; i++) {
      const cand = group[i];
      const pCand = rowPriority(cand);
      const pLead = rowPriority(lead);
      if (
        pCand > pLead ||
        (pCand === pLead && cand.disbursedAmountAed > lead.disbursedAmountAed) ||
        (pCand === pLead &&
          cand.disbursedAmountAed === lead.disbursedAmountAed &&
          cand.preApprovalAmountAed > lead.preApprovalAmountAed)
      ) {
        lead = cand;
      }
    }

    leadRowIds.add(lead.id);
    const maxDisb = Math.max(...group.map((r) => Number(r.disbursedAmountAed || 0)));
    totalDisb += maxDisb;

    if (lead.bankStatus !== 'Declined') {
      totalLoanVol += Number(lead.loanAmountAed || 0);
      const payoutBasisAed =
        Number(lead.disbursedAmountAed || 0) > 0 ? Number(lead.disbursedAmountAed) : Number(lead.loanAmountAed || 0);
      totalPayout += Math.round((payoutBasisAed * Number(lead.bankPayoutPct || 0)) / 100);
      payoutRows.push({
        ...lead,
        caseBankTotal: lead.caseBankTotal ?? group.length,
        isLeadBankForCase: true,
      });
    }
  }

  return {
    uniqueCaseCount: groups.size,
    totalBankFiles: allRows.length,
    totalLoanVol,
    totalDisb,
    totalPayout,
    payoutRows,
    leadRowIds,
  };
}
