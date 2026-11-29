import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';
import type { SessionUser } from '@/lib/domain/types';
import type { AttachmentItem } from '@/lib/workspace/attachments-types';
import {
  deleteScopeAttachment,
  getTaskMeta,
  listScopeAttachments,
  saveScopeAttachments,
} from '@/lib/workspace/task-followups-server';
import {
  ALLOWED_UPLOAD_MIMES,
  isAllowedUploadFileName,
  SAFE_INLINE_MIMES,
  sanitizeHeaderFileName,
} from '@/lib/security/guards';

const MAX_BYTES = 15 * 1024 * 1024; // 15 MB per file
const MAX_FILES_PER_REQUEST = 10;
const INLINE_FALLBACK_MAX = 512 * 1024; // 512 KB inline fallback if storage bucket rejects mime

const CLIENT_VAULT_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
]);

const FAST_TRACK_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const EXT_TO_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
};

function resolveSafeMimeType(fileName: string): string | null {
  if (!isAllowedUploadFileName(fileName)) return null;
  const ext = fileName.toLowerCase().split('.').pop() || '';
  const mapped = EXT_TO_MIME[ext];
  if (!mapped || !ALLOWED_UPLOAD_MIMES.has(mapped)) return null;
  return mapped;
}

function pickBucket(mime: string): { bucket: 'client-vault' | 'privacy-fast-track'; uploadMime: string } {
  if (CLIENT_VAULT_MIMES.has(mime)) return { bucket: 'client-vault', uploadMime: mime };
  if (FAST_TRACK_MIMES.has(mime)) return { bucket: 'privacy-fast-track', uploadMime: mime };
  return { bucket: 'client-vault', uploadMime: 'text/csv' };
}

function sanitizeSegment(raw: string, fallback: string): string {
  const clean = raw
    .trim()
    .replace(/\.\./g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 96);
  return clean && clean !== '.' && clean !== '..' ? clean : fallback;
}

/**
 * Enforces strict RBAC & entity-level ownership checks on attachment scopes
 * to prevent cross-user IDOR and unauthorized access to Owner/Finance/HR/Pipeline files.
 */
