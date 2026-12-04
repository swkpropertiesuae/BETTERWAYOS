import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { readSetting, writeSetting } from '@/lib/office/store';
import { DEFAULT_LETTERHEAD_PRESETS } from '@/lib/domain/document-studio-templates';
import { canCustomiseUiRole } from '@/lib/domain/brand-baseline';

/** Company letterhead & footer address details printed on every document (editable by Owner & Office Admin). */
const KEY = 'company_letterhead';
const FIELDS = [
  'company',
  'tagline',
  'address',
  'footerAddress',
  'phone',
  'email',
  'web',
  'licence',
  'trn',
  'signatoryName',
  'signatoryTitle',
  'letterheadStyle',
  'footerNote',
  'watermarkText',
] as const;

export interface CompanyLetterheadConfig {
  company: string;
  tagline: string;
  address: string;
  footerAddress: string;
  phone: string;
  email: string;
  web: string;
  licence: string;
  trn: string;
  signatoryName: string;
  signatoryTitle: string;
  letterheadStyle: 'emerald-gloss' | 'classic-white' | 'gold-sovereign';
  footerNote: string;
  watermarkText: string;
  addressPresets: Array<{ id: string; label: string; address: string; phone: string }>;
}

const DEFAULT_LETTERHEAD: CompanyLetterheadConfig = {
  company: 'BETTERWAY MORTGAGES LLC',
  tagline: 'UAE CBUAE-Aligned Mortgage Advisory · AED 0 Broker Fee',
  address: DEFAULT_LETTERHEAD_PRESETS[0].address,
  footerAddress: DEFAULT_LETTERHEAD_PRESETS[0].address,
  phone: DEFAULT_LETTERHEAD_PRESETS[0].phone,
  email: 'advisory@betterwaymortgages.com',
  web: 'betterwaymortgages.com',
  licence: 'DET Licence #1193921 · DUL CC5804',
  trn: '',
  signatoryName: 'Warda Kapadia',
  signatoryTitle: 'Founder & Managing Director',
  letterheadStyle: 'emerald-gloss',
  footerNote:
    'Betterway Mortgages LLC · UAE Mortgage Advisory · AED 0 Client Broker Fee · Subject to CBUAE regulations & PDPL confidentiality.',
  watermarkText: 'BETTERWAY MORTGAGES LLC',
  addressPresets: DEFAULT_LETTERHEAD_PRESETS,
};

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const saved = await readSetting<Partial<CompanyLetterheadConfig>>(KEY, {});
  const merged: CompanyLetterheadConfig = {
    ...DEFAULT_LETTERHEAD,
    ...saved,
    addressPresets:
      Array.isArray(saved.addressPresets) && saved.addressPresets.length > 0
        ? saved.addressPresets
        : DEFAULT_LETTERHEAD_PRESETS,
  };
  return NextResponse.json({ letterhead: merged });
}

export async function PUT(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!canCustomiseUiRole(auth.user.role)) {
    return NextResponse.json({ error: 'Only Owners or Office Admin can update the default company letterhead' }, { status: 403 });
  }
  const body = (await req.json()) as { letterhead?: Record<string, unknown> };
  const raw = body.letterhead ?? {};
  const cleanFields = Object.fromEntries(FIELDS.map((f) => [f, String(raw[f] ?? '').slice(0, 260)]));
  const styleRaw = String(raw.letterheadStyle ?? 'emerald-gloss');
  const letterheadStyle =
    styleRaw === 'classic-white' || styleRaw === 'gold-sovereign' ? styleRaw : 'emerald-gloss';
  const presetsRaw = Array.isArray(raw.addressPresets) ? raw.addressPresets : DEFAULT_LETTERHEAD_PRESETS;
  const addressPresets = presetsRaw
    .slice(0, 12)
    .map((p: any, idx: number) => ({
      id: String(p?.id || `branch-${idx + 1}`).slice(0, 40),
      label: String(p?.label || `Branch ${idx + 1}`).slice(0, 80),
      address: String(p?.address || '').slice(0, 240),
      phone: String(p?.phone || '').slice(0, 40),
    }))
    .filter((p) => p.address.trim().length > 0);

  const saved = {
    ...DEFAULT_LETTERHEAD,
    ...cleanFields,
    letterheadStyle,
    addressPresets: addressPresets.length > 0 ? addressPresets : DEFAULT_LETTERHEAD_PRESETS,
  };
  await writeSetting(KEY, saved, auth.user.id);
  return NextResponse.json({ ok: true, letterhead: saved });
}
