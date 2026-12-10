import ExcelJS from 'exceljs';
import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { maskPhoneForRole } from '@/lib/auth/masking';
import { EXCEL_SPECS } from '@/lib/domain/excel-specs';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';
import { listCaseLoginsForUser } from '@/lib/case-logins/store';
import { listUnifiedLeadsForUser } from '@/lib/leads/store';
import {
  buildVaultPhoneIndex,
  isVaultPrivilegedUser,
  matchPhoneInVaultIndex,
} from '@/lib/vault/lead-vault';
import { sanitizeHeaderFileName, sanitizeSpreadsheetRow } from '@/lib/security/guards';
import {
  appendExcelCorporateFooter,
  applyExcelCorporateHeader,
  styleExcelCorporateTableHeader,
} from '@/lib/backup/excel-letterhead';

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const caps = getCapabilitiesForRole(auth.user.role);
  const url = new URL(req.url);
  const num = url.searchParams.get('num') || '01';
  const spec = EXCEL_SPECS.find((s) => s.num === num) || EXCEL_SPECS[0];

  // Role gates per entity type
  const pipelineEntities = new Set(['leads', 'cases', 'documents', 'quotes', 'submissions']);
  const adminEntities = new Set(['finance', 'compliance', 'audit', 'partners']);
  if (spec.exportEntity && pipelineEntities.has(spec.exportEntity) && caps.pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Client pipeline exports are restricted from your role.' }, { status: 403 });
  }
  if (spec.exportEntity && adminEntities.has(spec.exportEntity) && auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
    return NextResponse.json({ error: 'FORBIDDEN: Financial, partner & compliance exports are restricted to Owners & Office Admin.' }, { status: 403 });
  }
  if (spec.exportEntity === 'staff' && auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN' && auth.user.role !== 'HR_MANAGER') {
    return NextResponse.json({ error: 'FORBIDDEN: Staff directory exports are restricted to Owners, Office Admin & HR.' }, { status: 403 });
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Betterway Mortgages LLC';
  wb.created = new Date();
  const ws = wb.addWorksheet(spec.filename.replace('.xlsx', '').slice(0, 30));
  const colCount = Math.max(2, spec.columns.length);
  const dubaiTodayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
  const refCode = `BW-XLS-${spec.num}-${dubaiTodayIso.slice(0, 4)}`;
  spec.columns.forEach((col, idx) => {
    ws.getColumn(idx + 1).width = Math.min(44, Math.max(18, col.length + 6));
  });
  applyExcelCorporateHeader(wb, ws, {
    title: spec.filename.replace('.xlsx', '').replace(/_/g, ' '),
    subtitle: `Exported by ${auth.user.name}`,
    referenceCode: refCode,
    colCount,
  });
  const hdrRow = ws.addRow(spec.columns);
  styleExcelCorporateTableHeader(hdrRow, colCount);
  ws.views = [{ state: 'frozen', ySplit: hdrRow.number }];
  const addRow = (cells: unknown[]) => ws.addRow(sanitizeSpreadsheetRow(cells));

  const db = await getSupabaseAdmin();
  if (spec.exportEntity === 'banks') {
    const { data } = await db.from('banks').select('*');
    for (const b of data ?? []) addRow([b.code, b.name, b.status, b.updated_at]);
  } else if (spec.exportEntity === 'staff') {
    const { data } = await db.from('users').select('emp_code,name,role,department,active');
    for (const u of data ?? []) addRow([u.emp_code, u.name, u.role, u.department, u.active === false ? 'Inactive' : 'Active']);
  } else if (spec.exportEntity === 'cases' || spec.exportEntity === 'quotes') {
    let q = db.from('mortgage_cases').select('case_code,mortgage_type,stage_code,updated_at,advisor_id,next_action,ltv_pct,dbr_pct,requested_loan_aed').eq('deleted_soft', false);
    if (caps.pipelineScope === 'OWN') q = q.eq('advisor_id', auth.user.id);
    const [{ data }, caseLogins] = await Promise.all([
      q.limit(2000),
      listCaseLoginsForUser(auth.user).catch(() => []),
    ]);
    const seenCaseCodes = new Set<string>();
    for (const c of data ?? []) {
      const code = String(c.case_code || '').trim().toUpperCase();
      if (code) seenCaseCodes.add(code);
      addRow([c.case_code, c.mortgage_type, c.stage_code, c.updated_at, c.advisor_id, c.next_action, c.ltv_pct, c.dbr_pct, c.requested_loan_aed]);
    }
    for (const lg of caseLogins) {
      const code = String(lg.refId || '').trim().toUpperCase();
      if (code && seenCaseCodes.has(code)) continue;
      if (code) seenCaseCodes.add(code);
      const nextAction =
        lg.corporateStage ||
        lg.bankLogins?.map((b) => b.bankName).join(', ') ||
        lg.propertyDetails?.preferredBanks?.join(', ') ||
        '';
      addRow([
        lg.refId,
        lg.propertyDetails?.transactionType || 'Mortgage',
        lg.pipelineStage,
        lg.updatedAt,
        lg.createdByUserId,
        nextAction,
        lg.informationSheet?.cbuaeMetrics?.actualLtvPct ?? lg.propertyDetails?.ltvPct ?? 0,
        lg.informationSheet?.cbuaeMetrics?.stressedDbrPct ?? 0,
        lg.propertyDetails?.requestedLoanAed ?? 0,
      ]);
    }
  } else if (spec.exportEntity === 'leads') {
    let q = db.from('leads').select('reference_code,contact_name,contact_phone,source_channel,assigned_to,status,received_date_dubai,notes').eq('deleted_soft', false);
    if (caps.pipelineScope === 'OWN') q = q.eq('assigned_to', auth.user.id);
    const vaultPrivileged = isVaultPrivilegedUser(auth.user);
    let vaultIdx: Awaited<ReturnType<typeof buildVaultPhoneIndex>> = {
      byTail: new Map(),
      byId: new Map(),
      byLegacyId: new Map(),
      all: [],
    };
    let vaultFailed = false;
    const [{ data }, unifiedLeads] = await Promise.all([
      q.limit(2000),
      listUnifiedLeadsForUser(auth.user).catch(() => []),
      buildVaultPhoneIndex()
        .then((idx) => {
          vaultIdx = idx;
        })
        .catch(() => {
          vaultFailed = true;
        }),
    ]);
    if (vaultFailed && !vaultPrivileged) {
      return NextResponse.json(
        { error: 'VAULT_SHIELD_UNAVAILABLE: Unable to verify Lead Vault privacy shield before export.' },
        { status: 503 },
      );
    }
    const seenRefs = new Set<string>();
    for (const ul of unifiedLeads) {
      if (!vaultPrivileged && matchPhoneInVaultIndex(vaultIdx, ul.contact_phone)) continue;
      const ref = String(ul.reference_code || '').trim().toUpperCase();
      if (ref) seenRefs.add(ref);
      addRow([
        ul.reference_code,
        ul.contact_name,
        maskPhoneForRole(ul.contact_phone, auth.user, false),
        ul.source_channel,
        ul.assigned_to,
        ul.status,
        ul.received_date_dubai,
      ]);
    }
    const PERM_REF_RE = /\[Permanent Ref:\s*(BW-REF-[A-Z0-9-]+)\]/i;
    for (const l of data ?? []) {
      if (!vaultPrivileged && matchPhoneInVaultIndex(vaultIdx, String(l.contact_phone || ''))) continue;
      const ref = String(l.reference_code || '').trim().toUpperCase();
      const embedded = PERM_REF_RE.exec(String(l.notes || ''))?.[1]?.toUpperCase();
      if ((ref && seenRefs.has(ref)) || (embedded && seenRefs.has(embedded))) continue;
      if (ref) seenRefs.add(ref);
      addRow([l.reference_code, l.contact_name, maskPhoneForRole(l.contact_phone, auth.user, false), l.source_channel, l.assigned_to, l.status, l.received_date_dubai]);
    }
  } else if (spec.exportEntity === 'documents') {
    let caseQ = db.from('mortgage_cases').select('id').eq('deleted_soft', false);
    if (caps.pipelineScope === 'OWN') caseQ = caseQ.eq('advisor_id', auth.user.id);
    const { data: activeCases } = await caseQ.limit(2000);
    const caseIds = (activeCases ?? []).map((c) => c.id);
    if (caseIds.length > 0) {
      const { data } = await db
        .from('case_documents')
        .select('case_id,doc_name,doc_category,status,mandatory,expiry_date,updated_at')
        .in('case_id', caseIds)
        .limit(300);
      for (const d of data ?? []) addRow([d.case_id, d.doc_name, d.doc_category, d.status, d.mandatory, d.expiry_date, d.updated_at]);
    }
  } else if (spec.exportEntity === 'finance') {
    const { data } = await db.from('invoices').select('invoice_no,counterparty_name,subtotal_aed,vat_amount_aed,total_aed,status,created_at').limit(300);
    for (const i of data ?? []) addRow([i.invoice_no, i.counterparty_name, i.subtotal_aed, i.vat_amount_aed, i.total_aed, i.status, i.created_at]);
  } else if (spec.exportEntity === 'partners') {
    const { data } = await db.from('rera_brokers').select('id,agency_name,orn_number,commission_split_pct,corporate_bank_verified,status');
    for (const b of data ?? []) addRow([b.id, b.agency_name, b.orn_number, b.commission_split_pct, b.corporate_bank_verified, b.status]);
  } else if (spec.exportEntity === 'compliance') {
    const { data } = await db.from('compliance_checks').select('id,check_type,subject_name,status,evidence_note,created_at').limit(300);
    for (const c of data ?? []) addRow([c.id, c.check_type, c.subject_name, c.status, c.evidence_note, c.created_at]);
  } else if (spec.exportEntity === 'audit') {
    const { data } = await db.from('audit_events').select('id,actor_id,actor_role,action,entity_table,entity_id,details,created_at').order('created_at', { ascending: false }).limit(300);
    for (const a of data ?? []) {
      const isFastTrack = String(a.entity_table).startsWith('privacy_fast_track') || String(a.action).includes('FAST_TRACK');
      if (auth.user.role !== 'OWNER' && isFastTrack) continue;
      const detailsObj = (a.details && typeof a.details === 'object' ? a.details : {}) as Record<string, unknown>;
      if (detailsObj.privateToMeOnly === true && a.actor_id !== auth.user.id) continue;
      addRow([a.id, a.actor_role, a.action, a.entity_table, a.entity_id, a.created_at]);
    }
  } else if (spec.exportEntity === 'apl') {
    const { data } = await db.from('developers').select('code,name,emirate,rera_dev_no,escrow_banks');
    for (const d of data ?? []) addRow([d.code, d.name, d.emirate, d.rera_dev_no, d.escrow_banks]);
  } else if (spec.exportEntity === 'eibor') {
    const { getLatestLiveRatesSnapshot } = await import('@/lib/rates/live-eibor-engine');
    const liveSnap = await getLatestLiveRatesSnapshot().catch(() => null);
    const asOf = liveSnap?.eibor?.asOfDate || dubaiTodayIso;
    const srcLabel = liveSnap?.eibor?.source || 'CBUAE Official';
    addRow([asOf, 'O/N', liveSnap?.eibor?.overnight ?? EIBOR_SNAPSHOT.latest.overnight, srcLabel]);
    addRow([asOf, '1M', liveSnap?.eibor?.oneMonth ?? EIBOR_SNAPSHOT.latest.oneMonth, srcLabel]);
    addRow([asOf, '3M', liveSnap?.eibor?.threeMonth ?? EIBOR_SNAPSHOT.latest.threeMonth, srcLabel]);
    addRow([asOf, '6M', liveSnap?.eibor?.sixMonth ?? EIBOR_SNAPSHOT.latest.sixMonth, srcLabel]);
    addRow([asOf, '1Y', liveSnap?.eibor?.oneYear ?? EIBOR_SNAPSHOT.latest.oneYear, srcLabel]);
  }

  appendExcelCorporateFooter(ws, {
    title: spec.filename.replace('.xlsx', '').replace(/_/g, ' '),
    referenceCode: refCode,
    colCount,
  });

  await logAudit(auth.user, 'excel_export', spec.num, 'EXCEL_EXPORT_DOWNLOADED', {
    entity: spec.exportEntity || 'template',
    filename: spec.filename,
  });

  const buffer = await wb.xlsx.writeBuffer();
  const safeFilename = sanitizeHeaderFileName(spec.filename, 'betterway_export.xlsx');
  return new NextResponse(Buffer.from(buffer), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${safeFilename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
