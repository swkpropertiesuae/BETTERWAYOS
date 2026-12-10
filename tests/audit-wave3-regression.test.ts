import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseBulkLeadText } from '@/lib/ai/bulk-parser';
import { sanitizeAttribution } from '@/lib/cms/website-forms';
import { calculateUaeEosbGratuity, generateMohreWpsSif, generatePintAeXml } from '@/lib/compliance/statutory';
import { validateClientFile } from '@/lib/case-logins/client-files';
import { pickLiveEiborTenorPct } from '@/lib/domain/live-rates';
import { isAllowedUploadFileName, sanitizeSafeHtml } from '@/lib/security/guards';
import { addUaeBusinessDays, aedAmountToWords, convertCurrency, parseCsvToJson } from '@/lib/utilities/uae-tools';
import { buildZadarmaQueryString } from '@/lib/zadarma/client';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('Full-Repository Audit Remediation Regression Suite (Wave 3)', () => {
  it('parses RFC-4180 quoted CSVs cleanly in bulk lead parser and parseCsvToJson', () => {
    const csv = [
      'Name,Phone,Community,Price',
      '"Al Mansoori, Tariq",+971501234567,"Dubai Hills Estate, Maple","3,450,000"',
    ].join('\n');
    const parsed = parseBulkLeadText(csv);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].contactName).toBe('Al Mansoori, Tariq');
    expect(parsed.items[0].community).toBe('Dubai Hills Estate, Maple');
    expect(parsed.items[0].propertyPriceAed).toBe(3_450_000);

    const rows = parseCsvToJson('Name,Notes\n"Client A","Quoted ""VIP"", Dubai"');
    expect(rows).toEqual([{ Name: 'Client A', Notes: 'Quoted "VIP", Dubai' }]);
  });

  it('sanitizes WPS SIF strings against delimiter injection and guards non-finite statutory inputs', () => {
    const sif = generateMohreWpsSif('EMP,123\nINJ', '2026-02', [
      {
        molId: 'MOL,01\r\nBAD',
        routingCode: '026,100',
        iban: 'AE07 0331 2345 6789 0123 456',
        fixedAed: 15000.5,
        variableAed: Number.NaN,
      },
    ]);
    const lines = sif.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('EDR,MOL01BAD,026100,AE070331234567890123456,2026-02-01,2026-02-28,28,15000.50,0.00,0');
    expect(lines[1]).toContain('SCR,EMP123INJ,026100101,');

    const xml = generatePintAeXml({
      invoiceNo: 'INV-1',
      issueDate: '2026-12-10',
      sellerName: 'Betterway',
      sellerTrn: '100',
      buyerName: 'Client',
      subtotalAed: Number.NaN,
      vatAmountAed: Number.POSITIVE_INFINITY,
      totalAed: 1000,
    });
    expect(xml).not.toContain('NaN');
    expect(xml).not.toContain('Infinity');
    expect(calculateUaeEosbGratuity(Number.NaN, 5)).toBe(0);
  });

  it('computes UAE business days using UTC math and rolls over fils cleanly at 100.999', () => {
    // 2026-12-11 is Friday; +1 UAE business day must land on Monday 2026-12-14 regardless of host TZ
    const nextBiz = addUaeBusinessDays('2026-12-11', 1);
    const dubaiDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(nextBiz);
    expect(dubaiDate).toBe('2026-12-14');

    expect(aedAmountToWords(100.999).english).toBe('One Hundred One UAE Dirhams Only');
    expect(convertCurrency(Number.NaN, 'AED', 'USD')).toBe(0);
  });

  it('prevents null/zero EIBOR coercion from wiping live tenors to 0%', () => {
    const val = pickLiveEiborTenorPct(3, { threeMonth: null as unknown as number });
    expect(val).toBeGreaterThan(0);
    const valZero = pickLiveEiborTenorPct(1, { oneMonth: 0 });
    expect(valZero).toBeGreaterThan(0);
  });

  it('enforces strict extension allowlist in client-files and upload denylist + multi-pass HTML sanitization', () => {
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    expect(validateClientFile('salary.pdf', 'application/pdf', pdfBytes)).toBeNull();
    expect(validateClientFile('payload.bin', '', new Uint8Array([1, 2, 3, 4]))).not.toBeNull();
    expect(isAllowedUploadFileName('doc.mhtml')).toBe(false);
    expect(isAllowedUploadFileName('app.apk')).toBe(false);
    expect(isAllowedUploadFileName('feed.xml')).toBe(false);

    const cleaned = sanitizeSafeHtml('<scr<script>ipt>alert(1)</script><img/onload=alert(1) src="java&#x73;cript:x"><iframe srcdoc="<script>x</script>"></iframe><p>Safe</p>');
    expect(cleaned.toLowerCase()).not.toContain('script');
    expect(cleaned.toLowerCase()).not.toContain('onload');
    expect(cleaned.toLowerCase()).not.toContain('srcdoc');
    expect(cleaned).toContain('<p>Safe</p>');
  });

  it('unwraps nested lastTouch/firstTouch website attribution UTMs cleanly', () => {
    const attr = sanitizeAttribution({
      lastTouch: {
        source: 'google',
        landingPath: '/calculators',
        params: { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'uae_mortgage_q4', gclid: 'GCLID-123' },
      },
    });
    expect(attr?.utm_source).toBe('google');
    expect(attr?.utm_medium).toBe('cpc');
    expect(attr?.utm_campaign).toBe('uae_mortgage_q4');
    expect(attr?.gclid).toBe('GCLID-123');
  });

  it('encodes RFC-1738 tilde (~) as %7E for Cloud PBX request signatures', () => {
    expect(buildZadarmaQueryString({ note: 'a~b', id: '1' })).toBe('id=1&note=a%7Eb');
  });

  it('verifies security, mobile, and CI workflow hardening contracts on disk', () => {
    // 1. Orphan storage cleanup on portal file upload failure
    expect(read('src/app/api/v1/portal/documents/file/route.ts')).toContain('removeClientFile(storedPath)');
    // 2. Cloud PBX audio recording proxy supports Range / 206 + nosniff
    const recRoute = read('src/app/api/v1/pbx/recording/route.ts');
    expect(recRoute).toContain('Accept-Ranges');
    expect(recRoute).toContain('nosniff');
    // 3. Daily backup workflow fails loudly instead of silently green when secrets are unset
    expect(read('.github/workflows/daily-backup.yml')).toContain('exit 1');
    // 4. Mobile deep links handle /inside & ?group=, QuickInsideHome guards grp:* calls, thread filters chat events
    const notif = read('mobile/src/lib/notifications-engine.ts');
    expect(notif).toContain("clean.startsWith('/inside')");
    expect(notif).toContain("params.get('group')");
    expect(read('mobile/src/components/quick-inside-home.tsx')).toContain("!selectedChannel.startsWith('grp:')");
    expect(read('mobile/src/app/(app)/thread/[channel].tsx')).toContain("e.event === 'chat' || e.event === 'receipt' || e.event === 'typing'");
    // 5. Sandboxed preview iframes & no unguarded selected.mainApplicant.fullName
    expect(read('src/components/os/DocumentPreviewStudio.tsx')).toContain('sandbox=""');
    expect(read('src/app/os/documents/page.tsx')).toContain('sandbox=""');
    expect(read('src/components/workspace/CaseLoginWorkbench.tsx')).not.toContain('selected.mainApplicant.fullName');
  });
});
