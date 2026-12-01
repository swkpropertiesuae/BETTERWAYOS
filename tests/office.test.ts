import { describe, expect, it } from 'vitest';
import {
  alarmIsDue,
  canUseScope,
  sectionKeyFromHeading,
  commissionFigures,
  deriveCommissionStatus,
  invoiceTotals,
  isValidIban,
  isValidIfsc,
  isValidSwift,
  isValidTrn,
  nextInvoiceNumber,
  type AgentCommission,
  type OfficeNote,
} from '@/lib/office/types';
import { amountInWords } from '@/components/office/InvoiceStudio';
import { launcherApps } from '@/lib/os-nav';

describe('office: invoices', () => {
  it('computes UAE VAT per line, rounded to fils', () => {
    const t = invoiceTotals([
      { id: 'a', description: 'Advisory', qty: 1, rate: 10_000, vatPct: 5 },
      { id: 'b', description: 'Zero-rated', qty: 3, rate: 33.333, vatPct: 0 },
      { id: 'c', description: 'Odd', qty: 1, rate: 0.3, vatPct: 5 },
    ]);
    expect(t.subtotal).toBe(10_100.3);
    expect(t.vat).toBe(500.02);
    expect(t.total).toBe(10_600.32);
    expect(t.byRate.find((r) => r.rate === 0)?.taxable).toBe(100);
  });

  it('validates IBAN, SWIFT, IFSC and TRN', () => {
    expect(isValidIban('AE07 0331 2345 6789 0123 456')).toBe(true);
    expect(isValidIban('AE07 0331 2345 6789 0123 457')).toBe(false);
    expect(isValidIban('AE0703312345678901234')).toBe(false); // UAE IBAN must be 23 characters
    expect(isValidIban('GB82 WEST 1234 5698 7654 32')).toBe(true);
    expect(isValidSwift('EBILAEAD')).toBe(true);
    expect(isValidSwift('EBILAEADXXX')).toBe(true);
    expect(isValidSwift('EBIL')).toBe(false);
    expect(isValidIfsc('HDFC0001234')).toBe(true);
    expect(isValidIfsc('HDFC1001234')).toBe(false);
    expect(isValidTrn('100123456700003')).toBe(true);
    expect(isValidTrn('12345')).toBe(false);
  });

  it('numbers invoices per year and spells the amount', () => {
    expect(nextInvoiceNumber([{ number: 'BW-INV-2026-0009' }, { number: 'BW-INV-2025-0044' }], 'BW-INV', 2026)).toBe('BW-INV-2026-0010');
    expect(nextInvoiceNumber([], 'BW-INV', 2027)).toBe('BW-INV-2027-0001');
    expect(amountInWords(10_600.32, 'AED')).toBe('AED Ten Thousand Six Hundred Only'.replace(' Only', ' and Thirty-Two Fils Only'));
    expect(amountInWords(0, 'USD')).toBe('USD Zero Only');
  });
});

describe('office: agent commissions', () => {
  const base = { loanAmount: 2_000_000, commissionPct: 0.25, commissionAmount: 0, vatPct: 5, payments: [] } as unknown as AgentCommission;
  it('derives commission, VAT, paid and balance', () => {
    const f = commissionFigures({ ...base, payments: [{ id: 'p', date: '2026-12-01', amount: 2_000, method: 'Cash', reference: '', note: '' }] });
    expect(f).toEqual({ base: 5_000, vat: 250, gross: 5_250, paid: 2_000, balance: 3_250 });
    expect(commissionFigures({ ...base, commissionAmount: 1_000 }).gross).toBe(1_050);
  });
  it('sets Paid / Partly paid from the payment records', () => {
    expect(deriveCommissionStatus({ ...base, status: 'Pending' })).toBe('Pending');
    expect(deriveCommissionStatus({ ...base, status: 'Pending', payments: [{ amount: 5_250 }] } as unknown as AgentCommission)).toBe('Paid');
    expect(deriveCommissionStatus({ ...base, status: 'Pending', payments: [{ amount: 10 }] } as unknown as AgentCommission)).toBe('Partly paid');
    expect(deriveCommissionStatus({ ...base, status: 'On hold', payments: [{ amount: 10 }] } as unknown as AgentCommission)).toBe('On hold');
  });
});

describe('office: alarms', () => {
  const alarm = { kind: 'alarm', done: false, alarmAt: '2026-12-01T09:30', repeatDaily: false, dismissedBy: [] } as unknown as OfficeNote;
  it('rings once at the time until dismissed', () => {
    expect(alarmIsDue(alarm, 'u1', '2026-12-01T09:29')).toBe(false);
    expect(alarmIsDue(alarm, 'u1', '2026-12-01T09:30')).toBe(true);
    expect(alarmIsDue({ ...alarm, dismissedBy: ['u1'] }, 'u1', '2026-12-02T10:00')).toBe(false);
  });
  it('rings every day for daily alarms, once per day', () => {
    const daily = { ...alarm, repeatDaily: true };
    expect(alarmIsDue(daily, 'u1', '2026-12-03T09:31')).toBe(true);
    expect(alarmIsDue({ ...daily, dismissedBy: ['u1@2026-12-03'] }, 'u1', '2026-12-03T10:00')).toBe(false);
    expect(alarmIsDue({ ...daily, dismissedBy: ['u1@2026-12-03'] }, 'u1', '2026-12-04T09:30')).toBe(true);
    expect(alarmIsDue(daily, 'u1', '2026-11-30T09:31')).toBe(false);
  });
});

