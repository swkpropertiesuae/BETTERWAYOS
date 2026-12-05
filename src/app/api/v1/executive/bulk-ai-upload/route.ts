import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/auth/session';
import { parseBulkLeadText } from '@/lib/ai/bulk-parser';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { createFastTrackJob } from '@/lib/executive/service';
import { logAudit } from '@/lib/auth/approvals';
import { clampString } from '@/lib/security/guards';

const VALID_TARGETS = new Set(['vault', 'leads', 'fast_track']);

export async function POST(req: Request) {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;

  try {
    const body = (await req.json()) as {
      rawText?: string;
      target?: 'vault' | 'leads' | 'fast_track';
      sourceLabel?: string;
      assignTo?: string;
    };
    const rawText = typeof body.rawText === 'string' ? body.rawText : '';
    if (!rawText.trim()) {
      return NextResponse.json({ error: 'rawText is required.' }, { status: 400 });
    }
    if (rawText.length > 200_000) {
      return NextResponse.json({ error: 'Input exceeds 200KB maximum per bulk intake batch.' }, { status: 413 });
    }
    const target = body.target && VALID_TARGETS.has(body.target) ? body.target : 'leads';

    const db = await getSupabaseAdmin();
    const todayDubai = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
    let existingPhones: string[] = [];
    if (target === 'fast_track') {
      const { data: existingFt } = await db
        .from('privacy_fast_track_jobs')
        .select('client_phone')
        .or(`private_to_owner_id.is.null,private_to_owner_id.eq.${auth.user.id}`)
        .limit(2000);
      existingPhones = (existingFt ?? []).map((r) => String(r.client_phone || ''));
    } else if (target === 'vault') {
      const { data: existingVault } = await db.from('vault_leads').select('raw_phone').limit(2000);
      existingPhones = (existingVault ?? []).map((r) => String(r.raw_phone || ''));
    } else {
      const { data: existingLeads } = await db
        .from('leads')
        .select('contact_phone')
        .eq('deleted_soft', false)
        .limit(2000);
      existingPhones = (existingLeads ?? []).map((r) => String(r.contact_phone || ''));
    }

    const parsed = parseBulkLeadText(rawText, existingPhones);
    const items = parsed.items.slice(0, 500);
    let inserted = 0;

    for (const item of items) {
      if (target === 'fast_track') {
        await createFastTrackJob(
          {
            clientName: item.contactName,
            clientPhone: item.contactPhone,
            clientEmail: item.contactEmail,
            communityFreeform: item.community,
            propertySummary: item.projectName || item.community,
            propertyPriceAed: item.propertyPriceAed,
            loanAmountAed: Math.round(item.propertyPriceAed * 0.8),
            expectedFeeAed: Math.round(item.propertyPriceAed * 0.8 * 0.0085),
            urgency: 'IMMEDIATE_CASH',
            notes: item.notes,
          },
          auth.user,
        );
        inserted += 1;
      } else if (target === 'vault') {
        const { error } = await db.from('vault_leads').insert({
          client_name: item.contactName,
          raw_phone: item.contactPhone,
          community: item.community,
          project_name: item.projectName,
          property_price_aed: item.propertyPriceAed,
          source_label: clampString(body.sourceLabel || `${auth.user.name} Bulk Intake`, 120),
          assigned_to: body.assignTo || null,
          progress_status: body.assignTo ? 'Assigned' : 'Unassigned',
          notes: item.notes,
          created_by: auth.user.id,
        });
        if (!error) inserted += 1;
      } else {
        const ref = `BW-AI-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const { error } = await db.from('leads').insert({
          reference_code: ref,
          received_date_dubai: todayDubai,
          contact_name: item.contactName,
          contact_phone: item.contactPhone,
          contact_email: item.contactEmail,
          community: item.community,
          property_price_aed: item.propertyPriceAed,
          source_channel: clampString(body.sourceLabel || 'Owner Bulk Intake', 120),
          assigned_to: body.assignTo || 'USR-07',
          notes: item.notes,
        });
        if (!error) inserted += 1;
      }
    }

    await logAudit(auth.user, target === 'fast_track' ? 'privacy_fast_track_jobs' : target === 'vault' ? 'vault_leads' : 'leads', `BULK-${Date.now()}`, 'OWNER_BULK_INTAKE', {
      target,
      inserted,
      duplicatesSkipped: parsed.duplicatesSkipped,
    });

    return NextResponse.json({
      ok: true,
      inserted,
      duplicatesSkipped: parsed.duplicatesSkipped,
      skippedLines: parsed.skippedLines,
      preview: items.slice(0, 15),
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Bulk intake failed' }, { status: 400 });
  }
}
