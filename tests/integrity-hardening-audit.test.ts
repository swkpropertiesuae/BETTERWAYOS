import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/lib/domain/types';
import { OFFICIAL_ROSTER, toSessionUser } from '@/lib/domain/staff';
import { summarizeChequeLedger, computeAgentSettlementSummary } from '@/lib/workspace/domain';
import { computeCompanyExpensesSummary } from '@/lib/office/expenses-petty-cash';
import {
  createStaffHrRecord,
  listStaffHrRecords,
  resetHrMasterLocalStoreForTest,
  updateStaffHrRecord,
} from '@/lib/hr/staff-master-store';
import {
  createCaseLogin,
  ingestInboundBankMailWebhook,
  listCorporateNotificationsForUser,
  markCorporateNotificationsReadForUser,
  resetCaseLoginsLocalStoreForTest,
  updateCaseLoginByStaff,
} from '@/lib/case-logins/store';
import { addColdCallRow, bulkAddColdCallRows, convertColdCallToLead } from '@/lib/cold-calling/store';
import type { CreateCaseLoginInput } from '@/lib/case-logins/types';

function makeRosterUser(email: string): SessionUser {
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

// ---------------------------------------------------------------------------
// In-memory Supabase fake DB for route & multi-table contract verification
// ---------------------------------------------------------------------------
type Row = Record<string, any>;
const dbTables = new Map<string, Row[]>();
const settingsStore = new Map<string, unknown>();
let activeUser: SessionUser | null = makeRosterUser('warda@betterwaymortgages.com');
let seqId = 1;
const rangeCalls: Array<{ table: string; from: number; to: number }> = [];

function getTableRows(table: string): Row[] {
  if (!dbTables.has(table)) dbTables.set(table, []);
  return dbTables.get(table)!;
}

function resetFakeDb() {
  dbTables.clear();
  settingsStore.clear();
  rangeCalls.length = 0;
  seqId = 1;
}

function makeQuery(table: string) {
  type Pred = (r: Row) => boolean;
  const preds: Pred[] = [];
  let orderBy: { col: string; asc: boolean } | null = null;
  let limitVal: number | null = null;
  let rangeBounds: { from: number; to: number } | null = null;

  const execSelect = () => {
    let rows = [...getTableRows(table)].filter((r) => preds.every((p) => p(r)));
    if (orderBy) {
      const { col, asc } = orderBy;
      rows.sort((a, b) => {
        const av = a[col] ?? '';
        const bv = b[col] ?? '';
        return asc ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
      });
    }
    if (rangeBounds) {
      rows = rows.slice(rangeBounds.from, rangeBounds.to + 1);
    } else if (limitVal !== null) {
      rows = rows.slice(0, limitVal);
    }
    return rows;
  };

  const builder: any = {
    select: () => builder,
    eq: (col: string, val: unknown) => {
      if (table === 'app_settings' && col === 'key') {
        preds.push((r) => r.key === val);
      } else {
        preds.push((r) => r[col] === val);
      }
      return builder;
    },
    in: (col: string, vals: unknown[]) => {
      preds.push((r) => vals.includes(r[col]));
      return builder;
    },
    lte: (col: string, val: unknown) => {
      preds.push((r) => String(r[col] ?? '') <= String(val));
      return builder;
    },
    gte: (col: string, val: unknown) => {
      preds.push((r) => String(r[col] ?? '') >= String(val));
      return builder;
    },
    ilike: (col: string, pat: string) => {
      const inner = pat.replace(/^%|%$/g, '').toLowerCase();
      preds.push((r) => String(r[col] ?? '').toLowerCase().includes(inner));
      return builder;
    },
    like: (col: string, pat: string) => {
      const prefix = pat.slice(0, -1).replace(/\\(.)/g, '$1');
      if (table === 'app_settings' && col === 'key') {
        preds.push((r) => String(r.key ?? '').startsWith(prefix));
      } else {
        preds.push((r) => String(r[col] ?? '').startsWith(prefix));
      }
      return builder;
    },
    or: (expr: string) => {
      const clauses = expr.split(',').map((s) => s.trim()).filter(Boolean);
      preds.push((r) =>
        clauses.some((cl) => {
          const parts = cl.split('.');
          const col = parts[0];
          const op = parts[1];
          const val = parts.slice(2).join('.');
          if (op === 'eq') return String(r[col] ?? '') === val;
          if (op === 'is' && val === 'null') return r[col] == null;
          if (op === 'ilike') {
            const needle = val.replace(/^%|%$/g, '').toLowerCase();
            return String(r[col] ?? '').toLowerCase().includes(needle);
          }
          return true;
        }),
      );
      return builder;
    },
    order: (col: string, opts?: { ascending?: boolean }) => {
      orderBy = { col, asc: opts?.ascending !== false };
      return builder;
    },
    limit: (n: number) => {
      limitVal = n;
      return builder;
    },
    range: (from: number, to: number) => {
      rangeCalls.push({ table, from, to });
      rangeBounds = { from, to };
      return builder;
    },
    maybeSingle: async () => {
      if (table === 'app_settings') {
        const hit = execSelect()[0];
        return { data: hit ?? null, error: null };
      }
      const rows = execSelect();
      return { data: rows[0] ?? null, error: null };
    },
    single: async () => {
      const rows = execSelect();
      if (!rows[0]) return { data: null, error: { message: 'No row found' } };
      return { data: rows[0], error: null };
    },
    then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) => {
      try {
        resolve({ data: execSelect(), error: null });
      } catch (e) {
        reject(e);
      }
    },
    insert: (payload: Row | Row[]) => {
      const arr = Array.isArray(payload) ? payload : [payload];
      const inserted = arr.map((item) => {
        const row = {
          id: item.id ?? `${table}_${seqId++}`,
          created_at: item.created_at ?? new Date().toISOString(),
          updated_at: item.updated_at ?? new Date().toISOString(),
          ...(table === 'hr_leave_requests' && !item.status ? { status: 'Pending' } : {}),
          ...item,
        };
        getTableRows(table).push(row);
        return row;
      });
      return {
        select: () => ({
          single: async () => ({ data: inserted[0], error: null }),
          then: (resolve: (v: unknown) => void) => resolve({ data: inserted, error: null }),
        }),
        then: (resolve: (v: unknown) => void) => resolve({ data: inserted, error: null }),
      };
    },
    upsert: async (payload: Row) => {
      if (table === 'app_settings') {
        settingsStore.set(payload.key, payload.value);
        const rows = getTableRows('app_settings');
        const idx = rows.findIndex((r) => r.key === payload.key);
        const entry = { key: payload.key, value: payload.value, updated_by: payload.updated_by, updated_at: payload.updated_at };
        if (idx >= 0) rows[idx] = entry;
        else rows.push(entry);
        return { data: entry, error: null };
      }
      getTableRows(table).push(payload);
      return { data: payload, error: null };
    },
    update: (patch: Row) => {
      const updatePreds: Pred[] = [];
      const updBuilder: any = {
        eq: (col: string, val: unknown) => {
          updatePreds.push((r) => r[col] === val);
          return updBuilder;
        },
        in: (col: string, vals: unknown[]) => {
          updatePreds.push((r) => vals.includes(r[col]));
          return updBuilder;
        },
        select: () => ({
          maybeSingle: async () => {
            const matched = getTableRows(table).filter((r) => updatePreds.every((p) => p(r)));
            for (const m of matched) Object.assign(m, patch);
            return { data: matched[0] ?? null, error: null };
          },
          single: async () => {
            const matched = getTableRows(table).filter((r) => updatePreds.every((p) => p(r)));
            for (const m of matched) Object.assign(m, patch);
            return { data: matched[0] ?? null, error: matched[0] ? null : { message: 'Not found' } };
          },
          then: (resolve: (v: unknown) => void) => {
            const matched = getTableRows(table).filter((r) => updatePreds.every((p) => p(r)));
            for (const m of matched) Object.assign(m, patch);
            resolve({ data: matched, error: null });
          },
        }),
        then: (resolve: (v: unknown) => void) => {
          const matched = getTableRows(table).filter((r) => updatePreds.every((p) => p(r)));
          for (const m of matched) Object.assign(m, patch);
          resolve({ data: matched, error: null });
        },
      };
      return updBuilder;
    },
    delete: () => {
      const delPreds: Pred[] = [];
      const delBuilder: any = {
        eq: (col: string, val: unknown) => {
          delPreds.push((r) => r[col] === val);
          return delBuilder;
        },
        then: (resolve: (v: unknown) => void) => {
          const prev = getTableRows(table);
          const kept = prev.filter((r) => !delPreds.every((p) => p(r)));
          dbTables.set(table, kept);
          if (table === 'app_settings') {
            for (const r of prev) {
              if (delPreds.every((p) => p(r))) settingsStore.delete(r.key);
            }
          }
          resolve({ error: null });
        },
      };
      return delBuilder;
    },
  };
  return builder;
}

