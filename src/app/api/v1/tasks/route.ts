import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { hydrateTasksWithMeta, patchTaskContactMeta } from '@/lib/workspace/task-followups-server';
import { assertCaseAccess } from '@/lib/pipeline/service';
import { clampString, ISO_DATE_RE } from '@/lib/security/guards';
import {
  ALLOWED_TASK_PRIORITIES,
  canAssignTaskToOthers,
  canManageAllTasks,
  dubaiDateIso,
  normalizeUnifiedTask,
  sortUnifiedTasks,
} from '@/lib/tasks/unified';

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const url = new URL(req.url);
  const scope = url.searchParams.get('scope') || 'all';
  const db = await getSupabaseAdmin();
  let q = db.from('tasks').select('*').order('due_date', { ascending: true });
  if (scope === 'mine') {
    q = q.or(`assigned_to.eq.${auth.user.id},created_by.eq.${auth.user.id}`);
  } else if (!canManageAllTasks(auth.user.role)) {
    q = q.or(`assigned_to.eq.${auth.user.id},created_by.eq.${auth.user.id}`);
  }

  const [{ data, error }, { data: usersData }] = await Promise.all([
    q.limit(250),
    db.from('users').select('id,name').eq('active', true).limit(200),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const nameOf = new Map<string, string>((usersData ?? []).map((u: { id: string; name: string }) => [u.id, u.name]));
  const hydrated = await hydrateTasksWithMeta(db, (data ?? []) as Array<{ id: string; status?: string }>, auth.user);
  const tasks = sortUnifiedTasks(hydrated.map((row) => normalizeUnifiedTask(row as Record<string, unknown>, nameOf)));
  return NextResponse.json({ tasks });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as {
      title: string;
      description?: string;
      priority?: 'Critical' | 'High' | 'Normal' | 'Low';
      dueDate?: string;
      assignedTo?: string;
      caseId?: string;
      contactName?: string;
      contactPhone?: string;
    };
    const title = clampString(body.title, 200);
    if (!title) return NextResponse.json({ error: 'Task title is required' }, { status: 400 });

    const priority = body.priority && ALLOWED_TASK_PRIORITIES.has(body.priority) ? body.priority : 'Normal';
    const defaultDue = dubaiDateIso();
    const dueDate = body.dueDate && ISO_DATE_RE.test(body.dueDate) ? body.dueDate : defaultDue;

    const assignedTo = canAssignTaskToOthers(auth.user.role) && body.assignedTo ? String(body.assignedTo) : auth.user.id;
    if (body.caseId) {
      await assertCaseAccess(String(body.caseId), auth.user);
    }

    const db = await getSupabaseAdmin();
    const recentSince = new Date(Date.now() - 30_000).toISOString();
    const { data: dupTask } = await db
      .from('tasks')
      .select('*')
      .eq('created_by', auth.user.id)
      .eq('assigned_to', assignedTo)
      .eq('title', title)
      .eq('due_date', dueDate)
      .gte('created_at', recentSince)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    let data = dupTask;
    if (!data) {
      const inserted = await db
        .from('tasks')
        .insert({
          title,
          description: clampString(body.description || '', 2000),
          priority,
          due_date: dueDate,
          assigned_to: assignedTo,
          created_by: auth.user.id,
          case_id: body.caseId || null,
        })
        .select('*')
        .single();
      if (inserted.error) throw new Error(inserted.error.message);
      data = inserted.data;
    }

    const contactName = body.contactName !== undefined ? clampString(body.contactName, 120) : undefined;
    const contactPhone = body.contactPhone !== undefined ? clampString(body.contactPhone, 40) : undefined;
    if (data?.id && (contactName || contactPhone)) {
      await patchTaskContactMeta(db, String(data.id), { contactName, contactPhone }, auth.user.id);
    }

    const [{ data: usersData }, hydrated] = await Promise.all([
      db.from('users').select('id,name').in('id', [assignedTo, auth.user.id]),
      hydrateTasksWithMeta(db, [data], auth.user),
    ]);
    const nameOf = new Map<string, string>((usersData ?? []).map((u: { id: string; name: string }) => [u.id, u.name]));
    const task = normalizeUnifiedTask((hydrated[0] ?? data) as Record<string, unknown>, nameOf);
    return NextResponse.json({ ok: true, task }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Task create failed';
    return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
  }
}
