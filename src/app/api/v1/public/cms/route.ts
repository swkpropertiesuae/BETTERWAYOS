import { NextResponse } from 'next/server';
import { getPublicCmsPayload } from '@/lib/cms/service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const payload = await getPublicCmsPayload();
    const allowOrigin = process.env.BW_WEBSITE_URL?.trim() || 'https://betterwaymortgages.com';
    return NextResponse.json(payload, {
      headers: {
        'Access-Control-Allow-Origin': allowOrigin,
        Vary: 'Origin',
        'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Unable to load public CMS' }, { status: 500 });
  }
}
