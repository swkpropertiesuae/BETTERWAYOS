import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';
import {
  COMMISSION_ENTRY_TYPES,
  COMMISSION_PAYMENT_MODES,
  COMMISSION_STATUSES,
  computeAgentSettlementSummary,
  type CommissionExpenseEntry,
} from '@/lib/workspace/domain';
import { clampString, parseFiniteNumber } from '@/lib/security/guards';

const VALID_STATUSES = new Set<string>(COMMISSION_STATUSES);
const VALID_ENTRY_TYPES = new Set<string>(COMMISSION_ENTRY_TYPES);
const VALID_PAYMENT_MODES = new Set<string>(COMMISSION_PAYMENT_MODES);

export async function GET() {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;

  const db = await getSupabaseAdmin();
  const [{ data: entries, error }, { data: staff }] = await Promise.all([
    db.from('owner_commission_expenses').select('*').order('entry_date', { ascending: false }),
    db.from('users').select('id,emp_code,name,designation,department').eq('active', true).order('emp_code', { ascending: true }),
  ]);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const list = (entries ?? []) as Array<Record<string, unknown>>;
  const summary = computeAgentSettlementSummary(
    list.map((e) => ({
      agent_name: String(e.agent_name || 'Unassigned'),
      agent_user_id: (e.agent_user_id as string) ?? null,
      entry_type: e.entry_type as CommissionExpenseEntry['entry_type'],
      gross_amount_aed: Number(e.gross_amount_aed || 0),
      split_pct: Number(e.split_pct || 100),
      net_amount_aed: Number(e.net_amount_aed || 0),
      status: e.status as CommissionExpenseEntry['status'],
      payment_mode: String(e.payment_mode || 'Bank Transfer (BT)'),
      is_third_party: Boolean(e.is_third_party),
    })),
  );

  return NextResponse.json({
    entries: list.slice(0, 300),
    summary,
    staff: staff ?? [],
  });
}

