import { NextResponse } from 'next/server';
import { generateStaffVCard, getStaffBySlug } from '@/lib/assets/staff-digital-assets';

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const staff = getStaffBySlug(slug);
  if (!staff) {
    return NextResponse.json({ error: 'Staff card not found.' }, { status: 404 });
  }
  const vcf = generateStaffVCard(staff);
  return new NextResponse(vcf, {
    status: 200,
    headers: {
      'Content-Type': 'text/vcard; charset=utf-8',
      'Content-Disposition': `attachment; filename="${staff.slug}-betterway.vcf"`,
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
