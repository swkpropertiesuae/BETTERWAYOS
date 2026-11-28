import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';
import {
  assertCleanBetterwayPublicText,
  DEFAULT_BROCHURE_THEME,
  normalizeBrochureTheme,
} from '@/lib/workspace/domain';
import { clampString, parseFiniteNumber, sanitizeSafeHref } from '@/lib/security/guards';

const VALID_CATALOG_ENTITIES = new Set(['community', 'developer', 'property', 'unit']);

export async function GET() {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;

  const db = await getSupabaseAdmin();
  const [commRes, devRes, propRes, unitRes, themeRes] = await Promise.all([
    db.from('communities').select('*').order('name', { ascending: true }).limit(120),
    db.from('developers').select('*').order('name', { ascending: true }).limit(120),
    db.from('master_properties').select('*').order('created_at', { ascending: false }).limit(120),
    db.from('property_units').select('*').order('created_at', { ascending: false }).limit(120),
    db.from('app_settings').select('value').eq('key', 'catalog:default_brochure_theme').maybeSingle(),
  ]);

  const defaultTheme = normalizeBrochureTheme((themeRes.data?.value as Record<string, unknown>) ?? DEFAULT_BROCHURE_THEME);

  return NextResponse.json({
    communities: commRes.data ?? [],
    developers: devRes.data ?? [],
    properties: propRes.data ?? [],
    units: unitRes.data ?? [],
    defaultTheme,
  });
}

