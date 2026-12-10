import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { endFieldVisit, pingFieldWaypoint, startFieldVisit, triggerFieldSos } from '@/lib/attendance/field-gps';
import { assertCaseAccess } from '@/lib/pipeline/service';

function parseStrictCoord(raw: unknown): number {
  if (raw === null || raw === undefined) return Number.NaN;
  if (typeof raw === 'string' && raw.trim() === '') return Number.NaN;
  const n = Number(raw);
  return Number.isFinite(n) ? n : Number.NaN;
}

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const caps = getCapabilitiesForRole(auth.user.role);
  const db = await getSupabaseAdmin();
  let q = db.from('field_visits').select('*').order('started_at', { ascending: false }).limit(80);
  if (!caps.canViewFieldGpsAll) q = q.eq('user_id', auth.user.id);
  const { data } = await q;
  return NextResponse.json({ visits: data ?? [] });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = await req.json();
    if (body.action === 'waypoint' || body.action === 'end' || body.action === 'sos') {
      const db = await getSupabaseAdmin();
      const { data: existing } = await db
        .from('field_visits')
        .select('id,user_id,status')
        .eq('id', body.visitId)
        .maybeSingle();
      if (!existing) return NextResponse.json({ error: 'Field visit not found' }, { status: 404 });
      const caps = getCapabilitiesForRole(auth.user.role);
      if (body.action === 'sos') {
        if (existing.user_id !== auth.user.id) {
          return NextResponse.json(
            { error: 'FORBIDDEN: Only the staff member on the field visit can trigger SOS.' },
            { status: 403 },
          );
        }
      } else if (!caps.canViewFieldGpsAll && existing.user_id !== auth.user.id) {
        return NextResponse.json({ error: 'FORBIDDEN: You can only update your own field visits.' }, { status: 403 });
      }
      if (existing.status === 'COMPLETED') {
        return NextResponse.json({ error: 'Field visit is already completed.' }, { status: 409 });
      }
    }
    if (body.action === 'waypoint') {
      const lat = parseStrictCoord(body.lat);
      const lng = parseStrictCoord(body.lng);
      const visit = await pingFieldWaypoint(body.visitId, lat, lng, body.note);
      return NextResponse.json({ ok: true, visit });
    }
    if (body.action === 'end') {
      const visit = await endFieldVisit(body.visitId, String(body.outcomeNotes || 'Visit completed'));
      return NextResponse.json({ ok: true, visit });
    }
    if (body.action === 'sos') {
      const visit = await triggerFieldSos(body.visitId, String(body.reason || 'Field Emergency SOS'), auth.user);
      return NextResponse.json({ ok: true, visit });
    }
    if (body.caseId) {
      await assertCaseAccess(String(body.caseId), auth.user);
    }
    const lat = body.lat === undefined ? 25.2397 : parseStrictCoord(body.lat);
    const lng = body.lng === undefined ? 55.3119 : parseStrictCoord(body.lng);
    const visit = await startFieldVisit(
      {
        purpose: body.purpose || 'Bank / Valuation Field Visit',
        destinationLabel: body.destinationLabel || 'Dubai Field Destination',
        caseId: body.caseId,
        lat,
        lng,
        accuracyM: Number(body.accuracyM ?? 15),
      },
      auth.user,
    );
    return NextResponse.json({ ok: true, visit }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Field GPS error';
    return NextResponse.json(
      { error: msg },
      { status: msg.startsWith('FORBIDDEN') ? 403 : msg.startsWith('NOT_FOUND') ? 404 : msg.startsWith('CONFLICT') ? 409 : 400 },
    );
  }
}
