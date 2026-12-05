import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { assertCaseAccess, createCaseVaultUploadUrl } from '@/lib/pipeline/service';
import { logAudit } from '@/lib/auth/approvals';
import { clampString } from '@/lib/security/guards';

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const caps = getCapabilitiesForRole(auth.user.role);
  if (caps.pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Client Document Vault is restricted from your role.' }, { status: 403 });
  }
  const url = new URL(req.url);
  const caseId = url.searchParams.get('caseId');
  const db = await getSupabaseAdmin();

  if (caseId) {
    try {
      await assertCaseAccess(caseId, auth.user);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Forbidden';
      return NextResponse.json({ error: msg }, { status: msg.startsWith('NOT_FOUND') ? 404 : 403 });
    }
  }

  let caseQ = db
    .from('mortgage_cases')
    .select('id,case_code,borrower_name,borrower_profile,stage_code,community,advisor_id')
    .eq('deleted_soft', false)
    .order('updated_at', { ascending: false });
  if (caps.pipelineScope === 'OWN') caseQ = caseQ.eq('advisor_id', auth.user.id);
  const { data: cases } = await caseQ.limit(100);

  const selectedId = caseId || cases?.[0]?.id || null;
  let documents: Array<Record<string, unknown>> = [];
  if (selectedId) {
    const { data: docs } = await db
      .from('case_documents')
      .select('*')
      .eq('case_id', selectedId)
      .order('doc_category', { ascending: true });
    documents = (docs ?? []) as Array<Record<string, unknown>>;
  }

  return NextResponse.json({ cases: cases ?? [], selectedCaseId: selectedId, documents });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (getCapabilitiesForRole(auth.user.role).pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Vault actions are restricted from your role.' }, { status: 403 });
  }
  try {
    const body = (await req.json()) as {
      action: 'upload_url' | 'verify' | 'download_url';
      docId: string;
      fileName?: string;
      status?: 'Verified' | 'Rejected';
      notes?: string;
    };
    const db = await getSupabaseAdmin();
    if (body.action === 'upload_url') {
      const signed = await createCaseVaultUploadUrl(body.docId, body.fileName || 'document.pdf', auth.user);
      return NextResponse.json({ ok: true, ...signed });
    }

    const { data: docRow } = await db.from('case_documents').select('id,case_id,storage_path').eq('id', body.docId).maybeSingle();
    if (!docRow) return NextResponse.json({ error: 'Document slot not found' }, { status: 404 });
    await assertCaseAccess(docRow.case_id, auth.user);

    if (body.action === 'download_url') {
      if (!docRow.storage_path) return NextResponse.json({ error: 'No file uploaded yet' }, { status: 404 });
      const { data: signed, error } = await db.storage.from('client-vault').createSignedUrl(docRow.storage_path, 300);
      if (error || !signed) throw new Error(error?.message || 'Unable to sign download');
      await logAudit(auth.user, 'case_documents', docRow.id, 'VAULT_DOWNLOAD_URL_SIGNED', { caseId: docRow.case_id });
      return NextResponse.json({ ok: true, signedUrl: signed.signedUrl });
    }
    const nextStatus = body.status === 'Rejected' ? 'Rejected' : 'Verified';
    if (nextStatus === 'Verified' && !docRow.storage_path) {
      return NextResponse.json(
        { error: 'Cannot verify an empty document slot before a file is uploaded.' },
        { status: 400 },
      );
    }
    const { data: updated, error } = await db
      .from('case_documents')
      .update({
        status: nextStatus,
        verified_by: auth.user.id,
        verified_at: new Date().toISOString(),
        notes: clampString(body.notes, 1000),
      })
      .eq('id', body.docId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    const vaultId = `VLT-${String(docRow.id).replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}`;
    await db
      .from('master_vault_index')
      .update({ verified: nextStatus === 'Verified' })
      .eq('id', vaultId)
      .then(() => undefined, () => undefined);
    await logAudit(auth.user, 'case_documents', docRow.id, `VAULT_DOC_${nextStatus.toUpperCase()}`, {
      caseId: docRow.case_id,
    });
    return NextResponse.json({ ok: true, document: updated });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Vault action failed';
    const status = msg.startsWith('FORBIDDEN') ? 403 : msg.startsWith('CONFLICT') ? 409 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
