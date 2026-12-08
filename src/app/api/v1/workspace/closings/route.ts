import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';
import {
  buildDefaultStagesForTrack,
  CLOSING_TRACKS,
  summarizeChequeLedger,
  type ClosingTrack,
} from '@/lib/workspace/domain';
import { clampString, parseFiniteNumber } from '@/lib/security/guards';

const VALID_CHEQUE_STATUSES = new Set(['Pending', 'Received', 'Deposited', 'Cleared', 'Paid', 'Bounced']);

export async function GET(req: Request) {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;

  const url = new URL(req.url);
  const track = url.searchParams.get('track');
  const db = await getSupabaseAdmin();

  let dq = db.from('closing_forensic_dossiers').select('*').order('updated_at', { ascending: false }).limit(120);
  if (track && track !== 'ALL') dq = dq.eq('track', track);

  const [{ data: dossiers, error }, { data: activeCases }, { data: staff }] = await Promise.all([
    dq,
    db
      .from('mortgage_cases')
      .select('id,case_code,borrower_name,borrower_phone,borrower_email,community,project_name,unit_door,property_price_aed,requested_loan_aed,stage_code')
      .eq('deleted_soft', false)
      .order('updated_at', { ascending: false })
      .limit(50),
    db.from('users').select('id,name,designation').eq('active', true).order('emp_code', { ascending: true }),
  ]);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const dossierIds = (dossiers ?? []).map((d) => d.id);
  const { data: cheques } =
    dossierIds.length > 0
      ? await db
          .from('closing_cheque_ledger')
          .select('*')
          .in('dossier_id', dossierIds)
          .order('cheque_date', { ascending: true })
          .limit(1000)
      : { data: [] };

  const chequesByDossier = new Map<string, Array<Record<string, unknown>>>();
  for (const c of cheques ?? []) {
    const arr = chequesByDossier.get(c.dossier_id) ?? [];
    arr.push(c);
    chequesByDossier.set(c.dossier_id, arr);
  }

  const enriched = (dossiers ?? []).map((d) => {
    const rows = chequesByDossier.get(d.id) ?? [];
    const summary = summarizeChequeLedger(rows.map((r) => ({ amount_aed: Number(r.amount_aed || 0), status: String(r.status || 'Pending') })));
    return { ...d, cheques: rows, chequeSummary: summary };
  });

  return NextResponse.json({
    dossiers: enriched,
    activeCases: activeCases ?? [],
    staff: staff ?? [],
  });
}

