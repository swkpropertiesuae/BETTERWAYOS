import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/lib/domain/types';

// Mock app_settings backing store in memory
const settingsTable = new Map<string, unknown>();
let activeUser: SessionUser | null = null;

vi.mock('@/lib/supabase/admin', () => ({
  getSupabaseAdmin: async () => ({
    from: () => ({
      select: () => ({
        eq: (_col: string, key: string) => ({
          maybeSingle: async () => ({
            data: settingsTable.has(key) ? { value: settingsTable.get(key) } : null,
            error: null,
          }),
        }),
        like: (_col: string, pattern: string) => ({
          order: () => ({
            range: async (from: number, to: number) => {
              const prefix = pattern.slice(0, -1).replace(/\\(.)/g, '$1');
              const rows = [...settingsTable].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b));
              return { data: rows.slice(from, to + 1).map(([key, value]) => ({ key, value })), error: null };
            },
          }),
          limit: async () => {
            const prefix = pattern.slice(0, -1).replace(/\\(.)/g, '$1');
            return {
              data: [...settingsTable]
                .filter(([k]) => k.startsWith(prefix))
                .map(([key, value]) => ({ key, value })),
              error: null,
            };
          },
        }),
      }),
      upsert: async (row: { key: string; value: unknown }) => {
        settingsTable.set(row.key, row.value);
        return { error: null };
      },
      delete: () => ({
        eq: async (_col: string, key: string) => {
          settingsTable.delete(key);
          return { error: null };
        },
      }),
      insert: async () => ({ error: null }),
    }),
  }),
}));

vi.mock('@/lib/auth/session', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/session')>('@/lib/auth/session');
  return {
    ...actual,
    requireSession: async () => {
      if (!activeUser) {
        const { NextResponse } = await import('next/server');
        return { error: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) };
      }
      return { user: activeUser };
    },
  };
});

const {
  buildSafeCsv,
  canManageCompanyLedger,
  canViewAllStaffClaims,
  computePettyCashLedger,
  computeVatSplit,
  sanitizeProofAttachments,
  validateProofOrDescription,
} = await import('@/lib/office/expenses-petty-cash');

const { GET, POST, DELETE } = await import('@/app/api/v1/office/expenses-petty-cash/route');

const makeUser = (overrides: Partial<SessionUser>): SessionUser => ({
  id: 'USR-07',
  empCode: 'BW-007',
  slug: 'asif-khan',
  name: 'Asif Khan',
  nameAr: 'آصف خان',
  email: 'asif@betterwaymortgages.com',
  phone: '+971501000007',
  role: 'ADVISOR',
  tier: 'Specialist',
  designation: 'Advisor',
  department: 'Sales & Business Development',
  avatarUrl: null,
  portraitUrl: null,
  initials: 'AK',
  isOwner: false,
  executiveAppTitle: null,
  privacyLaneTitle: null,
  ...overrides,
});

const OWNER_WARDA = makeUser({
  id: 'USR-01',
  empCode: 'BW-001',
  slug: 'warda-kapadia',
  name: 'Warda Kapadia',
  email: 'warda@betterwaymortgages.com',
  role: 'OWNER',
  tier: 'Owner',
  designation: 'Founder & Managing Director',
  department: 'Management & Ownership',
  initials: 'WK',
  isOwner: true,
});

const OFFICE_ADMIN = makeUser({
  id: 'USR-00',
  empCode: 'BW-000',
  slug: 'office-admin',
  name: 'Office Admin',
  email: 'admin@betterwaymortgages.com',
  role: 'OFFICE_ADMIN',
  tier: 'Administration',
  designation: 'Office & System Administrator',
  department: 'Operations',
  initials: 'OA',
  isOwner: false,
});

const ADVISOR_ASIF = makeUser({});

const OPS_ELTON = makeUser({
  id: 'USR-04',
  empCode: 'BW-004',
  slug: 'elton-frank',
  name: 'Elton Frank',
  email: 'elton@betterwaymortgages.com',
  role: 'OPERATIONS_MANAGER',
  tier: 'Management',
  designation: 'Operations Manager',
  department: 'Operations',
  initials: 'EF',
  isOwner: false,
});

