import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sanitizeAttribution, DEFAULT_WEBSITE_SYNC_CONFIG } from '@/lib/cms/website-forms';
import { formatDurationHuman } from '@/lib/attendance/screen-time';
import { generateRoomCode, sanitizeExternalMeetingUrl } from '@/lib/meetings/types';
import { evaluateSpreadsheetCell } from '@/lib/office/types';
import { createStarterBlock } from '@/components/office/CustomSectionBlocks';
import { findNav } from '@/lib/os-nav';

describe('Ultimate Features Contract Suite', () => {
  it('1. Website Connector (BETTERWAYMORTGAGES) sanitizes attribution & wires live-chat + intake routes', () => {
    expect(DEFAULT_WEBSITE_SYNC_CONFIG.repoUrl).toBe('https://github.com/swkpropertiesuae/BETTERWAYMORTGAGES');
    const clean = sanitizeAttribution({
      utm_source: '  instagram ',
      utm_campaign: 'dubai_fixed_389',
      gclid: 'abc123',
      ignoredKey: 'drop-me',
    });
    expect(clean).toEqual({
      utm_source: 'instagram',
      utm_campaign: 'dubai_fixed_389',
      gclid: 'abc123',
    });
    expect(sanitizeAttribution({})).toBeUndefined();

    const root = process.cwd();
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/intake/leads/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/live-chat/messages/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/website-studio/forms-sync/route.ts'))).toBe(true);
    const mw = fs.readFileSync(path.join(root, 'src/middleware.ts'), 'utf8');
    expect(mw).toContain('/api/v1/live-chat/');
    expect(mw).toContain('/api/v1/auth/qr-session');
  });

  it('2. Floating logo-color ambient background matches Betterway icon SVG palette', () => {
    const root = process.cwd();
    const bgSrc = fs.readFileSync(path.join(root, 'src/components/os/LogoAmbientBackground.tsx'), 'utf8');
    const cssSrc = fs.readFileSync(path.join(root, 'src/app/globals.css'), 'utf8');
    expect(bgSrc).toContain('rgba(34, 226, 173'); // #22E2AD
    expect(bgSrc).toContain('rgba(17, 156, 120'); // #119C78
    expect(bgSrc).toContain('rgba(212, 174, 82'); // #D4AE52
    expect(bgSrc).toContain('rgba(251, 232, 164'); // #FBE8A4
    expect(cssSrc).toContain('@keyframes bwFloatOrb1');
    expect(cssSrc).toContain('@keyframes bwQrScanLine');
  });

  it('3. QR Code Scan Login & Screen Time duration formatting', () => {
    expect(formatDurationHuman(0)).toBe('0s');
    expect(formatDurationHuman(45)).toBe('45s');
    expect(formatDurationHuman(125)).toBe('2m 05s');
    expect(formatDurationHuman(7500)).toBe('2h 05m');

    const root = process.cwd();
    expect(fs.existsSync(path.join(root, 'src/components/ui/qr-code-scan-login.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/components/os/ScreenLockGate.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/auth/qr-session/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/attendance/screen-time/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/app/os/qr-approve/page.tsx'))).toBe(true);
  });

  it('4. In-House WebRTC Video Calls & Google Meet / Zoom connector URL safety', () => {
    expect(generateRoomCode()).toMatch(/^BW-[A-Z0-9]{3}-[A-Z0-9]{3}$/);
    expect(sanitizeExternalMeetingUrl('https://meet.google.com/abc-defg-hij', 'google_meet')).toBe(
      'https://meet.google.com/abc-defg-hij',
    );
    expect(sanitizeExternalMeetingUrl('https://evil.example.com/abc', 'google_meet')).toBe('');
    expect(sanitizeExternalMeetingUrl('https://us05web.zoom.us/j/1234567890', 'zoom')).toBe(
      'https://us05web.zoom.us/j/1234567890',
    );
    expect(sanitizeExternalMeetingUrl('javascript:alert(1)', 'zoom')).toBe('');
    expect(findNav('/os/meetings')?.item.label).toBe('Video & Team Meetings');
  });

  it('5. Ultimate UI Customizer evaluates Excel formulas client-side & creates all block types', () => {
    const rows = [
      ['Item A', '100', '2'],
      ['Item B', '250', '4'],
      ['Item C', '150', '3'],
    ];
    expect(evaluateSpreadsheetCell('=SUM(B1:B3)', rows)).toBe('500');
    expect(evaluateSpreadsheetCell('=AVG(B1:B3)', rows)).toBe('166.67');
    expect(evaluateSpreadsheetCell('=COUNT(B1:B3)', rows)).toBe('3');
    expect(evaluateSpreadsheetCell('=MIN(B1:B3)', rows)).toBe('100');
    expect(evaluateSpreadsheetCell('=MAX(B1:B3)', rows)).toBe('250');
    expect(evaluateSpreadsheetCell('=B1*C1', rows)).toBe('200');
    expect(evaluateSpreadsheetCell('Plain text', rows)).toBe('Plain text');

    const sheet = createStarterBlock('spreadsheet');
    const table = createStarterBlock('table');
    const dash = createStarterBlock('dashboard');
    const tpl = createStarterBlock('template');
    const sticky = createStarterBlock('sticky_note');
    expect(sheet.spreadsheet?.columns.length).toBeGreaterThanOrEqual(3);
    expect(table.table?.columns.length).toBeGreaterThanOrEqual(3);
    expect(dash.dashboard?.cards.length).toBeGreaterThanOrEqual(2);
    expect(tpl.template?.items.length).toBeGreaterThanOrEqual(2);
    expect(sticky.stickyNote?.color).toBe('yellow');
  });
});