export async function POST(req: Request) {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json();
    const db = await getSupabaseAdmin();

    // 1. Add Cheque / Payment Row to a Closing Dossier
    if (body.action === 'add_cheque') {
      const dossierId = clampString(body.dossierId, 80);
      if (!dossierId) return NextResponse.json({ error: 'dossierId is required' }, { status: 400 });
      const chequeNo = clampString(body.chequeNo, 80);
      const chequeStatus = VALID_CHEQUE_STATUSES.has(String(body.status)) ? String(body.status) : 'Pending';
      if (chequeNo) {
        const { data: existingCheques } = await db
          .from('closing_cheque_ledger')
          .select('id,cheque_no,status')
          .eq('dossier_id', dossierId)
          .limit(200);
        const dupCheque = (existingCheques ?? []).find((c) => {
          const st = String(c.status || '').trim().toLowerCase();
          if (st === 'cancelled' || st === 'bounced' || st === 'replaced') return false;
          return String(c.cheque_no || '').trim().toLowerCase() === chequeNo.toLowerCase();
        });
        if (dupCheque) {
          return NextResponse.json(
            {
              error: `CONFLICT: Cheque number ${chequeNo} already exists on this closing dossier.`,
              existingChequeId: dupCheque.id,
            },
            { status: 409 },
          );
        }
      }
      const amountAed = parseFiniteNumber(body.amountAed, { fallback: 0, min: 0, max: 500_000_000 });
      const { data, error } = await db
        .from('closing_cheque_ledger')
        .insert({
          dossier_id: dossierId,
          cheque_no: chequeNo,
          bank_name: clampString(body.bankName, 120),
          payee_name: clampString(body.payeeName, 160),
          payer_name: clampString(body.payerName, 160),
          purpose: clampString(body.purpose || 'Down Payment Manager Cheque', 160),
          payment_method: clampString(body.paymentMethod || 'Manager Cheque', 60),
          amount_aed: amountAed,
          cheque_date: body.chequeDate || null,
          status: chequeStatus,
          cleared_date: chequeStatus === 'Cleared' || chequeStatus === 'Paid' ? body.clearedDate || null : body.clearedDate || null,
          notes: clampString(body.notes, 1000),
        })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      await logAudit(auth.user, 'closing_cheque_ledger', data.id, 'CLOSING_CHEQUE_ADDED', { dossierId, amountAed: data.amount_aed });
      return NextResponse.json({ ok: true, cheque: data }, { status: 201 });
    }

    // 2. Update Cheque Status (Pending / Received / Deposited / Cleared / Paid / Bounced)
    if (body.action === 'update_cheque') {
      const chequeId = clampString(body.chequeId, 80);
      const status = String(body.status || '');
      if (!chequeId || !VALID_CHEQUE_STATUSES.has(status)) {
        return NextResponse.json({ error: 'Valid chequeId and cheque status are required.' }, { status: 400 });
      }
      const { data, error } = await db
        .from('closing_cheque_ledger')
        .update({
          status,
          cleared_date: status === 'Cleared' || status === 'Paid' ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()) : null,
          notes: body.notes !== undefined ? clampString(body.notes, 1000) : undefined,
        })
        .eq('id', chequeId)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      await logAudit(auth.user, 'closing_cheque_ledger', chequeId, 'CLOSING_CHEQUE_UPDATED', { status });
      return NextResponse.json({ ok: true, cheque: data });
    }

    if (body.action === 'delete_cheque') {
      const chequeId = clampString(body.chequeId, 80);
      if (!chequeId) return NextResponse.json({ error: 'chequeId is required.' }, { status: 400 });
      const { error } = await db.from('closing_cheque_ledger').delete().eq('id', chequeId);
      if (error) throw new Error(error.message);
      await logAudit(auth.user, 'closing_cheque_ledger', chequeId, 'CLOSING_CHEQUE_DELETED', {});
      return NextResponse.json({ ok: true });
    }

    // 3. Update Dossier Stages or Metadata
    if (body.action === 'update_dossier') {
      const dossierId = String(body.dossierId || '');
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (Array.isArray(body.stages)) patch.stages_json = body.stages;
      if (body.status) patch.status = body.status;
      if (body.deedOrOqoodOrFolRef !== undefined) patch.ejari_or_oqood_or_deed_ref = String(body.deedOrOqoodOrFolRef);
      if (body.ejariOrOqoodOrDeedRef !== undefined) patch.ejari_or_oqood_or_deed_ref = String(body.ejariOrOqoodOrDeedRef);
      if (body.nocRef !== undefined) patch.noc_ref = String(body.nocRef);
      if (body.escrowOrBankRef !== undefined) patch.escrow_or_bank_ref = String(body.escrowOrBankRef);
      if (body.disbursalSummary !== undefined) patch.keys_and_meters_summary = String(body.disbursalSummary);
      if (body.keysAndMetersSummary !== undefined) patch.keys_and_meters_summary = String(body.keysAndMetersSummary);
      if (body.handoverDate !== undefined) patch.handover_date = body.handoverDate || null;
      if (body.notes !== undefined) patch.notes = String(body.notes);

      const { data, error } = await db.from('closing_forensic_dossiers').update(patch).eq('id', dossierId).select('*').single();
      if (error) throw new Error(error.message);
      await logAudit(auth.user, 'closing_forensic_dossiers', dossierId, 'CLOSING_DOSSIER_UPDATED', { status: data.status });
      return NextResponse.json({ ok: true, dossier: data });
    }

    // 4. Create New Pin-to-Pin UAE Mortgage Closing Dossier (All 5 Mortgage Tracks)
    const track: ClosingTrack = CLOSING_TRACKS.includes(body.track) ? body.track : 'Ready Purchase Mortgage';
    const clientName = String(body.clientName || '').trim();
    if (!clientName) return NextResponse.json({ error: 'Borrower name is required' }, { status: 400 });

    const caseId = body.caseId ? clampString(body.caseId, 80) : null;
    if (caseId) {
      const { data: existingDossier } = await db
        .from('closing_forensic_dossiers')
        .select('id,dossier_no')
        .eq('case_id', caseId)
        .maybeSingle();
      if (existingDossier) {
        return NextResponse.json(
          {
            error: `CONFLICT: A closing dossier (${existingDossier.dossier_no}) already exists for this mortgage case.`,
            existingDossierId: existingDossier.id,
          },
          { status: 409 },
        );
      }
    }

    const dubaiYear2 = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()).slice(2, 4);
    const dossierNo = `MCF-${dubaiYear2}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const defaultStages = buildDefaultStagesForTrack(track);

    const agencyComm = parseFiniteNumber(body.agencyCommissionAed, { fallback: 0, min: 0, max: 50_000_000 });
    const hasExplicitVat = body.vatAed !== undefined && body.vatAed !== null && body.vatAed !== '';
    const vatAed = hasExplicitVat
      ? parseFiniteNumber(body.vatAed, { fallback: 0, min: 0, max: 10_000_000 })
      : Number((agencyComm * 0.05).toFixed(2));

    const { data, error } = await db
      .from('closing_forensic_dossiers')
      .insert({
        dossier_no: dossierNo,
        track,
        title: clampString(body.title || `${track} · ${clientName}`, 200),
        status: clampString(body.status || 'In Progress', 40),
        case_id: body.caseId || null,
        agent_user_id: body.agentUserId || auth.user.id,
        agent_name: clampString(body.agentName || auth.user.name, 120),
        community: clampString(body.community, 120),
        project_name: clampString(body.projectName, 140),
        unit_no: clampString(body.unitNo, 60),
        client_name: clientName,
        client_phone: clampString(body.clientPhone, 40),
        client_email: clampString(body.clientEmail, 160),
        client_passport_eid: clampString(body.clientPassportEid, 80),
        counterparty_name: clampString(body.counterpartyName, 160),
        counterparty_phone: clampString(body.counterpartyPhone, 40),
        counterparty_email: clampString(body.counterpartyEmail, 160),
        is_third_party: Boolean(body.isThirdParty),
        third_party_agency: clampString(body.thirdPartyAgency, 140),
        third_party_agent: clampString(body.thirdPartyAgent, 120),
        third_party_brn: clampString(body.thirdPartyBrn, 60),
        third_party_phone: clampString(body.thirdPartyPhone, 40),
        third_party_email: clampString(body.thirdPartyEmail, 160),
        asking_price_aed: parseFiniteNumber(body.askingPriceAed, { fallback: 0, min: 0, max: 500_000_000 }),
        agreed_price_aed: parseFiniteNumber(body.agreedPriceAed, { fallback: 0, min: 0, max: 500_000_000 }),
        yearly_rent_aed: parseFiniteNumber(body.yearlyRentAed, { fallback: 0, min: 0, max: 100_000_000 }),
        deposit_aed: parseFiniteNumber(body.depositAed, { fallback: 0, min: 0, max: 200_000_000 }),
        dld_or_adm_fee_aed: parseFiniteNumber(body.dldOrAdmFeeAed, { fallback: 0, min: 0, max: 50_000_000 }),
        agency_commission_aed: agencyComm,
        vat_aed: vatAed,
        total_cheques_count: Math.round(parseFiniteNumber(body.totalChequesCount, { fallback: 0, min: 0, max: 100 })),
        payment_mode: String(body.paymentMode || 'Manager Cheque'),
        escrow_or_bank_ref: String(body.escrowOrBankRef || '').trim(),
        ejari_or_oqood_or_deed_ref: String(body.deedOrOqoodOrFolRef || body.ejariOrOqoodOrDeedRef || '').trim(),
        noc_ref: String(body.nocRef || '').trim(),
        handover_date: body.handoverDate || null,
        keys_and_meters_summary: String(body.disbursalSummary || body.keysAndMetersSummary || '').trim(),
        stages_json: defaultStages,
        notes: String(body.notes || '').trim(),
        created_by: auth.user.id,
      })
      .select('*')
      .single();

    if (error || !data) throw new Error(error?.message || 'Closing dossier create failed');
    await logAudit(auth.user, 'closing_forensic_dossiers', data.id, 'CLOSING_DOSSIER_CREATED', { dossierNo, track });
    return NextResponse.json({ ok: true, dossier: data }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Closings API error' }, { status: 400 });
  }
}
