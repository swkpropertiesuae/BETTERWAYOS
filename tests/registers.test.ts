import { describe, expect, it } from 'vitest';
import MATRIX from '@/lib/registers/bank-matrix-seed.json';
import {
  dateAlert,
  DEFAULT_REGISTERS,
  cellValue,
  columnTotal,
  evalFormula,
  formatCell,
  newRow,
  normalizeSchema,
  parseFiles,
  resolveSchema,
  seedRows,
  toCsv,
  uniqueId,
  type RegisterSchema,
} from '@/lib/registers/types';
import { canUseRegister } from '@/lib/registers/server';
import {
  ageFromDob,
  defaultPlaybook,
  existingEmis,
  maxTenureMonths,
  newCase,
  normalizeCase,
  requestedLoan,
  rulesFor,
  type MortgageCase,
} from '@/lib/workflow/playbook';
import type { SessionUser } from '@/lib/domain/types';

const reg = (id: string) => DEFAULT_REGISTERS.find((r) => r.id === id)!;

describe('built-in registers follow the CRM requirement sheet', () => {
  it('has the coordinator columns from the sheet, in order', () => {
    const labels = reg('coordinator').columns.map((c) => c.label);
    expect(labels.slice(0, 5)).toEqual(['No.', 'Date', 'Documents', 'Missing documents', 'Advisor']);
    for (const l of ['3rd party name', 'Bank 1', 'Bank 2', 'Bank 3', 'Pre-approval amount', 'Valuation amount', 'Property mortgaged', 'FOL', 'Disbursed amount', 'Transferred', 'Title deed received'])
      expect(labels).toContain(l);
    expect(reg('coordinator').columns.find((c) => c.id === 'type')!.options).toEqual(['Resale', 'Handover', 'Buyout', 'Equity', 'Buy+EQ', 'Handover + Equity', 'Buyout + Equity']);
  });

  it('has the sticky notes the office asked for', () => {
    expect(reg('sales_activity').layout).toBe('sticky');
    expect(reg('sales_activity').columns.map((c) => c.label)).toEqual(['Date', 'Advisor', 'Calls', 'Visits', 'Docs received', 'Logins', 'Follow-ups', 'Disbursals', 'Notes']);
    const login = reg('logins').columns.map((c) => c.label);
    for (const l of ['No.', 'Date', 'Advisor', 'Client name', 'Type', 'Bank name', 'Loan amount', 'Pre-approved amount', 'Pre-approval condition', 'Bank required']) expect(login).toContain(l);
    expect(reg('proposals_today').columns.find((c) => c.id === 'loan_type')!.options).toEqual(expect.arrayContaining(['Bank proposal', 'Land / plot', 'Construction', 'Project finance', 'Title deed loan']));
  });

  it('works out salary and payouts with formulas', () => {
    const sal = reg('salary');
    const row = newRow(sal, 'HR', new Date('2026-12-02'), { basic: 10000, housing: 4000, transport: 1000, other: 500, deduction: 300, airfare: 0, leave_salary: 0 });
    expect(cellValue(sal.columns.find((c) => c.id === 'total_salary')!, row, sal.columns)).toBe(15500);
    expect(cellValue(sal.columns.find((c) => c.id === 'net_pay')!, row, sal.columns)).toBe(15200);
    const pay = reg('payouts');
    const p = newRow(pay, '', new Date(), { loan_amount: 2_000_000, payout_pct: 0.5, pay_advisor: 4000, pay_third_party: 1000 });
    expect(cellValue(pay.columns.find((c) => c.id === 'net')!, p, pay.columns)).toBe(5000);
    expect(columnTotal(pay.columns.find((c) => c.id === 'payout_amount')!, [p, p], pay.columns)).toBe(20000);
  });
});

describe('formulas are safe arithmetic only', () => {
  const cols = [
    { id: 'a', label: 'A', type: 'number' as const, options: [] },
    { id: 'b', label: 'B', type: 'number' as const, options: [] },
  ];
  it('evaluates + − × ÷ and brackets', () => {
    expect(evalFormula('({a}+{b})*2/4', { a: 3, b: '5' }, cols)).toBe(4);
    expect(evalFormula('-{a}+10', { a: 3 }, cols)).toBe(7);
  });
  it('refuses anything that is not arithmetic', () => {
    expect(evalFormula('alert(1)', {}, cols)).toBeNull();
    expect(evalFormula('{a}; process.exit()', { a: 1 }, cols)).toBeNull();
    expect(evalFormula('1/0', {}, cols)).toBeNull();
  });
});

