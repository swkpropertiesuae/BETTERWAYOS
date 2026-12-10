import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { broadcastLive } from '@/lib/live/broadcast';
import { createCustomGroup, listCustomGroupsForUser, updateCustomGroup } from '@/lib/chat/groups';

/**
 * GET /api/v1/chat/groups
 * Returns all custom internal WhatsApp groups visible to the signed-in staff member.
 */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const groups = await listCustomGroupsForUser({ id: auth.user.id, isOwner: auth.user.isOwner });
  return NextResponse.json({ groups }, { headers: { 'Cache-Control': 'no-store' } });
}

/**
 * POST /api/v1/chat/groups
 * Creates a new custom WhatsApp-style staff group (e.g. a deal room or squad chat).
 */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as {
      name?: string;
      description?: string;
      memberIds?: string[];
      caseRef?: string;
    };
    const group = await createCustomGroup({
      name: String(body.name ?? ''),
      description: typeof body.description === 'string' ? body.description : '',
      memberIds: Array.isArray(body.memberIds) ? body.memberIds.map(String) : [],
      createdBy: auth.user.id,
      caseRef: typeof body.caseRef === 'string' ? body.caseRef : undefined,
    });
    await broadcastLive(group.memberIds, 'chat', { channel: group.id, area: 'inside_groups' }).catch(() => undefined);
    return NextResponse.json({ ok: true, group }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to create group.' },
      { status: 400 },
    );
  }
}

/**
 * PATCH /api/v1/chat/groups
 * Updates group name, description, caseRef, members, or archives the group.
 */
export async function PATCH(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as {
      id?: string;
      name?: string;
      description?: string;
      memberIds?: string[];
      caseRef?: string;
      archived?: boolean;
    };
    const id = String(body.id ?? '').trim();
    if (!id) return NextResponse.json({ error: 'Group id is required.' }, { status: 400 });
    const group = await updateCustomGroup(
      id,
      {
        name: typeof body.name === 'string' ? body.name : undefined,
        description: typeof body.description === 'string' ? body.description : undefined,
        memberIds: Array.isArray(body.memberIds) ? body.memberIds.map(String) : undefined,
        caseRef: typeof body.caseRef === 'string' ? body.caseRef : undefined,
        archived: typeof body.archived === 'boolean' ? body.archived : undefined,
      },
      { id: auth.user.id, isOwner: auth.user.isOwner },
    );
    await broadcastLive(group.memberIds, 'chat', { channel: group.id, area: 'inside_groups' }).catch(() => undefined);
    return NextResponse.json({ ok: true, group }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to update group.' },
      { status: 400 },
    );
  }
}
