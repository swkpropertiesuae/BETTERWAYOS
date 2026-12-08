import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { timingSafeStringEqual } from '@/lib/security/guards';
import {
  getDefaultLiveRatesSnapshot,
  mergeBankRateOverrides,
  resolveLiveBankMatrix,
  type BankRateOverride,
  type LiveRatesSnapshot,
} from '@/lib/domain/live-rates';
import {
  fetchLiveAedFx,
  fetchLiveCbuaeEibor,
  loadLiveRatesHistory,
  loadRatesAutoSyncConfig,
  mirrorRatesToWebsiteAndSettings,
  parseExternalEiborJson,
  saveLiveRatesHistory,
  saveRatesAutoSyncConfig,
} from '@/lib/rates/live-eibor-engine';
import { fetchAndParseGoogleSheetRates } from '@/lib/rates/bank-rate-sheet-sync';

export const dynamic = 'force-dynamic';

async function authorizeCronOrIngest(req: Request): Promise<{ ok: true; actor: string } | { ok: false; error: NextResponse }> {
  const authHeader = req.headers.get('authorization')?.trim() || '';
  const bearer = /^Bearer\s+(\S+)$/i.exec(authHeader)?.[1] || '';
  const headerSecret = req.headers.get('x-betterway-rates-secret')?.trim() || '';
  const candidate = bearer || headerSecret;

  const cronSecret = process.env.CRON_SECRET?.trim() || '';
  const ingestSecret = process.env.BW_RATES_INGEST_SECRET?.trim() || '';

  if (candidate && cronSecret && timingSafeStringEqual(candidate, cronSecret)) {
    return { ok: true, actor: 'Automated CBUAE Daily Cron' };
  }
  if (candidate && ingestSecret && timingSafeStringEqual(candidate, ingestSecret)) {
    return { ok: true, actor: 'Live Rates Webhook Feed' };
  }

  // Fallback to interactive Owner session (for manual testing from OS)
  const session = await requireSession();
  if (!('error' in session) && (session.user.role === 'OWNER' || session.user.role === 'OFFICE_ADMIN')) {
    return { ok: true, actor: session.user.name };
  }

  return {
    ok: false,
    error: NextResponse.json(
      { error: 'UNAUTHORIZED: Provide Bearer CRON_SECRET / BW_RATES_INGEST_SECRET or sign in as Owner.' },
      { status: 401 },
    ),
  };
}

/**
 * Scheduled Weekday Live Sync (GitHub Actions / AWS EventBridge at 07:30 UTC = 11:30 AM Dubai GST Mon–Fri):
 * 1. Fetches live CBUAE EIBOR (LSEG/TradingEconomics/CBUAE)
 * 2. Fetches live AED FX (open.er-api.com)
 * 3. Pulls configured Google Sheets Master Bank Rates CSV if set
 * 4. Publishes a new immutable snapshot ONLY if values actually changed, and updates website CMS.
 */