vi.mock('@/lib/supabase/admin', () => ({
  getSupabaseAdmin: async () => ({
    from: (table: string) => {
      if (table === 'app_settings') {
        return {
          ...makeQuery('app_settings'),
          upsert: async (row: { key: string; value: unknown; updated_by?: string; updated_at?: string }) => {
            settingsStore.set(row.key, row.value);
            const rows = getTableRows('app_settings');
            const idx = rows.findIndex((r) => r.key === row.key);
            const entry = { key: row.key, value: row.value, updated_by: row.updated_by, updated_at: row.updated_at };
            if (idx >= 0) rows[idx] = entry;
            else rows.push(entry);
            return { error: null };
          },
        };
      }
      return makeQuery(table);
    },
    storage: {
      from: () => ({
        remove: async () => ({ error: null }),
      }),
    },
  }),
}));

vi.mock('@/lib/auth/session', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/session')>('@/lib/auth/session');
  return {
    ...actual,
    requireSession: async () => {
      if (!activeUser) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
      return { user: activeUser };
    },
    requireOwner: async () => {
      if (!activeUser) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
      if (!activeUser.isOwner && activeUser.role !== 'OWNER') {
        return { error: NextResponse.json({ error: 'OWNER_ONLY' }, { status: 403 }) };
      }
      return { user: activeUser };
    },
  };
});

