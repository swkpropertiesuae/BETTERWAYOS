import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { ingestDailyEnquiry } from '@/lib/pipeline/service';
import { logAudit } from '@/lib/auth/approvals';
import {
  listWebsiteFormSubmissions,
  listWebsiteLiveChats,
  pingAndSyncWebsite,
  readWebsiteSyncConfig,
  saveWebsiteSyncConfig,
  storeWebsiteFormSubmission,
  storeWebsiteLiveChatMessage,
  updateWebsiteFormStatus,
  type WebsiteFormStatus,
} from '@/lib/cms/website-forms';

import { maskPhoneForRole } from '@/lib/auth/masking';
import {
  buildHardMaskedVaultName,
  buildVaultPhoneIndex,
  canUserAccessVaultLead,
  isVaultPrivilegedUser,
  matchPhoneInVaultIndex,
  VAULT_HARD_MASK_PHONE,
} from '@/lib/vault/lead-vault';

const STUDIO_ROLES = new Set(['OWNER', 'IT_MARKETING', 'OFFICE_ADMIN', 'TEAM_MANAGER', 'OPERATIONS_MANAGER']);
const VALID_STATUSES = new Set<WebsiteFormStatus>(['New', 'Contacted', 'Qualified', 'Converted', 'Archived']);

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!STUDIO_ROLES.has(auth.user.role)) {
    return NextResponse.json({ error: 'FORBIDDEN: Website forms sync is restricted to authorised staff.' }, { status: 403 });
  }

  const vaultPrivileged = isVaultPrivilegedUser(auth.user);
  let vaultIdx: Awaited<ReturnType<typeof buildVaultPhoneIndex>> | null = null;
  if (!vaultPrivileged) {
    try {
      vaultIdx = await buildVaultPhoneIndex();
    } catch {
      return NextResponse.json({ error: 'Vault shield unavailable. Please retry.' }, { status: 503 });
    }
  }

  const db = await getSupabaseAdmin();
  const [config, forms, chats, websiteLeadsRes] = await Promise.all([
    readWebsiteSyncConfig(),
    listWebsiteFormSubmissions(500),
    listWebsiteLiveChats(200),
    db
      .from('leads')
      .select('id,reference_code,received_date_dubai,contact_name,contact_phone,contact_email,residency,goal,property_price_aed,community,source_channel,source_page,campaign_utm,status,created_at,users(name)')
      .or('source_channel.ilike.%web%,source_channel.ilike.%partner%,source_page.neq.')
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  const safeForms = forms
    .map((f) => {
      if (vaultIdx) {
        const vHit = matchPhoneInVaultIndex(vaultIdx, f.contactPhone);
        if (vHit) {
          if (!canUserAccessVaultLead(vHit, auth.user)) return null;
          return {
            ...f,
            contactName: buildHardMaskedVaultName(vHit),
            contactPhone: VAULT_HARD_MASK_PHONE,
            contactEmail: '••••••••@••••••',
            notes: 'Protected · Vault Locked',
          };
        }
      }
      return auth.user.isOwner
        ? f
        : {
            ...f,
            contactPhone: maskPhoneForRole(f.contactPhone, auth.user, false),
          };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const safeChats = chats
    .map((c) => {
      if (vaultIdx && c.visitorPhone) {
        const vHit = matchPhoneInVaultIndex(vaultIdx, c.visitorPhone);
        if (vHit) {
          if (!canUserAccessVaultLead(vHit, auth.user)) return null;
          return {
            ...c,
            visitorName: buildHardMaskedVaultName(vHit),
            visitorPhone: VAULT_HARD_MASK_PHONE,
            visitorEmail: '••••••••@••••••',
          };
        }
      }
      return auth.user.isOwner
        ? c
        : {
            ...c,
            visitorPhone: c.visitorPhone ? maskPhoneForRole(c.visitorPhone, auth.user, false) : c.visitorPhone,
          };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const safeWebsiteLeads = (websiteLeadsRes.data ?? [])
    .map((lead) => {
      const { contact_phone: rawPhone, ...rest } = lead as Record<string, unknown>;
      if (vaultIdx && rawPhone) {
        const vHit = matchPhoneInVaultIndex(vaultIdx, String(rawPhone));
        if (vHit) {
          if (!canUserAccessVaultLead(vHit, auth.user)) return null;
          return {
            ...rest,
            contact_name: buildHardMaskedVaultName(vHit),
            contact_email: '••••••••@••••••',
          };
        }
      }
      return rest;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return NextResponse.json({
    config,
    forms: safeForms,
    chats: safeChats,
    websiteLeads: safeWebsiteLeads,
    envStatus: {
      hmacConfigured: Boolean(process.env.BW_INTAKE_HMAC_SECRET?.trim()),
      cmsRevalidateConfigured: Boolean(
        process.env.BW_CMS_REVALIDATE_SECRET?.trim() || process.env.BW_INTAKE_HMAC_SECRET?.trim(),
      ),
      websiteUrlEnv: process.env.BW_WEBSITE_URL?.trim() || null,
    },
  });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!STUDIO_ROLES.has(auth.user.role)) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action ?? '');

    if (action === 'sync' || action === 'ping') {
      const result = await pingAndSyncWebsite(auth.user.id, { revalidateCms: body.revalidateCms === true });
      await logAudit(auth.user, 'website_sync', 'betterwaymortgages', 'WEBSITE_SYNC_PING', {
        websiteUrl: result.config.websiteUrl,
        reachable: result.health.reachable,
        cmsConnected: result.health.cmsConnected,
      }).catch(() => {});
      return NextResponse.json({ ok: true, ...result });
    }

    if (action === 'save_config') {
      if (auth.user.role !== 'OWNER' && auth.user.role !== 'IT_MARKETING' && auth.user.role !== 'OFFICE_ADMIN') {
        return NextResponse.json({ error: 'Only Owners, IT/Marketing or Office Admin can update website sync settings.' }, { status: 403 });
      }
      const config = await saveWebsiteSyncConfig(
        {
          websiteUrl: typeof body.websiteUrl === 'string' ? body.websiteUrl : undefined,
          autoSyncEnabled: typeof body.autoSyncEnabled === 'boolean' ? body.autoSyncEnabled : undefined,
          syncIntervalSec: typeof body.syncIntervalSec === 'number' ? body.syncIntervalSec : undefined,
        },
        auth.user.id,
      );
      return NextResponse.json({ ok: true, config });
    }

    if (action === 'update_status') {
      const id = String(body.id ?? '');
      const status = String(body.status ?? '') as WebsiteFormStatus;
      if (!id || !VALID_STATUSES.has(status)) {
        return NextResponse.json({ error: 'Valid id and status are required.' }, { status: 400 });
      }
      const updated = await updateWebsiteFormStatus(id, status, auth.user.id);
      if (!updated) return NextResponse.json({ error: 'Form submission not found.' }, { status: 404 });
      const safeSubmission = auth.user.isOwner
        ? updated
        : { ...updated, contactPhone: maskPhoneForRole(updated.contactPhone, auth.user, false) };
      return NextResponse.json({ ok: true, submission: safeSubmission });
    }

    if (action === 'reply_chat') {
      const sessionId = String(body.sessionId ?? '').trim();
      const message = String(body.message ?? '').trim();
      if (!sessionId || !message) {
        return NextResponse.json({ error: 'sessionId and message are required.' }, { status: 400 });
      }
      const session = await storeWebsiteLiveChatMessage({
        sessionId,
        visitorName: 'Website Visitor',
        locale: 'en',
        page: '/',
        message,
        sender: 'advisor',
        updatedBy: auth.user.id,
      });
      const safeSession = auth.user.isOwner
        ? session
        : {
            ...session,
            visitorPhone: session.visitorPhone ? maskPhoneForRole(session.visitorPhone, auth.user, false) : session.visitorPhone,
          };
      return NextResponse.json({ ok: true, session: safeSession });
    }

    if (action === 'ingest_manual_test') {
      const contactName = String(body.contactName ?? 'Website Test Borrower').trim().slice(0, 120);
      const contactPhone = String(body.contactPhone ?? '+971 50 555 0199').trim().slice(0, 40);
      const contactEmail = String(body.contactEmail ?? 'enquiry@betterwaymortgages.com').trim().slice(0, 160);
      const formId = String(body.formId ?? 'website-qualifier-test').trim().slice(0, 64);
      const sourcePage = String(body.sourcePage ?? '/get-started').trim().slice(0, 160);
      const propertyPriceAed = Number(body.propertyPriceAed ?? 2_800_000) || 2_800_000;

      const lead = await ingestDailyEnquiry({
        contactName,
        contactPhone,
        contactEmail,
        residency: 'Expat resident',
        goal: 'New Mortgage Pre-Approval',
        propertyPriceAed,
        downPaymentPct: 20,
        monthlyIncomeAed: 52_000,
        community: 'Dubai Hills Estate',
        sourceChannel: 'betterway-web',
        sourcePage,
        notes: `[Verified Website Sync Test · ${formId}] Logged via Betterway OS Website Connector`,
      });

      const submission = await storeWebsiteFormSubmission(
        {
          leadId: lead.id,
          referenceCode: lead.reference_code,
          formId,
          source: 'betterway-web',
          sourcePage,
          pageTitle: 'Get Started — Betterway Mortgages',
          contactName,
          contactPhone,
          contactEmail,
          residency: 'Expat resident',
          goal: 'New Mortgage Pre-Approval',
          community: 'Dubai Hills Estate',
          propertyPriceAed,
          monthlyIncomeAed: 52_000,
          downPaymentPct: 20,
          consent: true,
          assignedAdvisorName: auth.user.name,
          receivedAt: new Date().toISOString(),
        },
        auth.user.id,
      );

      const safeSubmission = auth.user.isOwner
        ? submission
        : { ...submission, contactPhone: maskPhoneForRole(submission.contactPhone, auth.user, false) };
      return NextResponse.json({ ok: true, leadId: lead.id, submission: safeSubmission }, { status: 201 });
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Sync error' }, { status: 400 });
  }
}
