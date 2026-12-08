import { NextResponse } from 'next/server';
import { EXTRA_PANEL_BANK_RATES, resolveLiveBankMatrix } from '@/lib/domain/live-rates';
import { getLatestLiveRatesSnapshot } from '@/lib/rates/live-eibor-engine';

export const dynamic = 'force-dynamic';

/**
 * Public read-only live UAE Mortgage Rates & EIBOR JSON feed for betterwaymortgages.ae & mobile clients.
 * Always serves the latest published immutable snapshot without exposing any internal CRM/staff data.
 */
export async function GET() {
  const snapshot = await getLatestLiveRatesSnapshot({ autoRefreshIfStale: true });
  const banks = resolveLiveBankMatrix(snapshot.bankOverrides, snapshot.eibor);
  const allowOrigin = process.env.BW_WEBSITE_URL?.trim() || '*';

  return NextResponse.json(
    {
      ok: true,
      brand: 'Betterway Mortgages LLC',
      snapshotId: snapshot.snapshotId,
      version: snapshot.version,
      effectiveFromIso: snapshot.effectiveFromIso,
      source: snapshot.source,
      eibor: snapshot.eibor,
      fxPerAed: snapshot.fxPerAed,
      banks,
      extraBanks: EXTRA_PANEL_BANK_RATES,
    },
    {
      headers: {
        'Access-Control-Allow-Origin': allowOrigin,
        Vary: 'Origin',
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      },
    },
  );
}
