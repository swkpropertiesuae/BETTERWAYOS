import crypto from 'node:crypto';
import ExcelJS from 'exceljs';
import type { SupabaseClient } from '@supabase/supabase-js';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { maskPhoneForRole } from '@/lib/auth/masking';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { sanitizeSpreadsheetRow } from '@/lib/security/guards';
import type { SessionUser } from '@/lib/domain/types';
import { listCaseLoginsForUser } from '@/lib/case-logins/store';
import { listUnifiedLeadsForUser } from '@/lib/leads/store';
import { listColdCallsForUser } from '@/lib/cold-calling/store';
import { listSettings, readCollection } from '@/lib/office/store';
import { listStaffHrRecords } from '@/lib/hr/staff-master-store';
import type { CompanyExpenseRecord, PettyCashEntry, StaffExpenseClaim } from '@/lib/office/expenses-petty-cash';
import {
  buildHardMaskedVaultName,
  buildVaultPhoneIndex,
  canUserAccessVaultLead,
  isVaultPrivilegedUser,
  matchPhoneInVaultIndex,
  VAULT_HARD_MASK_EMAIL,
  VAULT_HARD_MASK_PHONE,
} from '@/lib/vault/lead-vault';
import {
  appendExcelCorporateFooter,
  applyExcelCorporateHeader,
  styleExcelCorporateTableHeader,
} from './excel-letterhead';

function styleHeaderRow(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, columns: string[], title: string, refCode: string) {
  columns.forEach((col, i) => {
    ws.getColumn(i + 1).width = Math.min(44, Math.max(18, col.length + 6));
  });
  applyExcelCorporateHeader(wb, ws, {
    title,
    referenceCode: refCode,
    colCount: Math.max(2, columns.length),
  });
  const row = ws.addRow(columns);
  styleExcelCorporateTableHeader(row, columns.length);
  ws.views = [{ state: 'frozen', ySplit: row.number }];
}

function addSafeRow(ws: ExcelJS.Worksheet, cells: unknown[]) {
  ws.addRow(sanitizeSpreadsheetRow(cells));
}

/** Set on a result array when it stopped at its row cap, so a backup can refuse to run short. */
const HIT_ROW_CAP = Symbol('hitRowCap');

async function runPaginatedQuery(buildQuery: () => unknown, limit = 10_000): Promise<any[]> {
  const pageSize = Math.min(1000, Math.max(1, limit));
  const out: any[] = [];
  for (let offset = 0; offset < limit; offset += pageSize) {
    const q = buildQuery() as {
      range?: (from: number, to: number) => Promise<{ data: any[] | null; error: { message: string } | null }>;
      limit?: (n: number) => Promise<{ data: any[] | null; error: { message: string } | null }>;
    };
    if (typeof q?.range === 'function') {
      const to = Math.min(limit - 1, offset + pageSize - 1);
      const { data, error } = await q.range(offset, to);
      if (error) throw new Error(`Backup query failed: ${error.message}`);
      if (!Array.isArray(data)) break;
      out.push(...data);
      if (data.length < to - offset + 1) break;
      if (out.length >= limit) (out as any)[HIT_ROW_CAP] = true;
    } else if (typeof q?.limit === 'function') {
      const { data, error } = await q.limit(limit);
      if (error) throw new Error(`Backup query failed: ${error.message}`);
      return Array.isArray(data) ? data : [];
    } else {
      break;
    }
  }
  return out;
}

async function safeSelect(db: SupabaseClient, table: string, selectCols = '*', limit = 10_000): Promise<any[]> {
  return runPaginatedQuery(() => {
    const q = db.from(table).select(selectCols) as unknown as {
      order?: (col: string, opts?: { ascending?: boolean }) => unknown;
    };
    return typeof q.order === 'function' ? q.order('id', { ascending: true }) : q;
  }, limit);
}

export interface MasterBackupResult {
  filename: string;
  generatedAtDubai: string;
  sha256: string;
  sheetCount: number;
  totalRows: number;
  counts: Record<string, number>;
  buffer: Buffer;
  snapshotJson: Record<string, unknown>;
}

/**
 * Generates the complete 20-Sheet Betterway Mortgages OS Master Excel Workbook (.xlsx)
 * covering all PostgreSQL operational tables and app_settings-backed stores.
 * Fail-closed: requires an authenticated viewer OR explicit `{ systemCron: true }` option.
 */
