import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { ingestDailyEnquiry } from '@/lib/pipeline/service';
import { maskPhoneForRole } from '@/lib/auth/masking';
import { clampString, parseFiniteNumber } from '@/lib/security/guards';

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const caps = getCapabilitiesForRole(auth.user.role);
  if (caps.pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Sales & Partner Hub is restricted from your role.' }, { status: 403 });
  }
  const db = await getSupabaseAdmin();
  let casesQ = db
    .from('mortgage_cases')
    .select('id,case_code,borrower_name,community,property_price_aed,requested_loan_aed,stage_code,partner_agency,is_swk_relay')
    .eq('deleted_soft', false);
  let refQ = db
    .from('leads')
    .select('id,reference_code,contact_name,partner_agency,partner_brn,property_price_aed,status,created_at')
    .eq('deleted_soft', false)
    .neq('partner_agency', '')
    .order('created_at', { ascending: false });
  if (caps.pipelineScope === 'OWN') {
    casesQ = casesQ.eq('advisor_id', auth.user.id);
    refQ = refQ.eq('assigned_to', auth.user.id);
  }
  const isOwnerOrAdmin = auth.user.role === 'OWNER' || auth.user.role === 'OFFICE_ADMIN';
  const brokerCols = isOwnerOrAdmin
    ? 'id,agency_name,orn_number,broker_name,commission_split_pct,corporate_bank_verified'
    : 'id,agency_name,orn_number,corporate_bank_verified';

  const [{ data: brokers }, { data: cases }, { data: referrals }] = await Promise.all([
    db.from('rera_brokers').select(brokerCols).order('agency_name', { ascending: true }),
    casesQ.limit(100),
    refQ.limit(50),
  ]);
  return NextResponse.json({ brokers: brokers ?? [], cases: cases ?? [], referrals: referrals ?? [] });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const caps = getCapabilitiesForRole(auth.user.role);
  if (caps.pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Sales referrals are restricted from your role.' }, { status: 403 });
  }
  try {
    const body = await req.json();
    const lead = await ingestDailyEnquiry({
      contactName: clampString(body.contactName, 160),
      contactPhone: clampString(body.contactPhone, 40),
      contactEmail: clampString(body.contactEmail, 160),
      propertyPriceAed: parseFiniteNumber(body.propertyPriceAed, { fallback: 2_500_000, min: 100_000, max: 500_000_000 }),
      community: clampString(body.community || 'Dubai', 120),
      sourceChannel: 'Referral',
      partnerAgency: clampString(body.partnerAgency || 'RERA Partner Referral', 120),
      partnerBrn: clampString(body.partnerBrn, 60),
      referrerName: clampString(body.referrerName || auth.user.name, 120),
      assignedTo: caps.pipelineScope === 'OWN' ? auth.user.id : undefined,
      notes: clampString(body.notes || 'Partner Hub Referral Attribution Lock', 2000),
    });
    const safeLead = {
      ...lead,
      contact_phone: auth.user.isOwner ? lead.contact_phone : maskPhoneForRole(lead.contact_phone, auth.user, false),
    };
    return NextResponse.json({ ok: true, lead: safeLead }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Referral create failed' }, { status: 400 });
  }
}
