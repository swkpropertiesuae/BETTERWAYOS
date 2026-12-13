import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';
import { canUserAccessCustomGroup } from '@/lib/chat/groups';
import type { SessionUser } from '@/lib/domain/types';
import { TASK_SUPERVISOR_ROLES } from '@/lib/tasks/unified';
import type { AttachmentItem } from '@/lib/workspace/attachments-types';
import { canRead, readRecord } from '@/lib/office/store';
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

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB per file
const MAX_FILES_PER_REQUEST = 10;
const INLINE_FALLBACK_MAX = 512 * 1024; // 512 KB inline fallback if storage bucket rejects mime

const CLIENT_VAULT_LEGACY_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
]);

const OWNER_FAST_TRACK_SCOPE_PREFIXES = ['bulk', 'fast-track', 'executive', 'owner', 'closing', 'commission', 'catalog'];
const WARNING_UPLOAD_ROLES = new Set(['OWNER', 'OFFICE_ADMIN', 'HR_MANAGER']);

const EXT_TO_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  avif: 'image/avif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  xlsm: 'application/vnd.ms-excel.sheet.macroenabled.12',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  rtf: 'application/rtf',
  txt: 'text/plain',
  md: 'text/markdown',
  json: 'application/json',
  xml: 'application/xml',
  zip: 'application/zip',
  rar: 'application/x-rar-compressed',
  '7z': 'application/x-7z-compressed',
  gz: 'application/gzip',
  eml: 'message/rfc822',
  msg: 'application/vnd.ms-outlook',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  aac: 'audio/aac',
  flac: 'audio/flac',
  weba: 'audio/webm',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  m4v: 'video/mp4',
  webm: 'video/webm',
  avi: 'video/x-msvideo',
  mkv: 'video/x-matroska',
  ics: 'text/calendar',
  vcf: 'text/vcard',
};

function resolveSafeMimeType(fileName: string): string | null {
  if (!isAllowedUploadFileName(fileName)) return null;
  const ext = fileName.toLowerCase().split('.').pop() || '';
  const mapped = EXT_TO_MIME[ext];
  if (mapped && ALLOWED_UPLOAD_MIMES.has(mapped)) return mapped;
  // Safe all-format support: unknown non-executable extensions are stored and served strictly as downloadable binary.
  return 'application/octet-stream';
}

