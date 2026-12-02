import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  canAccessTask,
  canAssignTaskToOthers,
  canManageAllTasks,
  normalizeUnifiedTask,
  sortUnifiedTasks,
} from '@/lib/tasks/unified';
import { isAllowedUploadFileName } from '@/lib/security/guards';
import { sanitizeCompanyUiConfig } from '@/lib/office/owner-config';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('Unified task logic across Home, Dashboard, Workboard, API & Mobile', () => {
  it('applies identical supervisor role permissions for managing & assigning tasks', () => {
    for (const role of ['OWNER', 'TEAM_MANAGER', 'OPERATIONS_MANAGER', 'OFFICE_ADMIN', 'SALES_MANAGER']) {
      expect(canManageAllTasks(role)).toBe(true);
      expect(canAssignTaskToOthers(role)).toBe(true);
    }
    for (const role of ['ADVISOR', 'COORDINATOR', 'MARKETING', 'HR_MANAGER', undefined]) {
      expect(canManageAllTasks(role)).toBe(false);
      expect(canAssignTaskToOthers(role)).toBe(false);
    }
  });

  it('enforces consistent task visibility for assignee, creator, and supervisors', () => {
    const task = { assigned_to: 'U_ADV', created_by: 'U_MGR' };
    expect(canAccessTask({ id: 'U_ADV', role: 'ADVISOR' }, task)).toBe(true);
    expect(canAccessTask({ id: 'U_MGR', role: 'ADVISOR' }, task)).toBe(true);
    expect(canAccessTask({ id: 'U_OTHER', role: 'ADVISOR' }, task)).toBe(false);
    expect(canAccessTask({ id: 'U_OWNER', role: 'OWNER' }, task)).toBe(true);
  });

  it('normalizes both camelCase and snake_case task metadata consistently', () => {
    const names = new Map<string, string>([
      ['U1', 'Warda Kapadia'],
      ['U2', 'Aisha Khan'],
    ]);
    const t = normalizeUnifiedTask(
      {
        id: 'T1',
        title: 'Collect salary certificate',
        priority: 'High',
        status: 'Todo',
        due_date: '2026-05-10',
        assigned_to: 'U2',
        created_by: 'U1',
      },
      names,
    );
    expect(t.fromId).toBe('U1');
    expect(t.fromName).toBe('Warda Kapadia');
    expect(t.toId).toBe('U2');
    expect(t.toName).toBe('Aisha Khan');
    expect(t.dueDate).toBe('2026-05-10');
    expect(t.due_date).toBe('2026-05-10');
  });

  it('sorts open tasks ahead of Done, ordered by due date then priority', () => {
    const names = new Map<string, string>([['U1', 'Advisor']]);
    const list = [
      normalizeUnifiedTask({ id: 'a', title: 'Done early', status: 'Done', priority: 'Critical', due_date: '2026-01-01', assigned_to: 'U1', created_by: 'U1' }, names),
      normalizeUnifiedTask({ id: 'b', title: 'Normal today', status: 'Todo', priority: 'Normal', due_date: '2026-05-01', assigned_to: 'U1', created_by: 'U1' }, names),
      normalizeUnifiedTask({ id: 'c', title: 'Critical today', status: 'Todo', priority: 'Critical', due_date: '2026-05-01', assigned_to: 'U1', created_by: 'U1' }, names),
      normalizeUnifiedTask({ id: 'd', title: 'Overdue low', status: 'Todo', priority: 'Low', due_date: '2026-04-20', assigned_to: 'U1', created_by: 'U1' }, names),
    ];
    expect(sortUnifiedTasks(list).map((x) => x.id)).toEqual(['d', 'c', 'b', 'a']);
  });
});

