import crypto from 'node:crypto';
import type { SessionUser } from '@/lib/domain/types';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { PIPELINE_STAGES } from '@/lib/domain/workflow';
import { findCaseLoginByRefId } from '@/lib/case-logins/store';
import {
  clampString,
  isAllowedUploadFileName,
  parseFiniteNumber,
  sanitizeSafeHref,
} from '@/lib/security/guards';

function sanitizePublicText(val: unknown): string {
  return String(val ?? '')
    .replace(/swk(?:\s*properties(?:\s*llc)?)?/gi, 'Betterway')
    .trim();
}

function sanitizeDeep<T>(value: T): T {
  if (typeof value === 'string') return sanitizePublicText(value) as T;
  if (Array.isArray(value)) return value.map((v) => sanitizeDeep(v)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = sanitizeDeep(v);
    }
    return out as T;
  }
  return value;
}

export function getCmsWebhookSecret(): string {
  const s = process.env.BW_CMS_REVALIDATE_SECRET?.trim() || process.env.BW_INTAKE_HMAC_SECRET?.trim();
  if (s) return s;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CRITICAL_CONFIG: BW_CMS_REVALIDATE_SECRET or BW_INTAKE_HMAC_SECRET must be set in production.');
  }
  return 'betterway-dev-cms-secret';
}

export function signCmsWebhookBody(rawBody: string): string {
  const sig = crypto.createHmac('sha256', getCmsWebhookSecret()).update(rawBody).digest('hex');
  return `sha256=${sig}`;
}