export async function buildMasterBackupWorkbook(
  db: SupabaseClient,
  viewer?: SessionUser | null,
  opts: { systemCron?: boolean } = {},
): Promise<MasterBackupResult> {
  if (!viewer && !opts.systemCron) {
    throw new Error('FORBIDDEN: buildMasterBackupWorkbook requires an authenticated viewer or explicit systemCron flag.');
  }

  const isSystemCron = Boolean(opts.systemCron && !viewer);
  // A scheduled backup must never report success over an empty or partial sheet: record every
  // loader that failed and refuse to finish. Staff exports keep the old forgiving behaviour.
  const loaderFailures: string[] = [];
  const soft =
    <T,>(label: string, fallback: T) =>
    (err: unknown): T => {
      loaderFailures.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
      return fallback;
    };
  const isOwner = isSystemCron || viewer?.role === 'OWNER';
  const isOwnerOrAdmin = isSystemCron || viewer?.role === 'OWNER' || viewer?.role === 'OFFICE_ADMIN';
  const canReadHrMaster =
    isSystemCron || viewer?.role === 'OWNER' || viewer?.role === 'OFFICE_ADMIN' || viewer?.role === 'HR_MANAGER';
  const caps = viewer ? getCapabilitiesForRole(viewer.role) : null;
  const canReadPipeline = isSystemCron || (caps ? caps.pipelineScope !== 'NONE' : false);
  const ownPipelineOnly = !isSystemCron && caps?.pipelineScope === 'OWN';

  const effectiveViewer: SessionUser = viewer ?? {
    id: 'USR-01',
    empCode: 'BW-CRON',
    slug: 'system-backup',
    name: 'System Backup',
    nameAr: 'نسخ احتياطي',
    email: 'cron@betterwaymortgages.ae',
    phone: '',
    role: 'OWNER',
    tier: 'Owner',
    designation: 'System Backup Cron',
    department: 'Executive',
    avatarUrl: null,
    portraitUrl: null,
    initials: 'BW',
    isOwner: true,
    executiveAppTitle: null,
    privacyLaneTitle: null,
  };

  const selectLeads = async () => {
    if (!canReadPipeline) return [];
    return runPaginatedQuery(() => {
      let q = db.from('leads').select('*').eq('deleted_soft', false) as any;
      if (ownPipelineOnly && viewer) q = q.eq('assigned_to', viewer.id);
      return typeof q.order === 'function' ? q.order('id', { ascending: true }) : q;
    }, 10_000);
  };

  const selectCases = async () => {
    if (!canReadPipeline) return [];
    return runPaginatedQuery(() => {
      let q = db.from('mortgage_cases').select('*').eq('deleted_soft', false) as any;
      if (ownPipelineOnly && viewer) q = q.eq('advisor_id', viewer.id);
      return typeof q.order === 'function' ? q.order('id', { ascending: true }) : q;
    }, 10_000);
  };

  const [
    users,
    leads,
    cases,
    submissions,
    valuations,
    scheduleEvents,
    fieldReports,
    closings,
    cheques,
    commissions,
    tasks,
    invoices,
    reraBrokers,
    communities,
    developers,
    properties,
    units,
    complianceChecks,
    auditEvents,
    caseLogins,
    unifiedLeads,
    coldCalls,
    claimsMap,
    companyExpensesMap,
    pettyCashMap,
    officeInvoices,
    officeCommissions,
    officeWarnings,
    hrStaffResult,
    vaultIdx,
  ] = await Promise.all([
    safeSelect(db, 'users', 'id,emp_code,name,email,role,designation,department,active', 2000),
    selectLeads(),
    selectCases(),
    isOwnerOrAdmin ? safeSelect(db, 'bank_submissions', '*', 10_000) : Promise.resolve([]),
    isOwnerOrAdmin ? safeSelect(db, 'case_valuations', '*', 10_000) : Promise.resolve([]),
    isOwnerOrAdmin ? safeSelect(db, 'calendar_events', '*', 10_000) : Promise.resolve([]),
    isOwnerOrAdmin ? safeSelect(db, 'forensic_field_reports', '*', 10_000) : Promise.resolve([]),
    isOwner ? safeSelect(db, 'closing_forensic_dossiers', '*', 10_000) : Promise.resolve([]),
    isOwner ? safeSelect(db, 'closing_cheque_ledger', '*', 10_000) : Promise.resolve([]),
    isOwner ? safeSelect(db, 'owner_commission_expenses', '*', 10_000) : Promise.resolve([]),
    isOwnerOrAdmin ? safeSelect(db, 'tasks', '*', 10_000) : Promise.resolve([]),
    isOwnerOrAdmin ? safeSelect(db, 'invoices', '*', 10_000) : Promise.resolve([]),
    isOwnerOrAdmin ? safeSelect(db, 'rera_brokers', '*', 5000) : Promise.resolve([]),
    safeSelect(db, 'communities', '*', 5000),
    safeSelect(db, 'developers', '*', 5000),
    safeSelect(db, 'master_properties', '*', 5000),
    safeSelect(db, 'property_units', '*', 10_000),
    isOwnerOrAdmin ? safeSelect(db, 'compliance_checks', '*', 10_000) : Promise.resolve([]),
    isOwnerOrAdmin ? safeSelect(db, 'audit_events', '*', 10_000) : Promise.resolve([]),
    canReadPipeline ? listCaseLoginsForUser(effectiveViewer).catch(soft('case logins', [] as Awaited<ReturnType<typeof listCaseLoginsForUser>>)) : Promise.resolve([]),
    canReadPipeline ? listUnifiedLeadsForUser(effectiveViewer).catch(soft('leads', [] as Awaited<ReturnType<typeof listUnifiedLeadsForUser>>)) : Promise.resolve([]),
    canReadPipeline ? listColdCallsForUser(effectiveViewer).catch(soft('cold calls', [] as Awaited<ReturnType<typeof listColdCallsForUser>>)) : Promise.resolve([]),
    isOwner ? listSettings<StaffExpenseClaim>('office:exp_claim:').catch(soft('expense claims', {} as Record<string, StaffExpenseClaim>)) : Promise.resolve({}),
    isOwnerOrAdmin ? listSettings<CompanyExpenseRecord>('office:cmp_expense:').catch(soft('company expenses', {} as Record<string, CompanyExpenseRecord>)) : Promise.resolve({}),
    isOwnerOrAdmin ? listSettings<PettyCashEntry>('office:petty_cash:').catch(soft('petty cash', {} as Record<string, PettyCashEntry>)) : Promise.resolve({}),
    isOwnerOrAdmin ? readCollection<{ id: string } & Record<string, unknown>>('invoices').catch(soft('office invoices', [] as Array<{ id: string } & Record<string, unknown>>)) : Promise.resolve([]),
    isOwnerOrAdmin ? readCollection<{ id: string } & Record<string, unknown>>('commissions').catch(soft('office commissions', [] as Array<{ id: string } & Record<string, unknown>>)) : Promise.resolve([]),
    isOwnerOrAdmin ? readCollection<{ id: string } & Record<string, unknown>>('warnings').catch(soft('warnings', [] as Array<{ id: string } & Record<string, unknown>>)) : Promise.resolve([]),
    canReadHrMaster ? listStaffHrRecords(effectiveViewer).catch(soft('staff HR records', null as Awaited<ReturnType<typeof listStaffHrRecords>> | null)) : Promise.resolve(null),
    isOwner
      ? Promise.resolve(null)
      : buildVaultPhoneIndex().catch(() => ({ byTail: new Map(), byId: new Map(), byLegacyId: new Map(), all: [] })),
  ]);

  if (isSystemCron) {
    const loaded: Record<string, unknown> = {
      users, leads, cases, submissions, valuations, scheduleEvents, fieldReports, closings, cheques,
      commissions, tasks, invoices, reraBrokers, communities, developers, properties, units,
      complianceChecks, auditEvents,
    };
    for (const [name, rows] of Object.entries(loaded)) {
      if (Array.isArray(rows) && (rows as any)[HIT_ROW_CAP]) loaderFailures.push(`${name}: reached its row cap`);
    }
    if (loaderFailures.length) {
      throw new Error(`Backup is incomplete, so it was not saved. ${loaderFailures.join(' | ')}`);
    }
  }

  const vaultPrivileged = isOwner || isVaultPrivilegedUser(viewer);
  const expClaims = Object.values(claimsMap) as StaffExpenseClaim[];
  const cmpExpenses = Object.values(companyExpensesMap) as CompanyExpenseRecord[];
  const pettyCashEntries = Object.values(pettyCashMap) as PettyCashEntry[];
  const hrStaffList = hrStaffResult?.staff ?? [];

  const dubaiDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
  const generatedAtDubai = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date());

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Betterway Mortgages OS v3';
  wb.created = new Date();

  const counts: Record<string, number> = {
    Staff: users.length,
    Daily_Leads: leads.length,
    Mortgage_Cases: cases.length,
    Bank_Submissions: submissions.length,
    Valuations_Schedule: valuations.length + scheduleEvents.length,
    Field_Meetings: fieldReports.length,
    PinToPin_Disbursals: closings.length,
    Manager_Cheques: cheques.length,
    Advisor_DSA_Expenses: commissions.length,
    Daily_Tasks: tasks.length,
    Invoices_VAT: invoices.length,
    RERA_Partners: reraBrokers.length,
    APL_Catalog: communities.length + developers.length + properties.length + units.length,
    Compliance_Audit: complianceChecks.length + auditEvents.length,
    Case_Desk_Logins: caseLogins.length,
    Unified_CRM_Cold_Calls: unifiedLeads.length + coldCalls.length,
    Expenses_Petty_Cash: expClaims.length + cmpExpenses.length + pettyCashEntries.length,
    Office_Invoices_Comms: officeInvoices.length + officeCommissions.length + officeWarnings.length,
    HR_Staff_Master: hrStaffList.length,
  };

  const refCode = `BW-MASTER-${dubaiDate.replace(/-/g, '')}`;
  const hdr = (ws: ExcelJS.Worksheet, cols: string[], title: string) => styleHeaderRow(wb, ws, cols, title, refCode);

  // 01 Executive Summary
  const ws01 = wb.addWorksheet('01_Executive_Summary');
  hdr(ws01, ['Betterway Mortgages OS v3 — Master Backup Section', 'Live Record Count', 'Notes'], 'Master Backup — Executive Summary');
  addSafeRow(ws01, ['Backup Generated (Asia/Dubai GST)', generatedAtDubai, 'Al Nasr Plaza, Oud Metha, Dubai, UAE']);
  addSafeRow(ws01, ['CBUAE 3M EIBOR Benchmark', `${EIBOR_SNAPSHOT.latest.threeMonth}%`, `As of ${EIBOR_SNAPSHOT.asOfDate}`]);
  for (const [k, v] of Object.entries(counts)) {
    addSafeRow(ws01, [k.replace(/_/g, ' '), v, 'Live synced snapshot']);
  }

  // 02 Staff
  const ws02 = wb.addWorksheet('02_Staff_and_Roles');
  hdr(ws02, ['Emp Code', 'Name', 'Email', 'Role', 'Designation', 'Department', 'Field Verifier'], 'Staff Directory & Roles');
  for (const u of users) {
    const isVerifier = ['OWNER', 'OPERATIONS_MANAGER', 'TEAM_MANAGER'].includes(String(u.role || ''));
    addSafeRow(ws02, [u.emp_code, u.name, u.email, u.role, u.designation, u.department, isVerifier ? 'Yes' : 'No']);
  }

  // 03 Daily Leads CRM
  const ws03 = wb.addWorksheet('03_Daily_Leads_CRM');
  hdr(ws03, ['Ref Code', 'Client Name', 'Phone', 'Email', 'Source', 'Community', 'Property Value AED', 'Status', 'Received Date'], 'Daily Leads CRM');
  for (const l of leads) {
    const vHit = !isOwner && vaultIdx ? matchPhoneInVaultIndex(vaultIdx, l.contact_phone) : null;
    if (vHit && !vaultPrivileged && !canUserAccessVaultLead(vHit, viewer)) continue;
    const name = vHit ? buildHardMaskedVaultName(vHit) : l.contact_name;
    const phone = vHit ? VAULT_HARD_MASK_PHONE : (viewer ? maskPhoneForRole(l.contact_phone, viewer, false) : l.contact_phone);
    const email = vHit ? VAULT_HARD_MASK_EMAIL : (l.contact_email || '');
    addSafeRow(ws03, [l.reference_code, name, phone, email, l.source_channel, l.community || '', l.property_price_aed || 0, l.status, l.received_date_dubai || '']);
  }

  // 04 12-Step Mortgage Cases
  const ws04 = wb.addWorksheet('04_12Step_Mortgage_Cases');
  hdr(ws04, ['Case Code', 'Borrower', 'Type', 'Stage', 'Community', 'Property AED', 'Requested Loan AED', 'LTV %', 'DBR %', 'Next Action'], '12-Step Mortgage Cases');
  for (const c of cases) {
    const vHit = !isOwner && vaultIdx ? matchPhoneInVaultIndex(vaultIdx, c.borrower_phone) : null;
    if (vHit && !vaultPrivileged && !canUserAccessVaultLead(vHit, viewer)) continue;
    const borrower = vHit ? buildHardMaskedVaultName(vHit) : c.borrower_name;
    addSafeRow(ws04, [c.case_code, borrower, c.mortgage_type, c.stage_code, c.community, c.property_price_aed || 0, c.requested_loan_aed || 0, c.ltv_pct || 0, c.dbr_pct || 0, c.next_action || '']);
  }

  // 05 Bank Submissions
  const ws05 = wb.addWorksheet('05_Bank_Submissions');
  hdr(ws05, ['Submission ID', 'Case ID', 'Bank Key', 'Product Type', 'Rate %', 'Status', 'Submitted At'], 'Bank Submissions');
  for (const s of submissions) {
    addSafeRow(ws05, [s.id, s.case_id, s.bank_key, s.product_type || '', s.rate_pct ?? s.offered_rate_pct ?? '', s.status, s.submitted_at || s.created_at || '']);
  }

  // 06 Valuations & Schedule
  const ws06 = wb.addWorksheet('06_Valuations_Schedule');
  hdr(ws06, ['Record Kind', 'Bank / Event Type', 'Company / Title', 'Contact / Location', 'Fee AED', 'Status', 'Date'], 'Valuations & Schedule');
  for (const v of valuations) {
    addSafeRow(ws06, ['Valuation', v.bank_key, v.valuation_company, v.access_contact, v.fee_aed || 0, v.status, v.booked_date || '']);
  }
  for (const e of scheduleEvents) {
    addSafeRow(ws06, ['Schedule', e.event_type, e.title, e.location || '', 0, e.status || 'Scheduled', e.starts_at || '']);
  }

  // 07 Mortgage Field Meetings
  const ws07 = wb.addWorksheet('07_Mortgage_Field_Meetings');
  hdr(ws07, ['Report No', 'Date', 'Advisor', 'Meeting Type', 'Facility', 'Location', 'Person Met', 'Valuation AED', 'Loan AED', 'Outcome', 'Verification'], 'Mortgage Field Meetings');
  for (const f of fieldReports) {
    addSafeRow(ws07, [f.report_no, f.visit_date, f.submitted_by_name, f.report_type, f.deal_category, `${f.community || ''} / ${f.building_or_project || ''}`, `${f.met_person_name || ''} (${f.met_person_role || ''})`, f.asking_price_aed || 0, f.final_price_aed || 0, f.outcome, f.verification_status]);
  }

  // 08 Pin-to-Pin Disbursals
  const ws08 = wb.addWorksheet('08_PinToPin_Disbursals');
  hdr(ws08, ['Dossier No', 'Track', 'Borrower', 'Community / Project', 'Valuation AED', 'Loan AED', 'Bank DSA AED', 'Status', 'Disbursal Date'], 'Pin-to-Pin Disbursals');
  for (const d of closings) {
    addSafeRow(ws08, [d.dossier_no, d.track, d.client_name, `${d.community || ''} / ${d.project_name || ''}`, d.asking_price_aed || 0, d.agreed_price_aed || 0, d.agency_commission_aed || 0, d.status, d.handover_date || '']);
  }

  // 09 Manager Cheques Ledger
  const ws09 = wb.addWorksheet('09_Manager_Cheques_Ledger');
  hdr(ws09, ['Dossier ID', 'Purpose', 'Method', 'Cheque / Ref #', 'Bank', 'Amount AED', 'Date', 'Status'], 'Manager Cheques Ledger');
  for (const ch of cheques) {
    addSafeRow(ws09, [ch.dossier_id, ch.purpose, ch.payment_method, ch.cheque_no || '', ch.bank_name || '', ch.amount_aed || 0, ch.cheque_date || '', ch.status]);
  }

  // 10 Advisor DSA & Expenses
  const ws10 = wb.addWorksheet('10_Advisor_DSA_Expenses');
  hdr(ws10, ['Entry No', 'Date', 'Type', 'Advisor', 'Case Ref', 'Track', 'Gross AED', 'Split %', 'Net AED', 'Mode', 'Status', 'Partner ORN'], 'Advisor DSA & Expenses');
  for (const cm of commissions) {
    addSafeRow(ws10, [cm.entry_no, cm.entry_date, cm.entry_type, cm.agent_name, cm.deal_ref || '', cm.track || '', cm.gross_amount_aed || 0, cm.split_pct || 0, cm.net_amount_aed || 0, cm.payment_mode, cm.status, cm.third_party_agency || '']);
  }

  // 11 Tasks Daily To-Do
  const ws11 = wb.addWorksheet('11_Tasks_Daily_ToDo');
  hdr(ws11, ['Task ID', 'Title', 'Assigned To', 'Priority', 'Status', 'Due Date'], 'Tasks Daily To-Do');
  for (const t of tasks) {
    addSafeRow(ws11, [t.id, t.title, t.assigned_to, t.priority, t.status, t.due_date || '']);
  }

  // 12 Accounts & VAT Invoices
  const ws12 = wb.addWorksheet('12_Accounts_Invoices_VAT');
  hdr(ws12, ['Invoice No', 'Counterparty', 'Subtotal AED', 'VAT 5% AED', 'Total AED', 'Status', 'Created At'], 'Accounts & VAT Invoices');
  for (const inv of invoices) {
    addSafeRow(ws12, [inv.invoice_no, inv.counterparty_name, inv.subtotal_aed || 0, inv.vat_amount_aed || 0, inv.total_aed || 0, inv.status, inv.created_at || '']);
  }

  // 13 RERA Partners
  const ws13 = wb.addWorksheet('13_RERA_Partners_ORN');
  hdr(ws13, ['Agency Name', 'RERA ORN', 'Commission Split %', 'Corporate Bank Verified', 'Status'], 'RERA Partners & ORN');
  for (const r of reraBrokers) {
    addSafeRow(ws13, [r.agency_name, r.orn_number, r.commission_split_pct ?? r.commission_share_pct ?? 0, r.corporate_bank_verified ? 'Yes' : 'No', r.status]);
  }

  // 14 Bank APL Catalog
  const ws14 = wb.addWorksheet('14_Bank_APL_Catalog');
  hdr(ws14, ['Entity Type', 'Code', 'Name / Unit', 'Emirate', 'Stage / Details'], 'Bank APL Catalog');
  for (const c of communities) addSafeRow(ws14, ['Community', c.code, c.name, c.emirate, `Avg ${c.avg_sqft_aed || 0}/sqft`]);
  for (const d of developers) addSafeRow(ws14, ['Developer', d.code, d.name, d.emirate, `RERA ${d.rera_dev_no || d.rera_no || ''} · Escrow ${d.escrow_banks || d.escrow_bank || ''}`]);
  for (const p of properties) addSafeRow(ws14, ['Project', p.code, p.name, p.emirate, p.completion_status || '']);
  for (const u of units) addSafeRow(ws14, ['Unit', u.code, u.unit_number, u.bedrooms || '', u.asking_price_aed ? `AED ${u.asking_price_aed}` : `${u.area_sqft || 0} sqft`]);

  // 15 Audit & Compliance
  const ws15 = wb.addWorksheet('15_Audit_Compliance');
  hdr(ws15, ['Kind', 'Actor / Type', 'Action / Subject', 'Table / Status', 'Timestamp'], 'Audit & Compliance');
  for (const cc of complianceChecks) {
    addSafeRow(ws15, ['Compliance', cc.check_type, cc.subject_name, cc.status, cc.created_at || '']);
  }
  for (const ae of auditEvents) {
    if (!isOwner && (String(ae.entity_table || '').startsWith('privacy_fast_track') || String(ae.action || '').includes('FAST_TRACK'))) continue;
    addSafeRow(ws15, ['Audit', ae.actor_role, ae.action, ae.entity_table || '', ae.created_at || '']);
  }

  // 16 Case Desk Bank Logins (app_settings)
  const ws16 = wb.addWorksheet('16_Case_Desk_Bank_Logins');
  hdr(
    ws16,
    ['Ref ID', 'Primary Applicant', 'Phone', 'Preferred Banks', 'All Bank Logins', 'Stage', 'Loan AED', 'Created By', 'Created Date'],
    'Case Desk Bank Logins',
  );
  for (const lg of caseLogins) {
    const rawPhone = lg.mainApplicant?.phone || '';
    const vHit = !isOwner && vaultIdx ? matchPhoneInVaultIndex(vaultIdx, rawPhone) : null;
    if (vHit && !vaultPrivileged && !canUserAccessVaultLead(vHit, viewer)) continue;
    const phone = vHit ? VAULT_HARD_MASK_PHONE : (viewer ? maskPhoneForRole(rawPhone, viewer, false) : rawPhone);
    const applicantName = vHit ? buildHardMaskedVaultName(vHit) : (lg.mainApplicant?.fullName || '');
    const banksSummary = (lg.bankLogins ?? []).map((b) => `${b.bankName} (${b.status})`).join(' | ');
    const preferredBanks = (lg.propertyDetails?.preferredBanks ?? []).join(', ');
    addSafeRow(ws16, [
      lg.refId,
      applicantName,
      phone,
      preferredBanks,
      banksSummary,
      lg.pipelineStage,
      lg.propertyDetails?.requestedLoanAed || 0,
      lg.createdByName || lg.createdByUserId,
      lg.createdDateDubai || '',
    ]);
  }

  // 17 Unified CRM & Cold Calls (app_settings)
  const ws17 = wb.addWorksheet('17_Unified_CRM_Cold_Calls');
  hdr(
    ws17,
    ['Kind', 'Ref / ID', 'Client Name', 'Phone', 'Source / List', 'Status', 'Property / Follow-Up', 'Owner / Assigned', 'Date'],
    'Unified CRM & Cold Calls',
  );
  for (const ul of unifiedLeads) {
    const vHit = !isOwner && vaultIdx ? matchPhoneInVaultIndex(vaultIdx, ul.contact_phone) : null;
    if (vHit && !vaultPrivileged && !canUserAccessVaultLead(vHit, viewer)) continue;
    const phone = vHit ? VAULT_HARD_MASK_PHONE : (viewer ? maskPhoneForRole(ul.contact_phone, viewer, false) : ul.contact_phone);
    const name = vHit ? buildHardMaskedVaultName(vHit) : ul.contact_name;
    addSafeRow(ws17, [
      'Unified Lead',
      ul.reference_code,
      name,
      phone,
      ul.source_channel,
      ul.status,
      ul.property_price_aed || 0,
      ul.assigned_to_name || ul.assigned_to,
      ul.received_date_dubai || '',
    ]);
  }
  for (const cc of coldCalls) {
    const vHit = !isOwner && vaultIdx ? matchPhoneInVaultIndex(vaultIdx, cc.phoneNumber) : null;
    if (vHit && !vaultPrivileged && !canUserAccessVaultLead(vHit, viewer)) continue;
    const phone = vHit ? VAULT_HARD_MASK_PHONE : (viewer ? maskPhoneForRole(cc.phoneNumber, viewer, false) : cc.phoneNumber);
    const name = vHit ? buildHardMaskedVaultName(vHit) : cc.contactName;
    addSafeRow(ws17, [
      'Cold Call',
      cc.generatedLeadRef || cc.id,
      name,
      phone,
      cc.listName || cc.companyOrSource,
      cc.status,
      cc.followUpDate || '',
      cc.assignedToName || cc.assignedToUserId,
      cc.createdAt || '',
    ]);
  }

  // 18 Expenses & Petty Cash (app_settings, Owner/Admin only)
  const ws18 = wb.addWorksheet('18_Expenses_Petty_Cash');
  hdr(
    ws18,
    ['Ledger', 'Voucher / Ref', 'Date', 'Party / Vendor', 'Category', 'Gross AED', 'VAT AED', 'Status', 'Channel / Type'],
    'Expenses & Petty Cash',
  );
  for (const cl of expClaims) {
    addSafeRow(ws18, ['Staff Claim', cl.voucherNo, cl.date, cl.submittedByName || cl.vendor, cl.category, cl.amountAed, cl.vatAed, cl.status, cl.paymentMethod]);
  }
  for (const ce of cmpExpenses) {
    addSafeRow(ws18, ['Company Expense', ce.refNo, ce.date, ce.vendor, ce.category, ce.amountAed, ce.vatAed, ce.status, ce.paymentChannel]);
  }
  for (const pc of pettyCashEntries) {
    addSafeRow(ws18, ['Petty Cash', pc.voucherNo, pc.date, pc.partyName, pc.category, pc.amountAed, 0, pc.entryType, pc.proofRef || '']);
  }

  // 19 Office Invoices, Commissions & Warnings (app_settings, Owner/Admin only)
  const ws19 = wb.addWorksheet('19_Office_Invoices_Comms');
  hdr(
    ws19,
    ['Collection', 'Record ID', 'Number / Subject', 'Party / Advisor', 'Amount AED', 'Status', 'Date'],
    'Office Invoices, Commissions & Warnings',
  );
  for (const inv of officeInvoices) {
    addSafeRow(ws19, ['Invoice', inv.id, inv.invoiceNo ?? inv.number ?? '', inv.counterparty ?? inv.clientName ?? '', inv.totalAed ?? inv.amountAed ?? 0, inv.status ?? '', inv.createdAt ?? '']);
  }
  for (const cm of officeCommissions) {
    addSafeRow(ws19, ['Commission', cm.id, cm.dealRef ?? cm.title ?? '', cm.agentName ?? cm.advisorName ?? '', cm.netAed ?? cm.amountAed ?? 0, cm.status ?? '', cm.createdAt ?? '']);
  }
  for (const wrn of officeWarnings) {
    addSafeRow(ws19, ['Warning', wrn.id, wrn.subject ?? wrn.title ?? '', wrn.staffName ?? wrn.userName ?? '', 0, wrn.severity ?? wrn.status ?? '', wrn.createdAt ?? '']);
  }

  // 20 HR Staff Master (app_settings, Owner/Admin/HR only; salaries redacted unless Owner/HR Manager)
  const ws20 = wb.addWorksheet('20_HR_Staff_Master');
  hdr(
    ws20,
    ['Emp Code', 'Full Name', 'Role', 'Department', 'Status', 'Phone', 'Monthly Gross AED', 'EOSB Gratuity AED', 'Doc Completion %'],
    'HR Staff Master',
  );
  for (const st of hrStaffList) {
    const phone = viewer ? maskPhoneForRole(st.phone, viewer, false) : st.phone;
    addSafeRow(ws20, [
      st.empCode,
      st.fullName,
      st.role,
      st.department,
      st.employmentStatus,
      phone,
      st.grossSalaryAed ?? 'Redacted',
      st.eosbGratuityAed ?? 'Redacted',
      st.hrDocCompletionPct,
    ]);
  }

  for (const sheet of wb.worksheets) {
    appendExcelCorporateFooter(sheet, {
      title: sheet.name.replace(/_/g, ' '),
      referenceCode: refCode,
      colCount: Math.max(2, sheet.columnCount || 3),
    });
  }

  const rawBuf = await wb.xlsx.writeBuffer();
  const buffer = Buffer.from(rawBuf);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const totalRows = Object.values(counts).reduce((s, n) => s + n, 0);

  return {
    filename: `Betterway_OS_Full_Master_Backup_${dubaiDate}.xlsx`,
    generatedAtDubai,
    sha256,
    sheetCount: wb.worksheets.length,
    totalRows,
    counts,
    buffer,
    snapshotJson: {
      company: 'Betterway Mortgages LLC',
      office: 'Al Nasr Plaza, Oud Metha, Dubai, UAE',
      dubaiDate,
      generatedAtDubai,
      sha256,
      sheetCount: wb.worksheets.length,
      totalRows,
      counts,
      eibor: EIBOR_SNAPSHOT.latest,
    },
  };
}

/** Builds a branded 3-Bank Betterway Proposal Excel Workbook (matching Proposal_Sheet_Auto_Eco_Mode.xlsm) */