function jsonPost(body: Record<string, unknown>) {
  return new Request('http://localhost:3000/api/v1/office/expenses-petty-cash', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('Home Page Expense Sheet & Petty Cash — Domain, Strict Owner-Only Isolation & Auto Reconciliation', () => {
  beforeEach(() => {
    settingsTable.clear();
    activeUser = null;
  });

  it('computes UAE 5% VAT splits, proof-or-description validation, safe proofs, running petty cash & safe CSV', () => {
    expect(computeVatSplit(1000, 'ADD_5_PCT')).toEqual({ netAed: 1000, vatAed: 50, totalAed: 1050 });
    expect(computeVatSplit(105, 'INCLUSIVE_5_PCT')).toEqual({ netAed: 100, vatAed: 5, totalAed: 105 });
    expect(computeVatSplit(250, 'NONE')).toEqual({ netAed: 250, vatAed: 0, totalAed: 250 });

    expect(validateProofOrDescription({ description: '', proofRef: '', proofs: [] }).ok).toBe(false);
    expect(validateProofOrDescription({ description: 'Client coffee at DIFC', proofRef: '', proofs: [] }).ok).toBe(true);
    expect(validateProofOrDescription({ description: '', proofRef: 'RCPT-44', proofs: [] }).ok).toBe(true);
    expect(validateProofOrDescription({ description: '', proofRef: '', proofs: [{ id: 'p1' }] }).ok).toBe(true);

    // Rejects dangerous HTML/SVG proofs while preserving JPEG/PDF
    const sanitized = sanitizeProofAttachments([
      { id: 'bad', name: 'evil.svg', mimeType: 'image/svg+xml', sizeBytes: 120, dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' },
      { id: 'ok', name: 'receipt.jpg', mimeType: 'image/jpeg', sizeBytes: 240, dataUrl: 'data:image/jpeg;base64,/9j/4AAQ' },
    ]);
    expect(sanitized.map((p) => p.id)).toEqual(['ok']);

    // Role checks: ONLY OWNER sees everyone's claims together
    expect(canViewAllStaffClaims('OWNER')).toBe(true);
    expect(canViewAllStaffClaims('OFFICE_ADMIN')).toBe(false);
    expect(canViewAllStaffClaims('TEAM_MANAGER')).toBe(false);
    expect(canViewAllStaffClaims('ADVISOR')).toBe(false);
    expect(canManageCompanyLedger('OWNER')).toBe(true);
    expect(canManageCompanyLedger('OFFICE_ADMIN')).toBe(true);
    expect(canManageCompanyLedger('ADVISOR')).toBe(false);

    // Running petty cash balance
    const { rows, summary } = computePettyCashLedger(
      [
        {
          id: 'p2', voucherNo: 'PCV-2', date: '2026-12-02', entryType: 'DISBURSEMENT',
          category: 'Pantry', partyName: 'Carrefour', description: 'Coffee', proofRef: '', proofs: [],
          amountAed: 4200, recordedById: 'USR-01', recordedByName: 'Warda', linkedClaimId: '', linkedCompanyExpenseId: '',
          createdAt: '2026-12-02T09:00:00Z', updatedAt: '2026-12-02T09:00:00Z',
        },
        {
          id: 'p1', voucherNo: 'PCF-1', date: '2026-12-01', entryType: 'TOP_UP',
          category: 'Float', partyName: 'HQ Box', description: 'Opening Float', proofRef: '', proofs: [],
          amountAed: 5000, recordedById: 'USR-01', recordedByName: 'Warda', linkedClaimId: '', linkedCompanyExpenseId: '',
          createdAt: '2026-12-01T08:00:00Z', updatedAt: '2026-12-01T08:00:00Z',
        },
      ],
      '2026-12',
    );
    expect(summary.cashInAed).toBe(5000);
    expect(summary.cashOutAed).toBe(4200);
    expect(summary.balanceAed).toBe(800);
    expect(summary.lowBalanceAlert).toBe(true);
    expect(rows[0].id).toBe('p2');
    expect(rows[0].runningBalanceAed).toBe(800);
    expect(rows[1].runningBalanceAed).toBe(5000);

    // CSV formula neutralization
    const csv = buildSafeCsv(['Vendor', 'Note'], [['=SUM(A1:A2)', 'Normal, "quoted"']]);
    expect(csv).toContain("'=SUM(A1:A2)");
    expect(csv).toContain('"Normal, ""quoted"""');
  });

  it('enforces strict per-profile isolation so only Owners see everyone’s claims all together', async () => {
    // 1. Advisor Asif submits a claim with description only (attempts to spoof submittedById -> ignored)
    activeUser = ADVISOR_ASIF;
    const rBad = await POST(jsonPost({ action: 'submit_claim', amountAed: 90, description: '', proofRef: '', proofs: [] }));
    expect(rBad.status).toBe(400);

    const rAsif = await POST(
      jsonPost({
        action: 'submit_claim',
        ledger: 'EXPENSE_CLAIM',
        date: '2026-12-03',
        category: 'Fuel, Parking & Salik',
        vendor: 'RTA DIFC Parking',
        amountAed: 150,
        vatMode: 'NONE',
        description: 'Client valuation appointment parking',
        submittedById: 'USR-01', // spoof attempt — must be overwritten by server
      }),
    );
    expect(rAsif.status).toBe(201);
    const asifCreated = await rAsif.json();
    expect(asifCreated.claim.submittedById).toBe('USR-07');
    expect(asifCreated.claim.submittedByName).toBe('Asif Khan');

    // 2. Ops Manager Elton submits a Petty Cash voucher with proof image only (no description)
    activeUser = OPS_ELTON;
    const rElton = await POST(
      jsonPost({
        action: 'submit_claim',
        ledger: 'PETTY_CASH',
        date: '2026-12-03',
        category: 'Courier & Bank / DLD Delivery',
        vendor: 'DHL Express',
        amountAed: 120,
        vatMode: 'NONE',
        description: '',
        proofs: [
          {
            id: 'prf_dhl',
            name: 'dhl-receipt.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 310,
            dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
          },
        ],
      }),
    );
    expect(rElton.status).toBe(201);
    const eltonCreated = await rElton.json();
    expect(eltonCreated.claim.submittedById).toBe('USR-04');

    // 3. Advisor Asif calls GET -> MUST see ONLY Asif's claim, ZERO Elton data, ZERO company sheet!
    activeUser = ADVISOR_ASIF;
    const asifGet = await (await GET()).json();
    expect(asifGet.permissions.canViewAllStaffClaims).toBe(false);
    expect(asifGet.permissions.canManageCompanyLedger).toBe(false);
    expect(asifGet.myClaims).toHaveLength(1);
    expect(asifGet.myClaims[0].submittedById).toBe('USR-07');
    expect(asifGet.allStaffClaims).toBeUndefined();
    expect(asifGet.companyExpenses).toBeUndefined();
    expect(asifGet.pettyCashLedger).toBeUndefined();

    // Advisor cannot delete Elton's claim, approve claims, or add company expenses / petty cash
    expect(
      (await DELETE(new Request(`http://localhost:3000/api/v1/office/expenses-petty-cash?kind=claim&id=${eltonCreated.claim.id}`)))
        .status,
    ).toBe(403);
    expect((await POST(jsonPost({ action: 'decide_claim', id: eltonCreated.claim.id, status: 'Approved' }))).status).toBe(403);
    expect((await POST(jsonPost({ action: 'add_company_expense', amountAed: 500, description: 'Test' }))).status).toBe(403);
    expect((await POST(jsonPost({ action: 'add_petty_cash', amountAed: 500, entryType: 'TOP_UP', description: 'Test' }))).status).toBe(403);

    // 4. Office Admin calls GET -> sees Company Expense Sheet + Petty Cash, NEVER allStaffClaims!
    activeUser = OFFICE_ADMIN;
    const adminGet = await (await GET()).json();
    expect(adminGet.permissions.canViewAllStaffClaims).toBe(false);
    expect(adminGet.permissions.canManageCompanyLedger).toBe(true);
    expect(adminGet.allStaffClaims).toBeUndefined();
    expect(Array.isArray(adminGet.companyExpenses)).toBe(true);
    expect(Array.isArray(adminGet.pettyCashLedger)).toBe(true);
    expect((await POST(jsonPost({ action: 'decide_claim', id: eltonCreated.claim.id, status: 'Approved' }))).status).toBe(403);

    // 5. Owner Warda Kapadia calls GET -> sees EVERYONE's claims consolidated + Company Sheet + Petty Cash!
    activeUser = OWNER_WARDA;
    const ownerGet = await (await GET()).json();
    expect(ownerGet.permissions.canViewAllStaffClaims).toBe(true);
    expect(ownerGet.permissions.canDecideStaffClaims).toBe(true);
    expect(ownerGet.allStaffClaims).toHaveLength(2);
    expect(ownerGet.allStaffSummary.totalClaimedAed).toBe(270);
    expect(ownerGet.allStaffSummary.byStaff.map((s: { name: string }) => s.name).sort()).toEqual(['Asif Khan', 'Elton Frank']);

    // 6. Owner tops up Petty Cash (+5000), settles Elton's 120 claim from Petty Cash, and Office Admin logs a 200+VAT Petty Cash company expense
    const rTopUp = await POST(
      jsonPost({
        action: 'add_petty_cash',
        entryType: 'TOP_UP',
        date: '2026-12-01',
        partyName: 'Oud Metha HQ Box',
        amountAed: 5000,
        description: 'Monthly opening petty cash float',
      }),
    );
    expect(rTopUp.status).toBe(201);

    const rSettle = await POST(
      jsonPost({
        action: 'decide_claim',
        id: eltonCreated.claim.id,
        status: 'Reimbursed',
        settleFromPettyCash: true,
        ownerNote: 'Paid cash from HQ box',
      }),
    );
    expect(rSettle.status).toBe(200);
    const settledJson = await rSettle.json();
    expect(settledJson.claim.status).toBe('Reimbursed');
    expect(settledJson.claim.linkedPettyCashId).toBeTruthy();
    expect(settledJson.data.pettyCashSummary.balanceAed).toBe(4880);

    // Office Admin records a Paid company expense via Petty Cash Float (200 + 5% VAT = 210) -> auto-deducts cashbook!
    activeUser = OFFICE_ADMIN;
    const rCmp = await POST(
      jsonPost({
        action: 'add_company_expense',
        date: '2026-12-03',
        category: 'Office Pantry & Hospitality',
        vendor: 'Carrefour Oud Metha',
        amountAed: 200,
        vatMode: 'ADD_5_PCT',
        paymentChannel: 'Petty Cash Float',
        status: 'Paid',
        description: 'Office coffee & client refreshments',
      }),
    );
    expect(rCmp.status).toBe(201);
    const cmpJson = await rCmp.json();
    expect(cmpJson.expense.amountAed).toBe(210);
    expect(cmpJson.expense.vatAed).toBe(10);
    expect(cmpJson.expense.linkedPettyCashId).toBeTruthy();
    expect(cmpJson.data.pettyCashSummary.balanceAed).toBe(4670);
  });

  it('mounts cleanly on /os Home Page and respects brand & craftsmanship guards', () => {
    const root = process.cwd();
    const homeSrc = fs.readFileSync(path.join(root, 'src/app/os/page.tsx'), 'utf8');
    expect(homeSrc).toContain('HomeExpensePettyCashHub');

    const files = [
      'src/lib/office/expenses-petty-cash.ts',
      'src/app/api/v1/office/expenses-petty-cash/route.ts',
      'src/components/office/HomeExpensePettyCashHub.tsx',
    ];
    const forbiddenHexes = ['#34f0bc', '#22e2ad', '#34dfac', '#e1b84c', '#fbf6e6', '#fbe8a4', '#0284c7', '#6d28d9'];
    for (const rel of files) {
      const content = fs.readFileSync(path.join(root, rel), 'utf8');
      expect(content, `SWK found in ${rel}`).not.toMatch(/\bswk\b/i);
      expect(content, `Sparkles found in ${rel}`).not.toMatch(/\bSparkles\b/);
      for (const hex of forbiddenHexes) {
        expect(content.toLowerCase(), `Banned hex ${hex} in ${rel}`).not.toContain(hex);
      }
    }
  });
});
