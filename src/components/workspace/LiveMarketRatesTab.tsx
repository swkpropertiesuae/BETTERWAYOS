'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Globe,
  Landmark,
  Mail,
  Printer,
  RefreshCw,
  ShieldCheck,
  Upload,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { StatusPill } from '@/components/os/UiKit';
import { invalidateApiCache } from '@/lib/client-cache';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import {
  EXTRA_PANEL_BANK_RATES,
  computeLiveFollowOnRate,
  type BankRateDiffItem,
  type LiveRatesSnapshot,
  type PendingRateDraft,
  type RatesAutoSyncConfig,
  type ResolvedLiveBank,
} from '@/lib/domain/live-rates';
import type { LoanProfile } from '@/lib/domain/proposal-rates';
import { useLiveRates } from '@/lib/rates/use-live-rates';
import { openDocumentPreviewStudio } from '@/lib/workspace/exporters';

const inp =
  'w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs font-mono-num text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]';
const sel =
  'w-full h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]';

type SyncPanelTab = 'eibor' | 'bank_editor' | 'excel_sheet' | 'rm_circular';

interface SheetPreviewState {
  sourceLabel: string;
  rowsProcessed: number;
  parsedOverridesCount: number;
  diffs: BankRateDiffItem[];
  warnings: string[];
  mode: 'file' | 'google_sheet' | 'circular';
  file?: File;
  googleSheetCsvUrl?: string;
  circularText?: string;
}

