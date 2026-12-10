import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';
import { maskPhoneNumber } from '@/lib/auth/masking';
import { checkRateLimit, clampString } from '@/lib/security/guards';
import { findVaultLeadByPhone, isVaultPrivilegedUser } from '@/lib/vault/lead-vault';

const ALLOWED_ENTITY_TYPES = new Set(['lead', 'vault_lead', 'case']);
const ALLOWED_CHANNELS = new Set(['Call', 'WhatsApp', 'Unmask']);

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const caps = getCapabilitiesForRole(auth.user.role);
  if (caps.pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'PDPL_DENIED: Your role cannot unmask client phone numbers.' }, { status: 403 });
  }
  const rate = checkRateLimit(`crm-unmask:${auth.user.id}`, 60, 10 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'PDPL_RATE_LIMIT: Too many phone reveal requests. Please wait a few minutes.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
    );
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

    // HARDCODED ZERO-LEAK VAULT RULE: Non-Owner / non-Admin staff can NEVER unmask a Vault Lead!
    if (entityType === 'vault_lead' && !isVaultPrivilegedUser(auth.user)) {
      return NextResponse.json(
        {
          error:
            'VAULT_LOCKED: Shared Vault Lead phone numbers and details are permanently masked. Use Inside Blind Call or Blind Messaging instead.',
        },
        { status: 403 },
      );
    }

    const db = await getSupabaseAdmin();
    let phone = '';
    let contactName = '';
    let assignedTo: string | null = null;
    let secondaryOwnerId: string | null = null;

    if (entityType === 'lead') {
      const { data } = await db
        .from('leads')
        .select('contact_name,contact_phone,assigned_to')
        .eq('id', entityId)
        .eq('deleted_soft', false)
        .maybeSingle();
      if (data) {
        phone = data.contact_phone;
        contactName = data.contact_name;
        assignedTo = data.assigned_to;
      } else {
        const { data: ulRow } = await db
          .from('app_settings')
          .select('value')
          .eq('key', `bw_unified_lead:${entityId}`)
          .maybeSingle();
        const ul = (ulRow?.value ?? null) as {
          contact_name?: string;
          contact_phone?: string;
          assigned_to?: string;
          created_by_user_id?: string;
          fullName?: string;
          phone?: string;
          ownerAdvisorId?: string;
          createdByUserId?: string;
        } | null;
        const resolvedPhone = ul?.contact_phone || ul?.phone || '';
        if (!ul || !resolvedPhone) return NextResponse.json({ error: 'Lead not found' }, { status: 404 });
        phone = resolvedPhone;
        contactName = ul.contact_name || ul.fullName || 'Client';
        assignedTo = ul.assigned_to ?? ul.ownerAdvisorId ?? null;
        secondaryOwnerId = ul.created_by_user_id ?? ul.createdByUserId ?? null;
      }
    } else if (entityType === 'vault_lead') {
      const { data } = await db.from('vault_leads').select('client_name,raw_phone,assigned_to').eq('id', entityId).maybeSingle();
      if (!data) return NextResponse.json({ error: 'Vault lead not found' }, { status: 404 });
      phone = data.raw_phone;
      contactName = data.client_name;
      assignedTo = data.assigned_to;
    } else {
      const { data } = await db
        .from('mortgage_cases')
        .select('borrower_name,borrower_phone,advisor_id')
        .eq('id', entityId)
        .eq('deleted_soft', false)
        .maybeSingle();
      if (data) {
        phone = data.borrower_phone;
        contactName = data.borrower_name;
        assignedTo = data.advisor_id;
      } else {
        const { data: loginRow } = await db
          .from('app_settings')
          .select('value')
          .eq('key', `case_login:${entityId}`)
          .maybeSingle();
        const lg = (loginRow?.value ?? null) as {
          createdByUserId?: string;
          mainApplicant?: { fullName?: string; phone?: string };
        } | null;
        if (!lg?.mainApplicant?.phone) return NextResponse.json({ error: 'Case not found' }, { status: 404 });
        phone = lg.mainApplicant.phone;
        contactName = lg.mainApplicant.fullName || 'Borrower';
        assignedTo = lg.createdByUserId ?? null;
      }
    }

    // Enforce record ownership BEFORE Vault lookup so unowned records never act as a Vault existence oracle.
    if (caps.pipelineScope === 'OWN' && assignedTo !== auth.user.id && secondaryOwnerId !== auth.user.id) {
      return NextResponse.json({ error: 'PDPL_DENIED: You may only access phone numbers for your own assigned clients.' }, { status: 403 });
    }

    // CROSS-TABLE VAULT SHIELD: Even if queried via `lead` or `case`, block unmasking if this phone is locked in the Lead Vault!
    if (!isVaultPrivilegedUser(auth.user)) {
      let vaultMatch = null;
      try {
        vaultMatch = await findVaultLeadByPhone(phone);
      } catch {
        return NextResponse.json(
          { error: 'VAULT_SHIELD_UNAVAILABLE: Unable to verify Confidential Lead Vault status. Unmask blocked.' },
          { status: 503 },
        );
      }
      if (vaultMatch) {
        return NextResponse.json(
          {
            error:
              'VAULT_LOCKED: This contact is protected inside the Confidential Lead Vault and cannot be unmasked.',
          },
          { status: 403 },
        );
      }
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

    let cleanDigits = String(phone || '').replace(/\D/g, '');
    if (cleanDigits.startsWith('00')) cleanDigits = cleanDigits.slice(2);
    else if (cleanDigits.length === 10 && cleanDigits.startsWith('05')) cleanDigits = `971${cleanDigits.slice(1)}`;
    else if (cleanDigits.length === 9 && cleanDigits.startsWith('5')) cleanDigits = `971${cleanDigits}`;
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
