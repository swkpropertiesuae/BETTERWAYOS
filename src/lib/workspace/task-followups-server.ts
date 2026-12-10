import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SessionUser } from '@/lib/domain/types';
import { maskPhoneForRole } from '@/lib/auth/masking';
import { withSharedLock } from '@/lib/office/store';
import type {
  AttachmentItem,
  TaskFollowUpChannel,
  TaskFollowUpEntry,
  TaskFollowUpOutcome,
  TaskFollowUpStage,
  TaskMetaRecord,
} from './attachments-types';

const TASK_META_PREFIX = 'task_meta:';
const SCOPE_ATT_PREFIX = 'bw_attachments:';

export function taskMetaKey(taskId: string): string {
  const safeTask = String(taskId || '').replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 96);
  return `${TASK_META_PREFIX}${safeTask}`;
}

export function scopeAttachmentsKey(scope: string, entityId: string): string {
  const safeScope = scope.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'general';
  const safeEntity = entityId.replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 96) || 'default';
  return `${SCOPE_ATT_PREFIX}${safeScope}:${safeEntity}`;
}

function taskMetaLockName(taskId: string): string {
  const safeTask = String(taskId || '').replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 80);
  return `task_meta_${safeTask}`;
}

function scopeAttLockName(scope: string, entityId: string): string {
  const safeScope = scope.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'general';
  const safeEntity = entityId.replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 80) || 'default';
  return `bw_att_${safeScope}_${safeEntity}`;
}

export function defaultTaskMeta(taskId: string, status?: string): TaskMetaRecord {
  return {
    taskId,
    followUpStage: status === 'Done' ? 'Done' : status === 'In Progress' ? 'In Progress' : 'New',
    nextFollowUpDate: null,
    nextFollowUpTime: null,
    lastFollowUpAt: null,
    attachments: [],
    followUps: [],
  };
}

export async function getTaskMeta(
  db: SupabaseClient,
  taskId: string,
  fallbackStatus?: string,
  viewer?: SessionUser | null,
  strictRead = false,
): Promise<TaskMetaRecord> {
  const { data, error } = await db
    .from('app_settings')
    .select('value')
    .eq('key', taskMetaKey(taskId))
    .maybeSingle();

  if (error && strictRead) {
    throw new Error(`Unable to read existing task metadata: ${error.message}`);
  }

  const base = defaultTaskMeta(taskId, fallbackStatus);
  if (!data?.value || typeof data.value !== 'object') return base;
  const raw = data.value as Partial<TaskMetaRecord>;
  const safePhone =
    viewer && raw.contactPhone ? maskPhoneForRole(raw.contactPhone, viewer, false) : (raw.contactPhone ?? '');
  return {
    ...base,
    ...raw,
    taskId,
    contactPhone: safePhone,
    attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
    followUps: Array.isArray(raw.followUps) ? raw.followUps : [],
  };
}

