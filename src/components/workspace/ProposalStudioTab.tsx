'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed } from '@/components/os/UiKit';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { useLiveRates } from '@/lib/rates/use-live-rates';
import {
  bankOptionDefaults,
  calculateProposal,
  DEFAULT_FEES,
  bankDropdownProfiles,
  bankProfileValue,
  defaultLoanProfile,
  LOAN_PROFILE_SHORT,
  parseBankProfileValue,
  EMIRATES,
  EMPLOYMENT_STATUSES,
  findBank,
  isCustomBankCode,
  isPurchase,
  LOAN_PROFILE_LABELS,
  maxLtvPct,
  PROPOSAL_BANKS,
  PROPOSAL_DOCUMENTS,
  PROPOSAL_RATES_SOURCE,
  RESIDENCY_OPTIONS,
  TRANSACTION_TYPES,
  trusteeFeeForValue,
  yearlySummary,
  type BankOptionInput,
  type BankOptionResult,
  type CustomProposalFeeLine,
  type EmploymentStatus,
  type LoanProfile,
  type ProcessingFeeMode,
  type ProcessingFeeVatMode,
  type ProposalFees,
  type ProposalInput,
  type Residency,
  type TransactionType,
} from '@/lib/domain/proposal-sheet';
import { ArrowRight, Eye, EyeOff, Info, Plus, ShieldCheck, Trash2 } from '@/components/ui/icons';
import { downloadWordDocument, loadHeaderLinePrefs, maskBankNamesInText, openDocumentPreviewStudio, printBrandedDocument, type ExportDocumentPayload } from '@/lib/workspace/exporters';

const input =
  'w-full h-9 px-2.5 rounded-md border border-[var(--bw-line-strong)] bg-[var(--bw-card,white)] text-sm text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]';
const cellInput =
  'w-full h-8 px-2 rounded-md border border-[var(--bw-line-strong)] bg-[var(--bw-card,white)] text-[13px] text-[var(--bw-ink)] font-mono-num outline-none focus:border-[var(--bw-primary)]';