export function verifyCmsWebhookSignature(rawBody: string, headerSig: string | null): boolean {
  if (!headerSig) return false;
  const expected = signCmsWebhookBody(rawBody);
  const a = Buffer.from(headerSig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function triggerWebsiteRevalidate(tag = 'betterway-cms'): Promise<{ triggered: boolean; status?: number }> {
  const base = (process.env.BW_WEBSITE_URL || '').trim().replace(/\/$/, '');
  if (!base || base.includes('example.com')) {
    return { triggered: false };
  }
  const body = JSON.stringify({ tag, updatedAt: new Date().toISOString() });
  try {
    const res = await fetch(`${base}/api/cms/revalidate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-betterway-signature': signCmsWebhookBody(body),
      },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    });
    return { triggered: res.ok, status: res.status };
  } catch {
    return { triggered: false };
  }
}

export async function getPublicCmsPayload() {
  const db = await getSupabaseAdmin();
  const [offersRes, bannersRes, ratesRes, teamRes, liveSnapRow] = await Promise.all([
    db.from('website_offers').select('*').eq('published', true).order('sort_order', { ascending: true }),
    db.from('website_banners').select('*').eq('active', true).order('updated_at', { ascending: false }),
    db.from('website_bank_rates').select('*').eq('published', true).order('rate_pct', { ascending: true }),
    db.from('website_team_sync').select('*').eq('published', true).order('sort_order', { ascending: true }),
    db.from('app_settings').select('value').eq('key', 'live_market_rates_history_v1').maybeSingle(),
  ]);

  const liveHistory = Array.isArray(liveSnapRow.data?.value) ? liveSnapRow.data.value : [];
  const latestSnap = liveHistory[0] as {
    version?: number;
    effectiveFromIso?: string;
    source?: string;
    eibor?: {
      asOfDate?: string;
      valueDate?: string;
      baseRatePct?: number;
      overnight?: number;
      oneWeek?: number;
      oneMonth?: number;
      threeMonth?: number;
      sixMonth?: number;
      oneYear?: number;
    };
  } | undefined;

  const hasNewerOrEqualStoredEibor =
    Boolean(latestSnap?.eibor) &&
    (!latestSnap?.eibor?.asOfDate || latestSnap.eibor.asOfDate >= EIBOR_SNAPSHOT.asOfDate);

  const liveEibor =
    hasNewerOrEqualStoredEibor && latestSnap?.eibor
      ? {
          ...EIBOR_SNAPSHOT,
          asOfDate: latestSnap.eibor.asOfDate || EIBOR_SNAPSHOT.asOfDate,
          valueDate: latestSnap.eibor.valueDate || EIBOR_SNAPSHOT.valueDate,
          baseRatePct: latestSnap.eibor.baseRatePct ?? EIBOR_SNAPSHOT.baseRatePct,
          latest: {
            ...EIBOR_SNAPSHOT.latest,
            overnight: latestSnap.eibor.overnight ?? EIBOR_SNAPSHOT.latest.overnight,
            oneWeek: latestSnap.eibor.oneWeek ?? EIBOR_SNAPSHOT.latest.oneWeek,
            oneMonth: latestSnap.eibor.oneMonth ?? EIBOR_SNAPSHOT.latest.oneMonth,
            threeMonth: latestSnap.eibor.threeMonth ?? EIBOR_SNAPSHOT.latest.threeMonth,
            sixMonth: latestSnap.eibor.sixMonth ?? EIBOR_SNAPSHOT.latest.sixMonth,
            oneYear: latestSnap.eibor.oneYear ?? EIBOR_SNAPSHOT.latest.oneYear,
          },
          snapshotVersion: latestSnap.version ?? 1,
          syncedSource: latestSnap.source || EIBOR_SNAPSHOT.source,
        }
      : {
          ...EIBOR_SNAPSHOT,
          snapshotVersion: latestSnap?.version ?? 1,
          syncedSource: EIBOR_SNAPSHOT.source,
        };

  return sanitizeDeep({
    brand: 'Betterway Mortgages LLC',
    office: 'Office 603, B1, Abdulla Ali Hamad Saeed Bu Haleeba Building, Umm Hurair 2, Dubai, UAE',
    syncedAt: new Date().toISOString(),
    eibor: liveEibor,
    offers: (offersRes.data ?? []).map((o) => ({
      id: o.id,
      slug: o.slug,
      tab: o.tab_label,
      badge: o.badge,
      title: o.headline,
      summary: o.summary,
      highlights: Array.isArray(o.highlights) ? o.highlights : [],
      bankKey: o.bank_key,
      rateBadge: o.rate_badge,
      ctaHref: o.cta_href,
      ctaLabel: o.cta_label,
      spotlight: Boolean(o.spotlight),
    })),
    banners: (bannersRes.data ?? []).map((b) => ({
      id: b.id,
      placement: b.placement,
      badge: b.badge,
      message: b.message,
      ctaLabel: b.cta_label,
      ctaHref: b.cta_href,
    })),
    rates: (ratesRes.data ?? []).map((r) => ({
      id: r.id,
      bankKey: r.bank_key,
      bankName: r.bank_name,
      productName: r.product_name,
      ratePct: Number(r.rate_pct),
      fixedYears: Number(r.fixed_years),
      revertMarginPct: Number(r.revert_margin_pct),
      maxLtvPct: Number(r.max_ltv_pct),
      islamic: Boolean(r.islamic),
      featured: Boolean(r.featured),
      verifiedAt: r.verified_at,
    })),
    team: (teamRes.data ?? []).map((t) => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
      nameAr: t.name_ar,
      designation: t.designation,
      department: t.department,
      category: t.category,
      email: t.email,
      portraitUrl: t.portrait_url,
      summary: t.summary,
      specialties: Array.isArray(t.specialties) ? t.specialties : [],
    })),
  });
}

export async function upsertWebsiteOffer(
  input: {
    id?: string;
    slug: string;
    tab_label: string;
    badge: string;
    headline: string;
    summary: string;
    highlights: string[];
    bank_key?: string;
    rate_badge?: string;
    cta_href?: string;
    cta_label?: string;
    spotlight?: boolean;
    published?: boolean;
    sort_order?: number;
  },
  actor: SessionUser,
) {
  const db = await getSupabaseAdmin();
  const id = input.id || `OFF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const cleanRow = {
    id,
    slug: sanitizePublicText(input.slug).toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 80),
    tab_label: clampString(sanitizePublicText(input.tab_label), 80),
    badge: clampString(sanitizePublicText(input.badge), 80),
    headline: clampString(sanitizePublicText(input.headline), 180),
    summary: clampString(sanitizePublicText(input.summary), 600),
    highlights: (input.highlights || []).slice(0, 10).map((h) => clampString(sanitizePublicText(h), 180)).filter(Boolean),
    bank_key: clampString(input.bank_key || 'emirates-nbd', 40),
    rate_badge: clampString(sanitizePublicText(input.rate_badge || '3.89% Fixed'), 60),
    cta_href: sanitizeSafeHref(input.cta_href, '/get-started'),
    cta_label: clampString(sanitizePublicText(input.cta_label || 'Check Eligibility'), 80),
    spotlight: Boolean(input.spotlight),
    published: input.published !== false,
    sort_order: Math.round(parseFiniteNumber(input.sort_order, { fallback: 10, min: 0, max: 999 })),
    updated_by: actor.id,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await db.from('website_offers').upsert(cleanRow, { onConflict: 'id' }).select('*').single();
  if (error || !data) throw new Error(`Offer save failed: ${error?.message}`);

  const revalidate = await triggerWebsiteRevalidate();
  return { offer: data, revalidate };
}

export async function upsertWebsiteBanner(
  input: {
    id?: string;
    placement?: string;
    badge: string;
    message: string;
    cta_label?: string;
    cta_href?: string;
    active?: boolean;
  },
  actor: SessionUser,
) {
  const db = await getSupabaseAdmin();
  const id = input.id || 'BNR-TOP-01';
  const { data, error } = await db
    .from('website_banners')
    .upsert(
      {
        id,
        placement: clampString(input.placement || 'top_bar', 40),
        badge: clampString(sanitizePublicText(input.badge), 80),
        message: clampString(sanitizePublicText(input.message), 300),
        cta_label: clampString(sanitizePublicText(input.cta_label || 'Compare Rates'), 80),
        cta_href: sanitizeSafeHref(input.cta_href, '/hot-offers'),
        active: input.active !== false,
        updated_by: actor.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    )
    .select('*')
    .single();
  if (error || !data) throw new Error(`Banner save failed: ${error?.message}`);
  const revalidate = await triggerWebsiteRevalidate();
  return { banner: data, revalidate };
}

export async function upsertWebsiteBankRate(
  input: {
    id?: string;
    bank_key: string;
    bank_name: string;
    product_name: string;
    rate_pct: number;
    fixed_years?: number;
    revert_margin_pct?: number;
    max_ltv_pct?: number;
    islamic?: boolean;
    featured?: boolean;
    published?: boolean;
  },
  actor: SessionUser,
) {
  const db = await getSupabaseAdmin();
  const id = input.id || `RATE-${input.bank_key.toUpperCase().slice(0, 12)}`;
  const { data, error } = await db
    .from('website_bank_rates')
    .upsert(
      {
        id,
        bank_key: clampString(input.bank_key, 40),
        bank_name: clampString(sanitizePublicText(input.bank_name), 120),
        product_name: clampString(sanitizePublicText(input.product_name), 120),
        rate_pct: parseFiniteNumber(input.rate_pct, { fallback: 3.99, min: 0.1, max: 25 }),
        fixed_years: Math.round(parseFiniteNumber(input.fixed_years, { fallback: 3, min: 0, max: 30 })),
        revert_margin_pct: parseFiniteNumber(input.revert_margin_pct, { fallback: 1.49, min: 0, max: 15 }),
        max_ltv_pct: parseFiniteNumber(input.max_ltv_pct, { fallback: 80, min: 10, max: 95 }),
        islamic: Boolean(input.islamic),
        featured: Boolean(input.featured),
        published: input.published !== false,
        updated_by: actor.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'bank_key' },
    )
    .select('*')
    .single();
  if (error || !data) throw new Error(`Bank rate save failed: ${error?.message}`);
  const revalidate = await triggerWebsiteRevalidate();
  return { rate: data, revalidate };
}

export async function createSocialCampaign(
  input: {
    title: string;
    platform: string;
    campaign_utm: string;
    target_url?: string;
    status?: string;
    budget_aed?: number;
    caption?: string;
  },
  actor: SessionUser,
) {
  const db = await getSupabaseAdmin();
  const { data, error } = await db
    .from('social_campaigns')
    .insert({
      title: clampString(sanitizePublicText(input.title), 160),
      platform: clampString(input.platform || 'Instagram', 40),
      campaign_utm: clampString(input.campaign_utm, 120),
      target_url: sanitizeSafeHref(input.target_url, 'https://betterwaymortgages.ae/hot-offers'),
      status: clampString(input.status || 'Live', 30),
      budget_aed: parseFiniteNumber(input.budget_aed, { fallback: 0, min: 0, max: 50_000_000 }),
      caption: clampString(sanitizePublicText(input.caption || ''), 2000),
      owner_id: actor.id,
    })
    .select('*')
    .single();
  if (error || !data) throw new Error(`Campaign create failed: ${error?.message}`);
  return data;
}

export async function signPortalUploadUrl(input: {
  portalToken: string;
  docType: string;
  docId?: string;
  fileName: string;
}) {
  const token = String(input.portalToken || '').trim();
  if (!token || token.length < 12) {
    throw new Error('INVALID_PORTAL_TOKEN: Valid borrower portal token is required.');
  }

  const db = await getSupabaseAdmin();
  const { data: caseRow } = await db
    .from('mortgage_cases')
    .select('id,case_code,borrower_name')
    .eq('portal_token', token)
    .eq('deleted_soft', false)
    .maybeSingle();

  if (!caseRow) {
    throw new Error('INVALID_PORTAL_TOKEN: Borrower portal session not found.');
  }

  const safeName = String(input.fileName || 'document.pdf')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 80);
  if (!isAllowedUploadFileName(safeName)) {
    throw new Error('UNSUPPORTED_FILE_TYPE: Only PDF, JPG, PNG, WEBP, Excel, CSV, Word, or TXT uploads are permitted.');
  }
  const storagePath = `cases/${caseRow.id}/portal-${Date.now()}-${safeName}`;

  const { data: signed, error } = await db.storage.from('client-vault').createSignedUploadUrl(storagePath);
  if (error || !signed) {
    throw new Error(`Storage upload signing failed: ${error?.message}`);
  }

  const cleanDocId = String(input.docId || '').trim().slice(0, 80);
  const cleanDocHint = String(input.docType || 'Passport').replace(/[(),%*\\_]/g, '').trim().slice(0, 60);
  let allMatches: Array<{ id: string; status?: string | null; doc_name?: string | null; storage_path?: string | null }> = [];

  if (cleanDocId) {
    const { data: exactById } = await db
      .from('case_documents')
      .select('id,status,doc_name,storage_path')
      .eq('case_id', caseRow.id)
      .eq('id', cleanDocId)
      .limit(1);
    allMatches = (exactById ?? []) as typeof allMatches;
  }

  if (allMatches.length === 0 && cleanDocHint.length >= 3) {
    const { data: exactByName } = await db
      .from('case_documents')
      .select('id,status,doc_name,storage_path')
      .eq('case_id', caseRow.id)
      .ilike('doc_name', cleanDocHint)
      .limit(10);
    allMatches = (exactByName ?? []) as typeof allMatches;
    if (allMatches.length === 0) {
      const { data: matchingDocs } = await db
        .from('case_documents')
        .select('id,status,doc_name,storage_path')
        .eq('case_id', caseRow.id)
        .ilike('doc_name', `%${cleanDocHint}%`)
        .limit(20);
      allMatches = (matchingDocs ?? []) as typeof allMatches;
    }
  }

  if (allMatches.length > 0) {
    const mutableMatches = allMatches.filter((d) => String(d.status || '').trim() !== 'Verified');
    if (mutableMatches.length === 0) {
      throw new Error('CONFLICT: This document slot has already been verified by Operations and is locked.');
    }
    const statusPriority = (statusRaw: unknown): number => {
      const s = String(statusRaw || '').trim();
      if (s === 'Pending' || s === 'Rejected') return 0;
      if (s === 'Expired') return 1;
      if (s === 'Uploaded') return 2;
      return 3;
    };
    const bestSlot = [...mutableMatches].sort((a, b) => statusPriority(a.status) - statusPriority(b.status))[0];
    if (bestSlot) {
      // Do NOT delete prevStoragePath before the client PUT succeeds so interrupted uploads never destroy existing files.
      await db
        .from('case_documents')
        .update({ status: 'Uploaded', storage_path: storagePath, file_name: safeName, updated_at: new Date().toISOString() })
        .eq('id', bestSlot.id);
    }
  }

  return {
    caseCode: caseRow.case_code,
    storagePath,
    signedUrl: signed.signedUrl,
    token: signed.token,
  };
}

export async function getPublicCaseStatus(queryRef: string) {
  const ref = String(queryRef || '').trim();
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(ref)) return null;
  const db = await getSupabaseAdmin();

  const selectCols = 'case_code,borrower_name,stage_code,community,property_price_aed,requested_loan_aed,updated_at';
  let { data: c } = await db
    .from('mortgage_cases')
    .select(selectCols)
    .eq('case_code', ref)
    .eq('deleted_soft', false)
    .maybeSingle();

  if (!c) {
    const byToken = await db
      .from('mortgage_cases')
      .select(selectCols)
      .eq('portal_token', ref)
      .eq('deleted_soft', false)
      .maybeSingle();
    c = byToken.data;
  }

  if (!c) {
    const login = await findCaseLoginByRefId(ref);
    if (!login) return null;
    const stageIdx = PIPELINE_STAGES.findIndex((s) => s.code === login.pipelineStage);
    const stage = PIPELINE_STAGES[stageIdx] ?? PIPELINE_STAGES[0];
    return {
      caseCode: login.refId,
      borrowerFirstName: String(login.mainApplicant?.fullName || '').split(' ')[0],
      stageStep: stage.order,
      stageCode: stage.code,
      stageTitle: stage.label,
      progressPct: Math.round((stage.order / PIPELINE_STAGES.length) * 100),
      community: login.propertyDetails?.community || '',
      updatedAt: login.updatedAt,
    };
  }

  const stageIdx = PIPELINE_STAGES.findIndex((s) => s.code === c.stage_code);
  const stage = PIPELINE_STAGES[stageIdx] ?? PIPELINE_STAGES[0];
  return {
    caseCode: c.case_code,
    borrowerFirstName: String(c.borrower_name || '').split(' ')[0],
    stageStep: stage.order,
    stageCode: stage.code,
    stageTitle: stage.label,
    progressPct: Math.round((stage.order / PIPELINE_STAGES.length) * 100),
    community: c.community,
    updatedAt: c.updated_at,
  };
}