export async function saveTaskMeta(
  db: SupabaseClient,
  meta: TaskMetaRecord,
  updatedBy: string,
): Promise<TaskMetaRecord> {
  const { error } = await db.from('app_settings').upsert(
    {
      key: taskMetaKey(meta.taskId),
      value: meta,
      updated_by: updatedBy,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' },
  );
  if (error) throw new Error(error.message);
  return meta;
}

export async function patchTaskContactMeta(
  db: SupabaseClient,
  taskId: string,
  patch: { contactName?: string; contactPhone?: string },
  updatedBy: string,
): Promise<void> {
  const nameClean = patch.contactName?.trim();
  const phoneClean = patch.contactPhone?.trim();
  const isMaskedPhone = Boolean(phoneClean && /[•*]/.test(phoneClean));
  if (!nameClean && (!phoneClean || isMaskedPhone)) return;
  await withSharedLock(taskMetaLockName(taskId), async () => {
    const existing = await getTaskMeta(db, taskId);
    const updated: TaskMetaRecord = {
      ...existing,
      ...(nameClean ? { contactName: nameClean } : {}),
      ...(phoneClean && !isMaskedPhone ? { contactPhone: phoneClean } : {}),
    };
    await saveTaskMeta(db, updated, updatedBy);
  });
}

export async function hydrateTasksWithMeta<T extends { id: string; status?: string }>(
  db: SupabaseClient,
  tasks: T[],
  viewer?: SessionUser | null,
): Promise<Array<T & {
  followUpStage: TaskFollowUpStage;
  nextFollowUpDate: string | null;
  nextFollowUpTime: string | null;
  lastFollowUpAt: string | null;
  contactName: string;
  contactPhone: string;
  bankName: string;
  attachments: AttachmentItem[];
  followUps: TaskFollowUpEntry[];
  followUpCount: number;
  attachmentCount: number;
}>> {
  if (!tasks || tasks.length === 0) return [];
  const keys = Array.from(new Set(tasks.map((t) => taskMetaKey(t.id))));
  const metaByKey = new Map<string, Partial<TaskMetaRecord>>();

  // Chunk .in() queries to 50 keys per batch to stay well under PostgREST URL limits
  const CHUNK_SIZE = 50;
  for (let i = 0; i < keys.length; i += CHUNK_SIZE) {
    const chunk = keys.slice(i, i + CHUNK_SIZE);
    const { data, error } = await db.from('app_settings').select('key,value').in('key', chunk);
    if (error) continue;
    for (const row of data ?? []) {
      if (row?.key && row?.value && typeof row.value === 'object') {
        metaByKey.set(String(row.key), row.value as Partial<TaskMetaRecord>);
      }
    }
  }

  return tasks.map((t) => {
    const raw = metaByKey.get(taskMetaKey(t.id));
    const base = defaultTaskMeta(t.id, t.status);
    const attachments = Array.isArray(raw?.attachments) ? raw.attachments : [];
    const followUps = Array.isArray(raw?.followUps) ? raw.followUps : [];
    const followUpStage: TaskFollowUpStage =
      t.status === 'Done'
        ? 'Done'
        : raw?.followUpStage && raw.followUpStage !== 'Done'
          ? raw.followUpStage
          : base.followUpStage;

    const totalAttachments =
      attachments.length + followUps.reduce((s, f) => s + (Array.isArray(f.attachments) ? f.attachments.length : 0), 0);

    const rawPhone = raw?.contactPhone ?? '';
    const safePhone = viewer && rawPhone ? maskPhoneForRole(rawPhone, viewer, false) : rawPhone;

    return {
      ...t,
      followUpStage,
      nextFollowUpDate: raw?.nextFollowUpDate ?? null,
      nextFollowUpTime: raw?.nextFollowUpTime ?? null,
      lastFollowUpAt: raw?.lastFollowUpAt ?? null,
      contactName: raw?.contactName ?? '',
      contactPhone: safePhone,
      bankName: raw?.bankName ?? '',
      attachments,
      followUps,
      followUpCount: followUps.length,
      attachmentCount: totalAttachments,
    };
  });
}

export async function appendTaskFollowUp(
  db: SupabaseClient,
  taskId: string,
  user: SessionUser,
  input: {
    channel: TaskFollowUpChannel;
    outcome: TaskFollowUpOutcome;
    note: string;
    nextFollowUpDate?: string | null;
    nextFollowUpTime?: string | null;
    nextStage: TaskFollowUpStage;
    attachments?: AttachmentItem[];
    contactName?: string;
    contactPhone?: string;
    bankName?: string;
  },
): Promise<{ meta: TaskMetaRecord; entry: TaskFollowUpEntry; deduplicated?: boolean }> {
  return withSharedLock(taskMetaLockName(taskId), async () => {
    const existing = await getTaskMeta(db, taskId, undefined, null, true);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const trimmedNote = input.note.trim();

    const maskForCaller = (m: TaskMetaRecord): TaskMetaRecord => ({
      ...m,
      contactPhone: m.contactPhone ? maskPhoneForRole(m.contactPhone, user, false) : '',
    });

    // Rapid double-submit guard (30s window on identical author + channel + outcome + stage + note)
    const latest = existing.followUps[0];
    if (
      latest &&
      latest.authorId === user.id &&
      latest.channel === input.channel &&
      latest.outcome === input.outcome &&
      latest.nextStage === input.nextStage &&
      latest.note === trimmedNote &&
      nowMs - new Date(latest.createdAt).getTime() < 30_000
    ) {
      return { meta: maskForCaller(existing), entry: latest, deduplicated: true };
    }

    const entry: TaskFollowUpEntry = {
      id: `fu-${crypto.randomBytes(4).toString('hex')}`,
      createdAt: nowIso,
      authorId: user.id,
      authorName: user.name,
      authorInitials: user.initials || user.name.slice(0, 2).toUpperCase(),
      channel: input.channel,
      outcome: input.outcome,
      note: trimmedNote,
      nextFollowUpDate: input.nextFollowUpDate || null,
      nextFollowUpTime: input.nextFollowUpTime || null,
      nextStage: input.nextStage,
      attachments: input.attachments ?? [],
    };

    // Never overwrite real stored phone with PDPL-masked placeholder characters ('•' or '*') echoed back by a non-Owner UI
    const incomingPhone = input.contactPhone;
    const isMaskedPhone = typeof incomingPhone === 'string' && /[•*]/.test(incomingPhone);
    const resolvedPhone =
      incomingPhone !== undefined && !isMaskedPhone ? incomingPhone : existing.contactPhone;

    const updated: TaskMetaRecord = {
      ...existing,
      followUpStage: input.nextStage,
      nextFollowUpDate: input.nextStage === 'Done' ? null : (input.nextFollowUpDate ?? existing.nextFollowUpDate ?? null),
      nextFollowUpTime: input.nextStage === 'Done' ? null : (input.nextFollowUpTime ?? existing.nextFollowUpTime ?? null),
      lastFollowUpAt: nowIso,
      contactName: input.contactName !== undefined ? input.contactName : existing.contactName,
      contactPhone: resolvedPhone,
      bankName: input.bankName !== undefined ? input.bankName : existing.bankName,
      followUps: [entry, ...existing.followUps].slice(0, 100),
    };

    await saveTaskMeta(db, updated, user.id);
    return { meta: maskForCaller(updated), entry };
  });
}

export async function syncTaskStatusToMeta(
  db: SupabaseClient,
  taskId: string,
  nextStatus: string,
  userId: string,
): Promise<void> {
  await withSharedLock(taskMetaLockName(taskId), async () => {
    const key = taskMetaKey(taskId);
    const { data, error } = await db.from('app_settings').select('value').eq('key', key).maybeSingle();
    if (error || !data?.value || typeof data.value !== 'object') return;
    const existing = await getTaskMeta(db, taskId, nextStatus, null, true);
    const desiredStage: TaskFollowUpStage =
      nextStatus === 'Done'
        ? 'Done'
        : existing.followUpStage === 'Done'
          ? nextStatus === 'Todo'
            ? 'New'
            : 'In Progress'
          : existing.followUpStage;
    if (desiredStage !== existing.followUpStage) {
      await saveTaskMeta(db, { ...existing, followUpStage: desiredStage }, userId);
    }
  });
}

export async function purgeTaskArtifacts(db: SupabaseClient, taskId: string): Promise<void> {
  await withSharedLock(taskMetaLockName(taskId), async () => {
    const meta = await getTaskMeta(db, taskId).catch(() => null);
    const byBucket = new Map<string, string[]>();
    const collectPath = (sp?: string | null) => {
      if (!sp || sp.includes('..')) return;
      const [bPart, ...rest] = sp.includes(':') ? sp.split(':') : ['client-vault', sp];
      const bucket = bPart === 'privacy-fast-track' ? 'privacy-fast-track' : 'client-vault';
      const rel = rest.join(':');
      if (!rel) return;
      const arr = byBucket.get(bucket) ?? [];
      arr.push(rel);
      byBucket.set(bucket, arr);
    };
    if (meta) {
      for (const a of meta.attachments) collectPath(a.storagePath);
      for (const fu of meta.followUps) {
        for (const a of fu.attachments ?? []) collectPath(a.storagePath);
      }
    }
    for (const [bucket, paths] of byBucket.entries()) {
      if (paths.length > 0) {
        await db.storage.from(bucket).remove(paths).catch(() => undefined);
      }
    }
    const safeRowId = String(taskId || '').replace(/[^\w.:-]/g, '_').slice(0, 80);
    await db
      .from('app_settings')
      .delete()
      .in('key', [
        taskMetaKey(taskId),
        scopeAttachmentsKey('task', taskId),
        `office:extras:page:home_tasks:${safeRowId}`,
        `office:extras:page:crm_followups:${safeRowId}`,
      ])
      .then(() => undefined, () => undefined);
  });
}

export async function listScopeAttachments(
  db: SupabaseClient,
  scope: string,
  entityId: string,
): Promise<AttachmentItem[]> {
  if (scope === 'task') {
    const meta = await getTaskMeta(db, entityId);
    return meta.attachments;
  }
  const { data } = await db
    .from('app_settings')
    .select('value')
    .eq('key', scopeAttachmentsKey(scope, entityId))
    .maybeSingle();
  const val = data?.value as { attachments?: AttachmentItem[] } | null;
  return Array.isArray(val?.attachments) ? val.attachments : [];
}

export async function saveScopeAttachments(
  db: SupabaseClient,
  scope: string,
  entityId: string,
  newItems: AttachmentItem[],
  userId: string,
): Promise<AttachmentItem[]> {
  const lockName = scope === 'task' ? taskMetaLockName(entityId) : scopeAttLockName(scope, entityId);
  return withSharedLock(lockName, async () => {
    if (scope === 'task') {
      const meta = await getTaskMeta(db, entityId);
      const existingIds = new Set(meta.attachments.map((a) => a.id));
      const merged = [...newItems.filter((a) => !existingIds.has(a.id)), ...meta.attachments].slice(0, 50);
      await saveTaskMeta(db, { ...meta, attachments: merged }, userId);
      return merged;
    }
    const existing = await listScopeAttachments(db, scope, entityId);
    const existingIds = new Set(existing.map((a) => a.id));
    const merged = [...newItems.filter((a) => !existingIds.has(a.id)), ...existing].slice(0, 50);
    const { error } = await db.from('app_settings').upsert(
      {
        key: scopeAttachmentsKey(scope, entityId),
        value: { scope, entityId, attachments: merged },
        updated_by: userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' },
    );
    if (error) throw new Error(error.message);
    return merged;
  });
}

export async function deleteScopeAttachment(
  db: SupabaseClient,
  scope: string,
  entityId: string,
  attachmentId: string,
  userId: string,
): Promise<AttachmentItem[]> {
  const lockName = scope === 'task' ? taskMetaLockName(entityId) : scopeAttLockName(scope, entityId);
  return withSharedLock(lockName, async () => {
    if (scope === 'task') {
      const meta = await getTaskMeta(db, entityId);
      const next = meta.attachments.filter((a) => a.id !== attachmentId);
      await saveTaskMeta(db, { ...meta, attachments: next }, userId);
      return next;
    }
    const existing = await listScopeAttachments(db, scope, entityId);
    const next = existing.filter((a) => a.id !== attachmentId);
    const { error } = await db.from('app_settings').upsert(
      {
        key: scopeAttachmentsKey(scope, entityId),
        value: { scope, entityId, attachments: next },
        updated_by: userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' },
    );
    if (error) throw new Error(error.message);
    return next;
  });
}
