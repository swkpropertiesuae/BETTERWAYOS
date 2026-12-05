import type { SessionUser, UserRole } from '@/lib/domain/types';

/**
 * Single source of truth for task visibility, assignment, status, and display logic
 * across the entire Betterway OS (Home board, Dashboard, Workboard, CRM, and Native Mobile App).
 */
export const TASK_SUPERVISOR_ROLES = new Set<UserRole | string>([
  'OWNER',
  'OFFICE_ADMIN',
  'TEAM_MANAGER',
  'OPERATIONS_MANAGER',
  'SALES_MANAGER',
]);

export const ALLOWED_TASK_STATUSES = new Set(['Todo', 'In Progress', 'Done']);
export const ALLOWED_TASK_PRIORITIES = new Set(['Critical', 'High', 'Normal', 'Low']);

export function canManageAllTasks(role: string | null | undefined): boolean {
  return Boolean(role && TASK_SUPERVISOR_ROLES.has(role));
}

export function canAssignTaskToOthers(role: string | null | undefined): boolean {
  return canManageAllTasks(role);
}

export function canAccessTask(
  user: Pick<SessionUser, 'id' | 'role'> | null | undefined,
  task: { assigned_to?: string | null; created_by?: string | null },
): boolean {
  if (!user) return false;
  if (canManageAllTasks(user.role)) return true;
  return task.assigned_to === user.id || task.created_by === user.id;
}

export function dubaiDateIso(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(d);
}

export function dubaiDayFromIso(iso: string | null | undefined): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(dt);
}

export interface UnifiedTaskRow {
  id: string;
  title: string;
  description: string;
  priority: 'Critical' | 'High' | 'Normal' | 'Low' | string;
  status: 'Todo' | 'In Progress' | 'Done' | string;
  due_date: string;
  dueDate: string;
  assigned_to: string;
  created_by: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  case_id: string | null;
  completed_at: string | null;
  completedAt: string | null;
  followUpStage?: string;
  nextFollowUpDate?: string | null;
  nextFollowUpTime?: string | null;
  lastFollowUpAt?: string | null;
  contactName?: string;
  contactPhone?: string;
  bankName?: string;
  attachments?: unknown[];
  followUps?: unknown[];
  attachmentCount?: number;
  followUpCount?: number;
}

/**
 * Normalizes a hydrated DB task row so every surface (Home, Dashboard, Workboard, Mobile)
 * receives both snake_case (legacy/mobile) and camelCase (office/home board) fields identically.
 */
export function normalizeUnifiedTask(
  row: Record<string, unknown>,
  nameOf: Map<string, string>,
): UnifiedTaskRow {
  const assignedTo = String(row.assigned_to ?? row.toId ?? '').trim();
  const createdBy = String(row.created_by ?? row.fromId ?? '').trim();
  const dueDate = String(row.due_date ?? row.dueDate ?? '').trim() || dubaiDateIso();
  const priority = String(row.priority ?? '').trim() || 'Normal';
  const status = String(row.status ?? '').trim() || 'Todo';
  const completedAt = (row.completed_at ?? row.completedAt ?? null) as string | null;
  return {
    ...(row as Record<string, unknown>),
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    priority,
    status,
    due_date: dueDate,
    dueDate,
    assigned_to: assignedTo,
    created_by: createdBy,
    fromId: createdBy,
    fromName: nameOf.get(createdBy) ?? createdBy,
    toId: assignedTo,
    toName: nameOf.get(assignedTo) ?? assignedTo,
    case_id: (row.case_id as string | null) ?? null,
    completed_at: completedAt,
    completedAt,
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    followUps: Array.isArray(row.followUps) ? row.followUps : [],
    attachmentCount: Number(row.attachmentCount ?? (Array.isArray(row.attachments) ? row.attachments.length : 0)),
    followUpCount: Number(row.followUpCount ?? (Array.isArray(row.followUps) ? row.followUps.length : 0)),
  };
}

/**
 * Canonical task sort: open tasks first, then highest priority, then earliest due date.
 */
const PRIORITY_RANK: Record<string, number> = { Critical: 0, High: 1, Normal: 2, Low: 3 };

export function sortUnifiedTasks<T extends { status: string; priority?: string; due_date?: string; dueDate?: string }>(
  tasks: T[],
): T[] {
  return [...tasks].sort((a, b) => {
    const aDone = (a.status?.trim() || 'Todo') === 'Done' ? 1 : 0;
    const bDone = (b.status?.trim() || 'Todo') === 'Done' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    const aDue = (a.due_date ?? a.dueDate ?? '').trim() || '9999-12-31';
    const bDue = (b.due_date ?? b.dueDate ?? '').trim() || '9999-12-31';
    if (aDue !== bDue) return aDue.localeCompare(bDue);
    const aPri = PRIORITY_RANK[a.priority?.trim() || 'Normal'] ?? 2;
    const bPri = PRIORITY_RANK[b.priority?.trim() || 'Normal'] ?? 2;
    return aPri - bPri;
  });
}