async function assertScopeAccess(
  db: SupabaseClient,
  user: SessionUser,
  scope: string,
  entityId: string,
): Promise<{ ok: true } | { error: NextResponse }> {
  if (user.role === 'OWNER') return { ok: true };
  const s = scope.toLowerCase();
  const caps = getCapabilitiesForRole(user.role);

  // Strictly OWNER-only scopes
  if (
    s.startsWith('bulk') ||
    s.startsWith('fast-track') ||
    s.startsWith('executive') ||
    s.startsWith('owner') ||
    s.startsWith('closing') ||
    s.startsWith('commission') ||
    s.startsWith('catalog')
  ) {
    return { error: NextResponse.json({ error: 'OWNER_ONLY: Restricted attachment scope.' }, { status: 403 }) };
  }

  // Accounts / Finance / Compliance scopes
  if (s.startsWith('account') || s.startsWith('invoice') || s.startsWith('payout') || s.startsWith('expense') || s.startsWith('compliance')) {
    if (!caps.canViewStandardAccounts && user.role !== 'OFFICE_ADMIN') {
      return { error: NextResponse.json({ error: 'FORBIDDEN: Financial/compliance attachments restricted.' }, { status: 403 }) };
    }
    return { ok: true };
  }

  // HR / Leave scopes — HR managers, or the employee who owns the leave request
  if (s.startsWith('hr') || s.startsWith('leave')) {
    if (caps.canManageHr || entityId === user.id || entityId.startsWith(`${user.id}-`)) return { ok: true };
    const { data: leave } = await db.from('hr_leave_requests').select('user_id').eq('id', entityId).maybeSingle();
    if (leave && leave.user_id === user.id) return { ok: true };
    return { error: NextResponse.json({ error: 'FORBIDDEN: HR attachments restricted.' }, { status: 403 }) };
  }

  // Daily close evidence — entityId is `${userId}-${timestamp}`; owner of the report or supervisors only
  if (s === 'daily-close') {
    const isSupervisor = caps.canManageHr || user.role === 'TEAM_MANAGER' || user.role === 'OPERATIONS_MANAGER';
    if (isSupervisor || entityId.startsWith(`${user.id}-`)) return { ok: true };
    return { error: NextResponse.json({ error: 'FORBIDDEN: Daily close evidence restricted.' }, { status: 403 }) };
  }

  // Website studio scopes
  if (s.startsWith('website') || s.startsWith('campaign')) {
    if (!caps.canManageWebsiteStudio) {
      return { error: NextResponse.json({ error: 'FORBIDDEN: Website attachments restricted.' }, { status: 403 }) };
    }
    return { ok: true };
  }

  // Pipeline / Lead / CRM / Coordinator / Valuation scopes
  if (
    s.startsWith('lead') ||
    s.startsWith('pipeline') ||
    s.startsWith('crm') ||
    s.startsWith('coordinator') ||
    s.startsWith('sales') ||
    s.startsWith('mortgage') ||
    s.startsWith('valuation')
  ) {
    if (caps.pipelineScope === 'NONE') {
      return { error: NextResponse.json({ error: 'FORBIDDEN: Pipeline attachments restricted from your role.' }, { status: 403 }) };
    }
    if (caps.pipelineScope === 'OWN') {
      if (s === 'lead') {
        const { data: lead } = await db.from('leads').select('assigned_to').eq('id', entityId).maybeSingle();
        if (!lead || lead.assigned_to !== user.id) {
          return { error: NextResponse.json({ error: 'FORBIDDEN: Lead belongs to another advisor.' }, { status: 403 }) };
        }
      } else if (s === 'pipeline' || s === 'pipeline-stage' || s === 'valuation') {
        // entityId is the case id, or `${caseId}-${stageCode}` for stage evidence
        const { data: owned } = await db.from('mortgage_cases').select('id,advisor_id').eq('advisor_id', user.id).limit(500);
        const mine = (owned ?? []).some((c) => entityId === String(c.id) || entityId.startsWith(`${c.id}-`));
        if (!mine) {
          return { error: NextResponse.json({ error: 'FORBIDDEN: Case belongs to another advisor.' }, { status: 403 }) };
        }
      }
    }
    return { ok: true };
  }

  // Task scope — verify task membership
  if (s === 'task') {
    const isSupervisor = user.role === 'OFFICE_ADMIN' || user.role === 'TEAM_MANAGER' || user.role === 'OPERATIONS_MANAGER';
    if (!isSupervisor) {
      const { data: task } = await db.from('tasks').select('assigned_to,created_by').eq('id', entityId).maybeSingle();
      if (!task || (task.assigned_to !== user.id && task.created_by !== user.id)) {
        return { error: NextResponse.json({ error: 'FORBIDDEN: You do not have access to this task attachment.' }, { status: 403 }) };
      }
    }
    return { ok: true };
  }

  // Betterway Inside chat uploads — entityId is `${thread}-${timestamp}` after segment sanitising
  // (':' becomes '_', so DM threads arrive as `dm_USR-03_USR-07-1700000000000`).
  if (s === 'inside-chat') {
    const lower = entityId.toLowerCase();
    if (lower.startsWith('owners-private')) {
      return { error: NextResponse.json({ error: 'OWNER_ONLY: Private owners chat attachment.' }, { status: 403 }) };
    }
    if (lower.startsWith('dm_')) {
      const [, a = '', b = ''] = entityId.split('_');
      const uid = user.id.toLowerCase();
      const aOk = a.toLowerCase() === uid;
      const bOk = b.toLowerCase() === uid || b.toLowerCase().startsWith(`${uid}-`);
      if (!aOk && !bOk) {
        return { error: NextResponse.json({ error: 'FORBIDDEN: DM thread restricted to participants.' }, { status: 403 }) };
      }
    }
    return { ok: true };
  }

  // Chat scope — enforce owners-private and DM participation
  if (s === 'chat' || s.startsWith('chat')) {
    if (entityId === 'owners-private') {
      return { error: NextResponse.json({ error: 'OWNER_ONLY: Private owners chat attachment.' }, { status: 403 }) };
    }
    if (entityId.startsWith('dm:')) {
      const parts = entityId.slice(3).split(':');
      if (parts.length !== 2 || !parts.includes(user.id)) {
        return { error: NextResponse.json({ error: 'FORBIDDEN: DM thread restricted to participants.' }, { status: 403 }) };
      }
    }
    return { ok: true };
  }

  return { ok: true };
}