function pickBucket(scope: string, mime: string): { bucket: 'client-vault' | 'privacy-fast-track'; uploadMime: string; fallbackMime: string } {
  const isOwnerFastTrack = OWNER_FAST_TRACK_SCOPE_PREFIXES.some((p) => scope.toLowerCase().startsWith(p));
  if (isOwnerFastTrack) {
    return { bucket: 'privacy-fast-track', uploadMime: mime, fallbackMime: 'application/pdf' };
  }
  return {
    bucket: 'client-vault',
    uploadMime: mime,
    fallbackMime: CLIENT_VAULT_LEGACY_MIMES.has(mime) ? mime : 'text/csv',
  };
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
 * Enforces strict fail-closed RBAC & entity-level ownership checks on attachment scopes
 * to prevent cross-user IDOR and unauthorized access to Owner/Finance/HR/Pipeline files.
 */
async function assertScopeAccess(
  db: SupabaseClient,
  user: SessionUser,
  scope: string,
  entityId: string,
): Promise<{ ok: true } | { error: NextResponse }> {
  if (user.role === 'OWNER') {
    // A fast-track job marked "private to me" belongs to one Owner only; the other Owner must
    // not reach its files by guessing or copying the job id from the audit log.
    if (scope.toLowerCase().startsWith('fast-track') && entityId && entityId !== 'default') {
      const { data: job } = await db
        .from('privacy_fast_track_jobs')
        .select('private_to_owner_id')
        .eq('id', entityId)
        .maybeSingle();
      const privateTo = (job as { private_to_owner_id?: string | null } | null)?.private_to_owner_id;
      if (privateTo && privateTo !== user.id) {
        return { error: NextResponse.json({ error: 'FORBIDDEN: This file belongs to a private fast-track job.' }, { status: 403 }) };
      }
    }
    return { ok: true };
  }
  const s = scope.toLowerCase();
  const caps = getCapabilitiesForRole(user.role);

  // Strictly OWNER-only scopes
  if (OWNER_FAST_TRACK_SCOPE_PREFIXES.some((p) => s.startsWith(p))) {
    return { error: NextResponse.json({ error: 'OWNER_ONLY: Restricted attachment scope.' }, { status: 403 }) };
  }

  // Accounts / Finance / Compliance / Office-financial scopes
  if (s.startsWith('account') || s.startsWith('invoice') || s.startsWith('payout') || s.startsWith('expense') || s.startsWith('compliance') || s === 'office-invoice' || s === 'office-commission') {
    if (!caps.canViewStandardAccounts && user.role !== 'OFFICE_ADMIN') {
      return { error: NextResponse.json({ error: 'FORBIDDEN: Financial/compliance attachments restricted.' }, { status: 403 }) };
    }
    return { ok: true };
  }

  // HR / Leave / Warning scopes
  if (s.startsWith('hr') || s.startsWith('leave') || s === 'office-warning') {
    if (caps.canManageHr || entityId === user.id || entityId.startsWith(`${user.id}-`)) return { ok: true };
    if (s === 'office-warning') {
      const warning = await readRecord('warnings', entityId).catch(() => null);
      if (warning && canRead('warnings', user, warning)) return { ok: true };
      return { error: NextResponse.json({ error: 'FORBIDDEN: Warning attachments restricted.' }, { status: 403 }) };
    }
    const { data: leave } = await db.from('hr_leave_requests').select('user_id').eq('id', entityId).maybeSingle();
    if (leave && leave.user_id === user.id) return { ok: true };
    return { error: NextResponse.json({ error: 'FORBIDDEN: HR attachments restricted.' }, { status: 403 }) };
  }

  // Daily close / daily plan / daily report evidence — owner of the report or supervisors only
  if (s === 'daily-close' || s === 'daily-plan' || s === 'daily-report') {
    const isSupervisor = caps.canManageHr || user.role === 'TEAM_MANAGER' || user.role === 'OPERATIONS_MANAGER' || user.role === 'OFFICE_ADMIN';
    if (isSupervisor || entityId === user.id || entityId.startsWith(`${user.id}-`)) return { ok: true };
    return { error: NextResponse.json({ error: 'FORBIDDEN: Daily report evidence restricted.' }, { status: 403 }) };
  }

  // Field GPS & forensic field visit reports — own visits or field supervisors
  if (s === 'field-gps' || s === 'field-report') {
    if (caps.canViewFieldGpsAll || entityId === user.id || entityId.startsWith(`${user.id}-`)) return { ok: true };
    const { data: visit } = await db.from('field_visits').select('user_id').eq('id', entityId).maybeSingle();
    if (visit && visit.user_id === user.id) return { ok: true };
    return { error: NextResponse.json({ error: 'FORBIDDEN: Field visit attachments restricted.' }, { status: 403 }) };
  }

  // Website studio scopes
  if (s.startsWith('website') || s.startsWith('campaign')) {
    if (!caps.canManageWebsiteStudio) {
      return { error: NextResponse.json({ error: 'FORBIDDEN: Website attachments restricted.' }, { status: 403 }) };
    }
    return { ok: true };
  }

  // Pipeline / Lead / CRM / Coordinator / Valuation / Partner referral scopes
  if (
    s.startsWith('lead') ||
    s.startsWith('pipeline') ||
    s.startsWith('crm') ||
    s.startsWith('coordinator') ||
    s.startsWith('sales') ||
    s.startsWith('mortgage') ||
    s.startsWith('valuation') ||
    s === 'partner-referral'
  ) {
    if (caps.pipelineScope === 'NONE') {
      return { error: NextResponse.json({ error: 'FORBIDDEN: Pipeline attachments restricted from your role.' }, { status: 403 }) };
    }
    if (caps.pipelineScope === 'OWN') {
      const ownsUnified = (
        ul: { assigned_to?: string; created_by_user_id?: string; ownerAdvisorId?: string; createdByUserId?: string } | null,
      ) =>
        Boolean(
          ul &&
            (ul.assigned_to === user.id ||
              ul.created_by_user_id === user.id ||
              ul.ownerAdvisorId === user.id ||
              ul.createdByUserId === user.id),
        );

      if (s === 'lead') {
        const [{ data: lead }, { data: ulRow }] = await Promise.all([
          db.from('leads').select('assigned_to').eq('id', entityId).maybeSingle(),
          db.from('app_settings').select('value').eq('key', `bw_unified_lead:${entityId}`).maybeSingle(),
        ]);
        const ul = (ulRow?.value ?? null) as {
          assigned_to?: string;
          created_by_user_id?: string;
          ownerAdvisorId?: string;
          createdByUserId?: string;
        } | null;
        const ownsLead = (lead && lead.assigned_to === user.id) || ownsUnified(ul);
        if (!ownsLead) {
          return { error: NextResponse.json({ error: 'FORBIDDEN: Lead belongs to another advisor.' }, { status: 403 }) };
        }
      } else if (s === 'pipeline' || s === 'pipeline-stage' || s === 'valuation') {
        const [{ data: owned }, { data: loginRow }] = await Promise.all([
          db.from('mortgage_cases').select('id,advisor_id').eq('advisor_id', user.id).limit(500),
          db.from('app_settings').select('value').eq('key', `case_login:${entityId}`).maybeSingle(),
        ]);
        const loginVal = (loginRow?.value ?? null) as { createdByUserId?: string } | null;
        let mine =
          (owned ?? []).some((c) => entityId === String(c.id) || entityId.startsWith(`${c.id}-`)) ||
          Boolean(loginVal && loginVal.createdByUserId === user.id);
        if (!mine && s === 'valuation') {
          const { data: val } = await db.from('case_valuations').select('case_id').eq('id', entityId).maybeSingle();
          mine = Boolean(val && (owned ?? []).some((c) => String(c.id) === String(val.case_id)));
        }
        if (!mine) {
          return { error: NextResponse.json({ error: 'FORBIDDEN: Case belongs to another advisor.' }, { status: 403 }) };
        }
      } else if (entityId !== 'default' && entityId !== user.id && !entityId.startsWith(`${user.id}-`)) {
        // Scope advisor CRM/sales/coordinator attachments to their own entity IDs or self-uploaded draft keys
        const [{ data: lead }, { data: kase }, { data: loginRow }, { data: ulRow }] = await Promise.all([
          db.from('leads').select('assigned_to').eq('id', entityId).maybeSingle(),
          db.from('mortgage_cases').select('advisor_id').eq('id', entityId).maybeSingle(),
          db.from('app_settings').select('value').eq('key', `case_login:${entityId}`).maybeSingle(),
          db.from('app_settings').select('value').eq('key', `bw_unified_lead:${entityId}`).maybeSingle(),
        ]);
        const loginVal = (loginRow?.value ?? null) as { createdByUserId?: string } | null;
        const ul = (ulRow?.value ?? null) as {
          assigned_to?: string;
          created_by_user_id?: string;
          ownerAdvisorId?: string;
          createdByUserId?: string;
        } | null;
        if (
          (lead && lead.assigned_to !== user.id) ||
          (kase && kase.advisor_id !== user.id) ||
          (loginVal && loginVal.createdByUserId && loginVal.createdByUserId !== user.id) ||
          (ul && !ownsUnified(ul))
        ) {
          return { error: NextResponse.json({ error: 'FORBIDDEN: Record belongs to another advisor.' }, { status: 403 }) };
        }
        const matchedKnownMine =
          Boolean(lead && lead.assigned_to === user.id) ||
          Boolean(kase && kase.advisor_id === user.id) ||
          Boolean(loginVal && loginVal.createdByUserId === user.id) ||
          ownsUnified(ul);
        if (!matchedKnownMine) {
          const existingAtts = await listScopeAttachments(db, scope, entityId);
          if (existingAtts.length > 0 && !existingAtts.some((a) => a.uploadedBy === user.id)) {
            return { error: NextResponse.json({ error: 'FORBIDDEN: Draft attachments belong to another advisor.' }, { status: 403 }) };
          }
        }
      }
    }
    return { ok: true };
  }

  // Task scope — verify task membership (strictly aligned with TASK_SUPERVISOR_ROLES)
  if (s === 'task') {
    const isSupervisor = TASK_SUPERVISOR_ROLES.has(user.role);
    if (!isSupervisor) {
      const { data: task } = await db.from('tasks').select('assigned_to,created_by').eq('id', entityId).maybeSingle();
      if (!task || (task.assigned_to !== user.id && task.created_by !== user.id)) {
        return { error: NextResponse.json({ error: 'FORBIDDEN: You do not have access to this task attachment.' }, { status: 403 }) };
      }
    }
    return { ok: true };
  }

  // Betterway Inside chat uploads (handles both inside-chat and chat scopes after ':' -> '_' sanitization)
  if (s === 'inside-chat' || s === 'chat' || s.startsWith('chat')) {
    const lower = entityId.toLowerCase();
    if (lower.startsWith('owners-private')) {
      return { error: NextResponse.json({ error: 'OWNER_ONLY: Private owners chat attachment.' }, { status: 403 }) };
    }
    if (lower.startsWith('grp_')) {
      const withoutTs = lower.replace(/-\d{10,16}$/, '');
      const grpChannel = `grp:${withoutTs.slice(4)}`;
      const grpAccess = await canUserAccessCustomGroup(grpChannel, { id: user.id, isOwner: user.isOwner });
      if (!grpAccess.ok) {
        return { error: NextResponse.json({ error: grpAccess.reason }, { status: 403 }) };
      }
      return { ok: true };
    }
    if (lower.startsWith('dm_')) {
      const withoutTs = lower.replace(/-\d{10,16}$/, '');
      const rest = withoutTs.slice(3);
      const parts = rest.split('_').filter(Boolean);
      const uid = sanitizeSegment(user.id, '').toLowerCase();
      const isParticipant =
        Boolean(uid) &&
        (parts.length === 2
          ? parts[0] === uid || parts[1] === uid
          : rest === uid || rest.startsWith(`${uid}_`) || rest.endsWith(`_${uid}`));
      if (!isParticipant) {
        return { error: NextResponse.json({ error: 'FORBIDDEN: DM thread restricted to participants.' }, { status: 403 }) };
      }
    }
    if (lower.startsWith('grp_')) {
      const withoutTs = lower.replace(/-\d{10,16}$/, '');
      const groupChannel = `grp:${withoutTs.slice(4)}`;
      const { canUserAccessCustomGroup } = await import('@/lib/chat/groups');
      const grpAccess = await canUserAccessCustomGroup(groupChannel, user);
      if (!grpAccess.ok) {
        return { error: NextResponse.json({ error: grpAccess.reason }, { status: 403 }) };
      }
    }
    return { ok: true };
  }

  // Office sticky notes / general workspace notes
  if (s === 'office-note' || s === 'general') {
    if (s === 'office-note' && entityId !== 'default') {
      const note = await readRecord('notes', entityId).catch(() => null);
      if (note && !canRead('notes', user, note)) {
        return { error: NextResponse.json({ error: 'FORBIDDEN: Private office note attachment.' }, { status: 403 }) };
      }
      if (!note) {
        const existingAtts = await listScopeAttachments(db, scope, entityId);
        if (existingAtts.length > 0 && !existingAtts.some((a) => a.uploadedBy === user.id)) {
          return { error: NextResponse.json({ error: 'FORBIDDEN: Private note draft attachment.' }, { status: 403 }) };
        }
      }
    }
    if (s === 'general' && entityId !== 'default' && !user.isOwner && user.role !== 'OFFICE_ADMIN') {
      if (entityId !== user.id && !entityId.startsWith(`${user.id}-`)) {
        const existingAtts = await listScopeAttachments(db, scope, entityId);
        if (existingAtts.length > 0 && !existingAtts.some((a) => a.uploadedBy === user.id)) {
          return { error: NextResponse.json({ error: 'FORBIDDEN: General attachment belongs to another user.' }, { status: 403 }) };
        }
      }
    }
    return { ok: true };
  }

  // Fail closed on unrecognized attachment scopes
  return { error: NextResponse.json({ error: 'FORBIDDEN: Unrecognized attachment scope.' }, { status: 403 }) };
}

function isSafeStoragePathForScope(storagePath: string, scope: string, entityId: string): boolean {
  if (!storagePath || storagePath.includes('..') || storagePath.includes('\\')) return false;
  const [, ...rest] = storagePath.includes(':') ? storagePath.split(':') : ['client-vault', storagePath];
  const pathInBucket = rest.join(':');
  const expectedPrefix = `attachments/${scope}/${entityId}/`;
  return pathInBucket.startsWith(expectedPrefix);
}

function buildAttachmentBinaryResponse(
  req: Request,
  buf: Buffer,
  securityHeaders: Record<string, string>,
  isInlineMedia: boolean,
): NextResponse {
  const total = buf.byteLength;
  if (!isInlineMedia) {
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: { ...securityHeaders, 'Content-Length': String(total) },
    });
  }

  const rangeHeader = req.headers.get('range');
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (!match || total === 0) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          ...securityHeaders,
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes */${total}`,
        },
      });
    }
    const [, startStr, endStr] = match;
    let start: number;
    let end: number;
    if (!startStr && !endStr) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          ...securityHeaders,
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes */${total}`,
        },
      });
    } else if (!startStr) {
      const suffix = Number(endStr);
      if (!Number.isFinite(suffix) || suffix <= 0) {
        return new NextResponse(null, {
          status: 416,
          headers: {
            ...securityHeaders,
            'Accept-Ranges': 'bytes',
            'Content-Range': `bytes */${total}`,
          },
        });
      }
      start = Math.max(0, total - suffix);
      end = total - 1;
    } else {
      start = Number(startStr);
      end = endStr ? Math.min(total - 1, Number(endStr)) : total - 1;
    }

    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          ...securityHeaders,
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes */${total}`,
        },
      });
    }

    const chunk = buf.subarray(start, end + 1);
    return new NextResponse(new Uint8Array(chunk), {
      status: 206,
      headers: {
        ...securityHeaders,
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': String(chunk.byteLength),
      },
    });
  }

  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      ...securityHeaders,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(total),
    },
  });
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
    const isInlineMedia = allowInline && (responseMime.startsWith('audio/') || responseMime.startsWith('video/'));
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
        const buf = Buffer.from(await blob.arrayBuffer());
        return buildAttachmentBinaryResponse(req, buf, securityHeaders, isInlineMedia);
      }
    }

    if (target.dataUrl) {
      const match = /^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(target.dataUrl);
      if (match && ALLOWED_UPLOAD_MIMES.has(match[1].toLowerCase())) {
        const buf = Buffer.from(match[2], 'base64');
        return buildAttachmentBinaryResponse(req, buf, securityHeaders, isInlineMedia);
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

    if (scope.toLowerCase() === 'office-warning' && !WARNING_UPLOAD_ROLES.has(auth.user.role)) {
      return NextResponse.json(
        { error: 'FORBIDDEN: Only Owners, Office Admin, or HR Manager can upload warning attachments.' },
        { status: 403 },
      );
    }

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
        return NextResponse.json({ error: `${sanitizeHeaderFileName(file.name)} exceeds the 25 MB limit.` }, { status: 400 });
      }
      const mimeType = resolveSafeMimeType(file.name);
      if (!mimeType) {
        return NextResponse.json(
          { error: `Blocked executable or unsafe file type (${sanitizeHeaderFileName(file.name)}). All document, image, office, media, and archive formats are allowed.` },
          { status: 400 },
        );
      }

      const id = `att-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
      const safeName = sanitizeSegment(file.name, 'attachment');
      const { bucket, uploadMime, fallbackMime } = pickBucket(scope, mimeType);
      const storageKey = `attachments/${scope}/${entityId}/${Date.now()}-${crypto.randomBytes(3).toString('hex')}-${safeName}`;
      const buffer = Buffer.from(await file.arrayBuffer());

      let storagePath: string | null = null;
      let dataUrl: string | null = null;

      let { error: upErr } = await db.storage.from(bucket).upload(storageKey, buffer, {
        contentType: uploadMime,
        upsert: false,
      });

      // Fallback for buckets that still restrict MIME types prior to migration 009
      if (upErr && fallbackMime !== uploadMime) {
        const retry = await db.storage.from(bucket).upload(storageKey, buffer, {
          contentType: fallbackMime,
          upsert: false,
        });
        upErr = retry.error;
      }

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
