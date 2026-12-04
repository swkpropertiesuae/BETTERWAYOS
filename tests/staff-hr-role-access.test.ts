import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { OFFICIAL_ROSTER, toSessionUser } from '@/lib/domain/staff';
import {
  createStaffHrRecord,
  exportStaffHrMasterCsv,
  getRoleAccessChecklistState,
  listStaffHrRecords,
  resetHrMasterLocalStoreForTest,
  updateRolePermissionsChecklist,
  updateStaffAccessOverrides,
  updateStaffHrRecord,
} from '@/lib/hr/staff-master-store';
import {
  ALL_ROLES,
  PERMISSION_CATALOG,
  PERMISSION_MODULES,
  STANDARD_HR_DOC_TEMPLATE,
} from '@/lib/hr/staff-master-types';

function makeUser(email: string) {
  const s = OFFICIAL_ROSTER.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!s) throw new Error(`Missing staff seed for ${email}`);
  return toSessionUser({
    id: s.id,
    emp_code: s.empCode,
    slug: s.slug,
    name: s.name,
    name_ar: s.nameAr,
    email: s.email,
    phone: s.phone,
    role: s.role,
    tier: s.tier,
    designation: s.designation,
    department: s.department,
    avatar_url: s.avatarUrl,
    portrait_url: s.portraitUrl,
    initials: s.initials,
  });
}

