import { describe, expect, it } from 'vitest';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import {
  computeLiveFollowOnRate,
  diffBankRateOverrides,
  getDefaultLiveRatesSnapshot,
  mergeBankRateOverrides,
  resolveLiveBankMatrix,
} from '@/lib/domain/live-rates';
import {
  normalizeCbuaeDate,
  parseCbuaeEiborHtml,
  parseExternalEiborJson,
} from '@/lib/rates/live-eibor-engine';
import {
  buildMasterBankRatesTemplateWorkbook,
  normalizeGoogleSheetCsvUrl,
  parseBankRatesCsvText,
  parseBankRatesExcelBuffer,
  parseRmRateCircularText,
} from '@/lib/rates/bank-rate-sheet-sync';

describe('Live CBUAE EIBOR & All UAE Bank Conditions Sync Engine', () => {
  it('1. Parses official CBUAE HTML tables (English & Arabic) and external licensed JSON feeds accurately', () => {
    expect(EIBOR_SNAPSHOT.asOfDate).toBe('2026-12-04');
    expect(EIBOR_SNAPSHOT.latest.threeMonth).toBe(4.49215);
    expect(EIBOR_SNAPSHOT.latest.oneWeek).toBe(3.9949);

    expect(normalizeCbuaeDate('04 December 2026')).toBe('2026-12-04');
    expect(normalizeCbuaeDate('الجمعة 04 ديسمبر 2026')).toBe('2026-12-04');
    expect(normalizeCbuaeDate('08/12/2026')).toBe('2026-12-08');

    const cbuaeHtmlEn = `
      <table>
        <tr><th>Date</th><th>Value Date</th><th>O/N</th><th>1W</th><th>1M</th><th>3M</th><th>6M</th><th>1Y</th></tr>
        <tr><td>01 December 2026</td><td>07 December 2026</td><td>3.713050</td><td>3.980780</td><td>4.268810</td><td>4.438190</td><td>4.705310</td><td>4.716580</td></tr>
        <tr><td>04 December 2026</td><td>08 December 2026</td><td>3.754500</td><td>3.994900</td><td>4.316140</td><td>4.492150</td><td>4.739460</td><td>4.761600</td></tr>
      </table>
    `;
    const parsedEn = parseCbuaeEiborHtml(cbuaeHtmlEn);
    expect(parsedEn?.asOfDate).toBe('2026-12-04');
    expect(parsedEn?.valueDate).toBe('2026-12-08');
    expect(parsedEn?.overnight).toBe(3.7545);
    expect(parsedEn?.oneWeek).toBe(3.9949);
    expect(parsedEn?.oneMonth).toBe(4.31614);
    expect(parsedEn?.threeMonth).toBe(4.49215);
    expect(parsedEn?.sixMonth).toBe(4.73946);
    expect(parsedEn?.oneYear).toBe(4.7616);

    const cbuaeHtmlAr = `
      <table>
        <tr><th>Date</th><th>O/N</th><th>أسبوع واحد</th><th>شهر واحد</th><th>ثلاثة أشهر</th><th>ستة أشهر</th><th>سنة واحدة</th></tr>
        <tr><td>الجمعة 04 ديسمبر 2026</td><td>3.754500</td><td>3.994900</td><td>4.316140</td><td>4.492150</td><td>4.739460</td><td>4.761600</td></tr>
      </table>
    `;
    const parsedAr = parseCbuaeEiborHtml(cbuaeHtmlAr);
    expect(parsedAr?.threeMonth).toBe(4.49215);
    expect(parsedAr?.oneMonth).toBe(4.31614);

    const parsedJson = parseExternalEiborJson({
      asOfDate: '2026-12-05',
      eibor_3m: 4.51025,
      eibor_1m: 4.331,
      eibor_6m: 4.75,
      baseRatePct: 3.9,
    });
    expect(parsedJson?.threeMonth).toBe(4.51025);
    expect(parsedJson?.oneMonth).toBe(4.331);
  });

  it('2. Recalculates every bank live follow-on variable rate dynamically when EIBOR moves', () => {
    const snap = getDefaultLiveRatesSnapshot();
    const lowEibor = { ...snap.eibor, oneMonth: 3.5, threeMonth: 3.75, sixMonth: 4.0, oneYear: 4.1 };
    const highEibor = { ...snap.eibor, oneMonth: 4.5, threeMonth: 4.75, sixMonth: 5.0, oneYear: 5.1 };

    expect(computeLiveFollowOnRate(1.5, 3, lowEibor)).toBe(5.25);
    expect(computeLiveFollowOnRate(1.5, 3, highEibor)).toBe(6.25);
    expect(computeLiveFollowOnRate(1.5, 3, lowEibor, 5.5)).toBe(5.5); // floor respected

    const banksLow = resolveLiveBankMatrix([], lowEibor);
    const banksHigh = resolveLiveBankMatrix([], highEibor);
    const rakLow = banksLow.find((b) => b.code === 'RAK')?.profiles.STL?.liveFollowOnRatePct ?? 0;
    const rakHigh = banksHigh.find((b) => b.code === 'RAK')?.profiles.STL?.liveFollowOnRatePct ?? 0;
    expect(rakHigh - rakLow).toBeCloseTo(1.0, 2);
  });

  it('3. Round-trips Master Excel (.xlsx) workbook with all 12 banks × profiles & all conditions + diff detection', async () => {
    const snap = getDefaultLiveRatesSnapshot();
    const banks = resolveLiveBankMatrix([], snap.eibor);
    const xlsxBuf = await buildMasterBankRatesTemplateWorkbook(banks, snap.eibor);
    expect(xlsxBuf.length).toBeGreaterThan(5000);

    const parsed = await parseBankRatesExcelBuffer(xlsxBuf);
    expect(parsed.overrides.length).toBeGreaterThanOrEqual(45);
    expect(parsed.eiborPatch?.threeMonth).toBe(snap.eibor.threeMonth);

    // Apply an override & check exact side-by-side diff
    const updated = mergeBankRateOverrides([], [
      {
        bankCode: 'ENBD',
        profile: 'STL',
        fixedRatePct: 3.79,
        followOnMarginPct: 1.75,
        processingFeePct: 0.25,
        valuationFeeAed: 2625,
      },
    ]);
    const diffs = diffBankRateOverrides(banks, updated);
    expect(diffs.some((d) => d.bankCode === 'ENBD' && d.field === 'Fixed Rate %' && d.newValue === '3.79%')).toBe(true);
    expect(diffs.some((d) => d.bankCode === 'ENBD' && d.field === 'Valuation Fee' && d.newValue === 'AED 2,625')).toBe(true);
  });

  it('4. Parses CSV, validates Google Sheets SSRF allowlist, and extracts real Bank RM circular emails', () => {
    // SSRF guard: strictly allows Google Sheets HTTPS only
    expect(normalizeGoogleSheetCsvUrl('http://169.254.169.254/latest/meta-data')).toBeNull();
    expect(normalizeGoogleSheetCsvUrl('https://evil.example.com/sheet.csv')).toBeNull();
    expect(
      normalizeGoogleSheetCsvUrl('https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQr/edit#gid=12345'),
    ).toBe('https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQr/export?format=csv&gid=12345');

    const csv = `bank_code,profile,fixed_rate_pct,fixed_months,follow_on_margin_pct,follow_on_eibor_months,processing_fee_pct,valuation_fee_aed\nFAB,STL,3.85,36,1.45,3,0,2625\nDIB,SE_FULL,4.15,24,1.65,3,0.5,3150`;
    const csvRes = parseBankRatesCsvText(csv);
    expect(csvRes.overrides.length).toBe(2);
    expect(csvRes.overrides[0].bankCode).toBe('FAB');
    expect(csvRes.overrides[0].fixedRatePct).toBe(3.85);
    expect(csvRes.overrides[0].valuationFeeAed).toBe(2625);

    const rmEmail = `
      ENBD STL: 3.89% fixed 3 years, follow-on 1.75% + 3M EIBOR, processing 0.50%, valuation AED 2,625
      DIB STL: 3.95% fixed 3 years, follow-on 1.50% + 3M EIBOR, processing NIL, min salary 25k
    `;
    const rmRes = parseRmRateCircularText(rmEmail);
    expect(rmRes.overrides.length).toBe(2);
    expect(rmRes.overrides[0]).toMatchObject({
      bankCode: 'ENBD',
      profile: 'STL',
      fixedRatePct: 3.89,
      fixedMonths: 36,
      followOnMarginPct: 1.75,
      followOnEiborMonths: 3,
      processingFeePct: 0.5,
      valuationFeeAed: 2625,
    });
    expect(rmRes.overrides[1]).toMatchObject({
      bankCode: 'DIB',
      profile: 'STL',
      fixedRatePct: 3.95,
      processingFeePct: 0,
      minSalaryAed: 25000,
    });
  });
});