export async function POST(req: Request) {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json();
    const db = await getSupabaseAdmin();

    if (body.action === 'save_default_theme') {
      const theme = normalizeBrochureTheme(body.theme);
      assertCleanBetterwayPublicText(theme);
      const { error } = await db
        .from('app_settings')
        .upsert(
          { key: 'catalog:default_brochure_theme', value: theme, updated_by: auth.user.id, updated_at: new Date().toISOString() },
          { onConflict: 'key' },
        );
      if (error) throw new Error(error.message);
      await logAudit(auth.user, 'app_settings', 'catalog:default_brochure_theme', 'BROCHURE_DEFAULT_THEME_UPDATED', { preset: theme.preset });
      return NextResponse.json({ ok: true, defaultTheme: theme });
    }

    if (body.action === 'save_theme') {
      const entity = String(body.entity || '');
      const id = String(body.id || '');
      const tableMap: Record<string, string> = {
        community: 'communities',
        developer: 'developers',
        property: 'master_properties',
        unit: 'property_units',
      };
      const table = tableMap[entity];
      if (!table || !id) return NextResponse.json({ error: 'Invalid entity or id' }, { status: 400 });
      const theme = normalizeBrochureTheme(body.theme);
      assertCleanBetterwayPublicText(theme);
      const { data, error } = await db
        .from(table)
        .update({ brochure_theme_json: theme, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      await logAudit(auth.user, table, id, 'BROCHURE_THEME_SAVED', { preset: theme.preset });
      return NextResponse.json({ ok: true, record: data });
    }

    // Unified 4-Entity Creator (Community / Developer / Project / Unit) with full details, materials & brochure theme
    const entity = String(body.entity || 'property');
    if (!VALID_CATALOG_ENTITIES.has(entity)) {
      return NextResponse.json({ error: 'Invalid catalog entity type.' }, { status: 400 });
    }
    const theme = normalizeBrochureTheme(body.brochureTheme);
    const materialsSpec = body.materialsSpec ?? {};
    const marketingDetails = body.marketingDetails ?? {};
    assertCleanBetterwayPublicText(body);

    const safeCoverUrl = body.coverImageUrl ? sanitizeSafeHref(body.coverImageUrl, '') : '';
    const safeWebsiteUrl = body.website ? sanitizeSafeHref(body.website, '') : '';
    const uid = crypto.randomBytes(4).toString('hex').toUpperCase();
    const cleanCode = clampString(body.code || `${entity.slice(0, 3).toUpperCase()}-${uid}`, 40).toUpperCase();

    if (entity === 'community') {
      const id = `COM-${uid}`;
      const { data, error } = await db
        .from('communities')
        .insert({
          id,
          code: cleanCode,
          name: clampString(body.name, 140),
          name_ar: clampString(body.nameAr, 140),
          emirate: clampString(body.emirate || 'Dubai', 40),
          area_zone: clampString(body.areaZone, 80),
          rera_code: clampString(body.reraCode, 60),
          avg_sqft_aed: parseFiniteNumber(body.avgSqftAed, { fallback: 0, min: 0, max: 100_000 }),
          gross_yield_pct: parseFiniteNumber(body.grossYieldPct, { fallback: 0, min: 0, max: 50 }),
          mortgage_demand: clampString(body.mortgageDemand || 'High', 40),
          stock_type: clampString(body.stockType || 'Apartments & Villas', 80),
          major_developers: clampString(body.majorDevelopers, 200),
          image_url: safeCoverUrl,
          description: clampString(body.description, 2000),
          brochure_theme_json: theme,
          materials_spec_json: materialsSpec,
          marketing_details_json: marketingDetails,
        })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      await logAudit(auth.user, 'communities', id, 'CATALOG_COMMUNITY_CREATED', { code: cleanCode, name: data.name });
      return NextResponse.json({ ok: true, record: data }, { status: 201 });
    }

    if (entity === 'developer') {
      const id = `DEV-${uid}`;
      const { data, error } = await db
        .from('developers')
        .insert({
          id,
          code: cleanCode,
          name: clampString(body.name, 140),
          emirate: clampString(body.emirate || 'Dubai', 40),
          rera_dev_no: clampString(body.reraDevNo, 60),
          apl_tier: clampString(body.aplTier || 'Tier 1 — All 24 Banks', 80),
          noc_portal: clampString(body.nocPortal, 140),
          escrow_banks: clampString(body.escrowBanks, 200),
          website: safeWebsiteUrl,
          logo_url: safeCoverUrl,
          description: clampString(body.description, 2000),
          brochure_theme_json: theme,
          materials_spec_json: materialsSpec,
          marketing_details_json: marketingDetails,
        })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      await logAudit(auth.user, 'developers', id, 'CATALOG_DEVELOPER_CREATED', { code: cleanCode, name: data.name });
      return NextResponse.json({ ok: true, record: data }, { status: 201 });
    }

    if (entity === 'unit') {
      const id = `UNT-${uid}`;
      const { data, error } = await db
        .from('property_units')
        .insert({
          id,
          code: cleanCode,
          property_id: body.propertyId || null,
          unit_number: clampString(body.unitNumber || body.name, 60),
          floor_no: clampString(body.floorNo, 30),
          bedrooms: clampString(body.bedrooms || '2BR', 30),
          area_sqft: parseFiniteNumber(body.areaSqft, { fallback: 0, min: 0, max: 1_000_000 }),
          title_deed_no: clampString(body.titleDeedNo, 80),
          oqood_no: clampString(body.oqoodNo, 80),
          asking_price_aed: parseFiniteNumber(body.askingPriceAed, { fallback: 0, min: 0, max: 500_000_000 }),
          yearly_rent_aed: parseFiniteNumber(body.yearlyRentAed, { fallback: 0, min: 0, max: 100_000_000 }),
          unit_type: clampString(body.unitType || 'Apartment', 60),
          view_label: clampString(body.viewLabel, 120),
          cover_image_url: safeCoverUrl,
          description: clampString(body.description, 2000),
          brochure_theme_json: theme,
          materials_spec_json: materialsSpec,
          marketing_details_json: marketingDetails,
        })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      await logAudit(auth.user, 'property_units', id, 'CATALOG_UNIT_CREATED', { code: cleanCode, unitNumber: data.unit_number });
      return NextResponse.json({ ok: true, record: data }, { status: 201 });
    }

    // Default: Project / Building (`master_properties`)
    const id = `PRJ-${uid}`;
    const { data, error } = await db
      .from('master_properties')
      .insert({
        id,
        code: cleanCode,
        name: clampString(body.name, 140),
        community_id: body.communityId || null,
        developer_id: body.developerId || null,
        emirate: clampString(body.emirate || 'Dubai', 40),
        plot_dm_number: clampString(body.plotDmNumber, 60),
        property_class: clampString(body.propertyClass || 'Residential Tower', 60),
        completion_status: clampString(body.completionStatus || 'Off-Plan', 40),
        bank_apl_approved: body.bankAplApproved !== false,
        starting_price_aed: parseFiniteNumber(body.startingPriceAed, { fallback: 0, min: 0, max: 500_000_000 }),
        handover_quarter: clampString(body.handoverQuarter, 40),
        payment_plan_summary: clampString(body.paymentPlanSummary, 300),
        cover_image_url: safeCoverUrl,
        description: clampString(body.description, 2000),
        brochure_theme_json: theme,
        materials_spec_json: materialsSpec,
        marketing_details_json: marketingDetails,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    await logAudit(auth.user, 'master_properties', id, 'CATALOG_PROJECT_CREATED', { code: cleanCode, name: data.name });
    return NextResponse.json({ ok: true, record: data }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Catalog Studio error' }, { status: 400 });
  }
}
