import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';
import { maskPhoneNumber } from '@/lib/auth/masking';
import { clampString } from '@/lib/security/guards';

const ALLOWED_ENTITY_TYPES = new Set(['lead', 'vault_lead', 'case']);
const ALLOWED_CHANNELS = new Set(['Call', 'WhatsApp', 'Unmask']);

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (getCapabilitiesForRole(auth.user.role).pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'PDPL_DENIED: Your role cannot unmask client phone numbers.' }, { status: 403 });
  }
  try {
    const body = (await req.json()) as {
      entityType?: string;
      entityId?: string;
      channel?: string;
      notes?: string;
    };
    const entityType = String(body.entityType || '');
    const entityId = clampString(body.entityId, 80);
    const channel = body.channel && ALLOWED_CHANNELS.has(body.channel) ? body.channel : 'Unmask';

    if (!ALLOWED_ENTITY_TYPES.has(entityType) || !entityId) {
      return NextResponse.json({ error: 'Valid entityType (lead | vault_lead | case) and entityId are required.' }, { status: 400 });
    }

    const db = await getSupabaseAdmin();
    let phone = '';
    let contactName = '';
    let assignedTo: string | null = null;

    if (entityType === 'lead') {
      const { data } = await db.from('leads').select('contact_name,contact_phone,assigned_to').eq('id', entityId).single();
      if (!data) return NextResponse.json({ error: 'Lead not found' }, { status: 404 });
      phone = data.contact_phone;
      contactName = data.contact_name;
      assignedTo = data.assigned_to;
    } else if (entityType === 'vault_lead') {
      const { data } = await db.from('vault_leads').select('client_name,raw_phone,assigned_to').eq('id', entityId).single();
      if (!data) return NextResponse.json({ error: 'Vault lead not found' }, { status: 404 });
      phone = data.raw_phone;
      contactName = data.client_name;
      assignedTo = data.assigned_to;
    } else {
      const { data } = await db.from('mortgage_cases').select('borrower_name,borrower_phone,advisor_id').eq('id', entityId).single();
      if (!data) return NextResponse.json({ error: 'Case not found' }, { status: 404 });
      phone = data.borrower_phone;
      contactName = data.borrower_name;
      assignedTo = data.advisor_id;
    }

    if (auth.user.role === 'ADVISOR' && assignedTo !== auth.user.id) {
      return NextResponse.json({ error: 'PDPL_DENIED: You may only access phone numbers for your own assigned clients.' }, { status: 403 });
    }

    await db.from('call_logs').insert({
      user_id: auth.user.id,
      entity_type: entityType,
      entity_id: entityId,
      contact_name: contactName,
      masked_phone: maskPhoneNumber(phone),
      channel,
      outcome: 'Logged',
      notes: clampString(body.notes || `PDPL audited ${channel}`, 500),
    });

    await logAudit(auth.user, entityType, entityId, `PDPL_PHONE_${channel.toUpperCase()}`, {
      masked: maskPhoneNumber(phone),
    });

    const cleanDigits = phone.replace(/\D/g, '');
    return NextResponse.json({
      ok: true,
      phone,
      whatsappUrl: cleanDigits ? `https://wa.me/${cleanDigits}` : null,
      telUrl: cleanDigits ? `tel:+${cleanDigits}` : null,
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unmask failed' }, { status: 400 });
  }
}
