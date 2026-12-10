import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { usesSharedDatabase } from '@/lib/supabase/configured';
import { attachSessionCookie, signSessionToken } from '@/lib/auth/session';
import { OFFICIAL_ROSTER, toSessionUser } from '@/lib/domain/staff';
import { logAudit } from '@/lib/auth/approvals';

export async function POST(req: Request) {
  // Defense-in-depth: strictly disabled in production regardless of NEXT_PUBLIC_DEMO_MODE
  if (process.env.NODE_ENV === 'production' || process.env.NEXT_PUBLIC_DEMO_MODE !== 'true') {
    return NextResponse.json({ error: 'Demo switcher is disabled in production.' }, { status: 403 });
  }
  try {
    const body = (await req.json()) as { email?: string };
    const email = String(body.email || '').trim().toLowerCase().slice(0, 160);
    if (!email) return NextResponse.json({ error: 'Email is required.' }, { status: 400 });

    if (!usesSharedDatabase()) {
      const seed = OFFICIAL_ROSTER.find((s) => s.email.toLowerCase() === email);
      if (!seed) return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
      const sessionUser = toSessionUser({
        id: seed.id,
        emp_code: seed.empCode,
        slug: seed.slug,
        name: seed.name,
        name_ar: seed.nameAr,
        email: seed.email,
        phone: seed.phone,
        role: seed.role,
        tier: seed.tier,
        designation: seed.designation,
        department: seed.department,
        avatar_url: seed.avatarUrl,
        portrait_url: seed.portraitUrl,
        initials: seed.initials,
      });
      const token = signSessionToken({ userId: sessionUser.id, role: sessionUser.role, email: sessionUser.email });
      return attachSessionCookie(NextResponse.json({ ok: true, user: sessionUser }), token);
    }

    const db = await getSupabaseAdmin();
    const { data: user } = await db
      .from('users')
      .select('id,emp_code,slug,name,name_ar,email,phone,role,tier,designation,department,avatar_url,portrait_url,initials,active')
      .eq('email', email)
      .eq('active', true)
      .maybeSingle();
    if (!user) return NextResponse.json({ error: 'Account not found.' }, { status: 404 });

    const sessionUser = toSessionUser(user);
    const token = signSessionToken({ userId: sessionUser.id, role: sessionUser.role, email: sessionUser.email });
    await logAudit(sessionUser, 'users', sessionUser.id, 'DEMO_ROLE_SWITCH', { email }).catch(() => {});
    return attachSessionCookie(NextResponse.json({ ok: true, user: sessionUser }), token);
  } catch {
    return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 });
  }
}
