import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { createOwnerApproval, logAudit } from '@/lib/auth/approvals';
import {
  createSocialCampaign,
  getPublicCmsPayload,
  triggerWebsiteRevalidate,
  upsertWebsiteBankRate,
  upsertWebsiteBanner,
  upsertWebsiteOffer,
} from '@/lib/cms/service';

import { writeSetting } from '@/lib/office/store';

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (
    auth.user.role !== 'OWNER' &&
    auth.user.role !== 'IT_MARKETING' &&
    auth.user.role !== 'OFFICE_ADMIN'
  ) {
    return NextResponse.json({ error: 'FORBIDDEN: Website & Social Studio is restricted to Owners, IT/Marketing & Admin.' }, { status: 403 });
  }
  const db = await getSupabaseAdmin();

  const [offersRes, bannersRes, ratesRes, teamRes, campaignsRes, publicPreview] = await Promise.all([
    db.from('website_offers').select('*').order('sort_order', { ascending: true }),
    db.from('website_banners').select('*').order('updated_at', { ascending: false }),
    db.from('website_bank_rates').select('*').order('rate_pct', { ascending: true }),
    db.from('website_team_sync').select('*').order('sort_order', { ascending: true }),
    db.from('social_campaigns').select('*').order('created_at', { ascending: false }).limit(50),
    getPublicCmsPayload(),
  ]);

  return NextResponse.json({
    offers: offersRes.data ?? [],
    banners: bannersRes.data ?? [],
    rates: ratesRes.data ?? [],
    team: teamRes.data ?? [],
    campaigns: campaignsRes.data ?? [],
    publicPreview,
    canPublishDirect: auth.user.role === 'OWNER' || auth.user.role === 'IT_MARKETING',
  });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (
    auth.user.role !== 'OWNER' &&
    auth.user.role !== 'IT_MARKETING' &&
    auth.user.role !== 'OFFICE_ADMIN'
  ) {
    return NextResponse.json({ error: 'Website & Social Studio publishing is restricted to Owners, IT/Marketing & Admin' }, { status: 403 });
  }

  try {
    const body = await req.json();

    // Office Admin cannot publish directly to betterwaymortgages.ae — route through 1-of-2 Owner approval!
    if (auth.user.role === 'OFFICE_ADMIN' && body.kind !== 'campaign') {
      if (!['offer', 'banner', 'rate', 'revalidate'].includes(String(body.kind))) {
        return NextResponse.json({ error: 'Unknown website studio action' }, { status: 400 });
      }
      const refTable =
        body.kind === 'banner'
          ? 'website_banners'
          : body.kind === 'rate'
            ? 'website_bank_rates'
            : 'website_offers';
      const refId = String(
        body.offer?.id ||
          body.offer?.slug ||
          body.banner?.id ||
          body.banner?.placement ||
          body.rate?.id ||
          body.rate?.bank_key ||
          `WEBSITE-${crypto.randomUUID().slice(0, 8)}`,
      );
      const approval = await createOwnerApproval({
        approvalKind: 'WEBSITE_PUBLISH',
        referenceTable: refTable,
        referenceId: refId,
        title: `Website Publish Request (${String(body.kind).toUpperCase()})`,
        summary: `${auth.user.name} proposed a live website update (${JSON.stringify(body).slice(0, 220)}). Requires 1-of-2 Owner approval.`,
        requestedBy: auth.user.id,
      });
      await writeSetting(
        `website:publish_proposal:${approval.id}`,
        {
          kind: body.kind,
          offer: body.offer ?? null,
          banner: body.banner ?? null,
          rate: body.rate ?? null,
          requestedBy: auth.user.id,
          createdAt: new Date().toISOString(),
        },
        auth.user.id,
      );
      return NextResponse.json({ ok: true, mode: 'QUEUED_FOR_OWNER_APPROVAL', approval }, { status: 202 });
    }

    if (body.kind === 'revalidate') {
      const res = await triggerWebsiteRevalidate();
      await logAudit(auth.user, 'website_offers', 'revalidate', 'WEBSITE_REVALIDATED', { triggered: res.triggered });
      return NextResponse.json({ ok: true, revalidate: res });
    }
    if (body.kind === 'offer') {
      const res = await upsertWebsiteOffer(body.offer, auth.user);
      await logAudit(auth.user, 'website_offers', res.offer.id, 'WEBSITE_OFFER_PUBLISHED', { slug: res.offer.slug });
      return NextResponse.json({ ok: true, ...res }, { status: 201 });
    }
    if (body.kind === 'banner') {
      const res = await upsertWebsiteBanner(body.banner, auth.user);
      await logAudit(auth.user, 'website_banners', res.banner.id, 'WEBSITE_BANNER_PUBLISHED', { placement: res.banner.placement });
      return NextResponse.json({ ok: true, ...res }, { status: 201 });
    }
    if (body.kind === 'rate') {
      const res = await upsertWebsiteBankRate(body.rate, auth.user);
      await logAudit(auth.user, 'website_bank_rates', res.rate.id, 'WEBSITE_RATE_PUBLISHED', { bankKey: res.rate.bank_key });
      return NextResponse.json({ ok: true, ...res }, { status: 201 });
    }
    if (body.kind === 'campaign') {
      const campaign = await createSocialCampaign(body.campaign, auth.user);
      await logAudit(auth.user, 'social_campaigns', campaign.id, 'SOCIAL_CAMPAIGN_CREATED', { platform: campaign.platform });
      return NextResponse.json({ ok: true, campaign }, { status: 201 });
    }
    return NextResponse.json({ error: 'Unknown website studio action' }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Website studio error' }, { status: 400 });
  }
}
