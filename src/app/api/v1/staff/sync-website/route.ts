import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { BETTERWAY_WEBSITE_CORP_DATA, OFFICIAL_ROSTER } from '@/lib/domain/staff';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';

/**
 * Syncs verified Owner & Staff profiles, real contact phones, LinkedIn links,
 * and portrait paths sourced from `swkpropertiesuae/BETTERWAYMORTGAGES` into the live `users`
 * and `website_team_sync` tables without overwriting staff passwords.
 */
export async function POST() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN' && auth.user.role !== 'HR_MANAGER') {
    return NextResponse.json(
      { error: 'FORBIDDEN: Only Owners, HR, or Office Admin may sync website staff records.' },
      { status: 403 },
    );
  }

  let updatedUsers = 0;
  let updatedWebsiteSync = 0;

  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const db = await getSupabaseAdmin();
      for (const s of OFFICIAL_ROSTER) {
        const { error } = await db
          .from('users')
          .update({
            name: s.name,
            name_ar: s.nameAr,
            phone: s.phone,
            designation: s.designation,
            department: s.department,
            avatar_url: s.avatarUrl,
            portrait_url: s.portraitUrl,
            bio: s.bio,
            specialties: s.specialties,
          })
          .eq('id', s.id);
        if (!error) updatedUsers++;
      }

      const publicStaff = OFFICIAL_ROSTER.filter((s) => s.role !== 'OFFICE_ADMIN');
      for (let i = 0; i < publicStaff.length; i++) {
        const s = publicStaff[i]!;
        const { error } = await db.from('website_team_sync').upsert(
          {
            id: `WTM-${String(i + 1).padStart(2, '0')}`,
            slug: s.slug,
            name: s.name,
            name_ar: s.nameAr,
            designation: s.designation,
            department: s.department,
            category: s.category,
            email: s.email,
            portrait_url: s.mainPortraitUrl || s.portraitUrl || s.avatarUrl || '',
            summary: s.bio,
            specialties: s.specialties,
            sort_order: i + 1,
            published: true,
          },
          { onConflict: 'id' },
        );
        if (!error) updatedWebsiteSync++;
      }
      await logAudit(auth.user, 'users', 'WEBSITE_SYNC', 'SYNCED_FROM_WEBSITE_REPO', {
        sourceRepo: BETTERWAY_WEBSITE_CORP_DATA.sourceRepo,
        updatedUsers,
        updatedWebsiteSync,
      }).catch(() => {});
    } catch {
      /* fallback response below */
    }
  }

  return NextResponse.json({
    ok: true,
    sourceRepo: BETTERWAY_WEBSITE_CORP_DATA.sourceRepo,
    corp: BETTERWAY_WEBSITE_CORP_DATA,
    rosterCount: OFFICIAL_ROSTER.length,
    photosSyncedCount: OFFICIAL_ROSTER.filter((s) => Boolean(s.avatarUrl && s.portraitUrl)).length,
    updatedUsers,
    updatedWebsiteSync,
  });
}