export function LiveMarketRatesTab() {
  const { user, toast } = useOs();
  const { snapshot, history, banks, autoSyncConfig, pendingDrafts, applyUpdate, reload } = useLiveRates();

  const [activeTab, setActiveTab] = useState<SyncPanelTab>('eibor');
  const [filterType, setFilterType] = useState<'all' | 'islamic' | 'conventional'>('all');
  const [expandedBankCode, setExpandedBankCode] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [savingRate, setSavingRate] = useState(false);
  const [lastSyncNote, setLastSyncNote] = useState<string | null>(null);

  // Full-Conditions Single Bank Editor
  const [ovBank, setOvBank] = useState('ENBD');
  const [ovProfile, setOvProfile] = useState<LoanProfile>('STL');
  const [ovRate, setOvRate] = useState('3.89');
  const [ovFixedMonths, setOvFixedMonths] = useState('36');
  const [ovMargin, setOvMargin] = useState('1.99');
  const [ovEiborTenor, setOvEiborTenor] = useState('3');
  const [ovFloor, setOvFloor] = useState('');
  const [ovPfPct, setOvPfPct] = useState('0.50');
  const [ovValFee, setOvValFee] = useState('');
  const [ovLifeIns, setOvLifeIns] = useState('');
  const [ovPropIns, setOvPropIns] = useState('');
  const [ovMinSalary, setOvMinSalary] = useState('');
  const [ovMaxLtv, setOvMaxLtv] = useState('');
  const [ovEarlySettle, setOvEarlySettle] = useState('');
  const [ovPartialPay, setOvPartialPay] = useState('');
  const [ovCircularRef, setOvCircularRef] = useState('');
  const [ovNote, setOvNote] = useState('');

  // Complete 6-Tenor EIBOR Form
  const [eiborDate, setEiborDate] = useState(snapshot.eibor.asOfDate);
  const [eiborBase, setEiborBase] = useState(String(snapshot.eibor.baseRatePct));
  const [eiborOn, setEiborOn] = useState(String(snapshot.eibor.overnight));
  const [eibor1w, setEibor1w] = useState(String(snapshot.eibor.oneWeek ?? EIBOR_SNAPSHOT.latest.oneWeek));
  const [eibor1m, setEibor1m] = useState(String(snapshot.eibor.oneMonth));
  const [eibor3m, setEibor3m] = useState(String(snapshot.eibor.threeMonth));
  const [eibor6m, setEibor6m] = useState(String(snapshot.eibor.sixMonth));
  const [eibor1y, setEibor1y] = useState(String(snapshot.eibor.oneYear));

  // Google Sheet + Excel + RM Circular state
  const [sheetUrl, setSheetUrl] = useState(autoSyncConfig?.googleSheetCsvUrl || '');
  const [circularSource, setCircularSource] = useState('Bank RM Rate Circular');
  const [circularText, setCircularText] = useState('');
  const [sheetPreview, setSheetPreview] = useState<SheetPreviewState | null>(null);

  useEffect(() => {
    setEiborDate(snapshot.eibor.asOfDate);
    setEiborBase(String(snapshot.eibor.baseRatePct));
    setEiborOn(String(snapshot.eibor.overnight));
    setEibor1w(String(snapshot.eibor.oneWeek ?? EIBOR_SNAPSHOT.latest.oneWeek));
    setEibor1m(String(snapshot.eibor.oneMonth));
    setEibor3m(String(snapshot.eibor.threeMonth));
    setEibor6m(String(snapshot.eibor.sixMonth));
    setEibor1y(String(snapshot.eibor.oneYear));
  }, [
    snapshot.snapshotId,
    snapshot.eibor.asOfDate,
    snapshot.eibor.baseRatePct,
    snapshot.eibor.overnight,
    snapshot.eibor.oneWeek,
    snapshot.eibor.oneMonth,
    snapshot.eibor.threeMonth,
    snapshot.eibor.sixMonth,
    snapshot.eibor.oneYear,
  ]);

  useEffect(() => {
    if (autoSyncConfig?.googleSheetCsvUrl !== undefined) {
      setSheetUrl(autoSyncConfig.googleSheetCsvUrl);
    }
  }, [autoSyncConfig?.googleSheetCsvUrl]);

  const canPublish =
    (user?.role === 'OWNER' || user?.role === 'OFFICE_ADMIN' || user?.role === 'OPERATIONS_MANAGER') &&
    !user?.isDemoAccount;

  const hydrateFromResponse = (d: {
    snapshot?: LiveRatesSnapshot;
    history?: LiveRatesSnapshot[];
    banks?: ResolvedLiveBank[];
    autoSyncConfig?: RatesAutoSyncConfig;
    pendingDrafts?: PendingRateDraft[];
  }) => {
    if (!d.snapshot) return;
    invalidateApiCache('/api/v1/dashboard/overview');
    applyUpdate({
      snapshot: d.snapshot,
      history: Array.isArray(d.history) ? d.history : [d.snapshot],
      banks: Array.isArray(d.banks) ? d.banks : banks,
      extraBanks: EXTRA_PANEL_BANK_RATES,
      autoSyncConfig: d.autoSyncConfig ?? autoSyncConfig,
      pendingDrafts: d.pendingDrafts ?? pendingDrafts,
    });
    setEiborDate(d.snapshot.eibor.asOfDate);
    setEiborBase(String(d.snapshot.eibor.baseRatePct));
    setEiborOn(String(d.snapshot.eibor.overnight));
    setEibor1w(String(d.snapshot.eibor.oneWeek ?? EIBOR_SNAPSHOT.latest.oneWeek));
    setEibor1m(String(d.snapshot.eibor.oneMonth));
    setEibor3m(String(d.snapshot.eibor.threeMonth));
    setEibor6m(String(d.snapshot.eibor.sixMonth));
    setEibor1y(String(d.snapshot.eibor.oneYear));
    if (d.autoSyncConfig?.googleSheetCsvUrl !== undefined) {
      setSheetUrl(d.autoSyncConfig.googleSheetCsvUrl);
    }
  };

  const prefillBankEditor = (bankCode: string, profile: LoanProfile) => {
    setOvBank(bankCode);
    setOvProfile(profile);
    const b = banks.find((x) => x.code === bankCode);
    const p = b?.profiles[profile];
    if (b && p) {
      setOvRate(p.fixedRatePct != null ? String(p.fixedRatePct) : '');
      setOvFixedMonths(p.fixedMonths != null ? String(p.fixedMonths) : '36');
      setOvMargin(p.followOnMarginPct != null ? String(p.followOnMarginPct) : '');
      setOvEiborTenor(String(p.followOnEiborMonths || 3));
      setOvFloor(p.floorRatePct != null ? String(p.floorRatePct) : '');
      setOvPfPct(String(p.processingFeePct ?? 0));
      setOvValFee(String(b.valuationFeeAed));
      setOvLifeIns(String(b.lifeInsurancePaPct));
      setOvPropIns(String(b.propertyInsurancePaPct));
      setOvMinSalary(p.minSalaryAed != null ? String(p.minSalaryAed) : '');
      setOvMaxLtv(p.maxLtvPct != null ? String(p.maxLtvPct) : '');
      setOvEarlySettle(b.earlySettlementText);
      setOvPartialPay(b.partialPaymentText);
      setOvCircularRef(p.circularRef || '');
    }
  };

  const syncLiveAll = async () => {
    setSyncingAll(true);
    setLastSyncNote(null);
    try {
      const r = await fetch('/api/v1/rates/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_live_all' }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(d.error || 'Could not sync live market rates', 'err');
        return;
      }
      hydrateFromResponse(d);
      const summary = d.message
        ? d.message
        : d.liveSynced
          ? `Synced Snapshot v${d.snapshot?.version} (${d.snapshot?.source})`
          : 'Retained verified CBUAE snapshot.';
      setLastSyncNote(summary);
      toast(summary);
    } finally {
      setSyncingAll(false);
    }
  };

  const publishEibor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRate(true);
    try {
      const r = await fetch('/api/v1/rates/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_eibor',
          eibor: {
            asOfDate: eiborDate || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()),
            baseRatePct: Number(eiborBase),
            overnight: Number(eiborOn),
            oneWeek: Number(eibor1w),
            oneMonth: Number(eibor1m),
            threeMonth: Number(eibor3m),
            sixMonth: Number(eibor6m),
            oneYear: Number(eibor1y),
          },
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(d.error || 'Could not publish EIBOR update', 'err');
        return;
      }
      hydrateFromResponse(d);
      toast(`Published EIBOR v${d.snapshot.version} (3M: ${d.snapshot.eibor.threeMonth}%) — all variable follow-on rates recalculated live.`);
    } finally {
      setSavingRate(false);
    }
  };

  const publishBankRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRate(true);
    try {
      const r = await fetch('/api/v1/rates/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_bank_rate',
          override: {
            bankCode: ovBank,
            profile: ovProfile,
            fixedRatePct: ovRate.trim() ? Number(ovRate) : undefined,
            fixedMonths: ovFixedMonths.trim() ? Number(ovFixedMonths) : undefined,
            followOnMarginPct: ovMargin.trim() ? Number(ovMargin) : undefined,
            followOnEiborMonths: Number(ovEiborTenor) || 3,
            floorRatePct: ovFloor.trim() ? Number(ovFloor) : undefined,
            processingFeePct: ovPfPct.trim() ? Number(ovPfPct) : undefined,
            valuationFeeAed: ovValFee.trim() ? Number(ovValFee) : undefined,
            lifeInsurancePaPct: ovLifeIns.trim() ? Number(ovLifeIns) : undefined,
            propertyInsurancePaPct: ovPropIns.trim() ? Number(ovPropIns) : undefined,
            minSalaryAed: ovMinSalary.trim() ? Number(ovMinSalary) : undefined,
            maxLtvPct: ovMaxLtv.trim() ? Number(ovMaxLtv) : undefined,
            earlySettlementText: ovEarlySettle.trim() || undefined,
            partialPaymentText: ovPartialPay.trim() || undefined,
            circularRef: ovCircularRef.trim() || undefined,
            note: ovNote.trim() || undefined,
          },
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(d.error || 'Could not publish bank condition update', 'err');
        return;
      }
      hydrateFromResponse(d);
      setOvNote('');
      toast(`Published ${ovBank} ${ovProfile} full conditions (Snapshot v${d.snapshot.version}) — past deals untouched.`);
    } finally {
      setSavingRate(false);
    }
  };

  const handleExcelUpload = async (file: File) => {
    setSavingRate(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mode', 'preview');
      const r = await fetch('/api/v1/rates/sync-sheet', { method: 'POST', body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(d.error || 'Could not parse Excel/CSV file', 'err');
        return;
      }
      setSheetPreview({
        sourceLabel: d.sourceLabel,
        rowsProcessed: d.rowsProcessed,
        parsedOverridesCount: d.parsedOverridesCount,
        diffs: d.diffs ?? [],
        warnings: d.warnings ?? [],
        mode: 'file',
        file,
      });
      toast(`Parsed ${d.parsedOverridesCount} bank rows (${(d.diffs ?? []).length} changed fields) — review diff below.`);
    } finally {
      setSavingRate(false);
    }
  };

  const handleGoogleSheetPreview = async () => {
    if (!sheetUrl.trim()) {
      toast('Paste a Google Sheets URL first.', 'err');
      return;
    }
    setSavingRate(true);
    try {
      const r = await fetch('/api/v1/rates/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ googleSheetCsvUrl: sheetUrl.trim(), mode: 'preview', saveUrl: true }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(d.error || 'Google Sheet sync failed', 'err');
        return;
      }
      setSheetPreview({
        sourceLabel: d.sourceLabel,
        rowsProcessed: d.rowsProcessed,
        parsedOverridesCount: d.parsedOverridesCount,
        diffs: d.diffs ?? [],
        warnings: d.warnings ?? [],
        mode: 'google_sheet',
        googleSheetCsvUrl: sheetUrl.trim(),
      });
      toast(`Connected Google Sheet: ${d.parsedOverridesCount} rows parsed (${(d.diffs ?? []).length} updates found).`);
    } finally {
      setSavingRate(false);
    }
  };

  const saveGoogleSheetUrlOnly = async () => {
    setSavingRate(true);
    try {
      const r = await fetch('/api/v1/rates/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save_autosync_config', googleSheetCsvUrl: sheetUrl.trim() }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(d.error || 'Could not save Google Sheet URL', 'err');
        return;
      }
      hydrateFromResponse(d);
      toast('Saved Google Sheet URL for automated daily 12:30 PM & 2:00 PM Dubai GST sync.');
    } finally {
      setSavingRate(false);
    }
  };

  const previewRmCircular = async () => {
    if (!circularText.trim()) {
      toast('Paste a bank RM rate circular or email snippet first.', 'err');
      return;
    }
    setSavingRate(true);
    try {
      const r = await fetch('/api/v1/rates/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          circularText: circularText.trim(),
          sourceLabel: circularSource.trim() || 'Bank RM Rate Circular',
          mode: 'preview',
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(d.error || 'Could not parse circular text', 'err');
        return;
      }
      setSheetPreview({
        sourceLabel: d.sourceLabel,
        rowsProcessed: d.rowsProcessed,
        parsedOverridesCount: d.parsedOverridesCount,
        diffs: d.diffs ?? [],
        warnings: d.warnings ?? [],
        mode: 'circular',
        circularText: circularText.trim(),
      });
      toast(`Extracted ${d.parsedOverridesCount} bank updates — review Side-by-Side Diff before publishing.`);
    } finally {
      setSavingRate(false);
    }
  };

  const queueCircularForApproval = async () => {
    if (!circularText.trim()) return;
    setSavingRate(true);
    try {
      const r = await fetch('/api/v1/rates/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_circular_draft',
          circularText: circularText.trim(),
          sourceLabel: circularSource.trim() || 'Bank RM Rate Circular',
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(d.error || 'Could not queue draft', 'err');
        return;
      }
      hydrateFromResponse(d);
      setCircularText('');
      setSheetPreview(null);
      toast(`Queued Draft ${d.draft?.id} for 1-click Owner/Ops approval.`);
    } finally {
      setSavingRate(false);
    }
  };

  const publishPreviewedChanges = async () => {
    if (!sheetPreview) return;
    setSavingRate(true);
    try {
      let r: Response;
      if (sheetPreview.mode === 'file' && sheetPreview.file) {
        const fd = new FormData();
        fd.append('file', sheetPreview.file);
        fd.append('mode', 'publish');
        r = await fetch('/api/v1/rates/sync-sheet', { method: 'POST', body: fd });
      } else if (sheetPreview.mode === 'google_sheet') {
        r = await fetch('/api/v1/rates/sync-sheet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            googleSheetCsvUrl: sheetPreview.googleSheetCsvUrl,
            mode: 'publish',
            saveUrl: true,
          }),
        });
      } else {
        r = await fetch('/api/v1/rates/sync-sheet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            circularText: sheetPreview.circularText,
            sourceLabel: sheetPreview.sourceLabel,
            mode: 'publish',
          }),
        });
      }
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(d.error || 'Failed to publish imported rates', 'err');
        return;
      }
      hydrateFromResponse(d);
      setSheetPreview(null);
      setCircularText('');
      toast(`Published Live Snapshot v${d.snapshot?.version} — website, calculators & proposals updated immediately.`);
    } finally {
      setSavingRate(false);
    }
  };

  const decideDraft = async (draftId: string, action: 'approve_draft' | 'reject_draft') => {
    setSavingRate(true);
    try {
      const r = await fetch('/api/v1/rates/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, draftId }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(d.error || 'Could not update draft', 'err');
        return;
      }
      hydrateFromResponse(d);
      toast(action === 'approve_draft' ? `Approved & published Snapshot v${d.snapshot?.version}.` : 'Draft rejected.');
    } finally {
      setSavingRate(false);
    }
  };

  const filteredBanks = useMemo(
    () =>
      banks.filter((b) =>
        filterType === 'all' ? true : filterType === 'islamic' ? b.islamic : !b.islamic,
      ),
    [banks, filterType],
  );

  const exportRateSheet = () => {
    openDocumentPreviewStudio(
      {
        filename: `Betterway_Updated_UAE_Bank_Rates_v${snapshot.version}`,
        badge: `LIVE UAE BANK RATES & EIBOR · SNAPSHOT v${snapshot.version}`,
        title: 'UAE Mortgage Partner Bank Rates, Conditions & Live EIBOR Sheet',
        subtitle: `Effective ${snapshot.eibor.asOfDate} · 3M EIBOR ${snapshot.eibor.threeMonth.toFixed(5)}% · Base Rate ${snapshot.eibor.baseRatePct.toFixed(2)}%`,
        sealedBy: user?.name || 'Betterway Mortgages LLC',
        metaPairs: [
          { label: 'Snapshot Version', value: `v${snapshot.version} (${snapshot.snapshotId})` },
          { label: 'CBUAE Base Rate', value: `${snapshot.eibor.baseRatePct.toFixed(2)}%` },
          {
            label: 'CBUAE EIBOR (O/N · 1W · 1M · 3M · 6M · 1Y)',
            value: `${snapshot.eibor.overnight.toFixed(4)}% · ${(snapshot.eibor.oneWeek ?? EIBOR_SNAPSHOT.latest.oneWeek).toFixed(4)}% · ${snapshot.eibor.oneMonth.toFixed(4)}% · ${snapshot.eibor.threeMonth.toFixed(4)}% · ${snapshot.eibor.sixMonth.toFixed(4)}% · ${snapshot.eibor.oneYear.toFixed(4)}%`,
          },
          {
            label: 'Live FX (1 AED)',
            value: `USD ${snapshot.fxPerAed.USD.toFixed(4)} · EUR ${snapshot.fxPerAed.EUR.toFixed(4)} · GBP ${snapshot.fxPerAed.GBP.toFixed(4)} · INR ${snapshot.fxPerAed.INR.toFixed(2)}`,
          },
        ],
        sections: [
          {
            heading: '12 Core UAE Panel Banks (Fixed + Live EIBOR Follow-On + All Conditions)',
            rows: filteredBanks.map((b) => ({
              label: `${b.name} (${b.islamic ? 'Islamic' : 'Conventional'})`,
              value: `STL ${b.profiles.STL?.fixedRatePct ?? '—'}% (Var ${b.profiles.STL?.liveFollowOnRatePct ?? '—'}%) · NSTL ${b.profiles.NSTL?.fixedRatePct ?? '—'}% · SE ${b.profiles.SE_FULL?.fixedRatePct ?? '—'}% · NR ${b.profiles.NR?.fixedRatePct ?? 'N/A'}% · PF ${b.profiles.STL?.processingFeePct ?? 0}% · Val AED ${b.valuationFeeAed.toLocaleString()} · Life ${b.lifeInsurancePaPct}% · Prop ${b.propertyInsurancePaPct}%`,
            })),
          },
          {
            heading: 'International Panel Banks (RATES ONLY Sheet)',
            rows: EXTRA_PANEL_BANK_RATES.map((eb) => {
              const liveVar = computeLiveFollowOnRate(eb.followOnMarginPct, eb.followOnEiborMonths, snapshot.eibor);
              return {
                label: eb.name,
                value: `STL/NSTL/SE: ${eb.stlRate} · Live Follow-On: ${liveVar != null ? `${liveVar.toFixed(2)}%` : '—'} · ${eb.valuationText}`,
              };
            }),
          },
        ],
      },
      'preview',
    );
  };

  return (
    <div className="space-y-5 text-[var(--bw-ink)]">
      {/* All 6 Live CBUAE EIBOR Tenors + Base Rate + FX Strip */}
      <section className="bw-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-extrabold flex items-center gap-2">
                <ShieldCheck size={16} className="text-[var(--bw-primary)]" /> Live CBUAE EIBOR &amp; UAE Bank Rates Control Center
              </h2>
              <StatusPill label={`Snapshot v${snapshot.version}`} tone="emerald" />
              <StatusPill label={`Fixing ${snapshot.eibor.asOfDate}`} tone="gold" />
            </div>
            <p className="text-xs text-[var(--bw-muted)] mt-1 max-w-3xl leading-relaxed">
              Automated weekday sync runs at <strong>12:30 PM &amp; 2:00 PM Dubai GST (Mon–Fri)</strong> after CBUAE publishes EIBOR (~12:15 PM GST), plus automatic self-healing live refresh whenever a new fixing is out. Every bank&apos;s variable follow-on rate (<code>Margin + Live 1M/3M/6M EIBOR</code>) recalculates automatically across Calculators, Proposals, Marquee, Mobile App, and <code>betterwaymortgages.ae</code> — while old/submitted cases stay frozen at their original quoted snapshot forever.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canPublish && (
              <button
                type="button"
                disabled={syncingAll}
                onClick={() => void syncLiveAll()}
                className="bw-btn bw-btn-primary text-xs min-h-[36px]"
              >
                <RefreshCw size={13} /> {syncingAll ? 'Syncing Live EIBOR + FX…' : 'Sync Live EIBOR + FX Now'}
              </button>
            )}
            <a
              href="/api/v1/rates/template"
              className="bw-btn bw-btn-outline text-xs min-h-[36px] no-underline"
            >
              <Download size={13} /> Master Excel (.xlsx)
            </a>
            <button type="button" onClick={exportRateSheet} className="bw-btn bw-btn-outline text-xs min-h-[36px]">
              <Printer size={13} /> Branded PDF Sheet
            </button>
          </div>
        </div>

        {/* 6 Official EIBOR Tenors + Base Rate + FX */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          {[
            { label: 'O/N EIBOR', val: `${snapshot.eibor.overnight.toFixed(4)}%`, sub: 'Overnight', accent: false },
            { label: '1W EIBOR', val: `${(snapshot.eibor.oneWeek ?? EIBOR_SNAPSHOT.latest.oneWeek).toFixed(4)}%`, sub: '1 Week', accent: false },
            { label: '1M EIBOR', val: `${snapshot.eibor.oneMonth.toFixed(4)}%`, sub: 'ENBD / ADIB', accent: false },
            { label: '3M EIBOR', val: `${snapshot.eibor.threeMonth.toFixed(5)}%`, sub: 'Primary Benchmark', accent: true },
            { label: '6M EIBOR', val: `${snapshot.eibor.sixMonth.toFixed(4)}%`, sub: '6-Month Reset', accent: false },
            { label: '1Y EIBOR', val: `${snapshot.eibor.oneYear.toFixed(4)}%`, sub: '12-Month Reset', accent: false },
            { label: 'CBUAE Base', val: `${snapshot.eibor.baseRatePct.toFixed(2)}%`, sub: 'ODF Policy Rate', accent: false },
            { label: 'USD / AED', val: (1 / snapshot.fxPerAed.USD).toFixed(4), sub: `EUR ${(1 / snapshot.fxPerAed.EUR).toFixed(2)} · GBP ${(1 / snapshot.fxPerAed.GBP).toFixed(2)}`, accent: false },
          ].map((k) => (
            <div
              key={k.label}
              className={`rounded-xl border p-3 ${
                k.accent
                  ? 'border-[var(--bw-primary)] bg-[var(--bw-primary-tint)]'
                  : 'border-[var(--bw-line)] bg-[var(--bw-soft)]'
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">{k.label}</div>
              <div className={`text-sm sm:text-base font-extrabold font-mono-num mt-0.5 ${k.accent ? 'text-[var(--bw-primary)]' : 'text-[var(--bw-ink)]'}`}>
                {k.val}
              </div>
              <div className="text-[10px] text-[var(--bw-muted)] truncate">{k.sub}</div>
            </div>
          ))}
        </div>

        {(lastSyncNote || autoSyncConfig?.lastAutoSyncStatus) && (
          <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3.5 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Sync Status:</strong> {lastSyncNote || autoSyncConfig?.lastAutoSyncStatus}
            </span>
            <span className="font-mono-num text-[var(--bw-muted)]">
              Cron: {autoSyncConfig?.dailyCronDubaiGst || '12:30 PM & 2:00 PM Dubai GST (Mon–Fri) + Auto-Fresh'} · Public Feed: <code>/api/v1/public/rates</code>
            </span>
          </div>
        )}
      </section>

      {/* Pending Bank RM Circular Approval Queue */}
      {pendingDrafts && pendingDrafts.length > 0 && (
        <section className="bw-card p-5 border-[var(--bw-gold)]/50 bg-[var(--bw-gold-tint)]/30 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold">Pending Bank RM Rate Circulars Awaiting Approval ({pendingDrafts.length})</h3>
            <StatusPill label="Side-by-Side Verified" tone="gold" />
          </div>
          <div className="space-y-2.5">
            {pendingDrafts.map((d) => (
              <div key={d.id} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="font-bold">
                    {d.sourceLabel} <span className="font-mono-num text-[11px] text-[var(--bw-muted)]">({d.id})</span>
                  </div>
                  <div className="text-[11px] text-[var(--bw-muted)]">
                    Submitted by {d.submittedBy} · {d.changes.length} bank condition update(s):{' '}
                    {d.changes.map((c) => `${c.bankCode} ${c.profile}${c.fixedRatePct ? ` @ ${c.fixedRatePct}%` : ''}`).join(', ')}
                  </div>
                </div>
                {canPublish && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={savingRate}
                      onClick={() => void decideDraft(d.id, 'approve_draft')}
                      className="bw-btn bw-btn-primary text-xs min-h-[34px]"
                    >
                      Approve &amp; Publish Live
                    </button>
                    <button
                      type="button"
                      disabled={savingRate}
                      onClick={() => void decideDraft(d.id, 'reject_draft')}
                      className="bw-btn bw-btn-outline text-xs min-h-[34px]"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4 Enterprise Sync & Management Channels (Owner / Ops / Admin) */}
      {canPublish && (
        <section className="bw-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--bw-line)] pb-3">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  { id: 'eibor', label: '1. Daily CBUAE EIBOR & Webhook', icon: RefreshCw },
                  { id: 'excel_sheet', label: '2. Master Excel / Live Google Sheet', icon: FileSpreadsheet },
                  { id: 'rm_circular', label: '3. Bank RM Email / Circular Parser', icon: Mail },
                  { id: 'bank_editor', label: '4. All-Conditions Single Bank Editor', icon: Landmark },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-1.5 rounded-full font-bold inline-flex items-center gap-1.5 cursor-pointer border ${
                      activeTab === tab.id
                        ? 'bg-[var(--bw-primary)] text-white border-[var(--bw-primary)]'
                        : 'bg-[var(--bw-card)] text-[var(--bw-ink)] border-[var(--bw-line)]'
                    }`}
                  >
                    <Icon size={13} /> {tab.label}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => void reload(true)} className="text-[11px] font-semibold text-[var(--bw-primary)] hover:underline cursor-pointer">
              Refresh Matrix
            </button>
          </div>

          {/* TAB 1: 6-Tenor EIBOR & Automated Feed Info */}
          {activeTab === 'eibor' && (
            <div className="grid lg:grid-cols-3 gap-4">
              <form onSubmit={publishEibor} className="lg:col-span-2 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-extrabold">Publish Verified CBUAE Daily EIBOR Fixing (All 6 Tenors)</div>
                  <span className="text-[10.5px] text-[var(--bw-muted)]">Source: centralbank.ae (~12:15 PM GST)</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <label className="space-y-1">
                    <span className="font-semibold text-[11px]">Fixing Date</span>
                    <input type="date" value={eiborDate} onChange={(e) => setEiborDate(e.target.value)} className={inp} />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[11px]">CBUAE Base %</span>
                    <input type="number" step="0.01" value={eiborBase} onChange={(e) => setEiborBase(e.target.value)} className={inp} />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[11px]">O/N EIBOR %</span>
                    <input type="number" step="0.00001" value={eiborOn} onChange={(e) => setEiborOn(e.target.value)} className={inp} />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[11px]">1W EIBOR %</span>
                    <input type="number" step="0.00001" value={eibor1w} onChange={(e) => setEibor1w(e.target.value)} className={inp} />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[11px]">1M EIBOR %</span>
                    <input type="number" step="0.00001" value={eibor1m} onChange={(e) => setEibor1m(e.target.value)} className={inp} />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[11px] text-[var(--bw-primary)]">3M EIBOR % *</span>
                    <input type="number" step="0.00001" value={eibor3m} onChange={(e) => setEibor3m(e.target.value)} className={inp} />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[11px]">6M EIBOR %</span>
                    <input type="number" step="0.00001" value={eibor6m} onChange={(e) => setEibor6m(e.target.value)} className={inp} />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-[11px]">1Y EIBOR %</span>
                    <input type="number" step="0.00001" value={eibor1y} onChange={(e) => setEibor1y(e.target.value)} className={inp} />
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-[var(--bw-muted)]">
                    Publishing updates every bank&apos;s live variable follow-on rate, Proposals, Calculators, Mobile App &amp; Website.
                  </span>
                  <button type="submit" disabled={savingRate} className="bw-btn bw-btn-primary text-xs min-h-[36px]">
                    {savingRate ? 'Publishing…' : `Publish Live EIBOR v${snapshot.version + 1}`}
                  </button>
                </div>
              </form>

              <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 space-y-2.5 text-xs">
                <div className="font-extrabold flex items-center gap-1.5">
                  <Globe size={14} className="text-[var(--bw-primary)]" /> Automated Enterprise Feed Endpoints
                </div>
                <p className="text-[11px] text-[var(--bw-muted)] leading-relaxed">
                  Betterway OS automatically runs <code>GET /api/v1/rates/cron-sync</code> every weekday at <strong>12:30 PM &amp; 2:00 PM Dubai GST</strong> (<code>30 8 * * 1-5</code> &amp; <code>0 10 * * 1-5</code> UTC) and auto-refreshes whenever a newer daily fixing is published.
                </p>
                <div className="space-y-1.5 text-[11px]">
                  <div className="rounded-lg bg-[var(--bw-soft)] p-2">
                    <div className="font-bold">Licensed EIBOR API Env Vars</div>
                    <code className="text-[10.5px] text-[var(--bw-muted)]">BW_EIBOR_API_URL</code> ·{' '}
                    <code className="text-[10.5px] text-[var(--bw-muted)]">BW_EIBOR_API_KEY</code> ·{' '}
                    <code className="text-[10.5px] text-[var(--bw-muted)]">BW_TRADING_ECONOMICS_KEY</code>
                  </div>
                  <div className="rounded-lg bg-[var(--bw-soft)] p-2">
                    <div className="font-bold">Signed Push Webhook (LSEG / AWS / n8n)</div>
                    <code className="text-[10.5px] text-[var(--bw-muted)]">POST /api/v1/rates/cron-sync</code> with{' '}
                    <code className="text-[10.5px] text-[var(--bw-muted)]">Bearer BW_RATES_INGEST_SECRET</code>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Master Excel Upload + Live Google Sheets Sync */}
          {activeTab === 'excel_sheet' && (
            <div className="grid lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 space-y-3 text-xs">
                <div className="font-extrabold flex items-center gap-1.5">
                  <Upload size={14} className="text-[var(--bw-primary)]" /> Upload Updated Master Bank Rates (.xlsx / .csv)
                </div>
                <p className="text-[11px] text-[var(--bw-muted)] leading-relaxed">
                  Download the pre-filled Master Excel workbook above, update any bank&apos;s fixed %, follow-on margin, EIBOR tenor, fees, insurance, min salary, max LTV, or early settlement rules, then upload here for an instant Side-by-Side Diff Preview before publishing.
                </p>
                <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--bw-line-strong)] bg-[var(--bw-card)] p-5 cursor-pointer hover:border-[var(--bw-primary)]">
                  <FileSpreadsheet size={20} className="text-[var(--bw-primary)]" />
                  <span className="font-bold text-xs">Click to select .xlsx, .xlsm, or .csv Master Rate Sheet</span>
                  <span className="text-[10.5px] text-[var(--bw-muted)]">Supports both Bank Rates &amp; Conditions + EIBOR sheets</span>
                  <input
                    type="file"
                    accept=".xlsx,.xlsm,.csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleExcelUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 space-y-3 text-xs">
                <div className="font-extrabold flex items-center gap-1.5">
                  <Globe size={14} className="text-[var(--bw-primary)]" /> Connect Live Google Sheet (Auto-Syncs Daily)
                </div>
                <p className="text-[11px] text-[var(--bw-muted)] leading-relaxed">
                  Paste your Betterway Master Google Sheet link (<strong>File → Share → Publish to web → CSV</strong>, or shared link). Saving links it to the 12:30 PM &amp; 2:00 PM Dubai GST weekday cron so edits in Google Sheets sync automatically.
                </p>
                <input
                  value={sheetUrl}
                  onChange={(e) => setSheetUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/.../export?format=csv"
                  className={inp}
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={savingRate || !sheetUrl.trim()}
                    onClick={() => void handleGoogleSheetPreview()}
                    className="bw-btn bw-btn-primary text-xs min-h-[36px]"
                  >
                    Preview Diff from Google Sheet
                  </button>
                  <button
                    type="button"
                    disabled={savingRate}
                    onClick={() => void saveGoogleSheetUrlOnly()}
                    className="bw-btn bw-btn-outline text-xs min-h-[36px]"
                  >
                    Save URL for Daily Cron
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Bank RM Email / Circular Smart Parser */}
          {activeTab === 'rm_circular' && (
            <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-extrabold flex items-center gap-1.5">
                  <Mail size={14} className="text-[var(--bw-primary)]" /> Bank RM Rate Circular / Email Smart Extractor
                </div>
                <span className="text-[10.5px] text-[var(--bw-muted)]">Extracts fixed %, tenure, margin + EIBOR tenor, PF %, valuation, insurance &amp; min salary</span>
              </div>
              <div className="grid sm:grid-cols-3 gap-2">
                <input
                  value={circularSource}
                  onChange={(e) => setCircularSource(e.target.value)}
                  placeholder="Source Ref (e.g. ENBD Dec 2026 DSA Circular)"
                  className={inp}
                />
                <button
                  type="button"
                  onClick={() =>
                    setCircularText(
                      'ENBD STL: 3.89% fixed 3 years, follow-on 1.75% + 3M EIBOR, processing 0.50%, valuation AED 2,625\nDIB STL: 3.95% fixed 3 years, follow-on 1.50% + 3M EIBOR, processing NIL, min salary 25k\nFAB SE_FULL: 4.19% fixed 3 years, follow-on 1.69% + 3M EIBOR, processing 0.50%',
                    )
                  }
                  className="bw-btn bw-btn-outline text-xs min-h-[36px]"
                >
                  Load Example Bank RM Email
                </button>
              </div>
              <textarea
                rows={4}
                value={circularText}
                onChange={(e) => setCircularText(e.target.value)}
                placeholder="Paste bank RM email or circular lines here (e.g. ENBD STL: 3.89% fixed 3 years, follow-on 1.75% + 3M EIBOR, processing 0.50%, valuation AED 2,625)…"
                className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] p-3 text-xs font-mono-num text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={savingRate || !circularText.trim()}
                  onClick={() => void previewRmCircular()}
                  className="bw-btn bw-btn-primary text-xs min-h-[36px]"
                >
                  Parse &amp; Preview Side-by-Side Diff
                </button>
                <button
                  type="button"
                  disabled={savingRate || !circularText.trim()}
                  onClick={() => void queueCircularForApproval()}
                  className="bw-btn bw-btn-outline text-xs min-h-[36px]"
                >
                  Submit to Owner Approval Queue
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: Full All-Conditions Single Bank Editor */}
          {activeTab === 'bank_editor' && (
            <form onSubmit={publishBankRate} className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-extrabold">Edit All Conditions for Any Bank × Borrower Profile</div>
                <span className="text-[10.5px] text-[var(--bw-muted)]">Click any row in the matrix below to pre-fill all fields automatically</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
                <label className="space-y-1">
                  <span className="font-semibold text-[11px]">Bank</span>
                  <select value={ovBank} onChange={(e) => prefillBankEditor(e.target.value, ovProfile)} className={sel}>
                    {banks.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[11px]">Profile</span>
                  <select value={ovProfile} onChange={(e) => prefillBankEditor(ovBank, e.target.value as LoanProfile)} className={sel}>
                    <option value="STL">Salaried (STL)</option>
                    <option value="NSTL">Salaried (NSTL)</option>
                    <option value="SE_FULL">Self-Emp Full</option>
                    <option value="SE_LOW">Self-Emp Low</option>
                    <option value="NR">Non-Resident</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[11px]">Fixed Rate %</span>
                  <input type="number" step="0.01" value={ovRate} onChange={(e) => setOvRate(e.target.value)} className={inp} />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[11px]">Fixed Months</span>
                  <input type="number" value={ovFixedMonths} onChange={(e) => setOvFixedMonths(e.target.value)} className={inp} />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[11px]">Follow-On Margin %</span>
                  <input type="number" step="0.01" value={ovMargin} onChange={(e) => setOvMargin(e.target.value)} className={inp} />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[11px]">EIBOR Tenor</span>
                  <select value={ovEiborTenor} onChange={(e) => setOvEiborTenor(e.target.value)} className={sel}>
                    <option value="1">1M EIBOR ({snapshot.eibor.oneMonth.toFixed(3)}%)</option>
                    <option value="3">3M EIBOR ({snapshot.eibor.threeMonth.toFixed(3)}%)</option>
                    <option value="6">6M EIBOR ({snapshot.eibor.sixMonth.toFixed(3)}%)</option>
                    <option value="12">1Y EIBOR ({snapshot.eibor.oneYear.toFixed(3)}%)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[11px]">Floor Rate % (Opt)</span>
                  <input type="number" step="0.01" placeholder="e.g. 3.89" value={ovFloor} onChange={(e) => setOvFloor(e.target.value)} className={inp} />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[11px]">Processing Fee %</span>
                  <input type="number" step="0.05" value={ovPfPct} onChange={(e) => setOvPfPct(e.target.value)} className={inp} />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[11px]">Valuation AED</span>
                  <input type="number" value={ovValFee} onChange={(e) => setOvValFee(e.target.value)} className={inp} />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[11px]">Life Ins % p.a.</span>
                  <input type="number" step="0.0001" value={ovLifeIns} onChange={(e) => setOvLifeIns(e.target.value)} className={inp} />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[11px]">Prop Ins % p.a.</span>
                  <input type="number" step="0.0001" value={ovPropIns} onChange={(e) => setOvPropIns(e.target.value)} className={inp} />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[11px]">Min Salary / Max LTV</span>
                  <div className="flex gap-1">
                    <input type="number" placeholder="15000" value={ovMinSalary} onChange={(e) => setOvMinSalary(e.target.value)} className={inp} />
                    <input type="number" placeholder="80%" value={ovMaxLtv} onChange={(e) => setOvMaxLtv(e.target.value)} className={inp} />
                  </div>
                </label>
              </div>
              <div className="grid sm:grid-cols-3 gap-2">
                <input value={ovPartialPay} onChange={(e) => setOvPartialPay(e.target.value)} placeholder="Partial settlement rule (e.g. 20% p.a. NIL fee)" className={sel} />
                <input value={ovEarlySettle} onChange={(e) => setOvEarlySettle(e.target.value)} placeholder="Early settlement rule (e.g. 1% capped AED 10,000 + VAT)" className={sel} />
                <input value={ovCircularRef} onChange={(e) => setOvCircularRef(e.target.value)} placeholder="Bank circular ref (e.g. DEC-2026-CIRC-04)" className={sel} />
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                <input value={ovNote} onChange={(e) => setOvNote(e.target.value)} placeholder="Condition note (e.g. Elite 50K salary tier, Abu Dhabi PF waived)" className={`${sel} flex-1 min-w-[220px]`} />
                <button type="submit" disabled={savingRate} className="bw-btn bw-btn-primary text-xs min-h-[36px] shrink-0">
                  {savingRate ? 'Publishing…' : `Publish All Conditions v${snapshot.version + 1}`}
                </button>
              </div>
            </form>
          )}

          {/* Side-by-Side Diff Preview Card before publishing Excel / Google Sheet / RM Circular */}
          {sheetPreview && (
            <div className="rounded-2xl border border-[var(--bw-primary)] bg-[var(--bw-primary-tint)]/40 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-extrabold text-[var(--bw-primary-ink)]">
                    Side-by-Side Verification Diff — {sheetPreview.sourceLabel}
                  </div>
                  <div className="text-[11px] text-[var(--bw-muted)]">
                    Parsed {sheetPreview.parsedOverridesCount} bank profile entries ({sheetPreview.diffs.length} changed values). Review before publishing live.
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={savingRate}
                    onClick={() => void publishPreviewedChanges()}
                    className="bw-btn bw-btn-primary text-xs min-h-[34px]"
                  >
                    Approve &amp; Publish Live Snapshot v{snapshot.version + 1}
                  </button>
                  <button type="button" onClick={() => setSheetPreview(null)} className="bw-btn bw-btn-outline text-xs min-h-[34px]">
                    Cancel
                  </button>
                </div>
              </div>

              {sheetPreview.warnings.length > 0 && (
                <div className="rounded-xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-2.5 text-[11px] text-[var(--bw-muted)]">
                  {sheetPreview.warnings.slice(0, 4).join(' · ')}
                </div>
              )}

              {sheetPreview.diffs.length > 0 ? (
                <div className="max-h-56 overflow-auto rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)]">
                  <table className="w-full min-w-[540px] text-[11px]">
                    <thead>
                      <tr className="border-b border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-muted)]">
                        <th className="py-1.5 px-3 text-start">Bank · Profile</th>
                        <th className="py-1.5 px-3 text-start">Condition</th>
                        <th className="py-1.5 px-3 text-start">Current Live</th>
                        <th className="py-1.5 px-3 text-start">Incoming New</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--bw-line)]">
                      {sheetPreview.diffs.map((df, i) => (
                        <tr key={`${df.bankCode}-${df.profile}-${df.field}-${i}`}>
                          <td className="py-1.5 px-3 font-bold">{df.bankName} · {df.profile}</td>
                          <td className="py-1.5 px-3">{df.field}</td>
                          <td className="py-1.5 px-3 font-mono-num text-[var(--bw-muted)]">{df.oldValue}</td>
                          <td className="py-1.5 px-3 font-mono-num font-bold text-[var(--bw-primary)]">{df.newValue}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-[11px] text-[var(--bw-muted)]">
                  All values match current live snapshot (or only notes/metadata updated).
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Complete 14-Bank All-Conditions Live Matrix */}
      <section className="bw-card p-0 overflow-x-auto">
        <div className="px-5 py-4 border-b border-[var(--bw-line)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold flex items-center gap-2">
              <Landmark size={15} className="text-[var(--bw-primary)]" /> Complete Live UAE Bank Rates &amp; All Conditions Matrix ({filteredBanks.length} Core + 2 International)
            </h3>
            <p className="text-xs text-[var(--bw-muted)]">
              Live variable follow-on rates automatically computed using today&apos;s CBUAE EIBOR ({snapshot.eibor.asOfDate}). Click any bank row to inspect full conditions or pre-fill editor.
            </p>
          </div>
          <div className="flex gap-1.5 text-xs">
            {(['all', 'islamic', 'conventional'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`px-3 py-1.5 rounded-full font-bold capitalize cursor-pointer border ${
                  filterType === t
                    ? 'bg-[var(--bw-primary)] text-white border-[var(--bw-primary)]'
                    : 'bg-[var(--bw-card)] text-[var(--bw-ink)] border-[var(--bw-line)]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <table className="w-full min-w-[1080px] text-xs">
          <thead>
            <tr className="border-b border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-[var(--bw-muted)]">
              <th className="py-2.5 px-4 text-start font-bold">Bank</th>
              <th className="py-2.5 px-3 text-end font-bold">STL Fixed</th>
              <th className="py-2.5 px-3 text-end font-bold">Live Follow-On (STL)</th>
              <th className="py-2.5 px-3 text-end font-bold">NSTL</th>
              <th className="py-2.5 px-3 text-end font-bold">SE Full / Low</th>
              <th className="py-2.5 px-3 text-end font-bold">Non-Res</th>
              <th className="py-2.5 px-3 text-end font-bold">PF / Valuation</th>
              <th className="py-2.5 px-3 text-end font-bold">Life / Prop Ins.</th>
              <th className="py-2.5 px-3 text-center font-bold">Conditions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--bw-line)]">
            {filteredBanks.map((b) => {
              const isOpen = expandedBankCode === b.code;
              const stl = b.profiles.STL;
              return (
                <React.Fragment key={b.code}>
                  <tr className="hover:bg-[var(--bw-hover)]">
                    <td className="py-2.5 px-4 font-bold">
                      <div>{b.name}</div>
                      <div className="text-[10.5px] font-normal text-[var(--bw-muted)]">
                        {b.islamic ? 'Islamic' : 'Conventional'}
                        {b.hasLiveOverride ? ' · Live Updated' : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-num font-bold text-[var(--bw-primary)]">
                      {stl?.fixedRatePct != null ? `${stl.fixedRatePct.toFixed(2)}%` : '—'}
                      {stl?.fixedMonths ? <div className="text-[10px] font-normal text-[var(--bw-muted)]">{stl.fixedMonths / 12}Y fixed</div> : null}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-num font-bold">
                      {stl?.liveFollowOnRatePct != null ? `${stl.liveFollowOnRatePct.toFixed(2)}%` : '—'}
                      {stl?.followOnMarginPct != null ? (
                        <div className="text-[10px] font-normal text-[var(--bw-muted)]">
                          {stl.followOnMarginPct}% + {stl.followOnEiborMonths}M
                        </div>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-num">
                      {b.profiles.NSTL?.fixedRatePct != null ? `${b.profiles.NSTL.fixedRatePct.toFixed(2)}%` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-num">
                      {b.profiles.SE_FULL?.fixedRatePct != null ? `${b.profiles.SE_FULL.fixedRatePct.toFixed(2)}%` : '—'}
                      <span className="text-[var(--bw-muted)]"> / </span>
                      {b.profiles.SE_LOW?.fixedRatePct != null ? `${b.profiles.SE_LOW.fixedRatePct.toFixed(2)}%` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-num">
                      {b.profiles.NR?.fixedRatePct != null ? `${b.profiles.NR.fixedRatePct.toFixed(2)}%` : 'N/A'}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-num">
                      <div>{stl?.processingFeePct ? `${stl.processingFeePct}%` : 'NIL'}</div>
                      <div className="text-[10px] text-[var(--bw-muted)]">AED {b.valuationFeeAed.toLocaleString()}</div>
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-num">
                      {b.lifeInsurancePaPct}% / {b.propertyInsurancePaPct}%
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => setExpandedBankCode(isOpen ? null : b.code)}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line)] px-2.5 py-1 text-[10.5px] font-bold hover:border-[var(--bw-primary)] cursor-pointer"
                      >
                        <ChevronDown size={12} className={isOpen ? 'rotate-180 transition-transform' : 'transition-transform'} />
                        {isOpen ? 'Hide' : 'All Terms'}
                      </button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-[var(--bw-soft)]/70">
                      <td colSpan={9} className="p-4">
                        <div className="grid md:grid-cols-3 gap-3 text-[11px]">
                          <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-3 space-y-1.5">
                            <div className="font-extrabold text-[var(--bw-ink)]">Salaried &amp; Self-Employed Tiers</div>
                            <div><strong>STL:</strong> {b.profiles.STL?.rateTermsText || '—'}</div>
                            <div><strong>NSTL:</strong> {b.profiles.NSTL?.rateTermsText || '—'}</div>
                            <div><strong>Self-Emp Full:</strong> {b.profiles.SE_FULL?.rateTermsText || '—'}</div>
                            <div><strong>Non-Resident:</strong> {b.profiles.NR?.rateTermsText || 'Not offered'}</div>
                          </div>
                          <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-3 space-y-1.5">
                            <div className="font-extrabold text-[var(--bw-ink)]">Fees, Insurance &amp; Follow-On Formula</div>
                            <div><strong>Processing (STL / NSTL):</strong> {b.profiles.STL?.processingText || '—'} / {b.profiles.NSTL?.processingText || '—'}</div>
                            <div><strong>Valuation:</strong> {b.valuationText}</div>
                            <div><strong>Life Ins:</strong> {b.lifeInsuranceText} · <strong>Property Ins:</strong> {b.propertyInsuranceText}</div>
                            <div><strong>Follow-On:</strong> {b.profiles.STL?.followOnText || '—'}</div>
                          </div>
                          <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-3 space-y-1.5">
                            <div className="font-extrabold text-[var(--bw-ink)]">Settlement Rules &amp; Coverage</div>
                            <div><strong>Partial Payment:</strong> {b.partialPaymentText}</div>
                            <div><strong>Early Settlement:</strong> {b.earlySettlementText}</div>
                            <div><strong>Emirates:</strong> {b.locationsText}</div>
                            {canPublish && (
                              <button
                                type="button"
                                onClick={() => {
                                  prefillBankEditor(b.code, 'STL');
                                  setActiveTab('bank_editor');
                                }}
                                className="bw-btn bw-btn-outline text-[11px] mt-1 min-h-[30px]"
                              >
                                Edit {b.name} Conditions ↑
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {filterType !== 'islamic' &&
              EXTRA_PANEL_BANK_RATES.map((eb) => {
                const liveVar = computeLiveFollowOnRate(eb.followOnMarginPct, eb.followOnEiborMonths, snapshot.eibor);
                return (
                  <tr key={eb.code} className="bg-[var(--bw-soft)]/50">
                    <td className="py-2.5 px-4 font-bold">
                      <div>{eb.name}</div>
                      <div className="text-[10.5px] font-normal text-[var(--bw-muted)]">Conventional · International</div>
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-num font-bold text-[var(--bw-primary)]">{eb.stlRate}</td>
                    <td className="py-2.5 px-3 text-end font-mono-num font-bold">
                      {liveVar != null ? `${liveVar.toFixed(2)}%` : '—'}
                      <div className="text-[10px] font-normal text-[var(--bw-muted)]">
                        {eb.followOnMarginPct}% + {eb.followOnEiborMonths}M
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-num">{eb.nstlRate}</td>
                    <td className="py-2.5 px-3 text-end font-mono-num">{eb.seRate}</td>
                    <td className="py-2.5 px-3 text-end font-mono-num">{eb.nrRate}</td>
                    <td className="py-2.5 px-3 text-end font-mono-num">{eb.valuationText}</td>
                    <td className="py-2.5 px-3 text-end font-mono-num">{eb.lifeInsuranceText || 'Bank Policy'}</td>
                    <td className="py-2.5 px-3 text-center text-[10.5px] text-[var(--bw-muted)]">Premier</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </section>

      {/* Immutable Snapshot History */}
      <section className="bw-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold">Rate Version History (Immutable Audit Trail)</h3>
          <StatusPill label={`${history.length} Snapshot${history.length === 1 ? '' : 's'} Saved`} tone="emerald" />
        </div>
        <div className="divide-y divide-[var(--bw-line)] text-xs">
          {history.slice(0, 8).map((h) => (
            <div key={h.snapshotId} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2 size={14} className="text-[var(--bw-primary)]" />
                <span className="font-mono-num font-bold">v{h.version}</span>
                <span className="font-semibold">{h.source}</span>
                <span className="font-mono-num text-[11px] text-[var(--bw-primary)]">3M {h.eibor.threeMonth.toFixed(4)}%</span>
              </div>
              <div className="text-[11px] text-[var(--bw-muted)] font-mono-num">
                {h.updatedBy} · {new Date(h.effectiveFromIso).toLocaleString('en-GB', { timeZone: 'Asia/Dubai' })} GST
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
