import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { resolveLiveBankMatrix } from '@/lib/domain/live-rates';
import { getLatestLiveRatesSnapshot } from '@/lib/rates/live-eibor-engine';
import { buildMasterBankRatesTemplateWorkbook } from '@/lib/rates/bank-rate-sheet-sync';
import { sanitizeHeaderFileName } from '@/lib/security/guards';

export const dynamic = 'force-dynamic';

/** Downloads a pre-filled official `.xlsx` Master Bank Rates & Conditions workbook for Excel or Google Sheets sync. */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const snap = await getLatestLiveRatesSnapshot();
  const banks = resolveLiveBankMatrix(snap.bankOverrides, snap.eibor);
  const buffer = await buildMasterBankRatesTemplateWorkbook(banks, snap.eibor);
  const filename = sanitizeHeaderFileName(
    `Betterway_UAE_Master_Bank_Rates_v${snap.version}_${snap.eibor.asOfDate}.xlsx`,
    'Betterway_UAE_Master_Bank_Rates.xlsx',
  );

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
