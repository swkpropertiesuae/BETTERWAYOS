import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';

const ALLOWED_STATUSES = new Set(['Todo', 'In Progress', 'Done']);
const ALLOWED_PRIORITIES = new Set(['Critical', 'High', 'Normal', 'Low']);

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const { id } = await ctx.params;
  try {
    const body = (await req.json()) as { status?: string; priority?: string };
    if (body.status !== undefined && !ALLOWED_STATUSES.has(body.status)) {
      return NextResponse.json({ error: 'Invalid task status.' }, { status: 400 });
    }
    if (body.priority !== undefined && !ALLOWED_PRIORITIES.has(body.priority)) {
      return NextResponse.json({ error: 'Invalid task priority.' }, { status: 400 });
    }
    const db = await getSupabaseAdmin();
    const { data: existing } = await db.from('tasks').select('id,assigned_to,created_by').eq('id', id).maybeSingle();
    if (!existing) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    const isSupervisor =
      auth.user.role === 'OWNER' ||
      auth.user.role === 'OFFICE_ADMIN' ||
      auth.user.role === 'TEAM_MANAGER' ||
      auth.user.role === 'OPERATIONS_MANAGER';
    if (!isSupervisor && existing.assigned_to !== auth.user.id && existing.created_by !== auth.user.id) {
      return NextResponse.json({ error: 'FORBIDDEN: You can only update tasks assigned to or created by you.' }, { status: 403 });
    }
    const { data, error } = await db
      .from('tasks')
      .update({
        ...(body.status ? { status: body.status, completed_at: body.status === 'Done' ? new Date().toISOString() : null } : {}),
        ...(body.priority ? { priority: body.priority } : {}),
      })
      .eq('id', id)
      .select('*')
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await logAudit(auth.user, 'tasks', id, 'TASK_UPDATED', { status: body.status, priority: body.priority }).catch(() => {});
    return NextResponse.json({ ok: true, task: data });
  } catch {
    return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 });
  }
}