describe('Dedicated Staff Master List (Complete UAE HR Dossier) & Role/Access Permission Checklist', () => {
  beforeEach(() => {
    resetHrMasterLocalStoreForTest();
  });

  it('seeds all 9 Betterway staff with complete UAE HR dossiers, 14-item legal checklists, auto EOSB gratuity, and 40-permission access counts', async () => {
    const owner = makeUser('warda@betterwaymortgages.com');
    const hrMgr = makeUser('rahaba@betterwaymortgages.com');

    const res = await listStaffHrRecords(owner);
    expect(res.staff).toHaveLength(9);
    expect(res.canManageHr).toBe(true);
    expect(res.canManageRoleAccess).toBe(true);
    expect(res.canViewSalaries).toBe(true);
    expect(res.summary.monthlyGrossPayrollAed).toBeGreaterThan(0);

    const daniel = res.staff.find((s) => s.id === 'USR-03')!;
    expect(daniel.empCode).toBe('BW-003');
    expect(daniel.hrDocuments).toHaveLength(STANDARD_HR_DOC_TEMPLATE.length);
    expect(daniel.grossSalaryAed).toBeGreaterThan(daniel.basicSalaryAed!);
    expect(daniel.eosbGratuityAed).toBeGreaterThan(0);
    expect(daniel.assetsIssued.length).toBeGreaterThanOrEqual(2);
    expect(daniel.totalPermissionsCount).toBe(PERMISSION_CATALOG.length);

    // HR Manager can export full HR Master CSV
    const csv = await exportStaffHrMasterCsv(hrMgr);
    expect(csv).toContain('Emp Code');
    expect(csv).toContain('Daniel Xavier');
    expect(csv).toContain('Elton Frank');
    expect(csv).toContain('EOSB Gratuity AED');
  });

  it('onboards a new staff member and records every HR section (immigration, salary/WPS, leaves, 14 docs, emergency, assets, appraisals & HR log)', async () => {
    const hrMgr = makeUser('rahaba@betterwaymortgages.com');

    const created = await createStaffHrRecord(hrMgr, {
      fullName: 'Zayed Al Nuaimi',
      nameAr: 'زايد النعيمي',
      email: 'zayed@betterwaymortgages.com',
      phone: '+971 50 777 8899',
      role: 'ADVISOR',
      designation: 'Senior Mortgage Advisor',
      department: 'Sales & Business Development',
      reportingManager: 'Daniel Xavier',
      nationality: 'UAE National',
      joinDate: '2024-01-01',
      basicSalaryAed: 15_000,
      housingAllowanceAed: 4_000,
      transportAllowanceAed: 1_500,
      iban: 'AE070260001015000009999',
    });

    expect(created.empCode).toMatch(/^BW-\d{3}$/);
    expect(created.grossSalaryAed).toBe(20_500);
    expect(created.netSalaryAed).toBe(20_500);
    expect(created.eosbGratuityAed).toBeGreaterThan(0);
    expect(created.hrDocuments).toHaveLength(14);

    // Update immigration, compensation, leaves, verify HR doc, add asset, appraisal & HR note
    const firstDocId = created.hrDocuments[0].id;
    const updated = await updateStaffHrRecord(hrMgr, created.id, {
      immigration: {
        passportNo: 'UAE990011',
        passportExpiryDate: '2031-05-01',
        emiratesIdNo: '784-1992-9900112-1',
        emiratesIdExpiryDate: '2029-05-01',
        mohreLabourCardNo: '100999999',
        iloeCertNo: 'ILOE-99999',
      },
      compensation: {
        phoneAllowanceAed: 500,
        fixedDeductionsAed: 200,
        bankName: 'ADIB',
        wpsRoutingCode: '305020111',
      },
      leaves: {
        annualLeaveQuotaDays: 30,
        annualLeaveTakenDays: 4,
        sickLeaveTakenDays: 1,
      },
      emergencyContact: {
        name: 'Hamdan Al Nuaimi',
        relationship: 'Brother',
        phone: '+971 50 111 2233',
      },
      hrDocumentUpdate: {
        docId: firstDocId,
        status: 'Verified',
        fileName: 'zayed_signed_offer.pdf',
      },
      addAsset: {
        item: 'MacBook Pro 14" M4',
        category: 'Laptop / IT',
        serialOrTag: 'BW-IT-099',
        issuedDate: '2026-01-10',
        condition: 'New',
      },
      addAppraisal: {
        date: '2026-06-01',
        period: 'H1 2026 Review',
        reviewer: 'Daniel Xavier',
        rating: 'Exceeds Expectations',
        summary: 'Exceeded quarterly mortgage disbursal target by 35%.',
        incrementAed: 1_500,
      },
      addHrNote: {
        date: '2026-06-02',
        kind: 'Appreciation',
        issuedBy: 'Warda Kapadia',
        note: 'Top CBUAE documentation accuracy across all submissions.',
      },
    });

    expect(updated.grossSalaryAed).toBe(21_000);
    expect(updated.netSalaryAed).toBe(20_800);
    expect(updated.annualLeaveRemainingDays).toBe(26);
    expect(updated.hrDocuments.find((d) => d.id === firstDocId)?.status).toBe('Verified');
    expect(updated.assetsIssued).toHaveLength(1);
    expect(updated.appraisals).toHaveLength(1);
    expect(updated.hrNotesLog.some((n) => n.kind === 'Appreciation')).toBe(true);
  });

  it('strictly redacts confidential salaries, IBAN, and personal IDs from non-HR peers while letting staff view their own HR details', async () => {
    const advisorAsif = makeUser('asif@betterwaymortgages.com'); // USR-07

    const listForAsif = await listStaffHrRecords(advisorAsif);
    expect(listForAsif.canManageHr).toBe(false);
    expect(listForAsif.canViewSalaries).toBe(false);
    expect(listForAsif.summary.monthlyGrossPayrollAed).toBeNull();

    // Asif can view his own full compensation & IDs
    const own = listForAsif.staff.find((s) => s.id === 'USR-07')!;
    expect(own.compensationRedacted).toBe(false);
    expect(own.basicSalaryAed).toBe(12_000);

    // Colleague Reshma's salary, IBAN, EID & Passport MUST be strictly redacted
    const colleague = listForAsif.staff.find((s) => s.id === 'USR-08')!;
    expect(colleague.compensationRedacted).toBe(true);
    expect(colleague.basicSalaryAed).toBeUndefined();
    expect(colleague.iban).toBeUndefined();
    expect(colleague.passportNo).toContain('Restricted');
    expect(colleague.emiratesIdNo).toContain('Restricted');

    // Advisor cannot onboard staff, edit HR dossiers, export HR CSV, or edit role checklists
    await expect(
      createStaffHrRecord(advisorAsif, {
        fullName: 'Unauthorized User',
        email: 'unauth@betterwaymortgages.com',
        phone: '+971500000001',
        role: 'ADVISOR',
        designation: 'Advisor',
        department: 'Sales',
      }),
    ).rejects.toThrow(/FORBIDDEN/);

    await expect(exportStaffHrMasterCsv(advisorAsif)).rejects.toThrow(/FORBIDDEN/);
    await expect(
      updateRolePermissionsChecklist(advisorAsif, 'ADVISOR', { 'leads.view_all': true }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it('manages the Dedicated Role & Access Checklist (7 roles x 40 permissions), individual staff overrides, safety locks & audit trail', async () => {
    const owner = makeUser('shabib@betterwaymortgages.com');
    const officeAdmin = makeUser('admin@betterwaymortgages.com');

    expect(ALL_ROLES).toHaveLength(7);
    expect(PERMISSION_MODULES).toHaveLength(8);
    expect(PERMISSION_CATALOG.length).toBe(40);

    const initial = await getRoleAccessChecklistState(owner);
    expect(initial.roles).toHaveLength(7);
    expect(initial.rolePermissions.OPERATIONS_MANAGER['pipeline.apply_bank_login_mail']).toBe(true);
    expect(initial.rolePermissions.TEAM_MANAGER['pipeline.apply_bank_login_mail']).toBe(false);
    expect(initial.rolePermissions.ADVISOR['leads.view_all']).toBe(false);

    // Owner updates TEAM_MANAGER checklist
    const afterRoleUpdate = await updateRolePermissionsChecklist(owner, 'TEAM_MANAGER', {
      'finance.export_master_excel': true,
    });
    expect(afterRoleUpdate.rolePermissions.TEAM_MANAGER['finance.export_master_excel']).toBe(true);
    expect(afterRoleUpdate.auditLog[0].targetType).toBe('ROLE');
    expect(afterRoleUpdate.auditLog[0].targetId).toBe('TEAM_MANAGER');

    // Owner grants individual override to Daniel Xavier (USR-03) and then resets to Role Default
    const afterOverride = await updateStaffAccessOverrides(owner, 'USR-03', {
      overrides: {
        ...afterRoleUpdate.rolePermissions.TEAM_MANAGER,
        'owner.bank_mail_briefings': true,
      },
    });
    expect(afterOverride.staff.permissionOverrides['owner.bank_mail_briefings']).toBe(true);
    expect(afterOverride.effectivePermissions['owner.bank_mail_briefings']).toBe(true);

    const afterReset = await updateStaffAccessOverrides(owner, 'USR-03', {
      resetToRoleDefault: true,
    });
    expect(Object.keys(afterReset.staff.permissionOverrides)).toHaveLength(0);
    expect(afterReset.effectivePermissions['owner.bank_mail_briefings']).toBe(false);

    // Governance Safety Lock: Office Admin CANNOT modify OWNER role or Owner accounts
    await expect(
      updateRolePermissionsChecklist(officeAdmin, 'OWNER', { 'owner.executive_workspace': false }),
    ).rejects.toThrow(/FORBIDDEN/);

    // Even Owner cannot accidentally lock out core Owner governance controls
    const ownerLockedCheck = await updateRolePermissionsChecklist(owner, 'OWNER', {
      'owner.executive_workspace': false,
      'hr.manage_role_access': false,
    });
    expect(ownerLockedCheck.rolePermissions.OWNER['owner.executive_workspace']).toBe(true);
    expect(ownerLockedCheck.rolePermissions.OWNER['hr.manage_role_access']).toBe(true);
  });

  it('maintains Betterway Sovereign brand hygiene with zero banned neon hexes or AI cliché icons', () => {
    const files = [
      'src/lib/hr/staff-master-types.ts',
      'src/lib/hr/staff-master-store.ts',
      'src/app/api/v1/hr/staff-master/route.ts',
      'src/app/api/v1/hr/staff-master/[id]/route.ts',
      'src/app/api/v1/hr/role-access/route.ts',
      'src/components/hr/StaffHrMasterClient.tsx',
      'src/components/hr/RoleAccessChecklistClient.tsx',
      'src/app/os/staff/page.tsx',
      'src/app/os/roles-access/page.tsx',
    ];
    const bannedHexes = ['#34f0bc', '#22e2ad', '#34dfac', '#e1b84c', '#fbf6e6', '#fbe8a4', '#0284c7', '#6d28d9'];
    const bannedWords = ['Sparkles', 'BrainCircuit', 'Super-Hub'];

    for (const rel of files) {
      const content = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      for (const h of bannedHexes) {
        expect(content.toLowerCase(), `${rel} must not contain ${h}`).not.toContain(h);
      }
      for (const w of bannedWords) {
        expect(content, `${rel} must not contain ${w}`).not.toContain(w);
      }
    }
  });
});
