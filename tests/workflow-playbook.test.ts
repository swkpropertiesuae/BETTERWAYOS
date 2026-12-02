import { describe, expect, it } from 'vitest';
import {
  defaultPlaybook,
  docsProgress,
  fillTemplate,
  isOverdue,
  moveCase,
  moveItem,
  newCase,
  normalizePlaybook,
  profileFor,
  rankBanks,
  rulesFor,
  slugId,
  stageProgress,
  suggestBanks,
  tasksFor,
  templateVars,
  type MortgageCase,
} from '@/lib/workflow/playbook';
import { proposalForCase, sheetEmployment } from '@/lib/workflow/proposal-bridge';

const pb = defaultPlaybook();
const at = new Date('2026-12-02T10:00:00Z');
const mk = (o: Partial<MortgageCase>) => newCase(pb, { clientName: 'Test', ...o }, at);

describe('playbook profiles and rules', () => {
  it('picks the profile from residency + employment, none until both are known', () => {
    expect(profileFor(pb, mk({}))).toBeNull();
    expect(profileFor(pb, mk({ residency: 'expat' }))).toBeNull();
    expect(profileFor(pb, mk({ residency: 'expat', employment: 'salaried' }))?.id).toBe('expat_salaried');
    expect(profileFor(pb, mk({ residency: 'non_resident', employment: 'self_employed' }))?.id).toBe('nr_self_employed');
  });

  it('charges the AED 1,050 pre-approval fee only to self-employed and non-residents', () => {
    const fee = (residency: MortgageCase['residency'], employment: MortgageCase['employment']) => profileFor(pb, mk({ residency, employment }))!.preApprovalFeeAed;
    expect(fee('expat', 'salaried')).toBe(0);
    expect(fee('national', 'salaried')).toBe(0);
    expect(fee('expat', 'self_employed')).toBe(1050);
    expect(fee('non_resident', 'salaried')).toBe(1050);
    expect(fee('non_resident', 'self_employed')).toBe(1050);
  });

  it('applies the LTV by residency, value band and first / second property', () => {
    expect(rulesFor(pb, mk({ residency: 'expat', employment: 'salaried', propertyValueAed: 2_000_000 }))!.maxLtvPct).toBe(80);
    expect(rulesFor(pb, mk({ residency: 'expat', employment: 'salaried', propertyValueAed: 6_000_000 }))!.maxLtvPct).toBe(70);
    expect(rulesFor(pb, mk({ residency: 'national', employment: 'salaried', propertyValueAed: 2_000_000 }))!.maxLtvPct).toBe(85);
    expect(rulesFor(pb, mk({ residency: 'expat', employment: 'salaried', propertyValueAed: 2_000_000, firstProperty: false }))!.maxLtvPct).toBe(60);
    expect(rulesFor(pb, mk({ residency: 'non_resident', employment: 'salaried', propertyValueAed: 2_000_000 }))!.maxLtvPct).toBe(60);
  });

  it('flags an over-LTV request and works out DBR room after cards (5%) and loans', () => {
    const r = rulesFor(pb, mk({ residency: 'expat', employment: 'salaried', propertyValueAed: 1_000_000, loanAmountAed: 850_000, monthlyIncomeAed: 40_000, cardLimitAed: 100_000, otherEmiAed: 3_000 }))!;
    expect(r.maxLoanAed).toBe(800_000);
    expect(r.requestedLtvPct).toBe(85);
    expect(r.ltvOk).toBe(false);
    expect(r.dbrRoomAed).toBe(40_000 * 0.5 - 5_000 - 3_000);
  });
});

describe('documents and messages', () => {
  it('uses the advisor document lists word for word', () => {
    const se = profileFor(pb, mk({ residency: 'expat', employment: 'self_employed' }))!;
    expect(se.documents.map((d) => d.label)).toContain('Copy of latest 12 months company statements');
    expect(se.documents.find((d) => d.id === 'audit_report_2y')!.required).toBe(false);
    const tpl = pb.templates.find((t) => t.id === se.docsTemplateId)!;
    expect(tpl.body).toContain('Copy of last 4 quarter Vat.');
    expect(fillTemplate(tpl.body, templateVars(pb, mk({})))).toContain('info@betterwaymortgages.com');
    const nr = pb.templates.find((t) => t.id === 'docs_nr_salaried')!.body;
    expect(nr).toContain('Residence proof (Electricity bill)');
    expect(nr).toContain('Total credit card limit?');
  });

  it('fills the greeting with the advisor and company', () => {
    const g = pb.templates.find((t) => t.id === 'greeting')!.body;
    const out = fillTemplate(g, templateVars(pb, mk({}), { name: 'Shabib Siraj', title: 'Senior Advisor' }));
    expect(out).toContain('My name is Shabib Siraj, and I am a Senior Advisor at Betterway Mortgage.');
    expect(fillTemplate('Hi {{nobody}}', {})).toBe('Hi {{nobody}}');
  });

  it('counts only required documents as missing', () => {
    const c = mk({ residency: 'expat', employment: 'salaried', docsReceived: { passport_visa_eid: 'x', payslips_6m: 'x' } });
    const d = docsProgress(pb, c);
    expect(d.required).toBe(7);
    expect(d.received).toBe(2);
    expect(d.missing.map((x) => x.id)).toEqual(['salary_certificate', 'bank_statements_6m', 'mou_form_f', 'title_deed', 'seller_id']);
  });
});