const { POST: expensesPost, DELETE: expensesDelete } = await import('@/app/api/v1/office/expenses-petty-cash/route');
const { POST: checkinPost } = await import('@/app/api/v1/attendance/checkin/route');
const { processHikvisionDoorEvent } = await import('@/lib/attendance/hikvision');
const { POST: fieldGpsPost } = await import('@/app/api/v1/field-gps/route');
const { POST: hrPost } = await import('@/app/api/v1/hr/route');
const { GET: teamDailyGet } = await import('@/app/api/v1/workspace/team-daily/route');
const { POST: meetingsPost } = await import('@/app/api/v1/meetings/route');
const { GET: accountsGet, POST: accountsPost } = await import('@/app/api/v1/accounts/route');
const { POST: compliancePost } = await import('@/app/api/v1/compliance/route');
const { POST: approvalDecidePost } = await import('@/app/api/v1/approvals/[id]/decide/route');
const { POST: closingsPost } = await import('@/app/api/v1/workspace/closings/route');
const { buildMasterBackupWorkbook } = await import('@/lib/backup/master-workbook');

function clearLocalStores() {
  for (const name of [
    'betterway-os-unified-leads-v1.json',
    'betterway-os-cold-calling-v1.json',
  ]) {
    try {
      const p = path.join(os.tmpdir(), name);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch {
      /* ignore */
    }
  }
  resetCaseLoginsLocalStoreForTest();
  resetHrMasterLocalStoreForTest();
}

function buildCaseInput(preferredRefId: string, sourceLeadId?: string): CreateCaseLoginInput {
  return {
    sourceLeadId,
    preferredRefId,
    leadChannel: 'Property Finder',
    pipelineStage: '04_COLLECT_PAPERS',
    propertyDetails: {
      emirate: 'Dubai',
      community: 'Dubai Hills Estate',
      projectOrBuilding: 'Sidra 2',
      propertyType: 'Villa',
      transactionType: 'Resale Purchase (Secondary)',
      isFirstHome: true,
      isOffPlan: false,
      propertyValueAed: 4_000_000,
      requestedLoanAed: 3_000_000,
      ltvPct: 75,
      tenureYears: 25,
      preferredBanks: ['Emirates NBD', 'ADIB'],
    },
    mainApplicant: {
      fullName: 'Omar Al Falasi',
      workEmail: 'omar.falasi@dpworld.ae',
      personalEmail: 'omar@gmail.com',
      phone: '+971 50 444 9988',
      nationality: 'UAE National',
      emiratesId: '784-1988-1122334-1',
      passportNo: 'N8877661',
      ageYears: 38,
      residency: 'uae_national',
      employmentType: 'salaried',
      employerOrCompanyName: 'DP World',
      designationOrActivity: 'Director',
      companySharePct: 0,
      monthlyIncomeAed: 65_000,
      annualTurnover12mAed: 0,
      industryMarginPct: 0,
      existingEmisAed: 0,
      creditCardLimitsAed: 20_000,
      lengthOfServiceOrBusinessYears: 8,
    },
  };
}

describe('Betterway OS End-to-End Integrity & Concurrency Hardening Audit', () => {
  beforeEach(() => {
    resetFakeDb();
    clearLocalStores();
    activeUser = makeRosterUser('warda@betterwaymortgages.com');
  });

  it('1. Cheque Ledger & Agent Settlement exclude Bounced/Cancelled cheques and Cancelled/settled/un-disbursed rows', () => {
    const cheques = summarizeChequeLedger([
      { amount_aed: 300_000, status: 'Cleared' },
      { amount_aed: 100_000, status: 'Pending' },
      { amount_aed: 50_000, status: 'Bounced' },
      { amount_aed: 75_000, status: 'Cancelled' },
    ]);
    expect(cheques.totalCheques).toBe(4);
    expect(cheques.activeCheques).toBe(2);
    expect(cheques.totalAmountAed).toBe(400_000);
    expect(cheques.grossLoggedAmountAed).toBe(525_000);
    expect(cheques.bouncedAed).toBe(50_000);
    expect(cheques.cancelledAed).toBe(75_000);

    const settlement = computeAgentSettlementSummary([
      {
        agent_name: 'Asif Khan',
        entry_type: 'Advisor DSA Commission',
        gross_amount_aed: 20_000,
        split_pct: 50,
        net_amount_aed: 10_000,
        status: 'Received',
        payment_mode: 'Bank Transfer (BT)',
        is_third_party: false,
      },
      {
        agent_name: 'Asif Khan',
        entry_type: 'Advisor Case Expense',
        gross_amount_aed: 2_000,
        split_pct: 100,
        net_amount_aed: 2_000,
        status: 'Paid', // already reimbursed -> must NOT increase net due
        payment_mode: 'Cash',
        is_third_party: false,
      },
      {
        agent_name: 'Asif Khan',
        entry_type: 'Advisor Draw / Advance',
        gross_amount_aed: 4_000,
        split_pct: 100,
        net_amount_aed: 4_000,
        status: 'Pending', // not yet disbursed -> must NOT reduce net due
        payment_mode: 'Cash',
        is_third_party: false,
      },
      {
        agent_name: 'Asif Khan',
        entry_type: 'Advisor DSA Commission',
        gross_amount_aed: 50_000,
        split_pct: 50,
        net_amount_aed: 25_000,
        status: 'Cancelled', // cancelled -> ignored
        payment_mode: 'Bank Transfer (BT)',
        is_third_party: false,
      },
    ]);
    expect(settlement.totals.cancelledCount).toBe(1);
    const asif = settlement.agents.find((a) => a.agentName === 'Asif Khan')!;
    expect(asif.expensesReimbursedAed).toBe(2_000);
    expect(asif.netBalanceDueAed).toBe(10_000);
  });

  it('2. Expenses & Petty Cash summary ignores Approved/unpaid float and cleans up linked petty cash on reversals & deletes', async () => {
    const compSummary = computeCompanyExpensesSummary([
      {
        id: 'ce1',
        refNo: 'CMP-1',
        date: '2026-12-05',
        category: 'Office',
        vendor: 'DEWA',
        invoiceNo: 'D1',
        description: 'Utility bill',
        proofRef: 'D1',
        proofs: [],
        netAmountAed: 1_000,
        vatAed: 50,
        amountAed: 1_050,
        vatMode: 'ADD_5_PCT',
        paymentChannel: 'Petty Cash Float',
        status: 'Approved',
        recordedById: 'USR-01',
        recordedByName: 'Warda',
        linkedPettyCashId: '',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'ce2',
        refNo: 'CMP-2',
        date: '2026-12-05',
        category: 'Courier',
        vendor: 'Aramex',
        invoiceNo: 'A1',
        description: 'Courier docs',
        proofRef: 'A1',
        proofs: [],
        netAmountAed: 200,
        vatAed: 10,
        amountAed: 210,
        vatMode: 'ADD_5_PCT',
        paymentChannel: 'Petty Cash Float',
        status: 'Paid',
        recordedById: 'USR-01',
        recordedByName: 'Warda',
        linkedPettyCashId: '',
        createdAt: '',
        updatedAt: '',
      },
    ]);
    expect(compSummary.pettyCashFundedAed).toBe(210);

    // Submit claim as Advisor Asif
    activeUser = makeRosterUser('asif@betterwaymortgages.com');
    const submitRes = await expensesPost(
      new Request('http://localhost/api/v1/office/expenses-petty-cash', {
        method: 'POST',
        body: JSON.stringify({
          action: 'submit_claim',
          category: 'Transport & Fuel',
          vendor: 'ENOC',
          description: 'Client valuation trip',
          amountAed: 150,
          vatMode: 'NONE',
          proofRef: 'INV-150',
        }),
      }),
    );
    expect(submitRes.status).toBe(201);
    const submitJson = await submitRes.json();
    const claimId = submitJson.claim.id as string;

    // Owner marks Reimbursed via Petty Cash Float -> auto creates petty cash entry
    activeUser = makeRosterUser('warda@betterwaymortgages.com');
    const reimburseRes = await expensesPost(
      new Request('http://localhost/api/v1/office/expenses-petty-cash', {
        method: 'POST',
        body: JSON.stringify({
          action: 'decide_claim',
          id: claimId,
          status: 'Reimbursed',
          settleFromPettyCash: true,
        }),
      }),
    );
    expect(reimburseRes.status).toBe(200);
    const reimburseJson = await reimburseRes.json();
    const pcId = reimburseJson.claim.linkedPettyCashId as string;
    expect(pcId).toBeTruthy();
    expect(settingsStore.has(`office:petty_cash:${pcId}`)).toBe(true);

    // Reverse claim back to Approved -> deletes linked petty cash entry and clears link
    const reverseRes = await expensesPost(
      new Request('http://localhost/api/v1/office/expenses-petty-cash', {
        method: 'POST',
        body: JSON.stringify({
          action: 'decide_claim',
          id: claimId,
          status: 'Approved',
          settleFromPettyCash: false,
        }),
      }),
    );
    expect(reverseRes.status).toBe(200);
    const reverseJson = await reverseRes.json();
    expect(reverseJson.claim.linkedPettyCashId).toBe('');
    expect(settingsStore.has(`office:petty_cash:${pcId}`)).toBe(false);

    // Company expense Paid from Petty Cash Float -> then delete petty cash entry clears expense link
    const cmpRes = await expensesPost(
      new Request('http://localhost/api/v1/office/expenses-petty-cash', {
        method: 'POST',
        body: JSON.stringify({
          action: 'add_company_expense',
          category: 'Office Supplies',
          vendor: 'Staples Dubai',
          description: 'Printer toner',
          amountAed: 300,
          vatMode: 'NONE',
          paymentChannel: 'Petty Cash Float',
          status: 'Paid',
        }),
      }),
    );
    expect(cmpRes.status).toBe(201);
    const cmpJson = await cmpRes.json();
    const cmpId = cmpJson.expense.id as string;
    const cmpPcId = cmpJson.expense.linkedPettyCashId as string;
    expect(cmpPcId).toBeTruthy();

    const delPcRes = await expensesDelete(
      new Request(`http://localhost/api/v1/office/expenses-petty-cash?kind=petty_cash&id=${encodeURIComponent(cmpPcId)}`, {
        method: 'DELETE',
      }),
    );
    expect(delPcRes.status).toBe(200);
    const updatedExp = settingsStore.get(`office:cmp_expense:${cmpId}`) as { linkedPettyCashId?: string };
    expect(updatedExp.linkedPettyCashId).toBe('');
  });

  it('3. HR Staff Master excludes Resigned/Terminated from payroll & EOSB totals, keeps monotonic empCode, and blocks duplicate emails', async () => {
    const owner = makeRosterUser('warda@betterwaymortgages.com');
    const before = await listStaffHrRecords(owner);
    const staffA = await createStaffHrRecord(owner, {
      fullName: 'Tariq Exiting',
      email: 'tariq.exit@betterwaymortgages.com',
      phone: '+971 50 222 1111',
      role: 'ADVISOR',
      designation: 'Mortgage Advisor',
      department: 'Sales & Business Development',
      basicSalaryAed: 20_000,
      housingAllowanceAed: 5_000,
      transportAllowanceAed: 2_000,
      joinDate: '2022-01-01',
    });
    const withActive = await listStaffHrRecords(owner);
    expect(withActive.summary.monthlyGrossPayrollAed).toBeGreaterThan(before.summary.monthlyGrossPayrollAed!);

    await updateStaffHrRecord(owner, staffA.id, {
      profile: { employmentStatus: 'Resigned' },
    });
    const afterExit = await listStaffHrRecords(owner);
    expect(afterExit.summary.totalStaff).toBe(before.staff.length + 1);
    expect(afterExit.summary.monthlyGrossPayrollAed).toBe(before.summary.monthlyGrossPayrollAed);
    expect(afterExit.summary.totalEosbLiabilityAed).toBe(before.summary.totalEosbLiabilityAed);

    // Duplicate email update throws CONFLICT
    await expect(
      updateStaffHrRecord(owner, 'USR-07', {
        profile: { email: 'tariq.exit@betterwaymortgages.com' },
      }),
    ).rejects.toThrow(/CONFLICT/);

    // Creating next staff preserves monotonic empCode
    const staffB = await createStaffHrRecord(owner, {
      fullName: 'Nadia Second',
      email: 'nadia.second@betterwaymortgages.com',
      phone: '+971 50 333 2222',
      role: 'ADVISOR',
      designation: 'Mortgage Advisor',
      department: 'Sales & Business Development',
    });
    const nA = Number(staffA.empCode.replace('BW-', ''));
    const nB = Number(staffB.empCode.replace('BW-', ''));
    expect(nB).toBeGreaterThan(nA);
  });

  it('4. Case Logins enforce unique refId/sourceLeadId, webhook idempotency, stage monotonicity, and per-user alert isolation', async () => {
    const asif = makeRosterUser('asif@betterwaymortgages.com');
    const warda = makeRosterUser('warda@betterwaymortgages.com');
    const shabib = makeRosterUser('shabib@betterwaymortgages.com');

    const { record: created } = await createCaseLogin(asif, buildCaseInput('BW-REF-2026-9901', 'lead_dup_check'));
    await expect(createCaseLogin(asif, buildCaseInput('BW-REF-2026-9901'))).rejects.toThrow(/CONFLICT/);
    await expect(createCaseLogin(asif, buildCaseInput('BW-REF-2026-9902', 'lead_dup_check'))).rejects.toThrow(/CONFLICT/);

    // Webhook replay deduplication by externalMessageId & 10-min identical message
    const firstMail = await ingestInboundBankMailWebhook({
      caseRefId: created.refId,
      fromEmail: 'credit@emiratesnbd.com',
      subject: `Update on ${created.refId}`,
      body: 'Please submit updated 6-month salary statement.',
      externalMessageId: 'msg-enbd-001',
    });
    expect(firstMail.deduplicated).toBe(false);

    const replayId = await ingestInboundBankMailWebhook({
      caseRefId: created.refId,
      fromEmail: 'credit@emiratesnbd.com',
      subject: `Update on ${created.refId}`,
      body: 'Please submit updated 6-month salary statement.',
      externalMessageId: 'msg-enbd-001',
    });
    expect(replayId.deduplicated).toBe(true);

    const replaySameContent = await ingestInboundBankMailWebhook({
      caseRefId: created.refId,
      fromEmail: 'credit@emiratesnbd.com',
      subject: `Update on ${created.refId}`,
      body: 'Please submit updated 6-month salary statement.',
    });
    expect(replaySameContent.deduplicated).toBe(true);

    // Stage progression monotonicity: advance to 06_PRE_APPROVAL, then block regression for non-Owner
    await updateCaseLoginByStaff(asif, created.id, { pipelineStage: '06_PRE_APPROVAL' });
    await expect(
      updateCaseLoginByStaff(asif, created.id, { pipelineStage: '04_COLLECT_PAPERS' }),
    ).rejects.toThrow(/BAD_REQUEST/);

    // Owner rollback allowed with explicit flag
    const rolledBack = await updateCaseLoginByStaff(warda, created.id, {
      pipelineStage: '05_SUBMIT',
      allowStageRollback: true,
    });
    expect(rolledBack.pipelineStage).toBe('05_SUBMIT');

    // Per-user shared alert read isolation (Warda acknowledging doesn't clear Shabib's unread alert)
    const wardaUnreadBefore = (await listCorporateNotificationsForUser(warda)).filter((n) => !n.is_read).length;
    const shabibUnreadBefore = (await listCorporateNotificationsForUser(shabib)).filter((n) => !n.is_read).length;
    expect(wardaUnreadBefore).toBeGreaterThan(0);
    expect(shabibUnreadBefore).toBeGreaterThan(0);

    await markCorporateNotificationsReadForUser(warda);
    const wardaUnreadAfter = (await listCorporateNotificationsForUser(warda)).filter((n) => !n.is_read).length;
    const shabibUnreadAfter = (await listCorporateNotificationsForUser(shabib)).filter((n) => !n.is_read).length;
    expect(wardaUnreadAfter).toBe(0);
    expect(shabibUnreadAfter).toBe(shabibUnreadBefore);
  });

  it('5. Cold Calling deduplicates normalized phones and guards convertColdCallToLead authorization & duplicates', async () => {
    const asif = makeRosterUser('asif@betterwaymortgages.com');
    const reshma = makeRosterUser('reshma@betterwaymortgages.com');

    const row = await addColdCallRow({ phoneNumber: '+971 50 888 7766', contactName: 'Salim Prospect' }, asif);
    await expect(addColdCallRow({ phoneNumber: '0508887766', contactName: 'Salim Dup' }, asif)).rejects.toThrow(/CONFLICT/);

    const bulk = await bulkAddColdCallRows(
      ['971508887766, Dup One', '052 999 0011, Unique Two', '+971 52 999 0011, Dup Within Batch'].join('\n'),
      'Q4 Audit List',
      asif,
    );
    expect(bulk).toHaveLength(1);

    await expect(convertColdCallToLead(row.id, {}, reshma)).rejects.toThrow(/FORBIDDEN/);
    const conv = await convertColdCallToLead(row.id, {}, asif);
    expect(conv.lead.reference_code).toMatch(/^BW-REF-/);
    await expect(convertColdCallToLead(row.id, {}, asif)).rejects.toThrow(/CONFLICT/);
  });

  it('6. Attendance checkout order/duplicate guard, Hikvision debounce, Field GPS conflict, HR leave guards & team-daily Dubai date', async () => {
    const asif = makeRosterUser('asif@betterwaymortgages.com');
    const warda = makeRosterUser('warda@betterwaymortgages.com');
    const dubaiToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());

    // Checkout before check-in fails with 400
    activeUser = asif;
    const preCheckout = await checkinPost(
      new Request('http://localhost/api/v1/attendance/checkin', {
        method: 'POST',
        body: JSON.stringify({ action: 'checkout' }),
      }),
    );
    expect(preCheckout.status).toBe(400);

    // Seed CHECK_IN and daily_close_report -> checkout succeeds once, second checkout returns 409
    getTableRows('attendance_events').push({
      id: 'att-1',
      user_id: asif.id,
      emp_code: asif.empCode,
      attendance_date_dubai: dubaiToday,
      event_kind: 'CHECK_IN',
      device_serial: 'HIK-DOOR-1',
      created_at: new Date(Date.now() - 120_000).toISOString(),
    });
    getTableRows('daily_close_reports').push({ id: 'dcr-1', user_id: asif.id, report_date_dubai: dubaiToday });

    const okOut = await checkinPost(
      new Request('http://localhost/api/v1/attendance/checkin', {
        method: 'POST',
        body: JSON.stringify({ action: 'checkout' }),
      }),
    );
    expect(okOut.status).toBe(200);

    const dupOut = await checkinPost(
      new Request('http://localhost/api/v1/attendance/checkin', {
        method: 'POST',
        body: JSON.stringify({ action: 'checkout' }),
      }),
    );
    expect(dupOut.status).toBe(409);

    // Hikvision 60s door debounce + DUAL_READER single CHECK_OUT
    getTableRows('users').push({
      id: asif.id,
      emp_code: asif.empCode,
      name: asif.name,
      role: asif.role,
      avatar_url: null,
      active: true,
    });
    getTableRows('office_branches').push({
      id: 'BR-OUDMETHA',
      hikvision_reader_mode: 'DUAL_READER',
      hikvision_device_serial: 'HIK-DOOR-1',
      shift_start_gst: '09:00',
      grace_minutes: 15,
    });
    const scan1 = await processHikvisionDoorEvent({
      employeeNoString: asif.empCode,
      deviceSerial: 'HIK-DOOR-1',
      readerDirection: 'EXIT',
      eventTime: new Date().toISOString(),
    });
    expect(scan1.deduplicated).toBeUndefined();
    expect(scan1.event.event_kind).toBe('DOOR_REENTRY'); // already checked out today

    const scanWithin60s = await processHikvisionDoorEvent({
      employeeNoString: asif.empCode,
      deviceSerial: 'HIK-DOOR-1',
      readerDirection: 'EXIT',
      eventTime: new Date().toISOString(),
    });
    expect((scanWithin60s as { deduplicated?: boolean }).deduplicated).toBe(true);

    // Field GPS: only 1 active visit per user
    const gps1 = await fieldGpsPost(
      new Request('http://localhost/api/v1/field-gps', {
        method: 'POST',
        body: JSON.stringify({ purpose: 'Valuation', destinationLabel: 'Downtown', lat: 25.2, lng: 55.3 }),
      }),
    );
    expect(gps1.status).toBe(201);
    const gps2 = await fieldGpsPost(
      new Request('http://localhost/api/v1/field-gps', {
        method: 'POST',
        body: JSON.stringify({ purpose: 'Second Visit', destinationLabel: 'Marina', lat: 25.1, lng: 55.2 }),
      }),
    );
    expect(gps2.status).toBe(409);

    // HR leaves: calendar day cap, overlap 409, re-decide 409
    const badDays = await hrPost(
      new Request('http://localhost/api/v1/hr', {
        method: 'POST',
        body: JSON.stringify({ fromDate: '2026-12-20', toDate: '2026-12-21', days: 5 }),
      }),
    );
    expect(badDays.status).toBe(400);

    const okLeave = await hrPost(
      new Request('http://localhost/api/v1/hr', {
        method: 'POST',
        body: JSON.stringify({ fromDate: '2026-12-20', toDate: '2026-12-22', days: 3, leaveType: 'Annual Leave' }),
      }),
    );
    expect(okLeave.status).toBe(201);
    const leaveId = (await okLeave.json()).leave.id as string;

    const overlapLeave = await hrPost(
      new Request('http://localhost/api/v1/hr', {
        method: 'POST',
        body: JSON.stringify({ fromDate: '2026-12-21', toDate: '2026-12-23', days: 2 }),
      }),
    );
    expect(overlapLeave.status).toBe(409);

    activeUser = warda;
    const approve1 = await hrPost(
      new Request('http://localhost/api/v1/hr', {
        method: 'POST',
        body: JSON.stringify({ action: 'decide_leave', leaveId, decision: 'Approved' }),
      }),
    );
    expect(approve1.status).toBe(200);
    const approveAgain = await hrPost(
      new Request('http://localhost/api/v1/hr', {
        method: 'POST',
        body: JSON.stringify({ action: 'decide_leave', leaveId, decision: 'Rejected' }),
      }),
    );
    expect(approveAgain.status).toBe(409);

    // Team daily uses Asia/Dubai timezone for completed_at (21:30Z on Dec 4 = Dec 5 in Dubai GST +4)
    getTableRows('tasks').push({
      id: 't-late-utc',
      title: 'Send ENBD FOL',
      status: 'Done',
      priority: 'High',
      due_date: '2026-12-05',
      assigned_to: asif.id,
      created_by: warda.id,
      completed_at: '2026-12-04T21:30:00.000Z',
    });
    const tdRes = await teamDailyGet(new Request('http://localhost/api/v1/workspace/team-daily?date=2026-12-05'));
    expect(tdRes.status).toBe(200);
    const tdJson = await tdRes.json();
    const asifBoard = (tdJson.staffBoard as any[]).find((s) => s.id === asif.id);
    expect(asifBoard.tasksDoneTodayCount).toBe(1);
  });

  it('7. Meetings RBAC/dedupe, Closings & Accounts duplicate guards, Compliance dedupe/restore, and 20-sheet paginated Master Backup', async () => {
    const asif = makeRosterUser('asif@betterwaymortgages.com');
    const reshma = makeRosterUser('reshma@betterwaymortgages.com');
    const warda = makeRosterUser('warda@betterwaymortgages.com');

    // Meetings RBAC + invite dedupe
    activeUser = asif;
    const forbiddenConn = await meetingsPost(
      new Request('http://localhost/api/v1/meetings', {
        method: 'POST',
        body: JSON.stringify({ action: 'save_connectors', inhouseLanOnly: true }),
      }),
    );
    expect(forbiddenConn.status).toBe(403);

    const createMeet = await meetingsPost(
      new Request('http://localhost/api/v1/meetings', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create',
          title: 'Daily Bank Review',
          invitedUserIds: ['USR-01', 'USR-04', 'USR-01'],
        }),
      }),
    );
    expect(createMeet.status).toBe(201);
    const meetJson = await createMeet.json();
    expect(meetJson.room.invitedUserIds).toEqual(['USR-01', 'USR-04']);

    activeUser = reshma;
    const forbiddenEnd = await meetingsPost(
      new Request('http://localhost/api/v1/meetings', {
        method: 'POST',
        body: JSON.stringify({ action: 'end', roomId: meetJson.room.id }),
      }),
    );
    expect(forbiddenEnd.status).toBe(403);

    // Closings duplicate cheque # & caseId guards
    activeUser = warda;
    const d1 = await closingsPost(
      new Request('http://localhost/api/v1/workspace/closings', {
        method: 'POST',
        body: JSON.stringify({ clientName: 'Ali Case', caseId: 'case-123' }),
      }),
    );
    expect(d1.status).toBe(201);
    const dossierId = (await d1.json()).dossier.id as string;

    const d2 = await closingsPost(
      new Request('http://localhost/api/v1/workspace/closings', {
        method: 'POST',
        body: JSON.stringify({ clientName: 'Ali Case', caseId: 'case-123' }),
      }),
    );
    expect(d2.status).toBe(409);

    const c1 = await closingsPost(
      new Request('http://localhost/api/v1/workspace/closings', {
        method: 'POST',
        body: JSON.stringify({ action: 'add_cheque', dossierId, chequeNo: 'CHQ-7788', amountAed: 50_000 }),
      }),
    );
    expect(c1.status).toBe(201);
    const c2 = await closingsPost(
      new Request('http://localhost/api/v1/workspace/closings', {
        method: 'POST',
        body: JSON.stringify({ action: 'add_cheque', dossierId, chequeNo: 'chq-7788', amountAed: 50_000 }),
      }),
    );
    expect(c2.status).toBe(409);

    // Accounts: full P&L sum (> 100 invoices) & duplicate payout 409
    for (let i = 0; i < 105; i++) {
      getTableRows('invoices').push({
        id: `inv-${i}`,
        invoice_no: `INV-${i}`,
        counterparty_name: 'ENBD',
        subtotal_aed: 1_000,
        vat_amount_aed: 50,
        total_aed: 1_050,
        status: 'Issued',
      });
    }
    const accRes = await accountsGet(new Request('http://localhost/api/v1/accounts'));
    expect(accRes.status).toBe(200);
    const accJson = await accRes.json();
    expect(accJson.summary.revenueAed).toBe(105_000);
    expect(accJson.invoices).toHaveLength(100);

    getTableRows('rera_brokers').push({
      id: 'brk-1',
      agency_name: 'Partner LLC',
      orn_number: '12345',
      corporate_iban: 'AE070331234567890123456',
      corporate_bank_verified: true,
      bank_name: 'ENBD',
    });
    const pay1 = await accountsPost(
      new Request('http://localhost/api/v1/accounts', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'payout',
          brokerId: 'brk-1',
          destinationIban: 'AE070331234567890123456',
          amountAed: 12_500,
        }),
      }),
    );
    expect(pay1.status).toBe(201);
    const payDup = await accountsPost(
      new Request('http://localhost/api/v1/accounts', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'payout',
          brokerId: 'brk-1',
          destinationIban: 'AE070331234567890123456',
          amountAed: 12_500,
        }),
      }),
    );
    expect(payDup.status).toBe(409);

    // Compliance sanctions dedupe + delete_bin conflict + approval REJECTED restores deleted_soft
    const imp1 = await compliancePost(
      new Request('http://localhost/api/v1/compliance', {
        method: 'POST',
        body: JSON.stringify({ kind: 'sanctions_import', source: 'UN', rawNames: 'John Doe\nJane Roe\njohn doe' }),
      }),
    );
    expect(imp1.status).toBe(201);
    expect((await imp1.json()).imported).toBe(2);

    getTableRows('leads').push({ id: 'lead-soft-1', reference_code: 'BW-REF-2026-1', deleted_soft: true });
    const delReqRes = await compliancePost(
      new Request('http://localhost/api/v1/compliance', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'delete_bin',
          entityTable: 'leads',
          entityId: 'lead-soft-1',
          recordLabel: 'Lead 1',
          reason: 'Test lead cleanup',
        }),
      }),
    );
    expect(delReqRes.status).toBe(201);
    const delApprovalId = (await delReqRes.json()).approval.id as string;

    const dupDelReq = await compliancePost(
      new Request('http://localhost/api/v1/compliance', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'delete_bin',
          entityTable: 'leads',
          entityId: 'lead-soft-1',
          recordLabel: 'Lead 1',
          reason: 'Duplicate request',
        }),
      }),
    );
    expect(dupDelReq.status).toBe(409);

    const rejectRes = await approvalDecidePost(
      new Request(`http://localhost/api/v1/approvals/${delApprovalId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision: 'REJECTED', note: 'Keep this lead' }),
      }),
      { params: Promise.resolve({ id: delApprovalId }) },
    );
    expect(rejectRes.status).toBe(200);
    expect(getTableRows('leads')[0].deleted_soft).toBe(false);

    // Master Backup builds 20 sheets & paginates leads beyond 1,000 rows via .range()
    getTableRows('leads').length = 0;
    for (let i = 0; i < 1_050; i++) {
      getTableRows('leads').push({
        id: `lead-pg-${i}`,
        reference_code: `BW-REF-${i}`,
        contact_name: `Lead ${i}`,
        contact_phone: '+971501112233',
        source_channel: 'Website',
        status: 'New',
        deleted_soft: false,
      });
    }
    const { getSupabaseAdmin } = await import('@/lib/supabase/admin');
    const mockDb = await getSupabaseAdmin();
    const backup = await buildMasterBackupWorkbook(mockDb, warda);
    expect(backup.sheetCount).toBe(20);
    expect(backup.counts.Daily_Leads).toBe(1_050);
    expect(rangeCalls.some((c) => c.table === 'leads' && c.from === 1000)).toBe(true);
  });
});
