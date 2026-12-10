import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import {
  EXTRA_PANEL_BANK_RATES,
  diffBankRateOverrides,
  getDefaultLiveRatesSnapshot,
  mergeBankRateOverrides,
  resolveLiveBankMatrix,
  type BankRateOverride,
  type LiveRatesSnapshot,
  type PendingRateDraft,
} from '@/lib/domain/live-rates';
import type { LoanProfile } from '@/lib/domain/proposal-rates';
import {
  fetchLiveAedFx,
  fetchLiveCbuaeEibor,
  hasEiborChanged,
  loadLiveRatesHistory,
  loadPendingRateDrafts,
  loadRatesAutoSyncConfig,
  mergeEiborTenors,
  mirrorRatesToWebsiteAndSettings,
  saveLiveRatesHistory,
  savePendingRateDrafts,
  saveRatesAutoSyncConfig,
  syncLiveEiborIfStale,
} from '@/lib/rates/live-eibor-engine';
import {
  fetchAndParseGoogleSheetRates,
  normalizeGoogleSheetCsvUrl,
  parseRmRateCircularText,
} from '@/lib/rates/bank-rate-sheet-sync';

export const dynamic = 'force-dynamic';

const VALID_PROFILES: LoanProfile[] = ['STL', 'NSTL', 'SE_FULL', 'SE_LOW', 'NR'];
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

function canPublishRates(role: string): boolean {
  return role === 'OWNER' || role === 'OFFICE_ADMIN' || role === 'OPERATIONS_MANAGER';
}

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const url = new URL(req.url);
  const refreshFx = url.searchParams.get('refreshFx') === '1';
  const refreshEibor = url.searchParams.get('refreshEibor') === '1';

  const [eiborSync, pendingDrafts] = await Promise.all([
    syncLiveEiborIfStale({ force: refreshEibor, actor: auth.user.name }),
    loadPendingRateDrafts(),
  ]);
  const autoSyncConfig = await loadRatesAutoSyncConfig();

  const history = eiborSync.history;
  let current = eiborSync.snapshot ?? history[0] ?? getDefaultLiveRatesSnapshot();
  let liveFxStatus: { fetched: boolean; live: boolean; source: string } = {
    fetched: false,
    live: false,
    source: current.source,
  };
  const liveEiborStatus: { fetched: boolean; live: boolean; provider: string; source: string } = eiborSync.liveResult
    ? {
        fetched: true,
        live: eiborSync.liveResult.live,
        provider: eiborSync.liveResult.provider,
        source: eiborSync.liveResult.source,
      }
    : {
        fetched: false,
        live: Boolean(current.eibor.fetchedAtIso),
        provider: autoSyncConfig.eiborProviderLabel || 'CBUAE Official',
        source: current.eibor.source || current.source,
      };

  if (refreshFx) {
    const liveFx = await fetchLiveAedFx();
    liveFxStatus = { fetched: true, live: liveFx.ok, source: liveFx.source };
    if (liveFx.ok && liveFx.fxPerAed) {
      current = { ...current, fxPerAed: liveFx.fxPerAed, source: liveFx.source };
    }
  }

  return NextResponse.json(
    {
      snapshot: current,
      history: history.slice(0, 20),
      banks: resolveLiveBankMatrix(current.bankOverrides, current.eibor),
      extraBanks: EXTRA_PANEL_BANK_RATES,
      autoSyncConfig,
      pendingDrafts: pendingDrafts.filter((d) => d.status === 'PENDING'),
      liveFxStatus,
      liveEiborStatus,
      canPublish: canPublishRates(auth.user.role) && !auth.user.isDemoAccount,
    },
    { headers: NO_STORE_HEADERS },
  );
}