describe('stages and tasks', () => {
  const login = pb.stages.find((s) => s.id === 'login')!;

  it('shows the pre-approval fee task only for self-employed and non-residents', () => {
    const ids = (c: MortgageCase) => tasksFor(login, c).map((t) => t.id);
    expect(ids(mk({ residency: 'expat', employment: 'salaried' }))).not.toContain('fee_paid');
    expect(ids(mk({ residency: 'expat', employment: 'self_employed' }))).toContain('fee_paid');
    expect(ids(mk({ residency: 'non_resident', employment: 'salaried' }))).toContain('fee_paid_nr');
    expect(ids(mk({ residency: 'non_resident', employment: 'salaried' }))).not.toContain('fee_paid');
  });

  it('only asks for the developer NOC on off-plan / handover deals', () => {
    const transfer = pb.stages.find((s) => s.id === 'transfer')!;
    expect(tasksFor(transfer, mk({ transaction: 'resale' })).map((t) => t.id)).not.toContain('noc');
    expect(tasksFor(transfer, mk({ transaction: 'handover' })).map((t) => t.id)).toContain('noc');
  });

  it('tracks progress per stage and flags stuck cases', () => {
    const c = mk({ stageId: 'lead', tasksDone: { 'lead:greet': 'x', 'lead:ask_location': 'x' } });
    expect(stageProgress(pb, c)).toMatchObject({ done: 2, total: 6 });
    expect(isOverdue(pb, c, new Date('2026-12-02T11:00:00Z'))).toBe(false);
    expect(isOverdue(pb, c, new Date('2026-12-02T13:00:00Z'))).toBe(true);
    const moved = moveCase(c, 'documents', new Date('2026-12-02T13:00:00Z'));
    expect(moved.stageId).toBe('documents');
    expect(isOverdue(pb, moved, new Date('2026-12-02T14:00:00Z'))).toBe(false);
    expect(isOverdue(pb, { ...c, status: 'on_hold' }, new Date('2026-12-03T00:00:00Z'))).toBe(false);
  });
});

describe('bank ranking and proposal', () => {
  const withPayouts = normalizePlaybook({
    ...pb,
    banks: pb.banks.map((b) => ({ ...b, payoutPct: b.code === 'FAB' ? 0.9 : b.code === 'ENBD' ? 0.75 : b.code === 'RAK' ? 0.5 : null })),
  });

  it('ranks fitting banks by payout and keeps unfit ones last with the reason', () => {
    const c = newCase(withPayouts, { clientName: 'A', residency: 'expat', employment: 'salaried', emirate: 'Dubai', propertyValueAed: 2_000_000 }, at);
    const ranked = rankBanks(withPayouts, c);
    expect(ranked.slice(0, 3).map((r) => r.bank.code)).toEqual(['FAB', 'ENBD', 'RAK']);
    expect(ranked[0]!.payoutAed).toBe(Math.round(1_600_000 * 0.009));
    expect(suggestBanks(withPayouts, c, 2)).toEqual(['FAB', 'ENBD']);
    const off = normalizePlaybook({ ...withPayouts, banks: withPayouts.banks.map((b) => (b.code === 'FAB' ? { ...b, active: false } : b)) });
    const r2 = rankBanks(off, c);
    expect(r2[0]!.bank.code).toBe('ENBD');
    expect(r2.find((r) => r.bank.code === 'FAB')!.blockers).toContain('Switched off');
  });

  it('runs the case through the Proposal Sheet formulas', () => {
    const c = newCase(withPayouts, { clientName: 'A', residency: 'expat', employment: 'salaried', propertyValueAed: 2_000_000, tenureMonths: 300 }, at);
    const p = proposalForCase(withPayouts, c, ['ENBD', 'RAK'])!;
    expect(p.financePct).toBe(80);
    expect(p.result.outcomes).toHaveLength(2);
    const ok = p.result.outcomes.filter((o) => o?.ok);
    expect(ok.length).toBeGreaterThan(0);
    for (const o of ok) if (o?.ok) expect(o.result.loanAmountAed).toBe(1_600_000);
    expect(proposalForCase(withPayouts, { ...c, residency: '' }, ['ENBD'])).toBeNull();
    expect(sheetEmployment({ residency: 'non_resident', employment: 'self_employed' })).toBe('Non-Resident (Self Employed)');
  });
});

