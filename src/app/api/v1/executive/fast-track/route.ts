import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/auth/session';
import { createFastTrackDoc, createFastTrackJob, listFastTrackJobs } from '@/lib/executive/service';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';
import { PIPELINE_STAGES } from '@/lib/domain/workflow';
import { clampString } from '@/lib/security/guards';

const VALID_STAGES = new Set<string>(PIPELINE_STAGES.map((s) => s.code));
const VALID_CASH_STATUSES = new Set(['ARRANGING', 'INVOICED', 'COLLECTED']);

export async function GET() {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;
  const jobs = await listFastTrackJobs(auth.user);
  return NextResponse.json({ jobs });
}

export async function POST(req: Request) {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;
  try {
    const body = await req.json();
    if (body.kind === 'doc') {
      const doc = await createFastTrackDoc(body, auth.user);
      return NextResponse.json({ ok: true, doc }, { status: 201 });
    }
    const job = await createFastTrackJob(body, auth.user);
    return NextResponse.json({ ok: true, job }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Fast-Track create failed' }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as {
      id: string;
      stage_code?: string;
      stageCode?: string;
      cash_status?: string;
      cashStatus?: string;
      notes?: string;
    };
    const db = await getSupabaseAdmin();
    const { data: existing } = await db
      .from('privacy_fast_track_jobs')
      .select('id,private_to_owner_id')
      .eq('id', body.id)
      .maybeSingle();
    if (!existing) {
      return NextResponse.json({ error: 'Fast-Track job not found' }, { status: 404 });
    }
    if (existing.private_to_owner_id && existing.private_to_owner_id !== auth.user.id) {
      return NextResponse.json(
        { error: 'OWNER_PRIVATE_LOCK: Strictly locked to the creating Co-Owner.' },
        { status: 403 },
      );
    }

    const nextStage = body.stage_code || body.stageCode;
    const nextCash = body.cash_status || body.cashStatus;
    if (nextStage && !VALID_STAGES.has(nextStage)) {
      return NextResponse.json({ error: 'Invalid stage_code value.' }, { status: 400 });
    }
    if (nextCash && !VALID_CASH_STATUSES.has(nextCash)) {
      return NextResponse.json({ error: 'Invalid cash_status value.' }, { status: 400 });
    }
    const { data, error } = await db
      .from('privacy_fast_track_jobs')
      .update({
        ...(nextStage ? { stage_code: nextStage } : {}),
        ...(nextCash ? { cash_status: nextCash } : {}),
        ...(body.notes !== undefined ? { notes: clampString(body.notes, 4000) } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', body.id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(auth.user, 'privacy_fast_track_jobs', body.id, 'FAST_TRACK_UPDATED', {
      stageCode: nextStage ?? null,
      cashStatus: nextCash ?? null,
      privateToMeOnly: Boolean(existing.private_to_owner_id),
    });
    return NextResponse.json({ ok: true, job: data });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Fast-Track update failed' }, { status: 400 });
  }
}
