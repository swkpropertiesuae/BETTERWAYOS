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
  expectedLatestCbuaeFixingDateDubai,
  hasEiborChanged,
  normalizeCbuaeDate,
  parseCbuaeEiborCsv,
  parseCbuaeEiborHtml,
  parseDohaBankEiborHtml,
  parseExternalEiborJson,
  parseFcmbEiborHtml,
} from '@/lib/rates/live-eibor-engine';
import {
  buildMasterBankRatesTemplateWorkbook,
  normalizeGoogleSheetCsvUrl,
  parseBankRatesCsvText,
  parseBankRatesExcelBuffer,
  parseRmRateCircularText,
} from '@/lib/rates/bank-rate-sheet-sync';

describe('Live CBUAE EIBOR & All UAE Bank Conditions Sync Engine', () => {
  it('1. Parses official CBUAE HTML tables (English & Arabic), CSV/JSON mirrors, Doha Bank table, and Dubai fixing schedule accurately', () => {
    expect(EIBOR_SNAPSHOT.asOfDate).toBe('2026-12-07');
    expect(EIBOR_SNAPSHOT.latest.threeMonth).toBe(4.4242);
    expect(EIBOR_SNAPSHOT.latest.oneWeek).toBe(4.02482);

    expect(normalizeCbuaeDate('04 December 2026')).toBe('2026-12-04');
    expect(normalizeCbuaeDate('الجمعة 04 ديسمبر 2026')).toBe('2026-12-04');
    expect(normalizeCbuaeDate('08/12/2026')).toBe('2026-12-08');
    expect(normalizeCbuaeDate('07-12-2026')).toBe('2026-12-07');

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

    // Official daily CSV feed (WayzFinder CBUAE mirror)
    const csvFeed = [
      'date,overnight,oneWeek,oneMonth,threeMonth,sixMonth,oneYear',
      '2026-12-04,3.7545,3.9949,4.31614,4.49215,4.73946,4.7616',
      '2026-12-07,3.87848,4.02482,4.31614,4.4242,4.60725,4.75541',
    ].join('\n');
    const parsedCsv = parseCbuaeEiborCsv(csvFeed);
    expect(parsedCsv?.asOfDate).toBe('2026-12-07');
    expect(parsedCsv?.overnight).toBe(3.87848);
    expect(parsedCsv?.oneWeek).toBe(4.02482);
    expect(parsedCsv?.threeMonth).toBe(4.4242);
    expect(parsedCsv?.sixMonth).toBe(4.60725);
    expect(parsedCsv?.oneYear).toBe(4.75541);

    // FCMB HTML-encoded CBUAE mirror JSON (picks newest fixing_date across active + upcoming)
    const fcmbHtml = `&quot;previous&quot;:{&quot;on&quot;:&quot;3.754500&quot;,&quot;one_week&quot;:&quot;3.994900&quot;,&quot;one_month&quot;:&quot;4.316140&quot;,&quot;three_months&quot;:&quot;4.492150&quot;,&quot;six_months&quot;:&quot;4.739460&quot;,&quot;one_year&quot;:&quot;4.761600&quot;,&quot;fixing_date&quot;:&quot;04-12-2026&quot;,&quot;value_date&quot;:&quot;08-12-2026&quot;},&quot;upcoming&quot;:[{&quot;on&quot;:&quot;3.878480&quot;,&quot;one_week&quot;:&quot;4.024820&quot;,&quot;one_month&quot;:&quot;4.316140&quot;,&quot;three_months&quot;:&quot;4.424200&quot;,&quot;six_months&quot;:&quot;4.607250&quot;,&quot;one_year&quot;:&quot;4.755410&quot;,&quot;fixing_date&quot;:&quot;07-12-2026&quot;,&quot;value_date&quot;:&quot;09-12-2026&quot;}]`;
    const parsedFcmb = parseFcmbEiborHtml(fcmbHtml);
    expect(parsedFcmb?.asOfDate).toBe('2026-12-07');
    expect(parsedFcmb?.valueDate).toBe('2026-12-09');
    expect(parsedFcmb?.threeMonth).toBe(4.4242);
    expect(parsedFcmb?.sixMonth).toBe(4.60725);

    // Doha Bank UAE Reference Rates HTML table
    const dohaHtml = `
      <table>
        <thead><tr><th>Period</th><th>1 Month</th><th>3 Months</th><th>6 Months</th><th>12 Months</th></tr></thead>
        <tbody>
          <tr><td>TERM SOFR</td><td>4.1751</td><td>4.2776</td><td>4.4526</td><td>4.6866</td></tr>
          <tr><td>UAE &#8211; EIBOR</td><td>4.3161</td><td>4.4242</td><td>4.6073</td><td>4.7554</td></tr>
        </tbody>
      </table>
    `;
    const parsedDoha = parseDohaBankEiborHtml(dohaHtml, 3.9, '2026-12-07');
    expect(parsedDoha?.asOfDate).toBe('2026-12-07');
    expect(parsedDoha?.oneMonth).toBe(4.3161);
    expect(parsedDoha?.threeMonth).toBe(4.4242);
    expect(parsedDoha?.oneYear).toBe(4.7554);

    // Dubai weekday expected fixing date (CBUAE publishes ~12:15 PM Dubai GST)
    expect(expectedLatestCbuaeFixingDateDubai(new Date('2026-12-08T08:05:00.000Z'))).toBe('2026-12-07'); // Tue 12:05 GST -> Mon
    expect(expectedLatestCbuaeFixingDateDubai(new Date('2026-12-08T08:25:00.000Z'))).toBe('2026-12-08'); // Tue 12:25 GST -> Tue
    expect(expectedLatestCbuaeFixingDateDubai(new Date('2026-12-07T06:00:00.000Z'))).toBe('2026-12-04'); // Mon 10:00 GST -> Fri
    expect(expectedLatestCbuaeFixingDateDubai(new Date('2026-12-06T10:00:00.000Z'))).toBe('2026-12-04'); // Sun 14:00 GST -> Fri

    // Change detection includes asOfDate
    const snap = getDefaultLiveRatesSnapshot().eibor;
    expect(hasEiborChanged(snap, { ...snap })).toBe(false);
    expect(hasEiborChanged(snap, { ...snap, asOfDate: '2026-12-08' })).toBe(true);

    const parsedJson = parseExternalEiborJson({
      asOfDate: '2026-12-08',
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
