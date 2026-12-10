import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import type { UserRole } from '@/lib/domain/types';
import type { PermissionKey } from '@/lib/hr/staff-master-types';
import {
  getRoleAccessChecklistState,
  hrMasterErrorStatus,
  updateRolePermissionsChecklist,
  updateStaffAccessOverrides,
} from '@/lib/hr/staff-master-store';

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN' && auth.user.role !== 'HR_MANAGER') {
    return NextResponse.json(
      { error: 'FORBIDDEN: Role & Access Checklist is restricted to Owners, Office Admin, and HR Manager.' },
      { status: 403 },
    );
  }
  try {
    const data = await getRoleAccessChecklistState(auth.user);
    return NextResponse.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to load Role & Access Checklist';
    return NextResponse.json({ error: msg }, { status: hrMasterErrorStatus(msg) });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as {
      targetType?: 'ROLE' | 'STAFF';
      role?: UserRole;
      permissions?: Partial<Record<PermissionKey, boolean>>;
      staffId?: string;
      overrides?: Partial<Record<PermissionKey, boolean>>;
      resetToRoleDefault?: boolean;
    };

    if (body.targetType === 'ROLE') {
      if (!body.role) return NextResponse.json({ error: 'BAD_REQUEST: role is required.' }, { status: 400 });
      await updateRolePermissionsChecklist(auth.user, body.role, body.permissions ?? {});
      const state = await getRoleAccessChecklistState(auth.user);
      return NextResponse.json({ ok: true, ...state });
    }

    if (body.targetType === 'STAFF') {
      if (!body.staffId) return NextResponse.json({ error: 'BAD_REQUEST: staffId is required.' }, { status: 400 });
      const res = await updateStaffAccessOverrides(auth.user, body.staffId, {
        role: body.role,
        overrides: body.overrides,
        resetToRoleDefault: Boolean(body.resetToRoleDefault),
      });
      const state = await getRoleAccessChecklistState(auth.user);
      return NextResponse.json({ ok: true, updatedStaffId: res.staff.id, ...state });
    }

    return NextResponse.json({ error: 'BAD_REQUEST: targetType must be ROLE or STAFF.' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to update Role & Access Checklist';
    return NextResponse.json({ error: msg }, { status: hrMasterErrorStatus(msg) });
  }
}
