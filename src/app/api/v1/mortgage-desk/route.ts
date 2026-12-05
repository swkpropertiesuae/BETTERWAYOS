import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { assertCaseAccess, bookPropertyValuation } from '@/lib/pipeline/service';
import { calculateCtoAndAvgBalance, type MonthlyStatementRow } from '@/lib/domain/cbuae-math';
import { clampString } from '@/lib/security/guards';

const VALID_EVENT_TYPES = new Set([
  'Valuation',
  'Form F Deadline',
  'Pre-Approval Expiry',
  'FOL Signing',
  'DLD Trustee',
  'Bank Follow-up',
  'Client Meeting',
]);

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const caps = getCapabilitiesForRole(auth.user.role);
  if (caps.pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Mortgage Exclusive Desk is restricted from your role.' }, { status: 403 });
  }
  const db = await getSupabaseAdmin();

  let casesQ = db
    .from('mortgage_cases')
    .select('id,case_code,borrower_name,stage_code,community,property_price_aed,requested_loan_aed,form_f_expiry,pre_approval_expiry,transfer_date,advisor_id')
    .eq('deleted_soft', false);
  let eventsQ = db.from('calendar_events').select('*').order('starts_at', { ascending: true });
  if (caps.pipelineScope === 'OWN') {
    casesQ = casesQ.eq('advisor_id', auth.user.id);
    eventsQ = eventsQ.eq('assigned_to', auth.user.id);
  }

  const [eventsRes, banksRes, casesRes] = await Promise.all([
    eventsQ.limit(100),
    db.from('banks').select('*').order('fixed_3y_pct', { ascending: true }),
    casesQ.limit(100),
  ]);

  const cases = casesRes.data ?? [];
  let valuations: Array<Record<string, unknown>> = [];
  if (caps.pipelineScope === 'OWN') {
    const myCaseIds = cases.map((c) => c.id);
    if (myCaseIds.length > 0) {
      const { data: vals } = await db
        .from('case_valuations')
        .select('*, mortgage_cases(case_code,borrower_name,community,advisor_id)')
        .in('case_id', myCaseIds)
        .order('created_at', { ascending: false })
        .limit(100);
      valuations = (vals ?? []) as Array<Record<string, unknown>>;
    }
  } else {
    const { data: vals } = await db
      .from('case_valuations')
      .select('*, mortgage_cases(case_code,borrower_name,community,advisor_id)')
      .order('created_at', { ascending: false })
      .limit(100);
    valuations = (vals ?? []) as Array<Record<string, unknown>>;
  }

  return NextResponse.json({
    events: eventsRes.data ?? [],
    valuations,
    banks: banksRes.data ?? [],
    cases,
  });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const caps = getCapabilitiesForRole(auth.user.role);
  if (caps.pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Mortgage Exclusive Desk writes are restricted from your role.' }, { status: 403 });
  }
  try {
    const body = await req.json();
    const db = await getSupabaseAdmin();
    if (body.kind === 'valuation') {
      const val = await bookPropertyValuation(body, auth.user);
      return NextResponse.json({ ok: true, valuation: val }, { status: 201 });
    }
    if (body.kind === 'cto_analyze') {
      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 60) : [];
      const res = calculateCtoAndAvgBalance(rows as MonthlyStatementRow[]);
      return NextResponse.json({ ok: true, analysis: res });
    }

    if (body.caseId) {
      await assertCaseAccess(String(body.caseId), auth.user);
    }
    const title = clampString(body.title, 200);
    if (!title || !body.startsAt) {
      return NextResponse.json({ error: 'Event title and startsAt are required.' }, { status: 400 });
    }
    const eventType = VALID_EVENT_TYPES.has(String(body.eventType)) ? String(body.eventType) : 'Bank Follow-up';

    const { data: ev, error } = await db
      .from('calendar_events')
      .insert({
        title,
        event_type: eventType,
        starts_at: String(body.startsAt),
        location: clampString(body.location, 200),
        assigned_to: caps.pipelineScope === 'OWN' ? auth.user.id : body.assignedTo || auth.user.id,
        case_id: body.caseId || null,
        notes: clampString(body.notes, 2000),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true, event: ev }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Mortgage Desk action failed';
    return NextResponse.json(
      { error: msg },
      { status: msg.startsWith('FORBIDDEN') ? 403 : msg.startsWith('NOT_FOUND') ? 404 : msg.startsWith('CONFLICT') ? 409 : 400 },
    );
  }
}
