'use client';

import { useUrlTab } from '@/lib/use-url-tab';
import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ClipboardList, Download, Landmark, Plus, Receipt } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed, StatusPill } from '@/components/os/UiKit';
import { AttachmentChips, AttachmentPicker } from '@/components/os/AttachmentPicker';
import { CaseLoginWorkbench, type StaffSafeCaseLogin } from '@/components/workspace/CaseLoginWorkbench';
import { filesToLocalAttachments, uploadFilesToScope, type AttachmentItem } from '@/lib/workspace/attachments-types';

const TX_TYPES = ['Resale', 'Handover', 'Buyout', 'Equity', 'Buy+EQ', 'Handover + Equity', 'Buyout + Equity'] as const;
const LOAN_TYPES = ['Residence', 'Commercial', 'Retail', 'Plots', 'Construction'] as const;

interface CoordinatorLoginRow {
  id: string;
  no: number;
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

const INITIAL_ROWS: CoordinatorLoginRow[] = [
  {
    id: 'cl-1',
    no: 1,
    caseRefId: 'BW-REF-2026-2001',
    appliedBy: 'Elton Frank',
    bankMailSummary: 'FOL Issued · Mail Closed',
    date: '2026-11-24',
    docsFull: 'Yes',
    docsIncompleteNote: 'All 6m statements & AECB verified',
    advisor: 'Asif Khan',
    thirdPartyName: 'Rami Al Mansoor',
    thirdPartyPhone: '+971 50 412 8891',
    otherPartnerName: 'Dubai Hills Premier Partners',
    clientName: 'Omar Al Hashimi',
    clientPhone: '+971 52 778 4410',
    clientEmail: 'omar.hashimi@example.ae',
    txType: 'Resale',
    loanType: 'Residence',
    loanAmountAed: 3_600_000,
    withPersonalLoan: 'No',
    employment: 'Salaried',
    residency: 'Resident',
    bank1: 'ADIB',
    bank2: 'ENBD',
    bank3: 'FAB',
    otherBank: '',
    preApprovalDate: '2026-11-26',
    preApprovalAmountAed: 3_600_000,
    valuationDate: '2026-11-27',
    valuationAmountAed: 4_550_000,
    propertyMortgaged: 'Sidra 2 Villa 118, Dubai Hills',
    folStatus: 'Issued',
    disbursedAmountAed: 3_600_000,
    transferred: 'Completed',
    titleDeedReceived: 'Received',
    bankPayoutPct: 0.85,
    payAdvisorAed: 12_240,
    payThirdPartyAed: 6_120,
    disbursedMonth: 'Nov 2026',
  },
  {
    id: 'cl-2',
    no: 2,
    caseRefId: 'BW-REF-2026-2002',
    appliedBy: 'Elton Frank',
    bankMailSummary: 'Underwriting via Platform Mail',
    date: '2026-11-26',
    docsFull: 'No',
    docsIncompleteNote: 'Pending 2025 audited financials + VAT Q3',
    advisor: 'Daniel Xavier',
    thirdPartyName: 'Direct Client',
    thirdPartyPhone: '-',
    otherPartnerName: '-',
    clientName: 'Priya Menon',
    clientPhone: '+971 55 889 2314',
    clientEmail: 'priya.m@example.ae',
    txType: 'Buyout + Equity',
    loanType: 'Residence',
    loanAmountAed: 2_850_000,
    withPersonalLoan: 'Yes',
    employment: 'Self-Employed',
    residency: 'Resident',
    bank1: 'RAKBANK',
    bank2: 'CBD',
    bank3: 'Mashreq',
    otherBank: 'DIB',
    preApprovalDate: '2026-11-28',
    preApprovalAmountAed: 2_850_000,
    valuationDate: 'Pending',
    valuationAmountAed: 0,
    propertyMortgaged: 'Marina Gate T2 · Unit 2404',
    folStatus: 'Pending',
    disbursedAmountAed: 0,
    transferred: 'Pending',
    titleDeedReceived: 'Pending',
    bankPayoutPct: 0.9,
    payAdvisorAed: 10_260,
    payThirdPartyAed: 0,
    disbursedMonth: 'Dec 2026',
  },
];

export default function CoordinatorAndLoginsPage() {
  const { user, toast } = useOs();
  // Section comes from ?tab= (sidebar links keep working: ?tab=coordinator | logins | disbursed). Default = simple Case Desk.
  const [section, setSection] = useUrlTab<'cases' | 'coordinator' | 'logins' | 'disbursed'>(['cases', 'coordinator', 'logins', 'disbursed'], 'cases');
  const [rows, setRows] = useState<CoordinatorLoginRow[]>(INITIAL_ROWS);
  const [liveCaseLogins, setLiveCaseLogins] = useState<StaffSafeCaseLogin[]>([]);
  const [loginFiles, setLoginFiles] = useState<File[]>([]);
  const [form, setForm] = useState({
    clientName: '',
    clientPhone: '+971 50 ',
    clientEmail: '',
    advisor: user?.name || 'Daniel Xavier',
    thirdPartyName: '',
    thirdPartyPhone: '',
    otherPartnerName: '',
    txType: 'Resale' as (typeof TX_TYPES)[number],
    loanType: 'Residence' as (typeof LOAN_TYPES)[number],
    loanAmountAed: 2_400_000,
    withPersonalLoan: 'No' as 'Yes' | 'No',
    employment: 'Salaried' as 'Salaried' | 'Self-Employed',
    residency: 'Resident' as 'Resident' | 'Non-Resident',
    bank1: 'ENBD',
    bank2: 'ADIB',
    bank3: 'CBD',
    otherBank: '',
    docsFull: 'Yes' as 'Yes' | 'No',
    docsIncompleteNote: '',
    propertyMortgaged: '',
    bankPayoutPct: 0.85,
  });

  useEffect(() => {
    if (section === 'cases') return;
    let cancelled = false;
    void fetch('/api/v1/case-logins', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { caseLogins?: StaffSafeCaseLogin[] } | null) => {
        if (!cancelled && d?.caseLogins) setLiveCaseLogins(d.caseLogins);
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [section]);

  // Live synced Bank Logins emailed by Operations Manager (Elton) under exact same Case Ref #
  const allRows = useMemo<CoordinatorLoginRow[]>(() => {
    const synced: CoordinatorLoginRow[] = [];
    for (const c of liveCaseLogins) {
      if (!c) continue;
      const docs = Array.isArray(c.documents) ? c.documents : [];
      const prefBanks = Array.isArray(c.propertyDetails?.preferredBanks) ? c.propertyDetails.preferredBanks : [];
      const txRaw = String(c.propertyDetails?.transactionType || 'Resale');
      const empRaw = String(c.mainApplicant?.employmentType || 'salaried');
      const reqLoanFallback = Number(c.propertyDetails?.requestedLoanAed || 0);
      const propVal = Number(c.propertyDetails?.propertyValueAed || 0);
      for (const bl of c.bankLogins ?? []) {
        if (!bl) continue;
        const missingMandatory = docs.filter((d) => d && d.mandatory && d.status === 'pending').length;
        const openReqs = (c.bankAdditionalDocRequests ?? []).filter((d) => d && d.status !== 'SENT_TO_BANK').length;
        const loanAmt = Number(bl.loanAmountAed || reqLoanFallback || 0);
        const appliedIso = String(bl.appliedAt || c.updatedAt || c.createdAt || '');
        const appliedDate = appliedIso ? appliedIso.slice(0, 10) : '—';
        const appliedMonth = appliedIso ? appliedIso.slice(0, 7) : '—';
        const bankEmailLabel = bl.bankEmail || 'Platform Mail';
        const gross = Math.round((loanAmt * 0.85) / 100);
        synced.push({
          id: `live-${c.id}-${bl.id}`,
          no: synced.length + 1,
          caseRefId: bl.caseRefId || c.refId,
          appliedBy: bl.appliedByName || c.operationsManagerName || 'Operations Manager',
          bankMailSummary: `${bl.status || 'Emailed to Bank'} · ${c.bankMailThread?.length ?? 1} mail(s)${openReqs > 0 ? ` · ${openReqs} doc req` : ''}`,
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
          txType: txRaw.includes('Buy-Out')
            ? 'Buyout'
            : txRaw.includes('Handover')
              ? 'Handover'
              : txRaw.includes('Equity')
                ? 'Equity'
                : 'Resale',
          loanType: c.propertyDetails?.propertyType === 'Commercial' ? 'Commercial' : 'Residence',
          loanAmountAed: loanAmt,
          withPersonalLoan: Number(c.mainApplicant?.existingEmisAed || 0) > 0 ? 'Yes' : 'No',
          employment: empRaw.includes('self_employed') ? 'Self-Employed' : 'Salaried',
          residency: c.mainApplicant?.residency === 'non_resident' ? 'Non-Resident' : 'Resident',
          bank1: bl.bankName || prefBanks[0] || 'Partner Bank',
          bank2: prefBanks[1] || '',
          bank3: prefBanks[2] || '',
          otherBank: bl.bankPortalRef || '',
          preApprovalDate: bl.status === 'Pre-Approved' || bl.status === 'Valuation' || bl.status === 'FOL Issued' || bl.status === 'Disbursed' ? appliedDate : 'Pending',
          preApprovalAmountAed: bl.status === 'Pre-Approved' || bl.status === 'Valuation' || bl.status === 'FOL Issued' || bl.status === 'Disbursed' ? loanAmt : 0,
          valuationDate: bl.status === 'Valuation' || bl.status === 'FOL Issued' || bl.status === 'Disbursed' ? appliedDate : 'Pending',
          valuationAmountAed: bl.status === 'Valuation' || bl.status === 'FOL Issued' || bl.status === 'Disbursed' ? propVal : 0,
          propertyMortgaged: `${c.propertyDetails?.projectOrBuilding || c.propertyDetails?.propertyType || 'Property'}, ${c.propertyDetails?.community || 'Dubai'}`,
          folStatus: bl.status === 'FOL Issued' || bl.status === 'Disbursed' ? 'Issued' : 'Pending',
          disbursedAmountAed: bl.status === 'Disbursed' ? loanAmt : 0,
          transferred: bl.status === 'Disbursed' ? 'Completed' : 'Pending',
          titleDeedReceived: bl.status === 'Disbursed' ? 'Received' : 'Pending',
          bankPayoutPct: 0.85,
          payAdvisorAed: Math.round(gross * 0.4),
          payThirdPartyAed: 0,
          disbursedMonth: appliedMonth,
        });
      }
    }
    const baseOffset = synced.length;
    return [
      ...synced,
      ...rows.map((r, i) => ({ ...r, no: baseOffset + i + 1 })),
    ];
  }, [liveCaseLogins, rows]);

  const addLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.clientName.trim()) {
      toast('Enter client name first', 'err');
      return;
    }
    const nextNo = allRows.length + 1;
    const rowId = `cl-${Date.now()}`;
    const localAtts = loginFiles.length > 0 ? await filesToLocalAttachments(loginFiles, 'coordinator', rowId, user?.name) : [];
    if (loginFiles.length > 0) {
      void uploadFilesToScope(loginFiles, 'coordinator', rowId).catch(() => null);
    }
    const bankGross = Math.round((form.loanAmountAed * form.bankPayoutPct) / 100);
    setRows((prev) => [
      {
        id: rowId,
        no: nextNo,
        appliedBy: user?.name || 'Operations Manager',
        date: new Date().toISOString().slice(0, 10),
        docsFull: form.docsFull,
        docsIncompleteNote: form.docsIncompleteNote || (form.docsFull === 'Yes' ? 'Complete pack' : 'Awaiting docs'),
        advisor: form.advisor,
        thirdPartyName: form.thirdPartyName || 'Direct',
        thirdPartyPhone: form.thirdPartyPhone || '-',
        otherPartnerName: form.otherPartnerName || '-',
        clientName: form.clientName,
        clientPhone: form.clientPhone,
        clientEmail: form.clientEmail,
        txType: form.txType,
        loanType: form.loanType,
        loanAmountAed: form.loanAmountAed,
        withPersonalLoan: form.withPersonalLoan,
        employment: form.employment,
        residency: form.residency,
        bank1: form.bank1,
        bank2: form.bank2,
        bank3: form.bank3,
        otherBank: form.otherBank,
        preApprovalDate: 'Pending',
        preApprovalAmountAed: 0,
        valuationDate: 'Pending',
        valuationAmountAed: 0,
        propertyMortgaged: form.propertyMortgaged || 'Dubai Freehold Unit',
        folStatus: 'Pending',
        disbursedAmountAed: 0,
        transferred: 'Pending',
        titleDeedReceived: 'Pending',
        bankPayoutPct: form.bankPayoutPct,
        payAdvisorAed: Math.round(bankGross * 0.4),
        payThirdPartyAed: form.thirdPartyName ? Math.round(bankGross * 0.2) : 0,
        disbursedMonth: 'Nov 2026',
        attachments: localAtts,
      },
      ...prev,
    ]);
    setForm({ ...form, clientName: '', propertyMortgaged: '', docsIncompleteNote: '' });
    setLoginFiles([]);
    toast(`Bank Login #${nextNo} logged into Coordinator Master Sheet${localAtts.length > 0 ? ` (${localAtts.length} attachment)` : ''}!`);
  };

  const totalLoanVol = allRows.reduce((s, r) => s + r.loanAmountAed, 0);
  const totalDisb = allRows.reduce((s, r) => s + r.disbursedAmountAed, 0);
  const totalPayout = allRows.reduce((s, r) => s + Math.round((r.loanAmountAed * r.bankPayoutPct) / 100), 0);

  const TABS = [
    { id: 'cases' as const, label: 'Case Desk', hint: 'Who acts next on every case' },
    { id: 'coordinator' as const, label: 'Master Sheet', hint: 'All bank files in one table' },
    { id: 'logins' as const, label: 'Bank Logins', hint: 'Applications sent to banks' },
    { id: 'disbursed' as const, label: 'Disbursed & Payouts', hint: 'Money released & commissions' },
  ];

  return (
    <div className="space-y-5">
      {/* Simple page header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--bw-ink)]">Mortgage Cases</h1>
          <p className="text-xs sm:text-sm text-[var(--bw-muted)] mt-1 max-w-2xl">
            Team Manager opens the case → Elton (Ops) reviews → the bank is emailed with the same Ref # → bank replies are tracked here and Owners are briefed.
          </p>
        </div>
        <a href="/api/v1/utilities/master-backup-excel" className="bw-btn bw-btn-outline text-xs py-1.5 min-h-[36px]">
          <Download size={13} /> Download Excel
        </a>
      </div>

      {/* One clear tab bar */}
      <div role="tablist" aria-label="Mortgage cases sections" className="flex flex-wrap gap-1.5 p-1 rounded-2xl bg-[var(--bw-soft)] border border-[var(--bw-line)] w-fit max-w-full">
        {TABS.map((t) => {
          const active = section === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              title={t.hint}
              onClick={() => setSection(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
                active ? 'bg-[var(--bw-card)] text-[var(--bw-ink)] shadow-sm border border-[var(--bw-line-strong)]' : 'text-[var(--bw-muted)] hover:text-[var(--bw-ink)] border border-transparent'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* CASE DESK: the simple guided workflow */}
      {section === 'cases' && <CaseLoginWorkbench deskLabel="Client Case Desk" onLoginsLoaded={setLiveCaseLogins} />}

      {/* Summary cards for the sheets */}
      {section !== 'cases' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bw-card p-4 space-y-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--bw-muted)]">Bank files</div>
            <div className="font-display text-2xl font-extrabold text-[var(--bw-ink)] font-mono-num">{allRows.length}</div>
            <div className="text-[11px] text-[var(--bw-primary)]">{allRows.filter((r) => r.docsFull === 'Yes').length} with full documents</div>
          </div>
          <div className="bw-card p-4 space-y-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--bw-muted)]">Loan volume</div>
            <div className="font-display text-2xl font-extrabold text-[var(--bw-ink)] font-mono-num">{fmtAed(totalLoanVol, true)}</div>
            <div className="text-[11px] text-[var(--bw-muted)]">All logged files</div>
          </div>
          <div className="bw-card p-4 space-y-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--bw-muted)]">Disbursed</div>
            <div className="font-display text-2xl font-extrabold text-[var(--bw-primary)] font-mono-num">{fmtAed(totalDisb, true)}</div>
            <div className="text-[11px] text-[var(--bw-muted)]">Money released by banks</div>
          </div>
          <div className="bw-card p-4 space-y-1">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--bw-muted)]">Expected payouts</div>
            <div className="font-display text-2xl font-extrabold text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)] font-mono-num">{fmtAed(totalPayout, true)}</div>
            <div className="text-[11px] text-[var(--bw-muted)]">Bank commission (before splits)</div>
          </div>
        </div>
      )}

      {/* Manual entry: only on the Master Sheet, hidden until needed */}
      {section === 'coordinator' && (
        <details className="bw-card p-5 group">
          <summary className="cursor-pointer font-display text-sm font-extrabold flex items-center gap-2 select-none">
            <Plus size={16} className="text-[var(--bw-primary)]" /> Add a bank file manually
            <span className="text-[11px] font-semibold text-[var(--bw-muted)]">(only for files that did not go through the Case Desk)</span>
          </summary>
        <form onSubmit={addLogin} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs pt-4">
          <input value={form.clientName} onChange={(e) => setForm({ ...form, clientName: e.target.value })} placeholder="Client Name *" className="h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
          <input value={form.clientPhone} onChange={(e) => setForm({ ...form, clientPhone: e.target.value })} placeholder="Client Phone" className="h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
          <input value={form.clientEmail} onChange={(e) => setForm({ ...form, clientEmail: e.target.value })} placeholder="Client Email" className="h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
          <select value={form.txType} onChange={(e) => setForm({ ...form, txType: e.target.value as any })} className="h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] font-semibold">
            {TX_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select value={form.loanType} onChange={(e) => setForm({ ...form, loanType: e.target.value as any })} className="h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] font-semibold">
            {LOAN_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <input type="number" value={form.loanAmountAed} onChange={(e) => setForm({ ...form, loanAmountAed: Number(e.target.value) })} placeholder="Loan Amount AED" className="h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] font-mono-num" />

          <select value={form.employment} onChange={(e) => setForm({ ...form, employment: e.target.value as any })} className="h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]">
            <option>Salaried</option>
            <option>Self-Employed</option>
          </select>
          <select value={form.residency} onChange={(e) => setForm({ ...form, residency: e.target.value as any })} className="h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]">
            <option>Resident</option>
            <option>Non-Resident</option>
          </select>
          <select value={form.withPersonalLoan} onChange={(e) => setForm({ ...form, withPersonalLoan: e.target.value as any })} className="h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]">
            <option value="No">Personal Loan: No</option>
            <option value="Yes">Personal Loan: Yes</option>
          </select>
          <input value={form.bank1} onChange={(e) => setForm({ ...form, bank1: e.target.value })} placeholder="Bank Name-1" className="h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
          <input value={form.bank2} onChange={(e) => setForm({ ...form, bank2: e.target.value })} placeholder="Bank Name-2" className="h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
          <input value={form.bank3} onChange={(e) => setForm({ ...form, bank3: e.target.value })} placeholder="Bank Name-3" className="h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />

          <input value={form.thirdPartyName} onChange={(e) => setForm({ ...form, thirdPartyName: e.target.value })} placeholder="3rd Party Name" className="h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
          <input value={form.thirdPartyPhone} onChange={(e) => setForm({ ...form, thirdPartyPhone: e.target.value })} placeholder="3rd Party Phone" className="h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
          <input value={form.propertyMortgaged} onChange={(e) => setForm({ ...form, propertyMortgaged: e.target.value })} placeholder="Property Mortgaged" className="h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] col-span-2" />
          <select value={form.docsFull} onChange={(e) => setForm({ ...form, docsFull: e.target.value as any })} className="h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] font-semibold">
            <option value="Yes">Docs Full: Yes</option>
            <option value="No">Docs Incomplete</option>
          </select>
          <button type="submit" className="bw-btn bw-btn-obsidian h-9 text-xs">
            <CheckCircle2 size={14} /> Add Login
          </button>
          <div className="col-span-2 sm:col-span-3 lg:col-span-6 pt-1">
            <AttachmentPicker files={loginFiles} onChange={setLoginFiles} label="Attach Bank Login Pack (Application Form, EID, Statements, FOL)" compact />
          </div>
        </form>
        </details>
      )}

      {/* SECTION VIEW: COORDINATOR 32-COL MASTER OR ADVISOR LOGINS OR DISBURSED & PAYOUTS */}
      {section === 'coordinator' && (
        <section className="bw-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--bw-line)] flex items-center justify-between">
            <h2 className="font-display text-sm font-extrabold flex items-center gap-2">
              <ClipboardList size={16} className="text-[var(--bw-primary)]" /> Coordinator Master Sheet (Case Ref # + Bank Mail Sync + Full 32-Column Ledger)
            </h2>
            <StatusPill label={`${allRows.length} Files Synced`} tone="navy" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px] min-w-[1760px]">
              <thead>
                <tr className="bg-[var(--bw-panel)] text-white text-[10px] uppercase tracking-wider">
                  <th className="py-2.5 px-2.5 text-start">No / Ref #</th>
                  <th className="py-2.5 px-2.5 text-start">Date</th>
                  <th className="py-2.5 px-2.5 text-start">Docs &amp; Bank Mail</th>
                  <th className="py-2.5 px-2.5 text-start">TM → Ops Applied</th>
                  <th className="py-2.5 px-2.5 text-start">3rd Party &amp; Partner</th>
                  <th className="py-2.5 px-2.5 text-start">Client / Phone / Email</th>
                  <th className="py-2.5 px-2.5 text-start">Type · Loan Type</th>
                  <th className="py-2.5 px-2.5 text-end">Loan AED</th>
                  <th className="py-2.5 px-2.5 text-center">P.Loan</th>
                  <th className="py-2.5 px-2.5 text-start">Profile / Res</th>
                  <th className="py-2.5 px-2.5 text-start">Banks 1 / 2 / 3 / Ref</th>
                  <th className="py-2.5 px-2.5 text-start">Pre-Approval</th>
                  <th className="py-2.5 px-2.5 text-start">Valuation</th>
                  <th className="py-2.5 px-2.5 text-start">Property Mortgaged</th>
                  <th className="py-2.5 px-2.5 text-center">FOL</th>
                  <th className="py-2.5 px-2.5 text-end">Disbursed</th>
                  <th className="py-2.5 px-2.5 text-center">Transferred</th>
                  <th className="py-2.5 px-2.5 text-center">Title Deed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bw-line)]">
                {allRows.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--bw-hover)]">
                    <td className="py-2.5 px-2.5">
                      <div className="font-mono-num font-bold">#{r.no}</div>
                      {r.caseRefId && <div className="font-mono-num text-[10px] font-extrabold text-[var(--bw-primary)]">{r.caseRefId}</div>}
                    </td>
                    <td className="py-2.5 px-2.5 font-mono-num">{r.date}</td>
                    <td className="py-2.5 px-2.5">
                      <StatusPill label={r.docsFull === 'Yes' ? 'Docs Full' : 'Incomplete'} tone={r.docsFull === 'Yes' ? 'emerald' : 'red'} />
                      <div className="text-[10px] text-[var(--bw-muted)] mt-0.5 max-w-[160px] truncate">{r.docsIncompleteNote}</div>
                      {r.bankMailSummary && <div className="text-[10px] font-bold text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">{r.bankMailSummary}</div>}
                      {r.attachments && r.attachments.length > 0 && <AttachmentChips attachments={r.attachments} compact />}
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="font-bold">{r.advisor}</div>
                      {r.appliedBy && <div className="text-[10px] text-[var(--bw-muted)]">Ops: {r.appliedBy}</div>}
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="font-semibold">{r.thirdPartyName}</div>
                      <div className="text-[10px] text-[var(--bw-muted)]">{r.thirdPartyPhone} · {r.otherPartnerName}</div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="font-bold text-[var(--bw-ink)]">{r.clientName}</div>
                      <div className="text-[10px] text-[var(--bw-muted)]">{r.clientPhone} · {r.clientEmail}</div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="font-bold text-[var(--bw-primary-ink)]">{r.txType}</div>
                      <div className="text-[10px] text-[var(--bw-muted)]">{r.loanType}</div>
                    </td>
                    <td className="py-2.5 px-2.5 text-end font-mono-num font-extrabold">{fmtAed(r.loanAmountAed, true)}</td>
                    <td className="py-2.5 px-2.5 text-center">{r.withPersonalLoan}</td>
                    <td className="py-2.5 px-2.5">{r.employment} · {r.residency}</td>
                    <td className="py-2.5 px-2.5 font-bold">{[r.bank1, r.bank2, r.bank3, r.otherBank].filter(Boolean).join(' / ')}</td>
                    <td className="py-2.5 px-2.5">
                      <div className="font-mono-num">{r.preApprovalDate}</div>
                      <div className="text-[10px] font-bold text-[var(--bw-primary)]">{r.preApprovalAmountAed ? fmtAed(r.preApprovalAmountAed, true) : '-'}</div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="font-mono-num">{r.valuationDate}</div>
                      <div className="text-[10px] text-[var(--bw-muted)]">{r.valuationAmountAed ? fmtAed(r.valuationAmountAed, true) : '-'}</div>
                    </td>
                    <td className="py-2.5 px-2.5 max-w-[150px] truncate">{r.propertyMortgaged}</td>
                    <td className="py-2.5 px-2.5 text-center">
                      <StatusPill label={r.folStatus} tone={r.folStatus === 'Pending' ? 'gold' : 'emerald'} />
                    </td>
                    <td className="py-2.5 px-2.5 text-end font-mono-num font-extrabold text-[var(--bw-primary)]">
                      {r.disbursedAmountAed ? fmtAed(r.disbursedAmountAed, true) : '-'}
                    </td>
                    <td className="py-2.5 px-2.5 text-center">
                      <StatusPill label={r.transferred} tone={r.transferred === 'Completed' ? 'emerald' : 'slate'} />
                    </td>
                    <td className="py-2.5 px-2.5 text-center">
                      <StatusPill label={r.titleDeedReceived} tone={r.titleDeedReceived === 'Received' ? 'emerald' : 'gold'} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {section === 'logins' && (
        <section className="bw-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--bw-line)]">
            <h2 className="font-display text-sm font-extrabold flex items-center gap-2">
              <Landmark size={16} className="text-[var(--bw-primary)]" /> Bank Logins Sheet (Exact Same Case Ref #)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[1120px]">
              <thead>
                <tr className="bg-[var(--bw-soft)] border-b border-[var(--bw-line)] text-[10.5px] font-bold text-[var(--bw-muted)]">
                  <th className="py-2.5 px-3 text-start">Case Ref # &amp; Date</th>
                  <th className="py-2.5 px-3 text-start">Client Name</th>
                  <th className="py-2.5 px-3 text-start">TM → Ops Applied</th>
                  <th className="py-2.5 px-3 text-start">Type · Loan Type</th>
                  <th className="py-2.5 px-3 text-start">Profile / Res</th>
                  <th className="py-2.5 px-3 text-start">Bank 1 / 2 / 3</th>
                  <th className="py-2.5 px-3 text-end">Loan Amount</th>
                  <th className="py-2.5 px-3 text-start">Bank Mail Status</th>
                  <th className="py-2.5 px-3 text-center">FOL</th>
                  <th className="py-2.5 px-3 text-end">Disbursed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bw-line)]">
                {allRows.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--bw-hover)]">
                    <td className="py-2.5 px-3 font-mono-num">
                      <div className="font-extrabold text-[var(--bw-primary)]">{r.caseRefId || `#${r.no}`}</div>
                      <div className="text-[10px] text-[var(--bw-muted)]">{r.date}</div>
                    </td>
                    <td className="py-2.5 px-3 font-bold">{r.clientName}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold">{r.advisor}</div>
                      {r.appliedBy && <div className="text-[10px] text-[var(--bw-muted)]">Ops: {r.appliedBy}</div>}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-[var(--bw-primary-ink)]">{r.txType} · {r.loanType}</td>
                    <td className="py-2.5 px-3">{r.employment} · {r.residency}</td>
                    <td className="py-2.5 px-3 font-bold">{[r.bank1, r.bank2, r.bank3].filter(Boolean).join(' · ')}</td>
                    <td className="py-2.5 px-3 text-end font-mono-num font-extrabold">{fmtAed(r.loanAmountAed)}</td>
                    <td className="py-2.5 px-3 text-[11px] font-semibold text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
                      {r.bankMailSummary || 'Logged'}
                    </td>
                    <td className="py-2.5 px-3 text-center">{r.folStatus}</td>
                    <td className="py-2.5 px-3 text-end font-mono-num font-bold text-[var(--bw-primary)]">{fmtAed(r.disbursedAmountAed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {section === 'disbursed' && (
        <div className="grid lg:grid-cols-2 gap-5">
          <section className="bw-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--bw-line)]">
              <h2 className="font-display text-sm font-extrabold">Monthly Disbursed Ledger</h2>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[var(--bw-soft)] border-b border-[var(--bw-line)] text-[10.5px] font-bold text-[var(--bw-muted)]">
                  <th className="py-2.5 px-4 text-start">Month</th>
                  <th className="py-2.5 px-4 text-start">Client · Case Ref #</th>
                  <th className="py-2.5 px-4 text-end">Amount (AED)</th>
                  <th className="py-2.5 px-4 text-start">Other</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bw-line)]">
                {allRows.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-4 font-bold">{r.disbursedMonth}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-bold">{r.clientName}</div>
                      {r.caseRefId && <div className="font-mono-num text-[10px] text-[var(--bw-muted)]">{r.caseRefId}</div>}
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono-num font-extrabold text-[var(--bw-primary)]">{fmtAed(r.disbursedAmountAed || r.loanAmountAed)}</td>
                    <td className="py-2.5 px-4 text-[var(--bw-muted)]">{r.bank1} · {r.txType}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="bw-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--bw-line)]">
              <h2 className="font-display text-sm font-extrabold flex items-center gap-2">
                <Receipt size={15} className="text-[var(--bw-primary)]" /> Bank Payouts, Advisor Split &amp; 3rd-Party Partner Ledger
              </h2>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[var(--bw-soft)] border-b border-[var(--bw-line)] text-[10.5px] font-bold text-[var(--bw-muted)]">
                  <th className="py-2.5 px-3 text-start">Client · Bank</th>
                  <th className="py-2.5 px-3 text-center">Bank %</th>
                  <th className="py-2.5 px-3 text-end">Bank Payout</th>
                  <th className="py-2.5 px-3 text-end">Pay Advisor</th>
                  <th className="py-2.5 px-3 text-end">3rd Party</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bw-line)]">
                {allRows.map((r) => {
                  const gross = Math.round((r.loanAmountAed * r.bankPayoutPct) / 100);
                  return (
                    <tr key={r.id}>
                      <td className="py-2.5 px-3">
                        <div className="font-bold">{r.clientName}</div>
                        <div className="text-[10.5px] text-[var(--bw-muted)]">{r.bank1} · {r.advisor} {r.caseRefId ? `· ${r.caseRefId}` : ''}</div>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono-num font-bold">{r.bankPayoutPct}%</td>
                      <td className="py-2.5 px-3 text-end font-mono-num font-extrabold">{fmtAed(gross)}</td>
                      <td className="py-2.5 px-3 text-end font-mono-num font-bold text-[var(--bw-primary)]">{fmtAed(r.payAdvisorAed)}</td>
                      <td className="py-2.5 px-3 text-end font-mono-num text-[var(--bw-gold-deep)]">{fmtAed(r.payThirdPartyAed)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </div>
  );
}