export async function GET(req: Request) {
  const auth = await authorizeCronOrIngest(req);
  if (!auth.ok) return auth.error;

  const [history, autoSyncConfig] = await Promise.all([
    loadLiveRatesHistory(),
    loadRatesAutoSyncConfig(),
  ]);
  const prev = history[0] ?? getDefaultLiveRatesSnapshot();

  const [eiborRes, fxRes] = await Promise.all([
    fetchLiveCbuaeEibor(prev.eibor.baseRatePct),
    fetchLiveAedFx(),
  ]);

  let nextEibor = { ...prev.eibor };
  let nextFx = { ...prev.fxPerAed };
  let nextOverrides = [...prev.bankOverrides];
  let sheetUpdated = 0;

  if (eiborRes.ok && eiborRes.eibor) {
    const incomingDate = eiborRes.eibor.asOfDate || prev.eibor.asOfDate;
    if (!prev.eibor.asOfDate || !incomingDate || incomingDate >= prev.eibor.asOfDate) {
      nextEibor = { ...nextEibor, ...eiborRes.eibor, asOfDate: incomingDate };
    }
  }
  if (fxRes.ok && fxRes.fxPerAed) {
    nextFx = fxRes.fxPerAed;
  }
  if (autoSyncConfig.googleSheetCsvUrl) {
    try {
      const sheet = await fetchAndParseGoogleSheetRates(autoSyncConfig.googleSheetCsvUrl);
      if (sheet.overrides.length > 0) {
        nextOverrides = mergeBankRateOverrides(nextOverrides, sheet.overrides);
        sheetUpdated = sheet.overrides.length;
      }
    } catch {
      /* non-fatal */
    }
  }

  const anyLive = eiborRes.live || fxRes.ok || sheetUpdated > 0;
  const nowIso = new Date().toISOString();
  await saveRatesAutoSyncConfig({
    lastAutoSyncIso: nowIso,
    lastAutoSyncStatus: anyLive
      ? `Cron OK · EIBOR=${eiborRes.live ? `${eiborRes.provider} (${nextEibor.asOfDate})` : 'retained'} · FX=${fxRes.ok ? 'live' : 'retained'}${sheetUpdated ? ` · Sheet=${sheetUpdated}` : ''}`
      : 'Cron ran · external feeds unreachable; verified snapshot retained',
    ...(eiborRes.live ? { lastEiborLiveSyncIso: nowIso } : {}),
    ...(sheetUpdated > 0 ? { lastSheetSyncIso: nowIso } : {}),
  });

  if (!anyLive) {
    return NextResponse.json(
      {
        ok: true,
        published: false,
        reason: 'No external feed updates available; retained verified snapshot.',
        eiborAttempts: eiborRes.attempts,
        snapshotVersion: prev.version,
        eibor3m: prev.eibor.threeMonth,
        eiborAsOfDate: prev.eibor.asOfDate,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const sameEibor =
    String(nextEibor.asOfDate || '') === String(prev.eibor.asOfDate || '') &&
    Number(nextEibor.overnight) === Number(prev.eibor.overnight) &&
    Number(nextEibor.oneWeek ?? 0) === Number(prev.eibor.oneWeek ?? 0) &&
    Number(nextEibor.oneMonth) === Number(prev.eibor.oneMonth) &&
    Number(nextEibor.threeMonth) === Number(prev.eibor.threeMonth) &&
    Number(nextEibor.sixMonth) === Number(prev.eibor.sixMonth) &&
    Number(nextEibor.oneYear) === Number(prev.eibor.oneYear);
  const sameFx = JSON.stringify(nextFx) === JSON.stringify(prev.fxPerAed);
  const sameOverrides = JSON.stringify(nextOverrides) === JSON.stringify(prev.bankOverrides);
  if (sameEibor && sameFx && sameOverrides) {
    return NextResponse.json(
      {
        ok: true,
        published: false,
        reason: 'Rates unchanged; retained existing snapshot.',
        snapshotVersion: prev.version,
        eibor3m: prev.eibor.threeMonth,
        eiborAsOfDate: prev.eibor.asOfDate,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const parts: string[] = [];
  if (eiborRes.live) parts.push(`Live EIBOR (${eiborRes.provider})`);
  if (fxRes.ok) parts.push('Live AED FX');
  if (sheetUpdated > 0) parts.push(`Google Sheet (${sheetUpdated} rows)`);

  const nextSnap: LiveRatesSnapshot = {
    snapshotId: `SNAP-V${prev.version + 1}-${Date.now().toString().slice(-5)}`,
    version: prev.version + 1,
    effectiveFromIso: nowIso,
    updatedBy: auth.actor,
    source: parts.join(' + '),
    eibor: nextEibor,
    fxPerAed: nextFx,
    bankOverrides: nextOverrides,
    note: `Scheduled automated sync (${parts.join(', ')}). Historical deals unchanged.`,
  };

  const persisted = await saveLiveRatesHistory([nextSnap, ...history]);
  await mirrorRatesToWebsiteAndSettings(nextSnap);

  return NextResponse.json({
    ok: true,
    published: true,
    persisted,
    snapshotVersion: nextSnap.version,
    eibor: nextSnap.eibor,
    fxPerAed: nextSnap.fxPerAed,
    sheetUpdated,
  });
}

/**
 * Authenticated real-time Push Ingest Webhook (for LSEG, AWS EventBridge, n8n/Zapier bank email watchers,
 * or internal Python/Playwright CBUAE collectors):
 * POST /api/v1/rates/cron-sync
 * Header: Authorization: Bearer <BW_RATES_INGEST_SECRET>
 * Body: { eibor?: {...}, fxPerAed?: {...}, bankOverrides?: BankRateOverride[], source?: string, note?: string }
 */
export async function POST(req: Request) {
  const auth = await authorizeCronOrIngest(req);
  if (!auth.ok) return auth.error;

  try {
    const body = (await req.json()) as {
      eibor?: unknown;
      fxPerAed?: Partial<LiveRatesSnapshot['fxPerAed']>;
      bankOverrides?: BankRateOverride[];
      source?: string;
      note?: string;
    };

    const history = await loadLiveRatesHistory();
    const prev = history[0] ?? getDefaultLiveRatesSnapshot();

    let nextEibor = { ...prev.eibor };
    if (body.eibor) {
      const parsedEibor = parseExternalEiborJson(body.eibor, prev.eibor.baseRatePct);
      if (!parsedEibor) {
        return NextResponse.json({ error: 'Invalid eibor payload; must contain valid numeric threeMonth rate.' }, { status: 400 });
      }
      nextEibor = {
        ...nextEibor,
        ...parsedEibor,
        source: body.source?.trim() || 'Live Rates Push Webhook',
        fetchedAtIso: new Date().toISOString(),
      };
    }

    const nextFx = { ...prev.fxPerAed };
    if (body.fxPerAed) {
      for (const k of ['USD', 'EUR', 'GBP', 'SAR', 'INR'] as const) {
        const v = Number(body.fxPerAed[k]);
        if (Number.isFinite(v) && v > 0) nextFx[k] = v;
      }
    }

    const incomingOverrides = Array.isArray(body.bankOverrides) ? body.bankOverrides : [];
    const nextOverrides =
      incomingOverrides.length > 0 ? mergeBankRateOverrides(prev.bankOverrides, incomingOverrides) : prev.bankOverrides;

    const nowIso = new Date().toISOString();
    const nextSnap: LiveRatesSnapshot = {
      snapshotId: `SNAP-V${prev.version + 1}-${Date.now().toString().slice(-5)}`,
      version: prev.version + 1,
      effectiveFromIso: nowIso,
      updatedBy: auth.actor,
      source: body.source?.trim().slice(0, 140) || `Push Ingest (${nextEibor.asOfDate})`,
      eibor: nextEibor,
      fxPerAed: nextFx,
      bankOverrides: nextOverrides,
      note: body.note?.trim().slice(0, 240) || 'Published via authenticated live rates webhook.',
    };

    const persisted = await saveLiveRatesHistory([nextSnap, ...history]);
    await saveRatesAutoSyncConfig({
      lastAutoSyncIso: nowIso,
      lastAutoSyncStatus: `Webhook Push OK (${nextSnap.source})`,
      ...(body.eibor ? { lastEiborLiveSyncIso: nowIso } : {}),
    });
    await mirrorRatesToWebsiteAndSettings(nextSnap);

    return NextResponse.json({
      ok: true,
      persisted,
      snapshot: nextSnap,
      banksCount: resolveLiveBankMatrix(nextSnap.bankOverrides, nextSnap.eibor).length,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Webhook rates ingest failed' },
      { status: 400 },
    );
  }
}
