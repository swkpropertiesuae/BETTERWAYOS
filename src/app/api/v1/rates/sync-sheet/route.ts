import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import {
  EXTRA_PANEL_BANK_RATES,
  diffBankRateOverrides,
  getDefaultLiveRatesSnapshot,
  mergeBankRateOverrides,
  resolveLiveBankMatrix,
  type LiveRatesSnapshot,
} from '@/lib/domain/live-rates';
import {
  loadLiveRatesHistory,
  loadPendingRateDrafts,
  loadRatesAutoSyncConfig,
  mirrorRatesToWebsiteAndSettings,
  saveLiveRatesHistory,
  saveRatesAutoSyncConfig,
} from '@/lib/rates/live-eibor-engine';
import {
  fetchAndParseGoogleSheetRates,
  parseBankRatesCsvText,
  parseBankRatesExcelBuffer,
  parseRmRateCircularText,
  type SheetParseResult,
} from '@/lib/rates/bank-rate-sheet-sync';

function canPublishRates(role: string): boolean {
  return role === 'OWNER' || role === 'OFFICE_ADMIN' || role === 'OPERATIONS_MANAGER';
}

/**
 * Bulk sync & diff preview endpoint for UAE Bank Rates & Conditions:
 * - Multipart form-data upload: `.xlsx` or `.csv` Master Bank Rates sheet (`mode=preview|publish`)
 * - JSON body `{ googleSheetCsvUrl, mode: 'preview'|'publish', saveUrl?: boolean }`
 * - JSON body `{ circularText, mode: 'preview'|'publish' }`
 */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!canPublishRates(auth.user.role)) {
    return NextResponse.json(
      { error: 'Only Owners, Operations Manager, or Office Admin can import bank rate sheets.' },
      { status: 403 },
    );
  }
  if (auth.user.isDemoAccount) {
    return NextResponse.json({ error: 'Demo Sandbox is read-only for global bank rate imports.' }, { status: 403 });
  }

  try {
    const contentType = req.headers.get('content-type') || '';
    let mode: 'preview' | 'publish' = 'preview';
    let sourceLabel = 'Master Bank Rates Sheet';
    let parsed: SheetParseResult;

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const file = form.get('file');
      mode = String(form.get('mode') || 'preview') === 'publish' ? 'publish' : 'preview';
      if (!(file instanceof File)) {
        return NextResponse.json({ error: 'Upload a valid .xlsx or .csv Master Bank Rates file.' }, { status: 400 });
      }
      if (file.size > 6 * 1024 * 1024) {
        return NextResponse.json({ error: 'Rate sheet exceeds 6 MB safety limit.' }, { status: 400 });
      }
      const lowerName = file.name.toLowerCase();
      sourceLabel = `Uploaded Sheet: ${file.name.slice(0, 80)}`;
      if (lowerName.endsWith('.csv')) {
        parsed = parseBankRatesCsvText(await file.text());
      } else if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xlsm')) {
        parsed = await parseBankRatesExcelBuffer(await file.arrayBuffer());
      } else {
        return NextResponse.json({ error: 'Unsupported file type. Upload .xlsx, .xlsm, or .csv.' }, { status: 400 });
      }
    } else {
      const body = (await req.json()) as {
        googleSheetCsvUrl?: string;
        circularText?: string;
        sourceLabel?: string;
        mode?: string;
        saveUrl?: boolean;
      };
      mode = body.mode === 'publish' ? 'publish' : 'preview';

      if (body.googleSheetCsvUrl?.trim()) {
        const res = await fetchAndParseGoogleSheetRates(body.googleSheetCsvUrl);
        parsed = res;
        sourceLabel = body.sourceLabel?.trim() || 'Live Google Sheets Master Rate Grid';
        if (body.saveUrl) {
          await saveRatesAutoSyncConfig({
            googleSheetCsvUrl: res.normalizedUrl,
            lastSheetSyncIso: new Date().toISOString(),
          });
        }
      } else if (body.circularText?.trim()) {
        parsed = parseRmRateCircularText(body.circularText);
        sourceLabel = body.sourceLabel?.trim() || 'Bank RM Rate Circular';
      } else {
        return NextResponse.json(
          { error: 'Provide an Excel/CSV file, a Google Sheet URL, or pasted RM circular text.' },
          { status: 400 },
        );
      }
    }

    const history = await loadLiveRatesHistory();
    const prev = history[0] ?? getDefaultLiveRatesSnapshot();
    const currentBanks = resolveLiveBankMatrix(prev.bankOverrides, prev.eibor);
    const diffs = diffBankRateOverrides(currentBanks, parsed.overrides);

    if (mode === 'preview') {
      return NextResponse.json({
        ok: true,
        mode: 'preview',
        sourceLabel,
        rowsProcessed: parsed.rowsProcessed,
        parsedOverridesCount: parsed.overrides.length,
        eiborPatch: parsed.eiborPatch ?? null,
        diffs,
        warnings: parsed.warnings,
      });
    }

    if (parsed.overrides.length === 0 && !parsed.eiborPatch) {
      return NextResponse.json(
        { error: parsed.warnings[0] || 'No valid bank rate updates found to publish.' },
        { status: 400 },
      );
    }

    const nextOverrides = mergeBankRateOverrides(prev.bankOverrides, parsed.overrides);
    const nextEibor = parsed.eiborPatch ? { ...prev.eibor, ...parsed.eiborPatch } : prev.eibor;

    const nextSnap: LiveRatesSnapshot = {
      snapshotId: `SNAP-V${prev.version + 1}-${Date.now().toString().slice(-5)}`,
      version: prev.version + 1,
      effectiveFromIso: new Date().toISOString(),
      updatedBy: auth.user.name,
      source: `${sourceLabel} (${diffs.length || parsed.overrides.length} updates)`,
      eibor: nextEibor,
      fxPerAed: prev.fxPerAed,
      bankOverrides: nextOverrides,
      note: `Bulk imported ${parsed.overrides.length} bank profile entries (${diffs.length} changed conditions). Existing cases remain locked.`,
    };

    const nextHistory = [nextSnap, ...history];
    const persisted = await saveLiveRatesHistory(nextHistory);
    await saveRatesAutoSyncConfig({ lastSheetSyncIso: new Date().toISOString() });
    await mirrorRatesToWebsiteAndSettings(nextSnap);

    await logAudit(auth.user, 'live_market_rates', nextSnap.snapshotId, 'BANK_RATE_SHEET_PUBLISHED', {
      version: nextSnap.version,
      sourceLabel,
      overridesCount: parsed.overrides.length,
      diffsCount: diffs.length,
      persisted,
    });

    return NextResponse.json({
      ok: true,
      mode: 'publish',
      persisted,
      sourceLabel,
      diffs,
      warnings: parsed.warnings,
      snapshot: nextSnap,
      history: nextHistory.slice(0, 20),
      banks: resolveLiveBankMatrix(nextSnap.bankOverrides, nextSnap.eibor),
      extraBanks: EXTRA_PANEL_BANK_RATES,
      autoSyncConfig: await loadRatesAutoSyncConfig(),
      pendingDrafts: (await loadPendingRateDrafts()).filter((d) => d.status === 'PENDING'),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Rate sheet sync failed' },
      { status: 400 },
    );
  }
}
