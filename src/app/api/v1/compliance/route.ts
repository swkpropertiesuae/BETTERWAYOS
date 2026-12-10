import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { createOwnerApproval, logAudit } from '@/lib/auth/approvals';
import { generateGoAmlXml } from '@/lib/compliance/statutory';
import { clampString, sanitizeHeaderFileName } from '@/lib/security/guards';

const ALLOWED_DELETE_BIN_TABLES = new Set(['leads', 'mortgage_cases', 'case_documents', 'contacts']);

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
    return NextResponse.json(
      { error: 'FORBIDDEN: Compliance & Audit Shield is restricted to Owners & Office Admin.' },
      { status: 403 },
    );
  }
  const url = new URL(req.url);
  const goamlId = url.searchParams.get('goamlId');
  const db = await getSupabaseAdmin();

  if (goamlId) {
    const cleanId = clampString(goamlId, 80);
    const { data: chk } = await db.from('compliance_checks').select('*').eq('id', cleanId).maybeSingle();
    if (!chk) {
      return NextResponse.json({ error: 'Compliance check record not found.' }, { status: 404 });
    }
    const xml = generateGoAmlXml({
      reportId: chk.id,
      subjectName: chk.subject_name || 'Subject',
      reason: chk.evidence_note || 'UAE FIU STR compliance report',
    });
    const safeFile = sanitizeHeaderFileName(`goAML-${chk.id.slice(0, 8)}.xml`, 'goAML-STR.xml');
    return new NextResponse(xml, {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Content-Disposition': `attachment; filename="${safeFile}"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const [checks, sanctions, deleteBin, audits] = await Promise.all([
    db.from('compliance_checks').select('*').order('created_at', { ascending: false }).limit(80),
    db.from('sanctions_entries').select('*').order('imported_at', { ascending: false }).limit(50),
    db.from('delete_bin_requests').select('*').order('created_at', { ascending: false }).limit(50),
    db.from('audit_events').select('*').order('created_at', { ascending: false }).limit(120),
  ]);

  // Strictly isolate Owner Privacy Fast Track audit rows from non-Owners AND protect single-owner locked events
  const safeAudits = (audits.data ?? []).filter((a) => {
    const isFastTrack =
      String(a.entity_table || '').startsWith('privacy_fast_track') ||
      String(a.action || '').includes('FAST_TRACK');
    if (!isFastTrack) return true;
    if (auth.user.role !== 'OWNER') return false;
    const details = (a.details || {}) as { privateToMeOnly?: boolean };
    if (details.privateToMeOnly && a.actor_id && a.actor_id !== auth.user.id) return false;
    return true;
  });

  return NextResponse.json({
    checks: checks.data ?? [],
    sanctions: sanctions.data ?? [],
    deleteBin: deleteBin.data ?? [],
    audits: safeAudits.slice(0, 80),
  });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
    return NextResponse.json(
      { error: 'FORBIDDEN: Compliance actions are restricted to Owners & Office Admin.' },
      { status: 403 },
    );
  }
  try {
    const body = await req.json();
    const db = await getSupabaseAdmin();

    if (body.kind === 'sanctions_import') {
      const rawNames = String(body.rawNames || '')
        .split(/\r?\n/)
        .map((s) => s.trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 5000);
      if (rawNames.length === 0) {
        return NextResponse.json({ error: 'Provide at least one watchlist entry to import.' }, { status: 400 });
      }
      const source = clampString(body.source || 'UAE EOCN / UN', 120);
      const existingEntries: Array<{ full_name?: string }> = [];
      for (let offset = 0; offset < 25_000; offset += 1000) {
        const { data: page } = await db
          .from('sanctions_entries')
          .select('full_name')
          .eq('list_source', source)
          .order('id', { ascending: true })
          .range(offset, offset + 999);
        if (!page || page.length === 0) break;
        existingEntries.push(...page);
        if (page.length < 1000) break;
      }
      const seenNames = new Set(existingEntries.map((e) => String(e.full_name || '').trim().toLowerCase()));
      const names: string[] = [];
      for (const n of rawNames) {
        const key = n.toLowerCase();
        if (seenNames.has(key)) continue;
        seenNames.add(key);
        names.push(n);
      }
      if (names.length === 0) {
        return NextResponse.json({ ok: true, imported: 0, deduplicated: rawNames.length });
      }
      const { data, error } = await db
        .from('sanctions_entries')
        .insert(names.map((n) => ({ list_source: source, full_name: n, imported_by: auth.user.id })))
        .select('*');
      if (error) throw new Error(error.message);
      await logAudit(auth.user, 'sanctions_entries', source, 'SANCTIONS_WATCHLIST_IMPORTED', {
        count: (data ?? []).length,
      });
      return NextResponse.json({ ok: true, imported: (data ?? []).length, deduplicated: rawNames.length - names.length }, { status: 201 });
    }

    if (body.kind === 'delete_bin') {
      const entityTable = String(body.entityTable || '').trim();
      const entityId = clampString(body.entityId, 80);
      const recordLabel = clampString(body.recordLabel, 180);
      const reason = clampString(body.reason, 500);
      if (!ALLOWED_DELETE_BIN_TABLES.has(entityTable)) {
        return NextResponse.json(
          { error: 'FORBIDDEN: Delete Bin only supports leads, mortgage_cases, case_documents, and contacts.' },
          { status: 400 },
        );
      }
      if (!entityId || !recordLabel || !reason) {
        return NextResponse.json({ error: 'entityId, recordLabel, and reason are required.' }, { status: 400 });
      }

      const { data: existingDel } = await db
        .from('delete_bin_requests')
        .select('id,status')
        .eq('entity_table', entityTable)
        .eq('entity_id', entityId)
        .in('status', ['PENDING_DUAL_APPROVAL', 'OWNER_1_APPROVED'])
        .limit(1)
        .maybeSingle();
      if (existingDel) {
        return NextResponse.json(
          {
            error: `CONFLICT: A permanent delete request (${existingDel.status}) for this record is already awaiting Owner approval.`,
            existingRequestId: existingDel.id,
          },
          { status: 409 },
        );
      }

      const { data: delReq, error } = await db
        .from('delete_bin_requests')
        .insert({
          entity_table: entityTable,
          entity_id: entityId,
          record_label: recordLabel,
          reason,
          requested_by: auth.user.id,
          status: 'PENDING_DUAL_APPROVAL',
        })
        .select('*')
        .single();
      if (error || !delReq) throw new Error(error?.message || 'Delete request failed');

      const approval = await createOwnerApproval({
        approvalKind: 'DELETE_PURGE',
        referenceTable: 'delete_bin_requests',
        referenceId: delReq.id,
        title: `Permanent Delete Purge: ${recordLabel}`,
        summary: `Requested by ${auth.user.name} — Reason: ${reason}. Requires 2-of-2 Owner sign-off (Warda + Shabib).`,
        requestedBy: auth.user.id,
      });
      await db.from('delete_bin_requests').update({ approval_id: approval.id }).eq('id', delReq.id);
      await logAudit(auth.user, 'delete_bin_requests', delReq.id, 'DELETE_BIN_QUEUED', {
        entityTable,
        entityId,
        reason,
      });
      return NextResponse.json({ ok: true, deleteRequest: delReq, approval }, { status: 201 });
    }

    // Screen subject against imported sanctions list (paginated past PostgREST 1,000-row cap)
    const cleanSubject = clampString(body.subjectName, 180);
    if (cleanSubject.length < 2) {
      return NextResponse.json({ error: 'Subject name must be at least 2 characters.' }, { status: 400 });
    }
    const q = cleanSubject.toLowerCase();
    let hit: { full_name: string } | undefined;
    for (let offset = 0; offset < 25_000; offset += 1000) {
      const { data: page } = await db
        .from('sanctions_entries')
        .select('full_name')
        .order('id', { ascending: true })
        .range(offset, offset + 999);
      if (!page || page.length === 0) break;
      hit = page.find((s) => {
        const name = String(s.full_name || '').trim().toLowerCase();
        if (name.length < 2) return false;
        return name.includes(q) || q.includes(name);
      });
      if (hit || page.length < 1000) break;
    }
    const allowedTypes = new Set(['KFS_SIGN', 'SANCTIONS_SCREEN', 'PDPL_CONSENT', 'GOAML_STR']);
    const safeType = allowedTypes.has(String(body.checkType)) ? String(body.checkType) : 'SANCTIONS_SCREEN';
    const { data: chk, error } = await db
      .from('compliance_checks')
      .insert({
        check_type: safeType,
        subject_name: cleanSubject,
        status: hit ? 'Flagged' : 'Cleared',
        match_score: hit ? 92 : 0,
        evidence_note: hit ? `Potential match against watchlist entry: ${hit.full_name}` : 'Zero match across UAE EOCN / UN list',
        reviewed_by: auth.user.id,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(auth.user, 'compliance_checks', chk.id, 'COMPLIANCE_SCREENED', {
      checkType: safeType,
      status: chk.status,
    });
    return NextResponse.json({ ok: true, check: chk }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Compliance action failed' }, { status: 400 });
  }
}