describe('editor helpers', () => {
  it('reorders, slugs and repairs a stored playbook', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b'], 5, 0)).toEqual(['a', 'b']);
    expect(slugId('New task', ['new_task'])).toBe('new_task_2');
    const repaired = normalizePlaybook({ stages: [{ id: 'x', label: 'X', slaHours: 0, color: '#000' }], company: { name: 'B' } });
    expect(repaired.stages[0]!.tasks).toEqual([]);
    expect(repaired.company.email).toBe('info@betterwaymortgages.com');
    expect(repaired.profiles).toHaveLength(6);
    expect(normalizePlaybook(null).stages.map((s) => s.id)).toEqual(pb.stages.map((s) => s.id));
  });
});

describe('property documents follow the transaction', () => {
  const ids = (o: Partial<MortgageCase>) => docsProgress(pb, mk({ residency: 'expat', employment: 'salaried', ...o })).missing.map((x) => x.id);
  it('asks resale, buyout and off-plan cases for different papers', () => {
    expect(ids({ transaction: 'resale' })).toEqual(expect.arrayContaining(['mou_form_f', 'title_deed', 'seller_id']));
    expect(ids({ transaction: 'buyout' })).toEqual(expect.arrayContaining(['title_deed', 'liability_letter']));
    expect(ids({ transaction: 'buyout' })).not.toContain('mou_form_f');
    expect(ids({ transaction: 'off_plan' })).toEqual(expect.arrayContaining(['spa_oqood', 'developer_soa']));
    expect(ids({ transaction: 'off_plan' })).not.toContain('title_deed');
  });
  it('fills the document reminder with what is missing', () => {
    const c = mk({ residency: 'expat', employment: 'salaried', clientName: 'Sara', docsReceived: { passport_visa_eid: 'x' } });
    const body = pb.templates.find((t) => t.id === 'docs_reminder')!.body;
    const out = fillTemplate(body, templateVars(pb, c));
    expect(out).toContain('Dear Sara');
    expect(out).toContain('• Recent date salary certificate');
    expect(out).not.toContain('Passport copy, visa page');
  });
  it('ships the full set of forms and messages', () => {
    expect(pb.forms.map((f) => f.id)).toEqual(expect.arrayContaining(['info_salaried', 'info_self_employed', 'sign_forms', 'mandate', 'data_consent', 'liabilities', 'company_profile', 'info_non_resident', 'property_details', 'valuation_request', 'buyout_request', 'transfer_checklist']));
    expect(pb.templates.map((t) => t.id)).toEqual(expect.arrayContaining(['greeting', 'docs_reminder', 'pre_approval_received', 'valuation_booked', 'fol_ready', 'trustee_appointment', 'disbursed', 'rate_reset', 'partner_thanks']));
  });
});

describe('playbooks saved before new defaults', () => {
  it('get the new forms, messages, tasks and documents once, keeping the Owner edits', async () => {
    const { normalizePlaybook: norm, PLAYBOOK_VERSION } = await import('@/lib/workflow/playbook');
    const old = structuredClone(pb) as unknown as Record<string, unknown> & typeof pb;
    old.version = 1;
    old.templates = old.templates.filter((t) => t.id === 'greeting').map((t) => ({ ...t, body: 'My own greeting' }));
    old.forms = old.forms.filter((f) => f.id === 'info_salaried');
    old.profiles = old.profiles.map((p) => ({ ...p, documents: p.documents.filter((d) => !['mou_form_f', 'title_deed'].includes(d.id)) }));
    const up = norm(old);
    expect(up.version).toBe(PLAYBOOK_VERSION);
    expect(up.templates.find((t) => t.id === 'greeting')!.body).toBe('My own greeting');
    expect(up.templates.map((t) => t.id)).toContain('fol_ready');
    expect(up.forms.map((f) => f.id)).toContain('mandate');
    expect(up.profiles[0]!.documents.map((d) => d.id)).toContain('title_deed');
    // Already current: deleting a form sticks.
    const cur = norm({ ...up, forms: up.forms.filter((f) => f.id !== 'mandate') });
    expect(cur.forms.map((f) => f.id)).not.toContain('mandate');
  });
});
