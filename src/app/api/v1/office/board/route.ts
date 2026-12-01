import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  ADMIN_ROLES,
  BOARD_DEPARTMENTS,
  SUPERVISOR_ROLES,
  boardDepartmentFor,
  dubaiToday,
  type BoardDepartment,
  type BoardPayload,
  type BoardStaff,
  type BoardTask,
} from '@/lib/office/types';

const CLOSED_STAGES = ['10_DISBURSAL', '11_COMMISSION', '12_CLIENT_CARE'];

/** Home board: per-department daily tasks, completed tasks and closings for every staff member, plus who-assigned-to-whom. */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const me = auth.user;
  const today = dubaiToday();
  const month = today.slice(0, 7);
  const since = new Date(Date.now() - 45 * 86_400_000).toISOString().slice(0, 10);

  try {
    const db = await getSupabaseAdmin();
    const [usersRes, tasksRes, casesRes] = await Promise.all([
      db.from('users').select('id,name,designation,department,active').eq('active', true).limit(200),
      db.from('tasks').select('id,title,priority,status,due_date,assigned_to,created_by,completed_at').gte('due_date', since).limit(1000),
      db.from('mortgage_cases').select('advisor_id,stage_code,transfer_date,updated_at,requested_loan_aed').in('stage_code', CLOSED_STAGES).limit(2000),
    ]);
    if (usersRes.error) throw new Error(usersRes.error.message);
    const users = (usersRes.data ?? []) as Array<{ id: string; name: string; designation: string; department: string }>;
    const nameOf = new Map(users.map((u) => [u.id, u.name]));
    const tasks = (tasksRes.data ?? []) as Array<{
      id: string; title: string; priority: string; status: string; due_date: string; assigned_to: string; created_by: string; completed_at: string | null;
    }>;
    const cases = (casesRes.data ?? []) as Array<{ advisor_id: string | null; transfer_date: string | null; updated_at: string; requested_loan_aed: number }>;

    const doneOn = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date(iso)) : '');
    const showMoney = ADMIN_ROLES.has(me.role);

    const staff: BoardStaff[] = users.map((u) => {
      const mine = tasks.filter((t) => t.assigned_to === u.id);
      const closed = cases.filter((c) => c.advisor_id === u.id);
      const closedDay = (c: (typeof closed)[number]) => c.transfer_date ?? doneOn(c.updated_at);
      const monthClosed = closed.filter((c) => closedDay(c).startsWith(month));
      return {
        id: u.id,
        name: u.name,
        designation: u.designation,
        department: u.department,
        dailyTasks: mine.filter((t) => t.due_date === today || doneOn(t.completed_at) === today).length,
        completedToday: mine.filter((t) => t.status === 'Done' && doneOn(t.completed_at) === today).length,
        openOverdue: mine.filter((t) => t.status !== 'Done' && t.due_date < today).length,
        closingsToday: closed.filter((c) => closedDay(c) === today).length,
        closingsMonth: monthClosed.length,
        closingsMonthAmount: showMoney ? monthClosed.reduce((s, c) => s + Number(c.requested_loan_aed || 0), 0) : 0,
      };
    });

    const departments: BoardDepartment[] = BOARD_DEPARTMENTS.map((d) => {
      const list = staff.filter((s) => boardDepartmentFor(s.department) === d.key);
      const sum = (k: keyof BoardStaff) => list.reduce((n, s) => n + Number(s[k] || 0), 0);
      return {
        key: d.key,
        label: d.label,
        staff: list,
        totals: {
          dailyTasks: sum('dailyTasks'),
          completedToday: sum('completedToday'),
          closingsToday: sum('closingsToday'),
          closingsMonth: sum('closingsMonth'),
          closingsMonthAmount: sum('closingsMonthAmount'),
        },
      };
    });

    const seeAll = SUPERVISOR_ROLES.has(me.role);
    const boardTasks: BoardTask[] = tasks
      .filter((t) => seeAll || t.assigned_to === me.id || t.created_by === me.id)
      .filter((t) => t.due_date >= today || t.status !== 'Done' || doneOn(t.completed_at) === today)
      .sort((a, b) => (a.status === 'Done' ? 1 : 0) - (b.status === 'Done' ? 1 : 0) || a.due_date.localeCompare(b.due_date))
      .slice(0, 150)
      .map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        status: t.status,
        dueDate: t.due_date,
        fromId: t.created_by,
        fromName: nameOf.get(t.created_by) ?? t.created_by,
        toId: t.assigned_to,
        toName: nameOf.get(t.assigned_to) ?? t.assigned_to,
        completedAt: t.completed_at,
      }));

    const payload: BoardPayload = { date: today, departments, tasks: boardTasks };
    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Board failed' }, { status: 500 });
  }
}
