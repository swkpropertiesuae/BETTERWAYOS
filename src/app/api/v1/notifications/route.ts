import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  listCorporateNotificationsForUser,
  markCorporateNotificationsReadForUser,
} from '@/lib/case-logins/store';
import { getDemoNotifications, isDemoSandboxUser } from '@/lib/demo/demo-sandbox';

const isSupabaseConfigured = () =>
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json({ notifications: getDemoNotifications(), isDemoAccount: true });
  }

  const corporateAlerts = await listCorporateNotificationsForUser(auth.user).catch(() => []);
  let dbNotifs: Array<Record<string, unknown>> = [];

  if (isSupabaseConfigured()) {
    try {
      const db = await getSupabaseAdmin();
      const { data } = await db
        .from('notifications')
        .select('*')
        .eq('recipient_user_id', auth.user.id)
        .order('created_at', { ascending: false })
        .limit(40);
      dbNotifs = (data ?? []) as Array<Record<string, unknown>>;
    } catch {
      dbNotifs = [];
    }
  }

  // Deduplicate by title + href + minute bucket so Supabase mirror rows don't duplicate corporate store alerts
  const seen = new Set<string>();
  const merged: Array<Record<string, unknown>> = [];

  for (const item of [...corporateAlerts, ...dbNotifs]) {
    const title = String(item.title || '');
    const href = String(item.href || '');
    const minuteBucket = String(item.created_at || '').slice(0, 16);
    const key = `${title}::${href}::${minuteBucket}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }

  merged.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return NextResponse.json({ notifications: merged.slice(0, 45) });
}

export async function POST() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json({ ok: true, isDemoAccount: true });
  }

  await markCorporateNotificationsReadForUser(auth.user).catch(() => null);

  if (isSupabaseConfigured()) {
    try {
      const db = await getSupabaseAdmin();
      await db.from('notifications').update({ is_read: true }).eq('recipient_user_id', auth.user.id);
    } catch {
      /* corporate alerts already marked read */
    }
  }

  return NextResponse.json({ ok: true });
}
