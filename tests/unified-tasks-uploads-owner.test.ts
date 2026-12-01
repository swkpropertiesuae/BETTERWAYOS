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
    expect(clean!.bgColor).toBe('#e9ebe9');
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
