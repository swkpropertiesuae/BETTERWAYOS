'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Landmark, Printer, RefreshCw, ShieldCheck } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { StatusPill } from '@/components/os/UiKit';
import {
  EXTRA_PANEL_BANK_RATES,
  getDefaultLiveRatesSnapshot,
  resolveLiveBankMatrix,
  type LiveRatesSnapshot,
} from '@/lib/domain/live-rates';
import type { LoanProfile } from '@/lib/domain/proposal-rates';
import { openDocumentPreviewStudio } from '@/lib/workspace/exporters';

const inp =
  'w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs font-mono-num text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]';
const sel =
  'w-full h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]';

export function LiveMarketRatesTab() {
  const { user, toast } = useOs();
  const [snapshot, setSnapshot] = useState<LiveRatesSnapshot>(() => getDefaultLiveRatesSnapshot());
  const [history, setHistory] = useState<LiveRatesSnapshot[]>(() => [getDefaultLiveRatesSnapshot()]);
  const [banks, setBanks] = useState(() => resolveLiveBankMatrix([]));
  const [filterType, setFilterType] = useState<'all' | 'islamic' | 'conventional'>('all');
  const [syncingFx, setSyncingFx] = useState(false);
  const [savingRate, setSavingRate] = useState(false);

  // Publish new bank rate snapshot form
  const [ovBank, setOvBank] = useState('ENBD');
  const [ovProfile, setOvProfile] = useState<LoanProfile>('STL');
  const [ovRate, setOvRate] = useState('3.89');
  const [ovValFee, setOvValFee] = useState('');
  const [ovNote, setOvNote] = useState('');

  // Publish new EIBOR fixing form
  const [eibor1m, setEibor1m] = useState(String(snapshot.eibor.oneMonth));
  const [eibor3m, setEibor3m] = useState(String(snapshot.eibor.threeMonth));
  const [eibor6m, setEibor6m] = useState(String(snapshot.eibor.sixMonth));
  const [eiborBase, setEiborBase] = useState(String(snapshot.eibor.baseRatePct));

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/v1/rates/live', { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      if (d.snapshot) {
        setSnapshot(d.snapshot);
        setEibor1m(String(d.snapshot.eibor.oneMonth));
        setEibor3m(String(d.snapshot.eibor.threeMonth));
        setEibor6m(String(d.snapshot.eibor.sixMonth));
        setEiborBase(String(d.snapshot.eibor.baseRatePct));
      }
      if (Array.isArray(d.history)) setHistory(d.history);
      if (Array.isArray(d.banks)) setBanks(d.banks);
    } catch {
      /* keep local baseline */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const syncLiveFx = async () => {
    setSyncingFx(true);
    try {
      const r = await fetch('/api/v1/rates/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_live_fx' }),
      });
      const d = await r.json();
      if (!r.ok) {
        toast(d.error || 'Could not sync live FX', 'err');
        return;
      }
      if (d.snapshot) setSnapshot(d.snapshot);
      if (Array.isArray(d.history)) setHistory(d.history);
      if (Array.isArray(d.banks)) setBanks(d.banks);
      toast(
        d.liveSynced
          ? `Live AED FX synced into Snapshot v${d.snapshot?.version} (all old records kept untouched).`
          : d.message || 'Retained current FX snapshot.',
      );
    } finally {
      setSyncingFx(false);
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
            asOfDate: new Date().toISOString().slice(0, 10),
            baseRatePct: Number(eiborBase),
            oneMonth: Number(eibor1m),
            threeMonth: Number(eibor3m),
            sixMonth: Number(eibor6m),
          },
        }),
      });
      const d = await r.json();
      if (!r.ok) {
        toast(d.error || 'Could not publish EIBOR update', 'err');
        return;
      }
      setSnapshot(d.snapshot);
      setHistory(d.history);
      setBanks(d.banks);
      toast(`Published EIBOR Snapshot v${d.snapshot.version} — old deals remain locked at their original rates.`);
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
            fixedRatePct: Number(ovRate),
            valuationFeeAed: ovValFee.trim() ? Number(ovValFee) : undefined,
            note: ovNote.trim() || undefined,
          },
        }),
      });
      const d = await r.json();
      if (!r.ok) {
        toast(d.error || 'Could not publish bank rate update', 'err');
        return;
      }
      setSnapshot(d.snapshot);
      setHistory(d.history);
      setBanks(d.banks);
      setOvNote('');
      toast(`Published ${ovBank} ${ovProfile} @ ${ovRate}% (Snapshot v${d.snapshot.version}) — past deals untouched.`);
    } finally {
      setSavingRate(false);
    }
  };

  const filteredBanks = banks.filter((b) =>
    filterType === 'all' ? true : filterType === 'islamic' ? b.islamic : !b.islamic,
  );

  const exportRateSheet = () => {
    openDocumentPreviewStudio(
      {
        filename: `Betterway_Updated_UAE_Bank_Rates_v${snapshot.version}`,
        badge: `UPDATED UAE BANK RATES · SNAPSHOT v${snapshot.version}`,
        title: 'UAE Mortgage Partner Bank Rates & EIBOR Sheet',
        subtitle: `Effective ${new Date(snapshot.effectiveFromIso).toLocaleDateString('en-GB')} · 3M EIBOR ${snapshot.eibor.threeMonth}% · Base Rate ${snapshot.eibor.baseRatePct}%`,
        sealedBy: user?.name || 'Betterway Mortgages LLC',
        metaPairs: [
          { label: 'Snapshot Version', value: `v${snapshot.version} (${snapshot.snapshotId})` },
          { label: 'CBUAE Base Rate', value: `${snapshot.eibor.baseRatePct}%` },
          { label: 'CBUAE EIBOR (1M / 3M / 6M)', value: `${snapshot.eibor.oneMonth}% / ${snapshot.eibor.threeMonth}% / ${snapshot.eibor.sixMonth}%` },
          { label: 'Live FX (1 AED)', value: `USD ${snapshot.fxPerAed.USD.toFixed(4)} · EUR ${snapshot.fxPerAed.EUR.toFixed(4)} · GBP ${snapshot.fxPerAed.GBP.toFixed(4)} · INR ${snapshot.fxPerAed.INR.toFixed(2)}` },
        ],
        sections: [
          {
            heading: '12 Core UAE Panel Banks (Updated Rates)',
            rows: filteredBanks.map((b) => ({
              label: `${b.name} (${b.islamic ? 'Islamic' : 'Conventional'})`,
              value: `STL ${b.profiles.STL?.fixedRatePct ?? '—'}% · NSTL ${b.profiles.NSTL?.fixedRatePct ?? '—'}% · SE ${b.profiles.SE_FULL?.fixedRatePct ?? '—'}% · NR ${b.profiles.NR?.fixedRatePct ?? 'N/A'}% · Val AED ${b.valuationFeeAed.toLocaleString()} · Life ${b.lifeInsurancePaPct}% · Prop ${b.propertyInsurancePaPct}%`,
            })),
          },
          {
            heading: 'International Panel Banks (RATES ONLY Sheet)',
            rows: EXTRA_PANEL_BANK_RATES.map((eb) => ({
              label: eb.name,
              value: `STL/NSTL/SE: ${eb.stlRate} · ${eb.valuationText}`,
            })),
          },
        ],
      },
      'preview',
    );
  };

  return (
    <div className="space-y-5 text-[var(--bw-ink)]">
      {/* Top 4 Live Market KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bw-card p-4 space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">CBUAE 3M EIBOR</div>
          <div className="text-2xl font-extrabold font-mono-num text-[var(--bw-primary)]">{snapshot.eibor.threeMonth}%</div>
          <div className="text-[11px] text-[var(--bw-muted)]">1M: {snapshot.eibor.oneMonth}% · 6M: {snapshot.eibor.sixMonth}%</div>
        </div>
        <div className="bw-card p-4 space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">CBUAE Base Rate</div>
          <div className="text-2xl font-extrabold font-mono-num text-[var(--bw-ink)]">{snapshot.eibor.baseRatePct}%</div>
          <div className="text-[11px] text-[var(--bw-muted)]">Fixing Date: {snapshot.eibor.asOfDate}</div>
        </div>
        <div className="bw-card p-4 space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">Live AED FX Peg &amp; Market</div>
          <div className="text-base font-extrabold font-mono-num text-[var(--bw-ink)]">
            1 USD = {(1 / snapshot.fxPerAed.USD).toFixed(4)} AED
          </div>
          <div className="text-[11px] text-[var(--bw-muted)] font-mono-num">
            EUR {(1 / snapshot.fxPerAed.EUR).toFixed(2)} · GBP {(1 / snapshot.fxPerAed.GBP).toFixed(2)} · INR {snapshot.fxPerAed.INR.toFixed(2)}
          </div>
        </div>
        <div className="bw-card p-4 space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">Active Rate Snapshot</div>
          <div className="text-2xl font-extrabold font-mono-num text-[var(--bw-gold-deep)]">v{snapshot.version}</div>
          <div className="text-[11px] text-[var(--bw-primary)] font-semibold">Old deals locked &amp; untouched</div>
        </div>
      </div>

      {/* Zero-Break Live Sync Explanation & Controls */}
      <section className="bw-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold flex items-center gap-2">
              <ShieldCheck size={16} className="text-[var(--bw-primary)]" /> Live Market Sync — Safe Versioned Snapshots (Old Records Never Break)
            </h2>
            <p className="text-xs text-[var(--bw-muted)] mt-1 max-w-3xl leading-relaxed">
              Every time you sync live FX, EIBOR, or update a bank rate, Betterway OS saves a <strong>new dated snapshot (v{snapshot.version + 1})</strong>. All existing mortgage cases, approved proposals, and invoices keep their own locked original rate and price forever — only <strong>new</strong> quotes use the latest snapshot.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={syncingFx}
              onClick={() => void syncLiveFx()}
              className="bw-btn bw-btn-primary text-xs min-h-[36px]"
            >
              <RefreshCw size={13} className={syncingFx ? 'animate-spin' : ''} /> {syncingFx ? 'Syncing Live FX…' : 'Sync Live Market FX Now'}
            </button>
            <button type="button" onClick={exportRateSheet} className="bw-btn bw-btn-outline text-xs min-h-[36px]">
              <Printer size={13} /> Download Corporate Rate Sheet
            </button>
          </div>
        </div>

        {/* Owner Quick-Publish Forms (EIBOR + Bank Rate) */}
        <div className="grid lg:grid-cols-2 gap-4 pt-2 border-t border-[var(--bw-line)]">
          <form onSubmit={publishBankRate} className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 space-y-3">
            <div className="text-xs font-extrabold">Publish Updated Bank Rate (New Quotes Only)</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-[11px]">Bank</span>
                <select value={ovBank} onChange={(e) => setOvBank(e.target.value)} className={sel}>
                  {banks.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[11px]">Profile</span>
                <select value={ovProfile} onChange={(e) => setOvProfile(e.target.value as LoanProfile)} className={sel}>
                  <option value="STL">Salaried (STL)</option>
                  <option value="NSTL">Salaried (NSTL)</option>
                  <option value="SE_FULL">Self-Emp Full</option>
                  <option value="SE_LOW">Self-Emp Low</option>
                  <option value="NR">Non-Resident</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[11px]">New Fixed %</span>
                <input type="number" step="0.01" required value={ovRate} onChange={(e) => setOvRate(e.target.value)} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[11px]">Val Fee (Opt.)</span>
                <input type="number" placeholder="e.g. 2625" value={ovValFee} onChange={(e) => setOvValFee(e.target.value)} className={inp} />
              </label>
            </div>
            <div className="flex gap-2">
              <input
                value={ovNote}
                onChange={(e) => setOvNote(e.target.value)}
                placeholder="Optional note (e.g. Q4 promo fixed 3Y)"
                className={`${sel} flex-1`}
              />
              <button type="submit" disabled={savingRate} className="bw-btn bw-btn-primary text-xs min-h-[36px] shrink-0">
                Publish Rate v{snapshot.version + 1}
              </button>
            </div>
          </form>

          <form onSubmit={publishEibor} className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 space-y-3">
            <div className="text-xs font-extrabold">Publish Today&apos;s CBUAE EIBOR Fixing (centralbank.ae)</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-[11px]">Base Rate %</span>
                <input type="number" step="0.01" value={eiborBase} onChange={(e) => setEiborBase(e.target.value)} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[11px]">1M EIBOR %</span>
                <input type="number" step="0.0001" value={eibor1m} onChange={(e) => setEibor1m(e.target.value)} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[11px]">3M EIBOR %</span>
                <input type="number" step="0.0001" value={eibor3m} onChange={(e) => setEibor3m(e.target.value)} className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[11px]">6M EIBOR %</span>
                <input type="number" step="0.0001" value={eibor6m} onChange={(e) => setEibor6m(e.target.value)} className={inp} />
              </label>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[var(--bw-muted)]">Official daily fixing published at 11:00 AM Dubai time on centralbank.ae</span>
              <button type="submit" disabled={savingRate} className="bw-btn bw-btn-outline text-xs min-h-[36px] shrink-0">
                Save EIBOR Snapshot
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Complete 14-Bank Updated Rates Table */}
      <section className="bw-card p-0 overflow-x-auto">
        <div className="px-5 py-4 border-b border-[var(--bw-line)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold flex items-center gap-2">
              <Landmark size={15} className="text-[var(--bw-primary)]" /> Complete Updated UAE Bank Rates Matrix ({filteredBanks.length} Core + 2 International)
            </h3>
            <p className="text-xs text-[var(--bw-muted)]">Synced from Updated_Bank_Rates Excel sheet + live Owner overrides.</p>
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
        <table className="w-full min-w-[980px] text-xs">
          <thead>
            <tr className="border-b border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-[var(--bw-muted)]">
              <th className="py-2.5 px-4 text-start font-bold">Bank</th>
              <th className="py-2.5 px-3 text-end font-bold">STL Fixed</th>
              <th className="py-2.5 px-3 text-end font-bold">NSTL Fixed</th>
              <th className="py-2.5 px-3 text-end font-bold">Self-Emp Full</th>
              <th className="py-2.5 px-3 text-end font-bold">Non-Res</th>
              <th className="py-2.5 px-3 text-end font-bold">Valuation</th>
              <th className="py-2.5 px-3 text-end font-bold">Life / Prop Ins.</th>
              <th className="py-2.5 px-4 text-start font-bold">Follow-On &amp; Terms</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--bw-line)]">
            {filteredBanks.map((b) => (
              <tr key={b.code} className="hover:bg-[var(--bw-hover)]">
                <td className="py-2.5 px-4 font-bold">
                  <div>{b.name}</div>
                  <div className="text-[10.5px] font-normal text-[var(--bw-muted)]">
                    {b.islamic ? 'Islamic' : 'Conventional'}
                    {b.hasLiveOverride ? ' · Live Override' : ''}
                  </div>
                </td>
                <td className="py-2.5 px-3 text-end font-mono-num font-bold text-[var(--bw-primary)]">
                  {b.profiles.STL?.fixedRatePct != null ? `${b.profiles.STL.fixedRatePct}%` : '—'}
                </td>
                <td className="py-2.5 px-3 text-end font-mono-num">
                  {b.profiles.NSTL?.fixedRatePct != null ? `${b.profiles.NSTL.fixedRatePct}%` : '—'}
                </td>
                <td className="py-2.5 px-3 text-end font-mono-num">
                  {b.profiles.SE_FULL?.fixedRatePct != null ? `${b.profiles.SE_FULL.fixedRatePct}%` : '—'}
                </td>
                <td className="py-2.5 px-3 text-end font-mono-num">
                  {b.profiles.NR?.fixedRatePct != null ? `${b.profiles.NR.fixedRatePct}%` : 'N/A'}
                </td>
                <td className="py-2.5 px-3 text-end font-mono-num">AED {b.valuationFeeAed.toLocaleString()}</td>
                <td className="py-2.5 px-3 text-end font-mono-num">
                  {b.lifeInsurancePaPct}% / {b.propertyInsurancePaPct}%
                </td>
                <td className="py-2.5 px-4 text-[11px] text-[var(--bw-muted)] max-w-[260px]">
                  {b.profiles.STL?.followOnText || '—'}
                </td>
              </tr>
            ))}
            {filterType !== 'islamic' &&
              EXTRA_PANEL_BANK_RATES.map((eb) => (
                <tr key={eb.code} className="bg-[var(--bw-soft)]/50">
                  <td className="py-2.5 px-4 font-bold">
                    <div>{eb.name}</div>
                    <div className="text-[10.5px] font-normal text-[var(--bw-muted)]">Conventional · International</div>
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono-num font-bold text-[var(--bw-primary)]">3.90% (2Y)</td>
                  <td className="py-2.5 px-3 text-end font-mono-num">4.10% (3Y)</td>
                  <td className="py-2.5 px-3 text-end font-mono-num">4.29% (5Y)</td>
                  <td className="py-2.5 px-3 text-end font-mono-num">{eb.nrRate}</td>
                  <td className="py-2.5 px-3 text-end font-mono-num">AED 3,150</td>
                  <td className="py-2.5 px-3 text-end font-mono-num">Bank Policy</td>
                  <td className="py-2.5 px-4 text-[11px] text-[var(--bw-muted)]">{eb.source}</td>
                </tr>
              ))}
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
          {history.slice(0, 6).map((h) => (
            <div key={h.snapshotId} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-[var(--bw-primary)]" />
                <span className="font-mono-num font-bold">v{h.version}</span>
                <span className="font-semibold">{h.source}</span>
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
