import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildBrandedDocumentHtml } from '@/lib/workspace/exporters';
import { applyExcelCorporateHeader } from '@/lib/backup/excel-letterhead';

const ADDRESS = 'Al Nasr Plaza, Oud Metha';
const CONTACT = 'advisory@betterwaymortgages.com';
const LICENCE = 'DET Licence #1193921';

const html = (branding: Record<string, unknown>) =>
  buildBrandedDocumentHtml({ filename: 'x', title: 'Proposal', branding: { showFooter: false, ...branding } });

describe('letterhead lines can be hidden one by one', () => {
  it('shows all three lines by default', () => {
    const h = html({});
    expect(h).toContain(ADDRESS);
    expect(h).toContain(CONTACT);
    expect(h).toContain(LICENCE);
  });

  it.each([
    ['showHeaderAddress', ADDRESS],
    ['showHeaderContact', CONTACT],
    ['showHeaderLicence', 'AED 0 Broker Fee'],
  ])('hides only the %s line', (key, text) => {
    const h = html({ [key]: false });
    expect(h).not.toContain(text);
    for (const other of [ADDRESS, CONTACT, 'AED 0 Broker Fee'].filter((t) => t !== text)) expect(h).toContain(other);
  });

  it('works for every letterhead style', () => {
    for (const letterheadStyle of ['emerald-gloss', 'classic-white', 'gold-sovereign']) {
      const h = html({ letterheadStyle, showHeaderAddress: false, showHeaderContact: false, showHeaderLicence: false, showSeal: false });
      expect(h).not.toContain(ADDRESS);
      expect(h).not.toContain(CONTACT);
      expect(h).not.toContain('CBUAE-Aligned');
    }
  });

  it('drops the hidden parts from the Excel header too', () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('P');
    applyExcelCorporateHeader(wb, ws, { title: 'Proposal', colCount: 4, showHeaderAddress: false });
    const values: string[] = [];
    ws.eachRow((row) => row.eachCell((c) => values.push(String(c.value ?? ''))));
    const text = values.join(' | ');
    expect(text).not.toContain(ADDRESS);
    expect(text).toContain(CONTACT);
  });
});