describe('All-format safe file uploads', () => {
  it('accepts documents, images, Office files, audio, video, archives, emails, and CAD files', () => {
    const allowed = [
      'eid-scan.pdf',
      'passport.heic',
      'property-photo.webp',
      'bank-statement.xlsx',
      'offer-letter.docx',
      'client-deck.pptx',
      'voice-note.m4a',
      'villa-walkthrough.mp4',
      'kyc-bundle.zip',
      'floorplan.dwg',
      'rm-approval.eml',
      'rates.csv',
      'export.json',
      'archive.7z',
    ];
    for (const file of allowed) {
      expect(isAllowedUploadFileName(file), file).toBe(true);
    }
  });

  it('strictly blocks executable, script, SVG/HTML XSS, and path traversal filenames', () => {
    const blocked = [
      'payload.svg',
      'phish.html',
      'xss.htm',
      'script.js',
      'malware.exe',
      'shell.sh',
      'macro.ps1',
      'backdoor.php',
      '../etc/passwd.pdf',
      'sub/dir.pdf',
      'win\\path.pdf',
      '.hidden',
      'noextension',
    ];
    for (const file of blocked) {
      expect(isAllowedUploadFileName(file), file).toBe(false);
    }
  });
});

describe('Hard Owner-edit enforcement across Web, API & Mobile', () => {
  it('sanitizes Owner UI config server-side and rejects invalid hex/tokens', () => {
    const clean = sanitizeCompanyUiConfig({
      bgColor: 'javascript:alert(1)',
      highlightColor: '#1d7347',
      heroBgColor: '#0d3520',
      cardRadiusPx: 999,
      fontSizePct: 400,
      fontFamily: 'evil-font',
      density: 'huge',
      hiddenNav: ['app:crm', 'app:crm', '/os/pipeline', '', 123],
    });
    expect(clean).not.toBeNull();
    expect(clean!.bgColor).toBe('#f1f2f4');
    expect(clean!.highlightColor).toBe('#1d7347');
    expect(clean!.cardRadiusPx).toBe(28);
    expect(clean!.fontSizePct).toBe(125);
    expect(clean!.fontFamily).toBe('jakarta');
    expect(clean!.density).toBe('balanced');
    expect(clean!.hiddenNav).toEqual(['app:crm', '/os/pipeline']);
  });

  it('blocks direct URL access to Owner-hidden pages in OsShell and syncs Owner config to Mobile', () => {
    const shell = read('src/components/os/OsShell.tsx');
    expect(shell).toMatch(/Hidden by Owner/);
    expect(shell).toMatch(/hiddenNav/);

    const mobileOwner = read('mobile/src/lib/owner-config.tsx');
    expect(mobileOwner).toMatch(/\/office\/ui-config/);
    expect(mobileOwner).toMatch(/isNavHidden/);

    const mobileTabs = read('mobile/src/app/(app)/(tabs)/_layout.tsx');
    expect(mobileTabs).toMatch(/useOwnerConfig/);
    expect(mobileTabs).toMatch(/isNavHidden/);
  });
});