const PROFILES = Object.keys(LOAN_PROFILE_LABELS) as LoanProfile[];
const aed2 = (n: number) => `AED ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (v: string) => (v.trim() === '' ? NaN : Number(v));
const showNum = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? '' : String(n));

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-[var(--bw-body)] mb-1">{label}</span>
      {children}
    </label>
  );
}

function SectionRow({ title }: { title: string }) {
  return (
    <tr>
      <th colSpan={4} className="pt-5 pb-1.5 px-3 text-start text-[11px] font-bold uppercase tracking-wider text-[var(--bw-muted)] border-b border-[var(--bw-line)]">
        {title}
      </th>
    </tr>
  );
}

function Row({ label, hint, cells, strong }: { label: string; hint?: string; cells: React.ReactNode[]; strong?: boolean }) {
  return (
    <tr className="border-b border-[var(--bw-line)] align-top">
      <td className={`py-2 px-3 text-[13px] ${strong ? 'font-bold text-[var(--bw-ink)]' : 'text-[var(--bw-body)]'}`}>
        {label}
        {hint && <div className="text-[11px] font-normal text-[var(--bw-muted)]">{hint}</div>}
      </td>
      {cells.map((c, i) => (
        <td key={i} className={`py-2 px-3 text-[13px] ${strong ? 'font-bold text-[var(--bw-ink)]' : 'text-[var(--bw-body)]'}`}>
          {c}
        </td>
      ))}
    </tr>
  );
}

export function ProposalStudioTab() {
  const { user, toast } = useOs();
  const { snapshot: liveSnap, banks: liveBanks } = useLiveRates();
  const liveCtx = useMemo(() => ({ eibor: liveSnap.eibor, banks: liveBanks }), [liveSnap.eibor, liveBanks]);
  const advisor = user?.name || 'Betterway Mortgages';
  const today = new Date().toLocaleDateString('en-GB');

  const [leadRef, setLeadRef] = useState('');
  const [clientName, setClientName] = useState('');
  const [propertyValueAed, setPropertyValueAed] = useState(3_500_000);
  const [employment, setEmployment] = useState<EmploymentStatus>('Salaried');
  const [residency, setResidency] = useState<Residency>('UAE Resident (Expat)');
  const [transactionType, setTransactionType] = useState<TransactionType>('Resale');
  const [emirate, setEmirate] = useState<string>('Dubai');
  const [mortgageType, setMortgageType] = useState<'Conventional' | 'Islamic'>('Conventional');
  const [firstProperty, setFirstProperty] = useState(true);
  const [fees, setFees] = useState<ProposalFees>(DEFAULT_FEES);
  const [partPaymentAed, setPartPaymentAed] = useState(0);
  const [partPaymentMonth, setPartPaymentMonth] = useState(12);
  const [otherLoanEmiAed, setOtherLoanEmiAed] = useState(0);
  const [options, setOptions] = useState<BankOptionInput[]>(() => [
    bankOptionDefaults('ENBD', 'STL', 80, 300),
    bankOptionDefaults('ADIB', 'STL', 80, 300),
    bankOptionDefaults('MASHREQ', 'STL', 80, 300),
  ]);
  const [scheduleIdx, setScheduleIdx] = useState(0);
  const [monthly, setMonthly] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [hideBankNames, setHideBankNames] = useState(false);
  const [bankAliases, setBankAliases] = useState<string[]>(['UAE Partner Bank A', 'UAE Partner Bank B', 'UAE Partner Bank C']);
  const [showLongTermSummary, setShowLongTermSummary] = useState(false);

  // Carry Permanent Lead Reference Number & client prefill from Leads / Cold Calling
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const ref = sp.get('ref')?.trim();
    const name = sp.get('name')?.trim();
    const price = Number(sp.get('price'));
    if (ref) setLeadRef(ref);
    if (name) setClientName(name);
    if (Number.isFinite(price) && price > 0) setPropertyValueAed(price);
  }, []);

  const ltvCap = maxLtvPct({ residency, employment, propertyValueAed, firstProperty });

  const proposalInput: ProposalInput = {
    propertyValueAed,
    residency,
    employment,
    transactionType,
    firstProperty,
    fees,
    partPaymentAed,
    partPaymentMonth,
    otherLoanEmiAed,
    options,
  };
  const result = useMemo(() => calculateProposal(proposalInput), [JSON.stringify(proposalInput)]); // eslint-disable-line react-hooks/exhaustive-deps
  const results: (BankOptionResult | null)[] = result.outcomes.map((o) => (o?.ok ? o.result : null));
  const firstValid = results.findIndex(Boolean);
  const shownSchedule = results[scheduleIdx] ?? results[firstValid] ?? null;

  const bankChoices = liveBanks.filter((b) => mortgageType === 'Conventional' || b.islamic);

  const updateOption = (i: number, patch: Partial<BankOptionInput>) =>
    setOptions((prev) => prev.map((o, idx) => (idx === i ? { ...o, ...patch } : o)));

  const resetOption = (i: number, bankCode: string, profile: LoanProfile) =>
    setOptions((prev) =>
      prev.map((o, idx) => {
        if (idx !== i) return o;
        const fresh = bankOptionDefaults(bankCode, profile, Math.min(o.financePct || ltvCap, ltvCap), o.tenureMonths || 300, liveCtx);
        if (isCustomBankCode(bankCode) && o.customBankName) {
          fresh.customBankName = o.customBankName;
        }
        return fresh;
      }),
    );

  const changeEmployment = (status: EmploymentStatus) => {
    setEmployment(status);
    let nextRes = residency;
    if (status.startsWith('Non-Resident')) {
      nextRes = 'Non-Resident';
      setResidency('Non-Resident');
    } else if (residency === 'Non-Resident') {
      nextRes = 'UAE Resident (Expat)';
      setResidency('UAE Resident (Expat)');
    }
    const profile = defaultLoanProfile(status);
    const nextLtv = maxLtvPct({ residency: nextRes, employment: status, propertyValueAed, firstProperty });
    setOptions((prev) =>
      prev.map((o) =>
        o.bankCode
          ? {
              ...bankOptionDefaults(o.bankCode, profile, Math.min(o.financePct || nextLtv, nextLtv), o.tenureMonths, liveCtx),
              ...(isCustomBankCode(o.bankCode) && o.customBankName ? { customBankName: o.customBankName } : {}),
            }
          : o,
      ),
    );
  };

  const changeResidency = (nextRes: Residency) => {
    setResidency(nextRes);
    let nextEmp: EmploymentStatus = employment;
    if (nextRes === 'Non-Resident') {
      if (!employment.startsWith('Non-Resident')) {
        nextEmp = employment.startsWith('Self Employed')
          ? 'Non-Resident (Self Employed)'
          : 'Non-Resident (Salaried)';
      }
    } else if (employment.startsWith('Non-Resident')) {
      nextEmp = employment === 'Non-Resident (Self Employed)' ? 'Self Employed (Full Doc)' : 'Salaried';
    }
    setEmployment(nextEmp);
    const profile = defaultLoanProfile(nextEmp);
    const nextLtv = maxLtvPct({ residency: nextRes, employment: nextEmp, propertyValueAed, firstProperty });
    setOptions((prev) =>
      prev.map((o) =>
        o.bankCode
          ? {
              ...bankOptionDefaults(o.bankCode, profile, Math.min(o.financePct || nextLtv, nextLtv), o.tenureMonths, liveCtx),
              ...(isCustomBankCode(o.bankCode) && o.customBankName ? { customBankName: o.customBankName } : {}),
            }
          : o,
      ),
    );
  };

  const changeMortgageType = (t: 'Conventional' | 'Islamic') => {
    setMortgageType(t);
    if (t === 'Islamic') {
      setOptions((prev) =>
        prev.map((o) => (o.bankCode && !isCustomBankCode(o.bankCode) && !findBank(o.bankCode)?.islamic ? { ...o, bankCode: '' } : o)),
      );
    }
  };

  const fillMaxFinance = () => setOptions((prev) => prev.map((o) => ({ ...o, financePct: ltvCap })));

  const addCustomFeeLine = (preset?: Partial<Omit<CustomProposalFeeLine, 'id'>>) => {
    const newLine: CustomProposalFeeLine = {
      id: `cf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: preset?.label ?? 'Custom Fee',
      mode: preset?.mode ?? 'fixed',
      value: preset?.value ?? 0,
      addVat: preset?.addVat ?? true,
    };
    setFees((f) => ({ ...f, customFees: [...(f.customFees ?? []), newLine] }));
  };

  const updateCustomFeeLine = (id: string, patch: Partial<CustomProposalFeeLine>) => {
    setFees((f) => ({
      ...f,
      customFees: (f.customFees ?? []).map((cf) => (cf.id === id ? { ...cf, ...patch } : cf)),
    }));
  };

  const removeCustomFeeLine = (id: string) => {
    setFees((f) => ({
      ...f,
      customFees: (f.customFees ?? []).filter((cf) => cf.id !== id),
    }));
  };

  // Union of cost lines across the options, in a stable order.
  const costKeys: { key: string; label: string }[] = [];
  for (const r of results) for (const l of r?.costLines ?? []) if (!costKeys.some((k) => k.key === l.key)) costKeys.push({ key: l.key, label: l.label });

  const cells = (fn: (r: BankOptionResult, i: number) => React.ReactNode) =>
    results.map((r, i) => (r ? fn(r, i) : <span key={i} className="text-[var(--bw-muted)]">—</span>));

  const clientLabel = clientName.trim() || 'Client';
  const docs = PROPOSAL_DOCUMENTS[employment];
  const purchase = isPurchase(transactionType);

  const buildBankAliasMap = (): Record<string, string> => {
    const map: Record<string, string> = {};
    results.forEach((r, i) => {
      if (!r) return;
      const alias = bankAliases[i]?.trim() || `UAE Partner Bank ${String.fromCharCode(65 + i)}`;
      map[r.bank.name] = alias;
      map[r.bank.code] = alias;
    });
    return map;
  };

  const exportExcel = async (override?: { hideBankNames: boolean; bankAliases: Record<string, string> }) => {
    setExporting(true);
    try {
      const effectiveHide = override ? override.hideBankNames : hideBankNames;
      const effectiveAliases = override ? override.bankAliases : buildBankAliasMap();
      const r = await fetch('/api/v1/utilities/proposal-excel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientName: clientLabel,
          leadRef: leadRef || undefined,
          emirate,
          mortgageType,
          hideBankNames: effectiveHide,
          bankAliases: effectiveAliases,
          includeLongTermSummary: showLongTermSummary,
          ...loadHeaderLinePrefs(),
          ...proposalInput,
        }),
      });
      if (!r.ok) {
        const err = await r.json().catch(() => null);
        toast(err?.error || 'Could not create the Excel file.', 'err');
        return;
      }
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `Betterway_Proposal_${clientLabel.replace(/[^A-Za-z0-9]+/g, '_')}${effectiveHide ? '_Blind' : ''}.xlsx`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } finally {
      setExporting(false);
    }
  };

  const docPayload = (): ExportDocumentPayload => {
    const valid = results.map((r, i) => ({ r, i })).filter((x): x is { r: BankOptionResult; i: number } => Boolean(x.r));
    const aliasMap = buildBankAliasMap();
    const mask = (t: string) => (hideBankNames ? maskBankNamesInText(t, aliasMap) : t);
    return {
      filename: `Betterway_Proposal_${clientLabel.replace(/[^A-Za-z0-9]+/g, '_')}`,
      badge: 'UAE MORTGAGE PROPOSAL',
      title: `Mortgage proposal for ${clientLabel}`,
      subtitle: `${today} · Advisor: ${advisor}${leadRef ? ` · Ref: ${leadRef}` : ''}`,
      sealedBy: advisor,
      branding: {
        showLetterhead: true,
        showWatermark: true,
        showFooter: true,
        showMeta: true,
        showSeal: true,
        hideBankNames,
        bankAliases: aliasMap,
        onDownloadExcel: (opts) => exportExcel(opts),
      },
      metaPairs: [
        ...(leadRef ? [{ label: 'Permanent Ref #', value: leadRef }] : []),
        { label: 'Property value', value: fmtAed(propertyValueAed) },
        { label: 'Client', value: `${employment} · ${residency}` },
        { label: 'Transaction', value: `${transactionType} · ${emirate} · ${mortgageType}` },
      ],
      sections: [
        ...valid.map(({ r, i }) => ({
          heading: mask(`Option ${i + 1}: ${r.bank.name} (${LOAN_PROFILE_LABELS[r.input.loanProfile]})`),
          rows: [
            { label: 'Loan amount', value: `${fmtAed(r.loanAmountAed)} (${r.input.financePct}% of value, ${r.input.tenureMonths} months)` },
            { label: 'Monthly payment', value: `${aed2(r.first.total)} (EMI ${aed2(r.first.emi)} + life ${aed2(r.first.lifeInsurance)} + property ${aed2(r.first.propertyInsurance)})` },
            ...(showLongTermSummary && r.afterFixed
              ? [{ label: `After fixed period (month ${r.afterFixed.month}+)`, value: `${aed2(r.afterFixed.total)} at ${r.input.followOnRatePct}%` }]
              : []),
            ...(showLongTermSummary ? [{ label: 'Total interest over tenure', value: fmtAed(r.totals.interest) }] : []),
            { label: 'Rate terms', value: r.terms.rateTermsText || `${r.input.fixedRatePct}% fixed for ${r.input.fixedMonths} months` },
            { label: 'Follow-on rate', value: r.terms.followOnText || `${r.input.followOnRatePct}%` },
            { label: 'Life insurance', value: r.bank.lifeInsuranceText || `${r.input.lifeInsurancePaPct}% p.a.` },
            { label: 'Property insurance', value: r.bank.propertyInsuranceText || `${r.input.propertyInsurancePaPct}% p.a.` },
            {
              label: 'Processing fee + VAT',
              value: `${aed2(r.processingFeeAed)} (Base ${aed2(r.processingFeeBaseAed)} + VAT ${aed2(r.processingFeeVatAed)})`,
            },
            { label: 'Valuation fee', value: r.bank.valuationText },
            { label: 'Early settlement', value: r.bank.earlySettlementText },
            { label: 'Partial payment', value: r.bank.partialPaymentText },
            ...r.costLines.map((l) => ({ label: l.label, value: aed2(l.amountAed) })),
            { label: 'Total paid by customer', value: aed2(r.customerPaysAed) },
          ].map((row) => ({ label: mask(row.label), value: mask(row.value) })),
        })),
        { heading: `Documents required (${employment})`, text: docs.map((d, n) => `${n + 1}. ${d}`).join('\n') },
        {
          heading: 'Notes',
          text: 'This proposal is approximate and subject to each lender’s terms and conditions. Processing and valuation fees depend on the lender finally chosen.',
        },
      ],
    };
  };

  const copyWhatsApp = () => {
    const aliasMap = buildBankAliasMap();
    const lines = [`*Mortgage proposal — ${clientLabel}*`, `Property value: ${fmtAed(propertyValueAed)} · ${transactionType}, ${emirate}`, ''];
    results.forEach((r, i) => {
      if (!r) return;
      const bankTitle = hideBankNames ? maskBankNamesInText(r.bank.name, aliasMap) : r.bank.name;
      lines.push(`*Option ${i + 1}: ${bankTitle}*`);
      lines.push(`Loan ${fmtAed(r.loanAmountAed)} · ${r.input.tenureMonths / 12} years`);
      lines.push(`Rate: ${r.input.fixedRatePct}% fixed for ${r.input.fixedMonths} months, then ${r.input.followOnRatePct}%`);
      lines.push(`Monthly incl. insurance: ${fmtAed(r.first.total)}`);
      lines.push(`Total upfront: ${fmtAed(r.customerPaysAed)}`);
      lines.push('');
    });
    lines.push('Figures are approximate and subject to bank approval.');
    void navigator.clipboard?.writeText(lines.join('\n'));
    toast(hideBankNames ? 'Blind proposal copied for WhatsApp (bank names hidden).' : 'Proposal copied for WhatsApp.');
  };

  const schedRows = shownSchedule ? (monthly ? shownSchedule.schedule : null) : null;
  const yearRows = shownSchedule && !monthly ? yearlySummary(shownSchedule.schedule) : null;

  return (
    <div className="space-y-5 text-[var(--bw-ink)]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">3-bank UAE mortgage proposal</h2>
          <p className="text-xs text-[var(--bw-muted)]">
            Live Snapshot v{liveSnap.version} ({PROPOSAL_RATES_SOURCE}) · Follow-on rates use live 3M EIBOR {liveSnap.eibor.threeMonth.toFixed(4)}% ({liveSnap.eibor.asOfDate}). Every figure can be edited, hidden, or bank-masked before sending.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setHideBankNames((v) => !v)}
            className={`bw-btn text-xs min-h-[36px] ${hideBankNames ? 'bw-btn-primary' : 'bw-btn-outline'}`}
          >
            {hideBankNames ? <EyeOff size={14} /> : <Eye size={14} />}
            {hideBankNames ? 'Bank Names Hidden' : 'Hide Bank Names'}
          </button>
          <button
            type="button"
            disabled={!result.ready}
            onClick={() => openDocumentPreviewStudio(docPayload(), 'preview')}
            className="bw-btn bw-btn-primary text-xs min-h-[36px]"
          >
            <ShieldCheck size={14} /> Preview, Edit &amp; Send
          </button>
          <button type="button" disabled={!result.ready} onClick={copyWhatsApp} className="bw-btn bw-btn-outline text-xs min-h-[36px]">
            Copy WhatsApp
          </button>
          <button type="button" disabled={!result.ready} onClick={() => downloadWordDocument(docPayload())} className="bw-btn bw-btn-outline text-xs min-h-[36px]">
            Word
          </button>
          <button type="button" disabled={!result.ready} onClick={() => printBrandedDocument(docPayload())} className="bw-btn bw-btn-outline text-xs min-h-[36px]">
            PDF
          </button>
          <button type="button" disabled={!result.ready || exporting} onClick={() => void exportExcel()} className="bw-btn bw-btn-outline text-xs min-h-[36px]">
            {exporting ? 'Preparing…' : 'Excel'}
          </button>
        </div>
      </div>

      {hideBankNames && (
        <div className="rounded-2xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold-tint)] p-4 space-y-2.5">
          <div className="text-xs font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
            <EyeOff size={14} className="text-[var(--bw-primary)]" /> Blind Proposal Mode Active — Custom Bank Labels for Client Exports
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <label key={i} className="block text-[11px] font-semibold text-[var(--bw-muted)]">
                Option {i + 1} Client Label
                <input
                  value={bankAliases[i] ?? ''}
                  onChange={(e) => setBankAliases((prev) => prev.map((v, idx) => (idx === i ? e.target.value : v)))}
                  placeholder={`UAE Partner Bank ${String.fromCharCode(65 + i)}`}
                  className="mt-1 w-full h-8 px-2.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs font-semibold text-[var(--bw-ink)]"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {!result.ready && (
        <div role="alert" className="rounded-md border border-[var(--bw-danger-line)] bg-[var(--bw-danger-tint)] px-4 py-3 text-[13px] text-[var(--bw-danger)]">
          <div className="font-semibold mb-1">Fix these before sharing the proposal:</div>
          <ul className="list-disc ps-5 space-y-0.5">
            {result.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Permanent Lead Reference Banner when launched from Leads / Cold Calling */}
      {leadRef && (
        <div className="rounded-2xl border border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="bw-pill-ongoing">PERMANENT REF #</span>
            <span className="font-mono-num font-extrabold text-sm text-[var(--bw-ink)]">{leadRef}</span>
            <span className="text-[var(--bw-muted)]">· Same reference carries directly into Case Login &amp; exports</span>
          </div>
          <Link
            href={`/os/coordinator?create=1&ref=${encodeURIComponent(leadRef)}&name=${encodeURIComponent(clientName)}&price=${encodeURIComponent(String(propertyValueAed || 0))}`}
            className="bw-btn bw-btn-primary text-xs min-h-[32px] py-1 px-3"
          >
            Proceed to Case Login (Same Ref #) <ArrowRight size={13} />
          </Link>
        </div>
      )}

      {/* Client */}
      <section className="bw-card p-5">
        <h3 className="text-sm font-bold mb-3">Client and property</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Permanent Lead Ref # (optional)">
            <input value={leadRef} onChange={(e) => setLeadRef(e.target.value)} placeholder="e.g. BW-REF-2026-1001" className={`${input} font-mono-num`} />
          </Field>
          <Field label="Client name">
            <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Full name" className={input} />
          </Field>
          <Field label="Property value (AED)">
            <input type="number" min={0} value={showNum(propertyValueAed)} onChange={(e) => setPropertyValueAed(num(e.target.value))} className={`${input} font-mono-num`} />
          </Field>
          <Field label="Employment status">
            <select value={employment} onChange={(e) => changeEmployment(e.target.value as EmploymentStatus)} className={input}>
              {EMPLOYMENT_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
          <Field label="Residency (Auto-Syncs Employment)">
            <select value={residency} onChange={(e) => changeResidency(e.target.value as Residency)} className={input}>
              {RESIDENCY_OPTIONS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
          <Field label="Transaction type">
            <select value={transactionType} onChange={(e) => setTransactionType(e.target.value as TransactionType)} className={input}>
              {TRANSACTION_TYPES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
          <Field label="Emirate">
            <select value={emirate} onChange={(e) => setEmirate(e.target.value)} className={input}>
              {EMIRATES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
          <Field label="Mortgage type">
            <select value={mortgageType} onChange={(e) => changeMortgageType(e.target.value as 'Conventional' | 'Islamic')} className={input}>
              <option>Conventional</option>
              <option>Islamic</option>
            </select>
          </Field>
          <Field label="First property in UAE?">
            <select value={firstProperty ? 'Yes' : 'No'} onChange={(e) => setFirstProperty(e.target.value === 'Yes')} className={input}>
              <option>Yes</option>
              <option>No</option>
            </select>
          </Field>
        </div>
        <p className="mt-3 text-xs text-[var(--bw-muted)]">
          Maximum finance for this client: <strong className="text-[var(--bw-ink)]">{ltvCap}%</strong> ({fmtAed((propertyValueAed || 0) * (ltvCap / 100))}).{' '}
          <button type="button" onClick={fillMaxFinance} className="underline text-[var(--bw-primary)] cursor-pointer">
            Use {ltvCap}% for all banks
          </button>
        </p>
      </section>

      {/* Processing Fee % & UAE VAT Guide */}
      <section className="rounded-2xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold-tint)]/70 p-4 flex items-start gap-3">
        <div className="h-8 w-8 rounded-xl bg-[var(--bw-card)] border border-[var(--bw-gold-line)] flex items-center justify-center shrink-0 text-[var(--bw-gold-deep)]">
          <Info size={16} />
        </div>
        <div className="space-y-1 text-xs">
          <div className="font-bold text-[var(--bw-ink)]">
            What is Bank Processing Fee % &amp; UAE {fees.vatPct}% VAT? (Fully Customisable Per Bank)
          </div>
          <p className="text-[var(--bw-body)] leading-relaxed">
            <strong>Processing Fee %</strong> is the lender&apos;s one-time mortgage arrangement charge calculated on the <strong>approved loan amount</strong>{' '}
            (typically <strong>0.50% to 1.05%</strong> of loan, often with a bank minimum in AED such as AED 5,000–10,500, or a negotiated flat/waived fee).{' '}
            <strong>VAT ({fees.vatPct}%)</strong> is UAE Federal Tax Authority Value Added Tax levied on bank processing, valuation, trustee, and agency fees.
            Below, each bank column supports <strong>% of Loan</strong>, <strong>Custom Flat AED</strong>, or <strong>Waived (AED 0)</strong> plus{' '}
            <strong>+{fees.vatPct}% VAT</strong>, <strong>VAT Inclusive</strong>, or <strong>No VAT</strong> — and you can add a <strong>Custom Bank</strong> or custom extra fee lines.
          </p>
        </div>
      </section>

      {/* Comparison */}
      <section className="bw-card p-0 overflow-x-auto">
        <table className="w-full min-w-[780px] border-collapse">
          <colgroup>
            <col className="w-[22%]" />
            <col className="w-[26%]" />
            <col className="w-[26%]" />
            <col className="w-[26%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-[var(--bw-line-strong)]">
              <th className="py-3 px-3 text-start text-sm font-bold">Bank comparison</th>
              {options.map((_, i) => (
                <th key={i} className="py-3 px-3 text-start text-sm font-bold">
                  Option {i + 1}
                  {i === result.lowestIndex && <span className="ms-2 bw-pill-ongoing text-[10px]">Lowest monthly</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <SectionRow title="Bank and rate" />
            <Row
              label="Bank"
              hint="Bank and loan type, e.g. ENBD · STL or ENBD · NSTL"
              cells={options.map((o, i) => {
                const customCode = `CUSTOM_${i + 1}`;
                const isCustom = isCustomBankCode(o.bankCode);
                return (
                  <div key={i} className="space-y-1.5">
                    <select
                      value={isCustom ? customCode : o.bankCode ? bankProfileValue(o.bankCode, o.loanProfile) : ''}
                      onChange={(e) => {
                        const { bankCode, profile } = parseBankProfileValue(e.target.value);
                        resetOption(i, bankCode, profile ?? (isCustomBankCode(bankCode) ? o.loanProfile : defaultLoanProfile(employment)));
                      }}
                      className={cellInput}
                      aria-label={`Option ${i + 1} bank and loan type`}
                    >
                      <option value="">— None —</option>
                      {bankChoices.map((b) => (
                        <optgroup key={b.code} label={b.name}>
                          {bankDropdownProfiles(employment, b.code === o.bankCode ? o.loanProfile : undefined)
                            .filter((p) => b.profiles[p])
                            .map((p) => (
                              <option key={p} value={bankProfileValue(b.code, p)}>
                                {b.name} · {LOAN_PROFILE_SHORT[p]}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                      <option value={customCode}>+ Custom Bank (Manual Terms)</option>
                    </select>
                    {isCustom && (
                      <input
                        value={o.customBankName ?? ''}
                        onChange={(e) => updateOption(i, { customBankName: e.target.value })}
                        placeholder="Custom Bank / Lender Name"
                        className={`${cellInput} font-sans`}
                        aria-label={`Option ${i + 1} custom bank name`}
                      />
                    )}
                  </div>
                );
              })}
            />
            <Row
              label="Loan profile"
              cells={options.map((o, i) => {
                const bank = findBank(o.bankCode);
                const isCustom = isCustomBankCode(o.bankCode);
                return (
                  <select
                    key={i}
                    disabled={!bank && !isCustom}
                    value={o.loanProfile}
                    onChange={(e) => resetOption(i, o.bankCode, e.target.value as LoanProfile)}
                    className={cellInput}
                  >
                    {PROFILES.map((p) => (
                      <option key={p} value={p} disabled={bank && !isCustom ? !bank.profiles[p] : false}>
                        {LOAN_PROFILE_LABELS[p]}
                        {bank && !isCustom && !bank.profiles[p] ? ' (not offered)' : ''}
                      </option>
                    ))}
                  </select>
                );
              })}
            />
            <Row
              label="Finance %"
              hint={`Max ${ltvCap}%`}
              cells={options.map((o, i) => (
                <input key={i} type="number" step="1" min={0} max={ltvCap} value={showNum(o.financePct)} onChange={(e) => updateOption(i, { financePct: num(e.target.value) })} className={cellInput} />
              ))}
            />
            <Row label="Loan amount" cells={options.map((o) => (o.bankCode && o.financePct > 0 ? fmtAed(Math.round((propertyValueAed * o.financePct) / 100)) : '—'))} />
            <Row
              label="Tenure (months)"
              hint="Max 300"
              cells={options.map((o, i) => (
                <input key={i} type="number" step="12" min={12} max={300} value={showNum(o.tenureMonths)} onChange={(e) => updateOption(i, { tenureMonths: num(e.target.value) })} className={cellInput} />
              ))}
            />
            <Row
              label="Fixed rate %"
              cells={options.map((o, i) => (
                <input key={i} type="number" step="0.01" value={showNum(o.fixedRatePct)} placeholder="Enter rate" onChange={(e) => updateOption(i, { fixedRatePct: num(e.target.value) })} className={cellInput} />
              ))}
            />
            <Row
              label="Fixed period (months)"
              cells={options.map((o, i) => (
                <input key={i} type="number" step="12" min={0} value={showNum(o.fixedMonths)} onChange={(e) => updateOption(i, { fixedMonths: num(e.target.value) })} className={cellInput} />
              ))}
            />
            <Row
              label="Follow-on rate %"
              hint="Margin + EIBOR"
              cells={options.map((o, i) => (
                <input key={i} type="number" step="0.01" value={showNum(o.followOnRatePct)} placeholder="Enter rate" onChange={(e) => updateOption(i, { followOnRatePct: num(e.target.value) })} className={cellInput} />
              ))}
            />
            <Row
              label="Life insurance % p.a."
              hint="On outstanding loan"
              cells={options.map((o, i) => (
                <input key={i} type="number" step="0.0001" min={0} value={showNum(o.lifeInsurancePaPct)} onChange={(e) => updateOption(i, { lifeInsurancePaPct: num(e.target.value) })} className={cellInput} />
              ))}
            />
            <Row
              label="Property insurance % p.a."
              hint="On property value"
              cells={options.map((o, i) => (
                <input key={i} type="number" step="0.0001" min={0} value={showNum(o.propertyInsurancePaPct)} onChange={(e) => updateOption(i, { propertyInsurancePaPct: num(e.target.value) })} className={cellInput} />
              ))}
            />
            <Row
              label="Processing fee % + VAT"
              hint={`% of loan, Custom Flat AED, or Waived · VAT ${fees.vatPct}%`}
              cells={options.map((o, i) => {
                const mode: ProcessingFeeMode = o.processingFeeMode ?? 'percent';
                const vatMode: ProcessingFeeVatMode = o.processingFeeVatMode ?? 'add_vat';
                const res = results[i];
                return (
                  <div key={i} className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-1">
                      <select
                        value={mode}
                        onChange={(e) => updateOption(i, { processingFeeMode: e.target.value as ProcessingFeeMode })}
                        className={`${cellInput} font-sans text-[11.5px]`}
                        aria-label={`Option ${i + 1} processing fee mode`}
                      >
                        <option value="percent">% of Loan</option>
                        <option value="custom_flat">Custom Flat AED</option>
                        <option value="waived">Waived (AED 0)</option>
                      </select>
                      <select
                        value={vatMode}
                        disabled={mode === 'waived'}
                        onChange={(e) => updateOption(i, { processingFeeVatMode: e.target.value as ProcessingFeeVatMode })}
                        className={`${cellInput} font-sans text-[11.5px] disabled:opacity-50`}
                        aria-label={`Option ${i + 1} VAT treatment`}
                      >
                        <option value="add_vat">+{fees.vatPct}% VAT</option>
                        <option value="vat_inclusive">VAT Incl.</option>
                        <option value="no_vat">No VAT</option>
                      </select>
                    </div>

                    {mode === 'percent' && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="block">
                          <span className="block text-[10px] text-[var(--bw-muted)]">Fee %</span>
                          <input
                            type="number"
                            step="0.05"
                            min={0}
                            value={showNum(o.processingFeePct)}
                            onChange={(e) => updateOption(i, { processingFeePct: num(e.target.value) })}
                            className={cellInput}
                            aria-label="Processing fee %"
                          />
                        </label>
                        <label className="block">
                          <span className="block text-[10px] text-[var(--bw-muted)]">Min AED</span>
                          <input
                            type="number"
                            step="500"
                            min={0}
                            value={showNum(o.processingFeeMinAed)}
                            onChange={(e) => updateOption(i, { processingFeeMinAed: num(e.target.value) })}
                            className={cellInput}
                            aria-label="Processing fee minimum AED"
                          />
                        </label>
                      </div>
                    )}

                    {mode === 'custom_flat' && (
                      <label className="block">
                        <span className="block text-[10px] text-[var(--bw-muted)]">Custom Flat Fee (AED)</span>
                        <input
                          type="number"
                          step="250"
                          min={0}
                          value={showNum(o.processingFeeCustomAed ?? 0)}
                          onChange={(e) => updateOption(i, { processingFeeCustomAed: num(e.target.value) })}
                          className={cellInput}
                          aria-label="Custom flat processing fee AED"
                        />
                      </label>
                    )}

                    {res && (
                      <div className="rounded-md bg-[var(--bw-soft)] px-2 py-1 text-[10.5px] font-mono-num text-[var(--bw-body)]">
                        {mode === 'waived' ? (
                          <span className="font-bold text-[var(--bw-primary)]">Waived · AED 0.00</span>
                        ) : (
                          <>
                            Base {aed2(res.processingFeeBaseAed)} + VAT {aed2(res.processingFeeVatAed)} ={' '}
                            <strong className="text-[var(--bw-ink)]">{aed2(res.processingFeeAed)}</strong>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            />
            <Row
              label="Valuation fee (AED)"
              cells={options.map((o, i) => (
                <input key={i} type="number" step="25" min={0} value={showNum(o.valuationFeeAed)} onChange={(e) => updateOption(i, { valuationFeeAed: num(e.target.value) })} className={cellInput} />
              ))}
            />
            {result.outcomes.some((o) => o && !o.ok) && (
              <Row
                label="Missing"
                cells={result.outcomes.map((o, i) => (
                  <span key={i} className="text-[12px] text-[var(--bw-danger)]">
                    {o && !o.ok ? o.errors.join(' ') : ''}
                  </span>
                ))}
              />
            )}

            <SectionRow title="Monthly payment" />
            <Row label="EMI" cells={cells((r) => aed2(r.first.emi))} />
            <Row label="Life insurance" cells={cells((r) => aed2(r.first.lifeInsurance))} />
            <Row
              label="Property insurance"
              cells={cells((r) => (r.bank.propertyInsuranceFreeMonths > 0 ? `${aed2(r.first.propertyInsurance)} (free first ${r.bank.propertyInsuranceFreeMonths} months)` : aed2(r.first.propertyInsurance)))}
            />
            <Row label="Total monthly payment" strong cells={cells((r) => aed2(r.first.total))} />
            {otherLoanEmiAed > 0 && <Row label="Incl. other loan EMI" cells={cells((r) => aed2(r.withOtherLoan))} />}

            <SectionRow title="Upfront cost" />
            {costKeys.map((k) => (
              <Row
                key={k.key}
                label={k.label}
                cells={cells((r) => {
                  const l = r.costLines.find((x) => x.key === k.key);
                  return l ? (
                    <div>
                      {aed2(l.amountAed)}
                      <div className="text-[11px] text-[var(--bw-muted)]">{l.basis}</div>
                    </div>
                  ) : (
                    '—'
                  );
                })}
              />
            ))}
            <Row label="Total paid by customer" strong cells={cells((r) => aed2(r.customerPaysAed))} />
            <Row label="Paid by bank (loan)" cells={cells((r) => aed2(r.bankPaysAed))} />
            {purchase && <Row label="Total cost of property" hint="Price + all fees" cells={cells((r) => aed2(r.totalCostAed))} />}

            <SectionRow title="Bank terms as quoted" />
            <Row label="Rate terms" cells={cells((r) => <span className="whitespace-pre-line">{r.terms.rateTermsText || '—'}</span>)} />
            <Row label="Follow-on rate" cells={cells((r) => <span className="whitespace-pre-line">{r.terms.followOnText || '—'}</span>)} />
            <Row label="Life insurance" cells={cells((r) => r.bank.lifeInsuranceText || '—')} />
            <Row label="Property insurance" cells={cells((r) => r.bank.propertyInsuranceText || '—')} />
            <Row label="Early settlement" cells={cells((r) => r.bank.earlySettlementText || '—')} />
            <Row label="Partial payment" cells={cells((r) => r.bank.partialPaymentText || '—')} />
            <Row label="Locations" cells={cells((r) => r.bank.locationsText || '—')} />
          </tbody>
        </table>
      </section>

      {/* Fees and extras */}
      <section className="bw-card p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold mb-1">Fees, VAT &amp; Custom Options</h3>
          <p className="text-xs text-[var(--bw-muted)]">
            {purchase
              ? 'Purchase: down payment, DLD transfer and agency fee are included.'
              : 'Buyout / equity: no down payment, DLD transfer or agency fee.'}{' '}
            Set any fee to 0 to leave it out, or add custom extra fee lines below.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              ['dldPct', 'DLD transfer (% of value)', '0.5'],
              ['dldAdminAed', 'DLD transfer admin (AED)', '10'],
              ['agencyPct', 'Agency fee (% of value, + VAT)', '0.5'],
              ['mortgageRegistrationPct', 'Mortgage registration (% of loan)', '0.05'],
              ['mortgageRegistrationAdminAed', 'Mortgage registration admin (AED)', '10'],
              ['arrangementFeeAed', 'Mortgage arrangement fee (AED)', '500'],
              ['vatPct', 'UAE VAT % (editable)', '0.5'],
            ] as const
          ).map(([key, label, step]) => (
            <Field key={key} label={label}>
              <input
                type="number"
                min={0}
                step={step}
                value={showNum(fees[key])}
                onChange={(e) => setFees((f) => ({ ...f, [key]: Math.max(0, num(e.target.value) || 0) }))}
                className={`${input} font-mono-num`}
              />
            </Field>
          ))}
          <Field label="Trustee fee (AED, blank = DLD scale)">
            <input
              type="number"
              min={0}
              step="100"
              value={fees.trusteeFeeAed == null ? '' : String(fees.trusteeFeeAed)}
              placeholder={String(trusteeFeeForValue(propertyValueAed || 0))}
              onChange={(e) => setFees((f) => ({ ...f, trusteeFeeAed: e.target.value.trim() === '' ? null : Math.max(0, num(e.target.value) || 0) }))}
              className={`${input} font-mono-num`}
            />
          </Field>
          <Field label="Other loan EMI per month (AED)">
            <input type="number" min={0} value={showNum(otherLoanEmiAed)} onChange={(e) => setOtherLoanEmiAed(Math.max(0, num(e.target.value) || 0))} className={`${input} font-mono-num`} />
          </Field>
          <Field label="Part payment (AED)">
            <input type="number" min={0} step="10000" value={showNum(partPaymentAed)} onChange={(e) => setPartPaymentAed(Math.max(0, num(e.target.value) || 0))} className={`${input} font-mono-num`} />
          </Field>
          <Field label="Part payment in month">
            <input type="number" min={1} max={300} value={showNum(partPaymentMonth)} onChange={(e) => setPartPaymentMonth(num(e.target.value))} className={`${input} font-mono-num`} />
          </Field>
        </div>
        {partPaymentAed > 0 && <p className="text-xs text-[var(--bw-muted)]">A part payment lowers the EMI from the next month. Check each bank&apos;s partial payment fee above.</p>}

        {/* Custom Extra Fee Lines */}
        <div className="pt-3 border-t border-[var(--bw-line)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[var(--bw-ink)]">Custom Extra Fees (Optional)</div>
              <div className="text-[11px] text-[var(--bw-muted)]">
                Add any custom closing cost (NOC, conveyancing, developer admin, life policy setup, etc.) in AED, % of property, or % of loan — with or without VAT.
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => addCustomFeeLine({ label: 'Developer NOC Fee', mode: 'fixed', value: 1500, addVat: true })}
                className="bw-btn bw-btn-outline text-[11px] min-h-[30px] px-2.5 py-1"
              >
                + NOC Fee
              </button>
              <button
                type="button"
                onClick={() => addCustomFeeLine({ label: 'Conveyancing Fee', mode: 'fixed', value: 6000, addVat: true })}
                className="bw-btn bw-btn-outline text-[11px] min-h-[30px] px-2.5 py-1"
              >
                + Conveyancing
              </button>
              <button
                type="button"
                onClick={() => addCustomFeeLine()}
                className="bw-btn bw-btn-primary text-[11.5px] min-h-[32px] px-3 py-1"
              >
                <Plus size={13} /> Add Custom Fee
              </button>
            </div>
          </div>

          {(fees.customFees?.length ?? 0) > 0 && (
            <div className="space-y-2">
              {(fees.customFees ?? []).map((cf) => (
                <div
                  key={cf.id}
                  className="grid gap-2 sm:grid-cols-12 items-center rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/60 p-2.5"
                >
                  <div className="sm:col-span-4">
                    <input
                      value={cf.label}
                      onChange={(e) => updateCustomFeeLine(cf.id, { label: e.target.value })}
                      placeholder="Fee name (e.g. NOC Fee)"
                      className={cellInput}
                      aria-label="Custom fee label"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <select
                      value={cf.mode}
                      onChange={(e) => updateCustomFeeLine(cf.id, { mode: e.target.value as CustomProposalFeeLine['mode'] })}
                      className={`${cellInput} font-sans`}
                      aria-label="Custom fee basis"
                    >
                      <option value="fixed">Fixed AED</option>
                      <option value="pct_property">% of Property</option>
                      <option value="pct_loan">% of Loan</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      min={0}
                      step={cf.mode === 'fixed' ? '100' : '0.05'}
                      value={showNum(cf.value)}
                      onChange={(e) => updateCustomFeeLine(cf.id, { value: Math.max(0, num(e.target.value) || 0) })}
                      className={cellInput}
                      aria-label="Custom fee value"
                    />
                  </div>
                  <label className="sm:col-span-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--bw-body)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={cf.addVat}
                      onChange={(e) => updateCustomFeeLine(cf.id, { addVat: e.target.checked })}
                    />
                    +{fees.vatPct}% VAT
                  </label>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeCustomFeeLine(cf.id)}
                      className="h-8 w-8 rounded-lg border border-[var(--bw-danger-line)] bg-[var(--bw-danger-tint)] text-[var(--bw-danger)] inline-flex items-center justify-center cursor-pointer"
                      aria-label="Remove custom fee"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Optional Long-Term Tenure Breakdown (hidden by default — shown only if needed) */}
        <div className="pt-3 border-t border-[var(--bw-line)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[var(--bw-ink)]">Optional tenure figures (only if needed)</div>
              <div className="text-[11px] text-[var(--bw-muted)]">
                Post-fixed period payment &amp; total interest over full tenure are hidden by default and only included in exports when enabled.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowLongTermSummary((v) => !v)}
              className={`bw-btn text-xs min-h-[34px] px-3.5 py-1.5 ${showLongTermSummary ? 'bw-btn-primary' : 'bw-btn-outline'}`}
            >
              {showLongTermSummary ? <EyeOff size={13} /> : <Eye size={13} />}
              {showLongTermSummary ? 'Hide After Fixed Period & Total Interest' : 'Show After Fixed Period & Total Interest'}
            </button>
          </div>

          {showLongTermSummary && (
            <div className="overflow-x-auto rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50">
              <table className="w-full min-w-[680px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--bw-line)] text-xs text-[var(--bw-muted)]">
                    <th className="py-2 px-3 text-start font-semibold w-[22%]">Long-term metric</th>
                    {options.map((o, i) => {
                      const r = results[i];
                      return (
                        <th key={i} className="py-2 px-3 text-start font-semibold w-[26%]">
                          Option {i + 1}{r ? `: ${hideBankNames ? bankAliases[i] || `UAE Partner Bank ${String.fromCharCode(65 + i)}` : r.bank.name}` : ''}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  <Row
                    label="After fixed period"
                    hint="At follow-on rate"
                    cells={cells((r) => (r.afterFixed ? `${aed2(r.afterFixed.total)} from month ${r.afterFixed.month}` : 'Fixed for full tenure'))}
                  />
                  <Row
                    label="Total interest over tenure"
                    hint="Full loan term"
                    strong
                    cells={cells((r) => fmtAed(r.totals.interest))}
                  />
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Schedule */}
        <section className="bw-card p-5 lg:col-span-2 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-bold">Repayment schedule</h3>
            <div className="flex gap-2">
              <select value={scheduleIdx} onChange={(e) => setScheduleIdx(Number(e.target.value))} className="h-8 px-2 rounded-md border border-[var(--bw-line-strong)] bg-[var(--bw-card,white)] text-xs">
                {results.map((r, i) => (
                  <option key={i} value={i} disabled={!r}>
                    Option {i + 1}
                    {r ? `: ${r.bank.name}` : ''}
                  </option>
                ))}
              </select>
              <select value={monthly ? 'm' : 'y'} onChange={(e) => setMonthly(e.target.value === 'm')} className="h-8 px-2 rounded-md border border-[var(--bw-line-strong)] bg-[var(--bw-card,white)] text-xs">
                <option value="y">By year</option>
                <option value="m">By month</option>
              </select>
            </div>
          </div>
          {!shownSchedule ? (
            <p className="text-xs text-[var(--bw-muted)]">Complete at least one option to see the schedule.</p>
          ) : (
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full min-w-[560px] text-xs font-mono-num">
                <thead className="sticky top-0 bg-[var(--bw-card,white)]">
                  <tr className="border-b border-[var(--bw-line-strong)] text-[var(--bw-muted)] font-sans">
                    <th className="py-2 px-2 text-start">{monthly ? 'Month' : 'Year'}</th>
                    {monthly && <th className="py-2 px-2 text-end">Rate</th>}
                    <th className="py-2 px-2 text-end">{monthly ? 'EMI' : 'Paid'}</th>
                    <th className="py-2 px-2 text-end">Interest</th>
                    <th className="py-2 px-2 text-end">Principal</th>
                    <th className="py-2 px-2 text-end">Insurance</th>
                    <th className="py-2 px-2 text-end">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {schedRows?.map((r) => (
                    <tr key={r.month} className="border-b border-[var(--bw-line)]">
                      <td className="py-1.5 px-2">{r.month}</td>
                      <td className="py-1.5 px-2 text-end">{r.ratePct}%</td>
                      <td className="py-1.5 px-2 text-end">{fmtAed(r.emi + r.partPayment)}</td>
                      <td className="py-1.5 px-2 text-end">{fmtAed(r.interest)}</td>
                      <td className="py-1.5 px-2 text-end">{fmtAed(r.principal + r.partPayment)}</td>
                      <td className="py-1.5 px-2 text-end">{fmtAed(r.lifeInsurance + r.propertyInsurance)}</td>
                      <td className="py-1.5 px-2 text-end">{fmtAed(r.closingBalance)}</td>
                    </tr>
                  ))}
                  {yearRows?.map((r) => (
                    <tr key={r.year} className="border-b border-[var(--bw-line)]">
                      <td className="py-1.5 px-2">{r.year}</td>
                      <td className="py-1.5 px-2 text-end">{fmtAed(r.paid)}</td>
                      <td className="py-1.5 px-2 text-end">{fmtAed(r.interest)}</td>
                      <td className="py-1.5 px-2 text-end">{fmtAed(r.principal)}</td>
                      <td className="py-1.5 px-2 text-end">{fmtAed(r.insurance)}</td>
                      <td className="py-1.5 px-2 text-end">{fmtAed(r.closingBalance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Documents */}
        <section className="bw-card p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold mb-1">Documents required</h3>
            <p className="text-xs text-[var(--bw-muted)]">{employment}</p>
          </div>
          <ol className="list-decimal ps-5 space-y-1 text-[13px] text-[var(--bw-body)]">
            {docs.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ol>
          <div className="pt-2 border-t border-[var(--bw-line)] flex flex-wrap gap-2">
            <a href="/os/utilities" className="bw-btn bw-btn-outline text-[11.5px] min-h-[32px] px-3 py-1">
              Open Salaried / Self-Employed KYC Form
            </a>
          </div>
          <p className="text-[11px] text-[var(--bw-muted)]">
            Figures are approximate and subject to each lender&apos;s terms. Processing and valuation fees depend on the lender finally chosen.
          </p>
        </section>
      </div>
    </div>
  );
}
