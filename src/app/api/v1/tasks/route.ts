import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { hydrateTasksWithMeta } from '@/lib/workspace/task-followups-server';
import { assertCaseAccess } from '@/lib/pipeline/service';
import { clampString, ISO_DATE_RE } from '@/lib/security/guards';

const SUPERVISOR_ROLES = new Set(['OWNER', 'TEAM_MANAGER', 'OPERATIONS_MANAGER', 'OFFICE_ADMIN']);
const ALLOWED_PRIORITIES = new Set(['Critical', 'High', 'Normal', 'Low']);

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const url = new URL(req.url);
  const scope = url.searchParams.get('scope') || 'all';
  const db = await getSupabaseAdmin();
  let q = db.from('tasks').select('*').order('due_date', { ascending: true });
  if (scope === 'mine' || !SUPERVISOR_ROLES.has(auth.user.role)) {
    q = q.eq('assigned_to', auth.user.id);
  }
  const { data, error } = await q.limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const tasks = await hydrateTasksWithMeta(db, (data ?? []) as Array<{ id: string; status?: string }>, auth.user);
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
    };
    const title = clampString(body.title, 200);
    if (!title) return NextResponse.json({ error: 'Task title is required' }, { status: 400 });

    const priority = body.priority && ALLOWED_PRIORITIES.has(body.priority) ? body.priority : 'Normal';
    const defaultDue = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
    const dueDate = body.dueDate && ISO_DATE_RE.test(body.dueDate) ? body.dueDate : defaultDue;

    const assignedTo = SUPERVISOR_ROLES.has(auth.user.role) && body.assignedTo ? String(body.assignedTo) : auth.user.id;
    if (body.caseId) {
      await assertCaseAccess(String(body.caseId), auth.user);
    }

    const db = await getSupabaseAdmin();
    const { data, error } = await db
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
    if (error) throw new Error(error.message);

    const [hydrated] = await hydrateTasksWithMeta(db, [data], auth.user);
    return NextResponse.json({ ok: true, task: hydrated ?? data }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Task create failed';
    return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
  }
}