describe('bank matrix from the workbook', () => {
  it('keeps every bank and parameter', () => {
    expect(MATRIX.matrix_salaried.banks).toHaveLength(18);
    expect(MATRIX.matrix_non_resident.banks).toHaveLength(12);
    const params = MATRIX.matrix_salaried.rows.map((r) => r.parameter);
    for (const p of ['Fixed Rate', 'Stress Test Rate for DSR', 'Max LTV', 'Minimum salary', 'PA Validity', 'FOL Validity', 'TOTAL EXPECTED TAT (working days)']) expect(params).toContain(p);
    expect(MATRIX.matrix_salaried.rows[0]).toMatchObject({ parameter: 'Loan Type', 'Emirates NBD': 'Conventional', ADIB: 'Islamic Only' });
  });
  it('turns into a matrix register with one column per bank', () => {
    const m = reg('matrix_salaried');
    expect(m.layout).toBe('matrix');
    expect(m.columns.map((c) => c.id)).toContain('emirates_nbd');
    const rows = seedRows(m);
    expect(rows.length).toBe(MATRIX.matrix_salaried.rows.length);
    expect(rows[0]!.cells.emirates_nbd).toBe('Conventional');
  });
});

describe('register schema handling', () => {
  it('lets a stored schema override the default but keeps seeds from code', () => {
    const stored = { ...reg('matrix_salaried'), title: 'Matrix (edited)', seedRows: undefined } as RegisterSchema;
    const r = resolveSchema('matrix_salaried', stored)!;
    expect(r.title).toBe('Matrix (edited)');
    expect(r.seedRows?.length).toBeGreaterThan(10);
    expect(resolveSchema('nope', null)).toBeNull();
  });
  it('cleans untrusted schemas', () => {
    expect(normalizeSchema({ id: '../x', columns: [] })).toBeNull();
    const s = normalizeSchema({ id: 'mine', title: 'Mine', columns: [{ id: 'a', label: 'A', type: 'evil' }, { id: 'bad id!', label: 'B', type: 'text' }] })!;
    expect(s.columns).toEqual([{ id: 'a', label: 'A', type: 'text', options: [], formula: undefined, hidden: false, total: false, wide: false }]);
    expect(s.layout).toBe('table');
    expect(uniqueId('Bank 1', ['bank_1'])).toBe('bank_1_2');
  });
  it('exports CSV and formats files', () => {
    const r = reg('disbursed');
    const row = newRow(r, '', new Date(), { month: 'Dec', client: 'A, B', amount: 1000 });
    expect(toCsv(r, [row]).split('\n')[1]).toBe('Dec,"A, B",,1000,,');
    expect(parseFiles('[{"id":"f1","name":"a.pdf"}]')).toHaveLength(1);
    expect(parseFiles('nope')).toEqual([]);
    expect(formatCell({ id: 'f', label: 'F', type: 'files', options: [] }, '[{"id":"1"},{"id":"2"}]')).toBe('2 files');
  });
  it('keeps salary private to HR and the Owner', () => {
    const u = (role: SessionUser['role']) => ({ role }) as SessionUser;
    expect(canUseRegister(u('ADVISOR'), reg('salary'))).toBe(false);
    expect(canUseRegister(u('HR_MANAGER'), reg('salary'))).toBe(true);
    expect(canUseRegister(u('TEAM_MANAGER'), reg('salary'))).toBe(false);
    expect(canUseRegister(u('ADVISOR'), reg('employees'))).toBe(false);
    expect(canUseRegister(u('ADVISOR'), reg('logins'))).toBe(true);
  });
});

