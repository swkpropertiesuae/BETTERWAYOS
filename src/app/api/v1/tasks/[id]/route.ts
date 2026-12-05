import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';
import { clampString, ISO_DATE_RE } from '@/lib/security/guards';
import { purgeTaskArtifacts, syncTaskStatusToMeta } from '@/lib/workspace/task-followups-server';
import {
  ALLOWED_TASK_PRIORITIES,
  ALLOWED_TASK_STATUSES,
  canAccessTask,
  canAssignTaskToOthers,
} from '@/lib/tasks/unified';

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const { id } = await ctx.params;
  try {
    const body = (await req.json()) as {
      status?: string;
      priority?: string;
      title?: string;
      description?: string;
      dueDate?: string;
      assignedTo?: string;
    };
    if (body.status !== undefined && !ALLOWED_TASK_STATUSES.has(body.status)) {
      return NextResponse.json({ error: 'Invalid task status.' }, { status: 400 });
    }
    if (body.priority !== undefined && !ALLOWED_TASK_PRIORITIES.has(body.priority)) {
      return NextResponse.json({ error: 'Invalid task priority.' }, { status: 400 });
    }
    if (body.dueDate !== undefined && !ISO_DATE_RE.test(body.dueDate)) {
      return NextResponse.json({ error: 'Invalid due date.' }, { status: 400 });
    }
    const db = await getSupabaseAdmin();
    const { data: existing } = await db.from('tasks').select('id,assigned_to,created_by').eq('id', id).maybeSingle();
    if (!existing) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    if (!canAccessTask(auth.user, existing)) {
      return NextResponse.json({ error: 'FORBIDDEN: You can only update tasks assigned to or created by you.' }, { status: 403 });
    }
    const patch: Record<string, unknown> = {};
    if (body.status) {
      patch.status = body.status;
      patch.completed_at = body.status === 'Done' ? new Date().toISOString() : null;
    }
    if (body.priority) patch.priority = body.priority;
    if (body.title !== undefined) {
      const t = clampString(body.title, 200);
      if (t) patch.title = t;
    }
    if (body.description !== undefined) patch.description = clampString(body.description, 2000);
    if (body.dueDate) patch.due_date = body.dueDate;
    if (body.assignedTo && canAssignTaskToOthers(auth.user.role)) {
      patch.assigned_to = String(body.assignedTo);
    }

    const { data, error } = await db.from('tasks').update(patch).eq('id', id).select('*').single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (body.status) {
      await syncTaskStatusToMeta(db, id, body.status, auth.user.id).catch(() => undefined);
    }
    await logAudit(auth.user, 'tasks', id, 'TASK_UPDATED', patch).catch(() => {});
    return NextResponse.json({ ok: true, task: data });
  } catch {
    return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 });
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const { id } = await ctx.params;
  const db = await getSupabaseAdmin();
  const { data: existing } = await db.from('tasks').select('id,title,assigned_to,created_by').eq('id', id).maybeSingle();
  if (!existing) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  if (auth.user.role !== 'OWNER' && existing.created_by !== auth.user.id) {
    return NextResponse.json({ error: 'FORBIDDEN: Only the Owner or task creator can delete this task.' }, { status: 403 });
  }
  const { error } = await db.from('tasks').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await purgeTaskArtifacts(db, id).catch(() => undefined);
  await logAudit(auth.user, 'tasks', id, 'TASK_DELETED', { title: existing.title }).catch(() => {});
  return NextResponse.json({ ok: true });
}