describe('office: page customisation scopes', () => {
  it('limits extra-field values to each page audience', () => {
    expect(canUseScope('page:crm_leads', 'ADVISOR')).toBe(true);
    expect(canUseScope('page:pipeline_cases', 'TEAM_MANAGER')).toBe(true);
    expect(canUseScope('page:hr_staff', 'HR_MANAGER')).toBe(true);
    expect(canUseScope('page:hr_staff', 'ADVISOR')).toBe(false);
    expect(canUseScope('page:acc_invoices', 'OFFICE_ADMIN')).toBe(true);
    expect(canUseScope('page:acc_invoices', 'HR_MANAGER')).toBe(false);
    expect(canUseScope('master:banks', 'OWNER')).toBe(true);
    expect(canUseScope('master:banks', 'ADVISOR')).toBe(false);
    expect(canUseScope('page:unknown', 'OWNER')).toBe(false);
    // leave extras: open to staff (server limits them to their own requests)
    expect(canUseScope('page:hr_leaves', 'ADVISOR')).toBe(true);
    expect(canUseScope('page:acc_reports', 'ADVISOR')).toBe(false);
    expect(canUseScope('page:crm_followups', 'ADVISOR')).toBe(true);
  });
});

describe('office: page section keys', () => {
  it('ignores counts so a hidden section stays hidden when numbers change', () => {
    expect(sectionKeyFromHeading('Leave Requests (3)')).toBe(sectionKeyFromHeading('Leave Requests (12)'));
    expect(sectionKeyFromHeading('  Recorded   Supplier Bills (1,204) ')).toBe('Recorded Supplier Bills (#)');
  });
});

describe('owner-hidden menu entries', () => {
  it('hides apps and screens from staff but not from the Owner', () => {
    const hidden = ['app:phone', '/os/crm?tab=email'];
    const staff = launcherApps({ role: 'ADVISOR', isOwner: false }, hidden);
    expect(staff.map((a) => a.key)).not.toContain('phone');
    expect(staff.find((a) => a.key === 'clients')!.items.map((i) => i.to)).not.toContain('/os/crm?tab=email');
    const owner = launcherApps({ role: 'OWNER', isOwner: true }, hidden);
    expect(owner.map((a) => a.key)).toContain('phone');
  });
});

describe('documents: hide bank names and hidden parts', () => {
  it('masks every bank name to Bank A / B / C consistently and leaves places alone', async () => {
    const { createBankNameMasker } = await import('@/lib/domain/banks');
    const m = createBankNameMasker();
    expect(m('Option 1: Emirates NBD (3Y fixed)')).toBe('Option 1: Bank A (3Y fixed)');
    expect(m('ENBD valuation fee AED 2,625')).toBe('Bank A valuation fee AED 2,625');
    expect(m('Option 2: First Abu Dhabi Bank, then FAB again')).toBe('Option 2: Bank B, then Bank B again');
    expect(m('Property in Ajman and Abu Dhabi')).toBe('Property in Ajman and Abu Dhabi');
    expect(createBankNameMasker()('Mashreq')).toBe('Bank A');
  });

  it('leaves hidden rows, sections and fields out of the exported document', async () => {
    const { draftToPayload } = await import('@/components/office/DocumentReview');
    const out = draftToPayload({
      filename: 'f',
      title: 'Proposal for Emirates NBD client',
      subtitle: 'secret subtitle',
      badge: 'B',
      reference: 'R1',
      bodyText: '',
      sealedBy: 'Advisor',
      show: { subtitle: false, badge: true, reference: true, body: true, seal: false },
      meta: [
        { label: 'Bank', value: 'ADCB', on: true },
        { label: 'Internal margin', value: '1%', on: false },
      ],
      sections: [
        { heading: 'Option 1: ADCB', text: '', rows: [{ label: 'Rate', value: '3.99%', on: true }], on: true },
        { heading: 'Internal notes', text: 'x', rows: [], on: false },
      ],
      letterhead: { company: 'Betterway Mortgages LLC', tagline: '', address: '', phone: '', email: '', web: '', licence: '' },
      options: { letterhead: true, watermark: true, footer: true, confidential: true },
      hideBanks: true,
      theme: undefined,
    });
    expect(out.subtitle).toBeUndefined();
    expect(out.sealedBy).toBeUndefined();
    expect(out.title).toBe('Proposal for Bank A client');
    expect(out.metaPairs).toEqual([{ label: 'Bank', value: 'Bank B' }]);
    expect(out.sections?.map((s) => s.heading)).toEqual(['Option 1: Bank B']);
  });
});