describe('new application fields on a case', () => {
  const pb = defaultPlaybook();
  const at = new Date('2026-12-02T10:00:00Z');
  const mk = (o: Partial<MortgageCase>) => newCase(pb, { clientName: 'A', residency: 'expat', employment: 'salaried', ...o }, at);

  it('has main applicant, two co-applicants with email, and the proposal tracker', () => {
    const c = mk({});
    expect(c.coApplicants).toHaveLength(2);
    expect(c.coApplicants[0]).toEqual({ name: '', mobile: '', email: '', relation: '' });
    expect(pb.milestones.map((m) => m.label)).toEqual([
      'Pre-approval',
      'Pre-approval loan amount',
      'Property documents',
      'Valuation',
      'Valuation repeat',
      'Valuation report',
      'FOL (final offer letter)',
      'Mortgage registration',
      'Disbursement',
      'Transfer',
      'Title deed',
    ]);
    expect(pb.lists.loanTypes).toEqual(expect.arrayContaining(['Land / plot', 'Construction', 'Project finance', 'Title deed loan']));
  });

  it('adds every loan instalment into the DBR and uses LTV % when no amount is typed', () => {
    const c = mk({ monthlyIncomeAed: 50_000, cardLimitAed: 20_000, personalLoanEmiAed: 2000, autoLoanEmiAed: 1500, mortgageEmiAed: 3000, otherEmiAed: 500, propertyValueAed: 2_000_000, ltvPct: 75 });
    expect(existingEmis(c)).toBe(7000);
    expect(rulesFor(pb, c)!.dbrRoomAed).toBe(25_000 - 1000 - 7000);
    expect(requestedLoan(c)).toBe(1_500_000);
    expect(rulesFor(pb, c)!.requestedLtvPct).toBe(75);
  });

  it('caps tenure by age: 65 salaried, 70 self-employed', () => {
    expect(ageFromDob('1980-12-03', at)).toBe(45);
    expect(maxTenureMonths(mk({ dob: '1980-01-01' }), at)).toBe(19 * 12);
    expect(maxTenureMonths(mk({ dob: '1980-01-01', employment: 'self_employed' }), at)).toBe(24 * 12);
    expect(maxTenureMonths(mk({ dob: '' }), at)).toBe(300);
    expect(rulesFor(pb, mk({ dob: '1975-01-01', tenureMonths: 300 }))!.warnings.join(' ')).toMatch(/longest tenure/);
  });

  it('upgrades cases saved before these fields existed', () => {
    const old = { id: 'case_old', clientName: 'Old', createdAt: '2026-12-01T00:00:00Z' } as unknown as MortgageCase;
    const c = normalizeCase(old, pb);
    expect(c.clientName).toBe('Old');
    expect(c.coApplicants).toHaveLength(2);
    expect(c.milestones).toEqual({});
    expect(c.loanType).toBe('Home loan');
  });

  it('ships both information sheets from the Word files and a forms-to-sign checklist', () => {
    const sal = pb.forms.find((f) => f.id === 'info_salaried')!;
    const fields = sal.sections.flatMap((s) => s.fields.map((f) => f.label));
    expect(fields).toContain('HR email ID for employee verification (as per salary certificate)');
    expect(fields).toContain('Mother’s maiden name');
    const se = pb.forms.find((f) => f.id === 'info_self_employed')!;
    expect(se.sections.flatMap((s) => s.fields.map((f) => f.label))).toContain('Number of employees in company');
    expect(pb.forms.find((f) => f.id === 'sign_forms')!.sections[0]!.fields.every((f) => f.type === 'checkbox')).toBe(true);
  });
});

describe('UAE brokerage registers', () => {
  it('pre-fills the statutory calendar with the UAE obligations', () => {
    const items = seedRows(reg('statutory_calendar')).map((r) => String(r.cells.item));
    for (const i of ['Trade licence — mortgage brokerage', 'Corporate tax registration & annual return', 'VAT registration & returns', 'goAML registration', 'AML/CFT policy, risk assessment & MLRO', 'Ultimate beneficial owner (UBO) register', 'Emiratisation targets'])
      expect(items).toContain(i);
    expect(JSON.stringify(reg('statutory_calendar').seedRows)).toContain('Federal Decree-Law 10 of 2025');
  });

  it('keeps suspicious transaction reports to the Owner and MLRO', () => {
    const u = (role: SessionUser['role']) => ({ role }) as SessionUser;
    expect(canUseRegister(u('OWNER'), reg('str_reports'))).toBe(true);
    expect(canUseRegister(u('OFFICE_ADMIN'), reg('str_reports'))).toBe(true);
    expect(canUseRegister(u('TEAM_MANAGER'), reg('str_reports'))).toBe(false);
    expect(canUseRegister(u('ADVISOR'), reg('str_reports'))).toBe(false);
    expect(canUseRegister(u('ADVISOR'), reg('kyc_cdd'))).toBe(true);
  });

  it('works out DLD transfer and mortgage registration fees', () => {
    const t = reg('transfers');
    const row = newRow(t, '', new Date(), { price: 2_000_000, loan_amount: 1_600_000 });
    expect(cellValue(t.columns.find((c) => c.id === 'dld_fee')!, row, t.columns)).toBe(80_580);
    expect(cellValue(t.columns.find((c) => c.id === 'mortgage_reg')!, row, t.columns)).toBe(4_290);
  });

  it('flags expiries before they are due', () => {
    const col = reg('staff_licences').columns.find((c) => c.id === 'card_expiry')!;
    const now = new Date('2026-12-02');
    expect(dateAlert(col, '2026-11-30', now)).toBe('overdue');
    expect(dateAlert(col, '2026-12-20', now)).toBe('soon');
    expect(dateAlert(col, '2027-06-01', now)).toBeNull();
  });

  it('has today’s bank rates from the Dec 2026 rate sheet and flags old matrix figures', () => {
    const t = MATRIX.matrix_rates_today;
    expect(t.banks).toEqual(expect.arrayContaining(['Emirates NBD', 'RAKBANK', 'HSBC', 'Standard Chartered']));
    const stl = t.rows.find((r) => r.parameter.startsWith('Salaried — salary transfer'))!;
    expect(stl['Emirates NBD']).toContain('3.89% fixed for 2');
    const sal = MATRIX.matrix_salaried.rows.find((r) => r.parameter === 'Fixed Rate')!;
    expect(sal['Emirates NBD']).toContain('3.89%');
    expect(sal.ADCB).toContain('⚠ 2023 figure');
    expect(MATRIX.matrix_salaried.rows.find((r) => r.parameter === 'Last Verified')!['Emirates NBD']).toContain('Dec 2026');
  });
});
