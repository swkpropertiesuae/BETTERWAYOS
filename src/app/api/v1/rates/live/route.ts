import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';
import {
  EXTRA_PANEL_BANK_RATES,
  getDefaultLiveRatesSnapshot,
  resolveLiveBankMatrix,
  type BankRateOverride,
  type LiveRatesSnapshot,
} from '@/lib/domain/live-rates';
import type { LoanProfile } from '@/lib/domain/proposal-rates';

const SETTING_KEY = 'live_market_rates_history_v1';

async function loadHistory(): Promise<LiveRatesSnapshot[]> {
  try {
    const db = await getSupabaseAdmin();
    const { data } = await db.from('app_settings').select('value').eq('key', SETTING_KEY).maybeSingle();
    const arr = Array.isArray(data?.value) ? (data.value as LiveRatesSnapshot[]) : [];
    if (arr.length > 0) return arr;
  } catch {
    /* fallback to baseline snapshot if table/row not yet created */
  }
  return [getDefaultLiveRatesSnapshot()];
}

async function saveHistory(history: LiveRatesSnapshot[]): Promise<boolean> {
  try {
    const db = await getSupabaseAdmin();
    const trimmed = history.slice(0, 40); // retain last 40 immutable snapshots
    const { error } = await db
      .from('app_settings')
      .upsert({ key: SETTING_KEY, value: trimmed, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    return !error;
  } catch {
    return false;
  }
}

async function fetchPublicLiveFx(): Promise<{
  ok: boolean;
  fxPerAed?: Record<'USD' | 'EUR' | 'GBP' | 'SAR' | 'INR', number>;
  source: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/AED', {
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, source: 'Cached CBUAE / Market Fallback' };
    const data = (await res.json()) as { result?: string; rates?: Record<string, number> };
    const r = data?.rates;
    if (data?.result === 'success' && r && r.USD && r.EUR && r.GBP && r.SAR && r.INR) {
      return {
        ok: true,
        fxPerAed: {
          USD: Number(r.USD),
          EUR: Number(r.EUR),
          GBP: Number(r.GBP),
          SAR: Number(r.SAR),
          INR: Number(r.INR),
        },
        source: 'Live FX Feed (open.er-api.com / AED Base)',
      };
    }
    return { ok: false, source: 'Cached CBUAE / Market Fallback' };
  } catch {
    return { ok: false, source: 'Cached CBUAE / Market Fallback (offline mode)' };
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const url = new URL(req.url);
  const refreshFx = url.searchParams.get('refreshFx') === '1';
  const history = await loadHistory();
  let current = history[0] ?? getDefaultLiveRatesSnapshot();
  let liveFxStatus: { fetched: boolean; live: boolean; source: string } = {
    fetched: false,
    live: false,
    source: current.source,
  };

  if (refreshFx) {
    const live = await fetchPublicLiveFx();
    liveFxStatus = { fetched: true, live: live.ok, source: live.source };
    if (live.ok && live.fxPerAed) {
      current = {
        ...current,
        fxPerAed: live.fxPerAed,
        source: live.source,
      };
    }
  }

  return NextResponse.json({
    snapshot: current,
    history: history.slice(0, 15),
    banks: resolveLiveBankMatrix(current.bankOverrides),
    extraBanks: EXTRA_PANEL_BANK_RATES,
    liveFxStatus,
  });
}

/**
 * Appends a NEW immutable rate snapshot (never modifies existing cases, quotes, or historical records).
 */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
    return NextResponse.json({ error: 'Only Owners or Office Admin can publish new live rate snapshots.' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const history = await loadHistory();
    const prev = history[0] ?? getDefaultLiveRatesSnapshot();

    let nextFx = { ...prev.fxPerAed };
    let nextEibor = { ...prev.eibor };
    let nextOverrides: BankRateOverride[] = [...prev.bankOverrides];
    let source = prev.source;
    let note = typeof body.note === 'string' ? body.note.slice(0, 240) : '';

    if (body.action === 'sync_live_fx') {
      const live = await fetchPublicLiveFx();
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
          history: history.slice(0, 15),
          banks: resolveLiveBankMatrix(prev.bankOverrides),
          extraBanks: EXTRA_PANEL_BANK_RATES,
        });
      }
    } else if (body.action === 'update_eibor' && body.eibor) {
      const e = body.eibor as Partial<LiveRatesSnapshot['eibor']>;
      nextEibor = {
        asOfDate: typeof e.asOfDate === 'string' && e.asOfDate ? e.asOfDate.slice(0, 20) : new Date().toISOString().slice(0, 10),
        baseRatePct: Number.isFinite(Number(e.baseRatePct)) ? Number(e.baseRatePct) : prev.eibor.baseRatePct,
        overnight: Number.isFinite(Number(e.overnight)) ? Number(e.overnight) : prev.eibor.overnight,
        oneMonth: Number.isFinite(Number(e.oneMonth)) ? Number(e.oneMonth) : prev.eibor.oneMonth,
        threeMonth: Number.isFinite(Number(e.threeMonth)) ? Number(e.threeMonth) : prev.eibor.threeMonth,
        sixMonth: Number.isFinite(Number(e.sixMonth)) ? Number(e.sixMonth) : prev.eibor.sixMonth,
        oneYear: Number.isFinite(Number(e.oneYear)) ? Number(e.oneYear) : prev.eibor.oneYear,
      };
      source = `Owner CBUAE EIBOR Update (${nextEibor.asOfDate})`;
      note = note || `Updated CBUAE EIBOR fixing (3M: ${nextEibor.threeMonth}%). Old deals remain locked at their original rates.`;
    } else if (body.action === 'update_bank_rate' && body.override) {
      const ov = body.override as Partial<BankRateOverride>;
      const validProfiles: LoanProfile[] = ['STL', 'NSTL', 'SE_FULL', 'SE_LOW', 'NR'];
      const profile = validProfiles.includes(ov.profile as LoanProfile) ? (ov.profile as LoanProfile) : 'STL';
      const bankCode = String(ov.bankCode || '').trim().toUpperCase().slice(0, 16);
      const fixedRatePct = Number(ov.fixedRatePct);
      if (!bankCode || !Number.isFinite(fixedRatePct) || fixedRatePct <= 0 || fixedRatePct > 25) {
        return NextResponse.json({ error: 'Provide a valid bankCode and fixedRatePct (0.01–25).' }, { status: 400 });
      }
      nextOverrides = nextOverrides.filter((x) => !(x.bankCode === bankCode && x.profile === profile));
      nextOverrides.push({
        bankCode,
        profile,
        fixedRatePct,
        fixedMonths: Number.isFinite(Number(ov.fixedMonths)) ? Number(ov.fixedMonths) : undefined,
        valuationFeeAed: Number.isFinite(Number(ov.valuationFeeAed)) ? Number(ov.valuationFeeAed) : undefined,
        note: typeof ov.note === 'string' ? ov.note.slice(0, 120) : undefined,
      });
      source = `Owner Rate Update (${bankCode} ${profile} -> ${fixedRatePct}%)`;
      note = note || `Published new ${bankCode} ${profile} rate (${fixedRatePct}%) for future quotes only.`;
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
    const persisted = await saveHistory(nextHistory);

    await logAudit(auth.user, 'live_market_rates', nextSnap.snapshotId, 'LIVE_RATES_SNAPSHOT_PUBLISHED', {
      version: nextSnap.version,
      source: nextSnap.source,
      persisted,
    });

    return NextResponse.json({
      ok: true,
      liveSynced: true,
      persisted,
      snapshot: nextSnap,
      history: nextHistory.slice(0, 15),
      banks: resolveLiveBankMatrix(nextSnap.bankOverrides),
      extraBanks: EXTRA_PANEL_BANK_RATES,
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to publish rate snapshot' }, { status: 400 });
  }
}