export async function POST(req: Request) {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json();
    const db = await getSupabaseAdmin();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());

    if (body.action === 'update_status') {
      const id = clampString(body.id, 80);
      const status = String(body.status || '');
      if (!id || !VALID_STATUSES.has(status)) {
        return NextResponse.json({ error: 'Valid id and status (Pending | Received | Paid) are required.' }, { status: 400 });
      }
      const patch: Record<string, unknown> = {
        status,
        settled_date: status === 'Paid' || status === 'Received' ? today : null,
        updated_at: new Date().toISOString(),
      };
      if (body.paymentMode && VALID_PAYMENT_MODES.has(String(body.paymentMode))) {
        patch.payment_mode = String(body.paymentMode);
      }
      if (body.paymentReference !== undefined) patch.payment_reference = clampString(body.paymentReference, 160);

      const { data, error } = await db
        .from('owner_commission_expenses')
        .update(patch)
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      await logAudit(auth.user, 'owner_commission_expenses', id, 'COMMISSION_EXPENSE_STATUS', { status });
      return NextResponse.json({ ok: true, entry: data });
    }

    if (body.action === 'delete') {
      const id = clampString(body.id, 80);
      if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 });
      const { error } = await db.from('owner_commission_expenses').delete().eq('id', id);
      if (error) throw new Error(error.message);
      await logAudit(auth.user, 'owner_commission_expenses', id, 'COMMISSION_EXPENSE_DELETED', {});
      return NextResponse.json({ ok: true });
    }

    // Create Advisor DSA Commission / Expense / RERA Partner Referral Split Entry
    const agentName = clampString(body.agentName, 140);
    if (!agentName) return NextResponse.json({ error: 'Mortgage advisor name is required' }, { status: 400 });

    const gross = parseFiniteNumber(body.grossAmountAed, { fallback: 0, min: 0, max: 100_000_000 });
    const splitPct = parseFiniteNumber(body.splitPct, { fallback: 100, min: 0, max: 100 });
    const explicitNet = parseFiniteNumber(body.netAmountAed, { fallback: 0, min: 0, max: 100_000_000 });
    const computedNet =
      body.netAmountAed !== undefined && explicitNet > 0
        ? explicitNet
        : Number(((gross * splitPct) / 100).toFixed(2));

    const dubaiYear2 = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()).slice(2, 4);
    const entryNo = `DSA-${dubaiYear2}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const status = VALID_STATUSES.has(String(body.status)) ? String(body.status) : 'Pending';
    const entryType = VALID_ENTRY_TYPES.has(String(body.entryType)) ? String(body.entryType) : 'Advisor DSA Commission';
    const paymentMode = VALID_PAYMENT_MODES.has(String(body.paymentMode)) ? String(body.paymentMode) : 'Bank Transfer (BT)';
    const dealRef = clampString(body.dealRef, 80);
    const propertyLabel = clampString(body.propertyLabel, 180);

    const tenMinAgoIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data: recentEntries } = await db
      .from('owner_commission_expenses')
      .select('id,entry_no,agent_name,entry_type,net_amount_aed,deal_ref,property_label,status,created_at')
      .eq('entry_type', entryType)
      .gte('created_at', tenMinAgoIso)
      .limit(40);
    const refNorm = (dealRef || propertyLabel).trim().toLowerCase();
    const duplicate = (recentEntries ?? []).find((r) => {
      const rStatus = String(r.status || '').trim().toLowerCase();
      if (rStatus === 'cancelled' || rStatus === 'rejected') return false;
      if (String(r.agent_name || '').trim().toLowerCase() !== agentName.trim().toLowerCase()) return false;
      if (Math.abs(Number(r.net_amount_aed || 0) - computedNet) >= 0.01) return false;
      const rRef = String(r.deal_ref || r.property_label || '').trim().toLowerCase();
      return rRef === refNorm;
    });
    if (duplicate) {
      return NextResponse.json(
        {
          error: `CONFLICT: A matching ${entryType} entry (${duplicate.entry_no}) for ${agentName} was already logged within the last 10 minutes.`,
          existingId: duplicate.id,
        },
        { status: 409 },
      );
    }

    const { data, error } = await db
      .from('owner_commission_expenses')
      .insert({
        entry_no: entryNo,
        entry_type: entryType,
        agent_user_id: body.agentUserId || null,
        agent_name: agentName,
        deal_ref: dealRef,
        property_label: propertyLabel,
        track: clampString(body.track || 'Ready Purchase Mortgage', 80),
        gross_amount_aed: gross,
        split_pct: splitPct,
        net_amount_aed: computedNet,
        status,
        payment_mode: paymentMode,
        payment_reference: clampString(body.paymentReference, 160),
        entry_date: body.entryDate || today,
        settled_date: status === 'Paid' || status === 'Received' ? body.settledDate || today : null,
        expense_category: String(body.expenseCategory || '').trim(),
        is_third_party: Boolean(body.isThirdParty),
        third_party_agency: String(body.thirdPartyAgency || '').trim(),
        third_party_agent_name: String(body.thirdPartyAgentName || '').trim(),
        third_party_brn: String(body.thirdPartyBrn || '').trim(),
        third_party_phone: String(body.thirdPartyPhone || '').trim(),
        third_party_email: String(body.thirdPartyEmail || '').trim(),
        third_party_payment_details: String(body.thirdPartyPaymentDetails || '').trim(),
        notes: String(body.notes || '').trim(),
        created_by: auth.user.id,
      })
      .select('*')
      .single();

    if (error || !data) throw new Error(error?.message || 'Commission/Expense create failed');
    await logAudit(auth.user, 'owner_commission_expenses', data.id, 'COMMISSION_EXPENSE_CREATED', {
      entryNo,
      entryType: data.entry_type,
      netAed: data.net_amount_aed,
      paymentMode: data.payment_mode,
    });
    return NextResponse.json({ ok: true, entry: data }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Commissions API error' }, { status: 400 });
  }
}