/**
 * Publishes a NEW immutable rate snapshot (never modifies existing cases, quotes, or historical records),
 * or manages auto-sync configuration and Bank RM circular approval drafts.
 */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!canPublishRates(auth.user.role)) {
    return NextResponse.json(
      { error: 'Only Owners, Operations Manager, or Office Admin can publish live market rates.' },
      { status: 403 },
    );
  }
  if (auth.user.isDemoAccount) {
    return NextResponse.json(
      { error: 'Demo Sandbox is read-only for global live rate publishing.' },
      { status: 403 },
    );
  }

  try {
    const body = await req.json();
    const [history, autoSyncConfig, pendingDrafts] = await Promise.all([
      loadLiveRatesHistory(),
      loadRatesAutoSyncConfig(),
      loadPendingRateDrafts(),
    ]);
    const prev = history[0] ?? getDefaultLiveRatesSnapshot();
    const currentBanks = resolveLiveBankMatrix(prev.bankOverrides, prev.eibor);

    // ── Config update (Google Sheet live CSV URL) ──
    if (body.action === 'save_autosync_config') {
      const rawUrl = String(body.googleSheetCsvUrl || '').trim();
      let normalizedUrl = '';
      if (rawUrl) {
        const norm = normalizeGoogleSheetCsvUrl(rawUrl);
        if (!norm) {
          return NextResponse.json(
            { error: 'Invalid Google Sheet URL. Use an https://docs.google.com/spreadsheets/... link.' },
            { status: 400 },
          );
        }
        normalizedUrl = norm;
      }
      const nextCfg = await saveRatesAutoSyncConfig({ googleSheetCsvUrl: normalizedUrl });
      return NextResponse.json({
        ok: true,
        autoSyncConfig: nextCfg,
        snapshot: prev,
        history: history.slice(0, 20),
        banks: currentBanks,
        extraBanks: EXTRA_PANEL_BANK_RATES,
        pendingDrafts: pendingDrafts.filter((d) => d.status === 'PENDING'),
      });
    }

    // ── Submit RM Circular Draft for Approval Queue ──
    if (body.action === 'submit_circular_draft') {
      const rawText = String(body.circularText || '').trim();
      const sourceLabel = String(body.sourceLabel || 'Bank RM Rate Circular').trim().slice(0, 120);
      const parsed = parseRmRateCircularText(rawText);
      if (parsed.overrides.length === 0) {
        return NextResponse.json(
          { error: parsed.warnings[0] || 'Could not detect any bank rate lines in the pasted circular.' },
          { status: 400 },
        );
      }
      const diffs = diffBankRateOverrides(currentBanks, parsed.overrides);
      const draft: PendingRateDraft = {
        id: `DRF-${Date.now().toString(36).toUpperCase()}`,
        createdAtIso: new Date().toISOString(),
        submittedBy: auth.user.name,
        sourceLabel,
        rawExcerpt: rawText.slice(0, 500),
        changes: parsed.overrides,
        status: 'PENDING',
      };
      const nextDrafts = [draft, ...pendingDrafts];
      await savePendingRateDrafts(nextDrafts);
      return NextResponse.json({
        ok: true,
        draft,
        diffs,
        pendingDrafts: nextDrafts.filter((d) => d.status === 'PENDING'),
        snapshot: prev,
        history: history.slice(0, 20),
        banks: currentBanks,
        extraBanks: EXTRA_PANEL_BANK_RATES,
        autoSyncConfig,
      });
    }

    // ── Reject Pending Draft ──
    if (body.action === 'reject_draft' && body.draftId) {
      const nextDrafts = pendingDrafts.map((d) =>
        d.id === body.draftId
          ? { ...d, status: 'REJECTED' as const, reviewedBy: auth.user.name, reviewedAtIso: new Date().toISOString() }
          : d,
      );
      await savePendingRateDrafts(nextDrafts);
      return NextResponse.json({
        ok: true,
        pendingDrafts: nextDrafts.filter((d) => d.status === 'PENDING'),
        snapshot: prev,
        history: history.slice(0, 20),
        banks: currentBanks,
        extraBanks: EXTRA_PANEL_BANK_RATES,
        autoSyncConfig,
      });
    }

    let nextFx = { ...prev.fxPerAed };
    let nextEibor = { ...prev.eibor };
    let nextOverrides: BankRateOverride[] = [...prev.bankOverrides];
    let source = prev.source;
    let note = typeof body.note === 'string' ? body.note.slice(0, 240) : '';
    let liveSynced = true;
    let syncDetails: Record<string, unknown> = {};
    let updatedDrafts = pendingDrafts;

    if (body.action === 'approve_draft' && body.draftId) {
      const target = pendingDrafts.find((d) => d.id === body.draftId && d.status === 'PENDING');
      if (!target) {
        return NextResponse.json({ error: 'Pending rate draft not found or already reviewed.' }, { status: 404 });
      }
      nextOverrides = mergeBankRateOverrides(nextOverrides, target.changes);
      if (target.eiborPatch) {
        nextEibor = { ...nextEibor, ...target.eiborPatch };
      }
      source = `Approved Circular: ${target.sourceLabel} (${target.changes.length} updates)`;
      note = note || `Approved by ${auth.user.name} from ${target.sourceLabel}. Old deals remain locked.`;
      updatedDrafts = pendingDrafts.map((d) =>
        d.id === target.id
          ? { ...d, status: 'APPROVED' as const, reviewedBy: auth.user.name, reviewedAtIso: new Date().toISOString() }
          : d,
      );
      await savePendingRateDrafts(updatedDrafts);
    } else if (body.action === 'sync_live_all' || body.action === 'sync_live_eibor') {
      const [eiborRes, fxRes] = await Promise.all([
        fetchLiveCbuaeEibor(prev.eibor.baseRatePct),
        body.action === 'sync_live_all' ? fetchLiveAedFx() : Promise.resolve({ ok: false, source: prev.source } as { ok: boolean; fxPerAed?: LiveRatesSnapshot['fxPerAed']; source: string }),
      ]);

      let sheetOverridesCount = 0;
      if (body.action === 'sync_live_all' && autoSyncConfig.googleSheetCsvUrl) {
        try {
          const sheetRes = await fetchAndParseGoogleSheetRates(autoSyncConfig.googleSheetCsvUrl);
          if (sheetRes.overrides.length > 0) {
            nextOverrides = mergeBankRateOverrides(nextOverrides, sheetRes.overrides);
            sheetOverridesCount = sheetRes.overrides.length;
          }
        } catch {
          /* non-fatal if sheet temporarily unavailable */
        }
      }

      if (eiborRes.ok && eiborRes.eibor) {
        const incomingDate = eiborRes.eibor.asOfDate || prev.eibor.asOfDate;
        if (!prev.eibor.asOfDate || !incomingDate || incomingDate >= prev.eibor.asOfDate) {
          nextEibor = mergeEiborTenors(nextEibor, { ...eiborRes.eibor, asOfDate: incomingDate });
        }
      }
      if (fxRes.ok && fxRes.fxPerAed) {
        nextFx = fxRes.fxPerAed;
      }

      const anyLive = eiborRes.live || fxRes.ok || sheetOverridesCount > 0;
      liveSynced = anyLive;
      syncDetails = {
        eiborLive: eiborRes.live,
        eiborProvider: eiborRes.provider,
        eiborAttempts: eiborRes.attempts,
        fxLive: fxRes.ok,
        sheetOverridesCount,
      };

      await saveRatesAutoSyncConfig({
        lastAutoSyncIso: new Date().toISOString(),
        lastAutoSyncStatus: anyLive
          ? `Synced (EIBOR: ${eiborRes.live ? `${eiborRes.provider} · ${nextEibor.asOfDate}` : 'retained'}, FX: ${fxRes.ok ? 'live' : 'retained'}${sheetOverridesCount ? `, Sheet: ${sheetOverridesCount} rows` : ''})`
          : 'Live external endpoints unreachable; verified snapshot retained safely',
        ...(eiborRes.live ? { lastEiborLiveSyncIso: new Date().toISOString() } : {}),
        ...(sheetOverridesCount > 0 ? { lastSheetSyncIso: new Date().toISOString() } : {}),
      });

      if (!anyLive) {
        return NextResponse.json(
          {
            ok: true,
            liveSynced: false,
            syncDetails,
            message:
              `External EIBOR feeds were temporarily unreachable. Your verified ${prev.eibor.asOfDate} CBUAE EIBOR (3M: ` +
              `${prev.eibor.threeMonth}%) and bank matrix remain active. Use the 1-click EIBOR / Excel / Google Sheet sync if needed.`,
            snapshot: prev,
            history: history.slice(0, 20),
            banks: currentBanks,
            extraBanks: EXTRA_PANEL_BANK_RATES,
            autoSyncConfig: await loadRatesAutoSyncConfig(),
            pendingDrafts: updatedDrafts.filter((d) => d.status === 'PENDING'),
          },
          { headers: NO_STORE_HEADERS },
        );
      }

      const eiborChanged = hasEiborChanged(prev.eibor, nextEibor);
      const fxChanged = JSON.stringify(nextFx) !== JSON.stringify(prev.fxPerAed);
      const overridesChanged = JSON.stringify(nextOverrides) !== JSON.stringify(prev.bankOverrides);
      if (!eiborChanged && !fxChanged && !overridesChanged) {
        return NextResponse.json(
          {
            ok: true,
            liveSynced: true,
            syncDetails,
            message: `Verified live CBUAE EIBOR (${prev.eibor.asOfDate} · 3M: ${prev.eibor.threeMonth}%) and FX are already up to date.`,
            snapshot: prev,
            history: history.slice(0, 20),
            banks: currentBanks,
            extraBanks: EXTRA_PANEL_BANK_RATES,
            autoSyncConfig: await loadRatesAutoSyncConfig(),
            pendingDrafts: updatedDrafts.filter((d) => d.status === 'PENDING'),
          },
          { headers: NO_STORE_HEADERS },
        );
      }

      const parts: string[] = [];
      if (eiborRes.live) parts.push(`Live EIBOR (${eiborRes.provider})`);
      if (fxRes.ok) parts.push('Live AED FX');
      if (sheetOverridesCount > 0) parts.push(`Google Sheet (${sheetOverridesCount} bank rows)`);
      source = parts.join(' + ');
      note = note || `Synced ${parts.join(', ')}. All existing cases remain locked at their original rate.`;
    } else if (body.action === 'sync_live_fx') {
      const live = await fetchLiveAedFx();
      if (live.ok && live.fxPerAed) {
        nextFx = live.fxPerAed;
        source = live.source;
        note = note || 'Auto-synced live AED exchange rates (old records untouched).';
      } else {
        return NextResponse.json({
          ok: true,
          liveSynced: false,
          message: 'Live FX endpoint unreachable from current network; existing snapshot retained safely.',
          snapshot: prev,
          history: history.slice(0, 20),
          banks: currentBanks,
          extraBanks: EXTRA_PANEL_BANK_RATES,
          autoSyncConfig,
          pendingDrafts: updatedDrafts.filter((d) => d.status === 'PENDING'),
        });
      }
    } else if (body.action === 'update_eibor' && body.eibor) {
      const e = body.eibor as Partial<LiveRatesSnapshot['eibor']>;
      // A published fixing must be a real, positive percentage (rejects '', null, 0, negatives, NaN).
      const validRate = (v: unknown): v is number | string =>
        v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= 50;
      const dubaiToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
      nextEibor = {
        asOfDate: typeof e.asOfDate === 'string' && e.asOfDate ? e.asOfDate.slice(0, 20) : dubaiToday,
        valueDate: typeof e.valueDate === 'string' && e.valueDate ? e.valueDate.slice(0, 20) : prev.eibor.valueDate,
        baseRatePct: validRate(e.baseRatePct) ? Number(e.baseRatePct) : prev.eibor.baseRatePct,
        overnight: validRate(e.overnight) ? Number(e.overnight) : prev.eibor.overnight,
        oneWeek: validRate(e.oneWeek) ? Number(e.oneWeek) : prev.eibor.oneWeek,
        oneMonth: validRate(e.oneMonth) ? Number(e.oneMonth) : prev.eibor.oneMonth,
        threeMonth: validRate(e.threeMonth) ? Number(e.threeMonth) : prev.eibor.threeMonth,
        sixMonth: validRate(e.sixMonth) ? Number(e.sixMonth) : prev.eibor.sixMonth,
        oneYear: validRate(e.oneYear) ? Number(e.oneYear) : prev.eibor.oneYear,
        source: `Verified CBUAE Fixing (${auth.user.name})`,
        fetchedAtIso: new Date().toISOString(),
      };
      source = `Verified CBUAE EIBOR Update (${nextEibor.asOfDate} · 3M: ${nextEibor.threeMonth}%)`;
      note = note || `Updated CBUAE EIBOR fixing (3M: ${nextEibor.threeMonth}%). Old deals remain locked at their original rates.`;
    } else if (body.action === 'update_bank_rate' && body.override) {
      const ov = body.override as Partial<BankRateOverride>;
      const profile = VALID_PROFILES.includes(ov.profile as LoanProfile) ? (ov.profile as LoanProfile) : 'STL';
      const bankCode = String(ov.bankCode || '').trim().toUpperCase().slice(0, 16);
      const fixedRatePct = ov.fixedRatePct !== undefined ? Number(ov.fixedRatePct) : undefined;
      if (!bankCode || (fixedRatePct !== undefined && (!Number.isFinite(fixedRatePct) || fixedRatePct <= 0 || fixedRatePct > 25))) {
        return NextResponse.json({ error: 'Provide a valid bankCode and fixedRatePct (0.01–25).' }, { status: 400 });
      }
      const dubaiToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
      const cleanOverride: BankRateOverride = {
        bankCode,
        profile,
        fixedRatePct,
        fixedMonths: Number.isFinite(Number(ov.fixedMonths)) ? Number(ov.fixedMonths) : undefined,
        followOnMarginPct: Number.isFinite(Number(ov.followOnMarginPct)) ? Number(ov.followOnMarginPct) : undefined,
        followOnEiborMonths:
          Number.isFinite(Number(ov.followOnEiborMonths)) && [1, 3, 6, 12].includes(Number(ov.followOnEiborMonths))
            ? Number(ov.followOnEiborMonths)
            : undefined,
        floorRatePct: Number.isFinite(Number(ov.floorRatePct)) ? Number(ov.floorRatePct) : undefined,
        processingFeePct: Number.isFinite(Number(ov.processingFeePct)) ? Number(ov.processingFeePct) : undefined,
        processingFeeMinAed: Number.isFinite(Number(ov.processingFeeMinAed)) ? Number(ov.processingFeeMinAed) : undefined,
        valuationFeeAed: Number.isFinite(Number(ov.valuationFeeAed)) ? Number(ov.valuationFeeAed) : undefined,
        lifeInsurancePaPct: Number.isFinite(Number(ov.lifeInsurancePaPct)) ? Number(ov.lifeInsurancePaPct) : undefined,
        propertyInsurancePaPct: Number.isFinite(Number(ov.propertyInsurancePaPct)) ? Number(ov.propertyInsurancePaPct) : undefined,
        propertyInsuranceFreeMonths: Number.isFinite(Number(ov.propertyInsuranceFreeMonths))
          ? Number(ov.propertyInsuranceFreeMonths)
          : undefined,
        minSalaryAed: Number.isFinite(Number(ov.minSalaryAed)) ? Number(ov.minSalaryAed) : undefined,
        maxLtvPct: Number.isFinite(Number(ov.maxLtvPct)) ? Number(ov.maxLtvPct) : undefined,
        partialPaymentText: typeof ov.partialPaymentText === 'string' && ov.partialPaymentText.trim() ? ov.partialPaymentText.trim().slice(0, 350) : undefined,
        earlySettlementText: typeof ov.earlySettlementText === 'string' && ov.earlySettlementText.trim() ? ov.earlySettlementText.trim().slice(0, 350) : undefined,
        rateTermsText: typeof ov.rateTermsText === 'string' && ov.rateTermsText.trim() ? ov.rateTermsText.trim().slice(0, 500) : undefined,
        followOnText: typeof ov.followOnText === 'string' && ov.followOnText.trim() ? ov.followOnText.trim().slice(0, 300) : undefined,
        effectiveDate: typeof ov.effectiveDate === 'string' && ov.effectiveDate.trim() ? ov.effectiveDate.trim().slice(0, 24) : dubaiToday,
        circularRef: typeof ov.circularRef === 'string' && ov.circularRef.trim() ? ov.circularRef.trim().slice(0, 80) : undefined,
        note: typeof ov.note === 'string' && ov.note.trim() ? ov.note.trim().slice(0, 140) : undefined,
      };

      nextOverrides = mergeBankRateOverrides(nextOverrides, [cleanOverride]);
      source = `Bank Condition Update (${bankCode} ${profile}${fixedRatePct ? ` @ ${fixedRatePct}%` : ''})`;
      note = note || `Published updated ${bankCode} ${profile} rates & conditions for future quotes only.`;
    } else {
      return NextResponse.json({ error: 'Unsupported live rates action.' }, { status: 400 });
    }

    const nextSnap: LiveRatesSnapshot = {
      snapshotId: `SNAP-V${prev.version + 1}-${Date.now().toString().slice(-5)}`,
      version: prev.version + 1,
      effectiveFromIso: new Date().toISOString(),
      updatedBy: auth.user.name,
      source,
      eibor: nextEibor,
      fxPerAed: nextFx,
      bankOverrides: nextOverrides,
      note,
    };

    const nextHistory = [nextSnap, ...history];
    const persisted = await saveLiveRatesHistory(nextHistory);
    await mirrorRatesToWebsiteAndSettings(nextSnap);

    await logAudit(auth.user, 'live_market_rates', nextSnap.snapshotId, 'LIVE_RATES_SNAPSHOT_PUBLISHED', {
      version: nextSnap.version,
      source: nextSnap.source,
      persisted,
      eibor3m: nextSnap.eibor.threeMonth,
    });

    return NextResponse.json({
      ok: true,
      liveSynced,
      syncDetails,
      persisted,
      snapshot: nextSnap,
      history: nextHistory.slice(0, 20),
      banks: resolveLiveBankMatrix(nextSnap.bankOverrides, nextSnap.eibor),
      extraBanks: EXTRA_PANEL_BANK_RATES,
      autoSyncConfig: await loadRatesAutoSyncConfig(),
      pendingDrafts: updatedDrafts.filter((d) => d.status === 'PENDING'),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to publish rate snapshot' },
      { status: 400 },
    );
  }
}