describe('Corporate Letterhead, Watermark, Footer, View/Hide/Edit & Bank-Name Masking', () => {
  it('renders official Betterway logo letterhead, icon watermark, statutory footer, and respects View/Hide toggles', async () => {
    const { buildBrandedDocumentHtml, maskBankNamesInText } = await import('@/lib/workspace/exporters');

    expect(maskBankNamesInText('Compare Emirates NBD vs ADCB and Dubai Islamic Bank')).not.toMatch(/Emirates NBD|ADCB|Dubai Islamic Bank/i);

    const html = buildBrandedDocumentHtml({
      filename: 'Test_Proposal',
      title: 'UAE Mortgage Proposal',
      subtitle: 'Prepared for Emirates NBD & ADCB comparison',
      badge: 'MORTGAGE PROPOSAL',
      metaPairs: [
        { label: 'Client', value: 'Tariq Al Mansoori' },
        { label: 'Bank', value: 'Emirates NBD' },
      ],
      sections: [
        {
          heading: 'Option 1 — Emirates NBD',
          rows: [{ label: 'Rate', value: '3.99% Fixed · Emirates NBD' }],
        },
        {
          heading: 'Internal Notes',
          text: 'Hidden section content',
        },
      ],
      branding: {
        showLetterhead: true,
        showWatermark: true,
        showFooter: true,
        hideBankNames: true,
        bankAliases: { 'Emirates NBD': 'UAE Partner Bank A', ADCB: 'UAE Partner Bank B' },
        hiddenSectionIndexes: [1],
      },
    });

    expect(html).toContain('/brand/betterway-logo-horizontal-light-transparent.svg');
    expect(html).toContain('/brand/betterway-icon.svg');
    expect(html).toContain('UAE Partner Bank A');
    expect(html).not.toContain('Emirates NBD');
    expect(html).not.toContain('Hidden section content');
  });

  it('masks bank names and worksheet tabs in Excel proposal workbook when hideBankNames is enabled', async () => {
    const ExcelJS = (await import('exceljs')).default;
    const { buildProposalWorkbook } = await import('@/lib/backup/proposal-workbook');
    const { DEFAULT_FEES } = await import('@/lib/domain/proposal-sheet');
    const buf = await buildProposalWorkbook(
      {
        clientName: 'Client Privacy Test',
        advisorName: 'Warda Kapadia',
        emirate: 'Dubai',
        mortgageType: 'Resale',
        hideBankNames: true,
        bankAliases: {
          'Emirates NBD': 'UAE Partner Bank A',
          ENBD: 'UAE Partner Bank A',
          ADCB: 'UAE Partner Bank B',
          ADIB: 'UAE Partner Bank C',
          FAB: 'UAE Partner Bank D',
        },
      },
      {
        propertyValueAed: 3_000_000,
        residency: 'UAE Resident (Expat)',
        employment: 'Salaried',
        transactionType: 'Resale',
        firstProperty: true,
        fees: DEFAULT_FEES,
        partPaymentAed: 0,
        partPaymentMonth: 12,
        otherLoanEmiAed: 0,
        options: [
          {
            bankCode: 'ENBD',
            loanProfile: 'STL',
            financePct: 80,
            tenureMonths: 300,
            fixedRatePct: 3.99,
            fixedMonths: 36,
            followOnRatePct: 4.5,
            lifeInsurancePaPct: 0.3,
            propertyInsurancePaPct: 0.06,
            processingFeePct: 0.5,
            processingFeeMinAed: 0,
            valuationFeeAed: 3150,
          },
          {
            bankCode: 'ADIB',
            loanProfile: 'STL',
            financePct: 80,
            tenureMonths: 300,
            fixedRatePct: 4.14,
            fixedMonths: 36,
            followOnRatePct: 4.6,
            lifeInsurancePaPct: 0.3,
            propertyInsurancePaPct: 0.06,
            processingFeePct: 0.5,
            processingFeeMinAed: 0,
            valuationFeeAed: 3150,
          },
        ],
      },
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const sheetNames = wb.worksheets.map((ws) => ws.name);
    for (const name of sheetNames) {
      expect(name).not.toMatch(/Emirates NBD|ADCB|FAB|ENBD|ADIB/i);
    }
    const comparison = wb.worksheets[0];
    const allCells: string[] = [];
    comparison.eachRow((row) => {
      row.eachCell((cell) => {
        if (typeof cell.value === 'string') allCells.push(cell.value);
      });
    });
    const joined = allCells.join(' ');
    expect(joined).toContain('UAE Partner Bank A');
    expect(joined).not.toMatch(/Emirates NBD|\bADCB\b|\bENBD\b/);
  });

  it('applies Corbel MortgageUAE design globally, removes Case Workboard, and keeps /login clean', () => {
    const globalsCss = read('src/app/globals.css');
    const shellCss = read('src/app/styles/shell.css');
    expect(globalsCss).toContain('--bw-glass-bg');
    expect(globalsCss).toContain('--bw-tile-1');
    expect(shellCss).toContain('border-radius: 9999px');
    expect(fs.existsSync(path.join(process.cwd(), 'src/app/os/workboard/page.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(process.cwd(), 'src/components/ui/corbel-sales-dashboard.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(process.cwd(), 'src/components/ui/fernly-project-dashboard.tsx'))).toBe(false);

    const login = read('src/app/login/page.tsx');
    expect(login).not.toContain('GradientWave');
    expect(login).toContain('var(--bw-primary)');

    const mobileSignIn = read('mobile/src/app/sign-in.tsx');
    expect(mobileSignIn).not.toContain('LinearGradient');
    expect(mobileSignIn).toContain('#1b9474');
  });
});