function isSafeStoragePathForScope(storagePath: string, scope: string, entityId: string): boolean {
  if (!storagePath || storagePath.includes('..') || storagePath.includes('\\')) return false;
  const [, ...rest] = storagePath.includes(':') ? storagePath.split(':') : ['client-vault', storagePath];
  const pathInBucket = rest.join(':');
  const expectedPrefix = `attachments/${scope}/${entityId}/`;
  return pathInBucket.startsWith(expectedPrefix);
}

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const url = new URL(req.url);
  const scope = sanitizeSegment(url.searchParams.get('scope') || 'general', 'general');
  const entityId = sanitizeSegment(url.searchParams.get('entityId') || 'default', 'default');
  const id = url.searchParams.get('id')?.trim();
  const download = url.searchParams.get('download') === '1';

  const db = await getSupabaseAdmin();
  const access = await assertScopeAccess(db, auth.user, scope, entityId);
  if ('error' in access) return access.error;

  const items = await listScopeAttachments(db, scope, entityId);

  if (id) {
    let target = items.find((a) => a.id === id);
    if (!target && scope === 'task') {
      const meta = await getTaskMeta(db, entityId);
      for (const fu of meta.followUps) {
        const hit = (fu.attachments ?? []).find((a) => a.id === id);
        if (hit) {
          target = hit;
          break;
        }
      }
    }
    if (!target) {
      return NextResponse.json({ error: 'Attachment not found' }, { status: 404 });
    }

    const safeName = sanitizeHeaderFileName(target.name, 'attachment');
    const resolvedMime = resolveSafeMimeType(target.name) || 'application/octet-stream';
    const allowInline = !download && SAFE_INLINE_MIMES.has(resolvedMime);
    const disposition = allowInline ? 'inline' : 'attachment';
    const responseMime = allowInline ? resolvedMime : 'application/octet-stream';
    const securityHeaders = {
      'Content-Type': responseMime,
      'Content-Disposition': `${disposition}; filename="${safeName}"`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
    };

    if (target.storagePath) {
      if (!isSafeStoragePathForScope(target.storagePath, scope, entityId)) {
        return NextResponse.json({ error: 'FORBIDDEN: Invalid attachment storage reference.' }, { status: 403 });
      }
      const [bucketPart, ...rest] = target.storagePath.includes(':')
        ? target.storagePath.split(':')
        : ['client-vault', target.storagePath];
      const pathInBucket = rest.join(':');
      const bucketName = bucketPart === 'privacy-fast-track' ? 'privacy-fast-track' : 'client-vault';
      const { data: blob, error: dlErr } = await db.storage.from(bucketName).download(pathInBucket);
      if (!dlErr && blob) {
        const buf = await blob.arrayBuffer();
        return new NextResponse(buf, { status: 200, headers: securityHeaders });
      }
    }

    if (target.dataUrl) {
      const match = /^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(target.dataUrl);
      if (match && ALLOWED_UPLOAD_MIMES.has(match[1].toLowerCase())) {
        const buf = Buffer.from(match[2], 'base64');
        return new NextResponse(buf, { status: 200, headers: securityHeaders });
      }
    }

    return NextResponse.json({ error: 'Attachment payload unavailable' }, { status: 404 });
  }

  // Strip internal storage paths from listing responses
  const safeList = items.map(({ storagePath: _sp, ...rest }) => rest);
  return NextResponse.json({ attachments: safeList });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  try {
    const formData = await req.formData();
    const scope = sanitizeSegment(String(formData.get('scope') || 'general'), 'general');
    const entityId = sanitizeSegment(String(formData.get('entityId') || 'default'), 'default');

    const db = await getSupabaseAdmin();
    const access = await assertScopeAccess(db, auth.user, scope, entityId);
    if ('error' in access) return access.error;

    const rawEntries = [...formData.getAll('files'), ...formData.getAll('file')];
    const files = rawEntries.filter((f): f is File => f instanceof File && f.size > 0);
    if (files.length === 0) {
      return NextResponse.json({ error: 'Please select at least one file to attach.' }, { status: 400 });
    }
    if (files.length > MAX_FILES_PER_REQUEST) {
      return NextResponse.json({ error: `Maximum ${MAX_FILES_PER_REQUEST} files per upload.` }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const uploaded: AttachmentItem[] = [];

    for (const file of files) {
      if (file.size > MAX_BYTES) {
        return NextResponse.json({ error: `${sanitizeHeaderFileName(file.name)} exceeds the 15 MB limit.` }, { status: 400 });
      }
      const mimeType = resolveSafeMimeType(file.name);
      if (!mimeType) {
        return NextResponse.json(
          { error: `Unsupported or unsafe file type (${sanitizeHeaderFileName(file.name)}). Allowed: PDF, JPG, PNG, WEBP, XLSX, CSV, DOC, DOCX, TXT.` },
          { status: 400 },
        );
      }

      const id = `att-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
      const safeName = sanitizeSegment(file.name, 'attachment');
      const { bucket, uploadMime } = pickBucket(mimeType);
      const storageKey = `attachments/${scope}/${entityId}/${Date.now()}-${crypto.randomBytes(3).toString('hex')}-${safeName}`;
      const buffer = Buffer.from(await file.arrayBuffer());

      let storagePath: string | null = null;
      let dataUrl: string | null = null;

      const { error: upErr } = await db.storage.from(bucket).upload(storageKey, buffer, {
        contentType: uploadMime,
        upsert: false,
      });

      if (!upErr) {
        storagePath = `${bucket}:${storageKey}`;
      } else if (file.size <= INLINE_FALLBACK_MAX && SAFE_INLINE_MIMES.has(mimeType)) {
        dataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
      } else {
        throw new Error(`Upload failed for ${safeName}`);
      }

      uploaded.push({
        id,
        name: sanitizeHeaderFileName(file.name, 'attachment'),
        mimeType,
        sizeBytes: file.size,
        scope,
        entityId,
        storagePath,
        dataUrl,
        downloadUrl: `/api/v1/attachments?scope=${encodeURIComponent(scope)}&entityId=${encodeURIComponent(entityId)}&id=${encodeURIComponent(id)}&download=1`,
        uploadedBy: auth.user.id,
        uploadedByName: auth.user.name,
        uploadedAt: nowIso,
      });
    }

    await saveScopeAttachments(db, scope, entityId, uploaded, auth.user.id);
    await logAudit(auth.user, 'attachments', `${scope}:${entityId}`, 'ATTACHMENTS_UPLOADED', {
      scope,
      entityId,
      count: uploaded.length,
      names: uploaded.map((u) => u.name),
    });

    const clientSafe = uploaded.map(({ storagePath: _sp, ...rest }) => rest);
    return NextResponse.json({ ok: true, attachments: clientSafe }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Attachment upload failed' },
      { status: 400 },
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const url = new URL(req.url);
  const scope = sanitizeSegment(url.searchParams.get('scope') || 'general', 'general');
  const entityId = sanitizeSegment(url.searchParams.get('entityId') || 'default', 'default');
  const id = url.searchParams.get('id')?.trim();
  if (!id) return NextResponse.json({ error: 'Attachment id is required' }, { status: 400 });

  const db = await getSupabaseAdmin();
  const access = await assertScopeAccess(db, auth.user, scope, entityId);
  if ('error' in access) return access.error;

  const existing = await listScopeAttachments(db, scope, entityId);
  const target = existing.find((a) => a.id === id);
  if (!target) {
    return NextResponse.json({ error: 'Attachment not found' }, { status: 404 });
  }
  if (auth.user.role !== 'OWNER' && target.uploadedBy && target.uploadedBy !== auth.user.id) {
    return NextResponse.json({ error: 'FORBIDDEN: Only the uploader or an Owner can delete this attachment.' }, { status: 403 });
  }

  if (target.storagePath && isSafeStoragePathForScope(target.storagePath, scope, entityId)) {
    const [bucketPart, ...rest] = target.storagePath.includes(':')
      ? target.storagePath.split(':')
      : ['client-vault', target.storagePath];
    const bucketName = bucketPart === 'privacy-fast-track' ? 'privacy-fast-track' : 'client-vault';
    await db.storage.from(bucketName).remove([rest.join(':')]).catch(() => {});
  }

  const next = await deleteScopeAttachment(db, scope, entityId, id, auth.user.id);
  await logAudit(auth.user, 'attachments', `${scope}:${entityId}`, 'ATTACHMENT_DELETED', {
    scope,
    entityId,
    id,
    name: target.name,
  });

  const safeNext = next.map(({ storagePath: _sp, ...rest }) => rest);
  return NextResponse.json({ ok: true, attachments: safeNext });
}
