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
    return NextResponse.json(
      { notifications: getDemoNotifications(), isDemoAccount: true },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', Pragma: 'no-cache' } },
    );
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

  // Keep every distinct corporate store alert intact; only suppress Supabase mirror rows matching
  // (title + body + href) within 15 seconds of a corporate alert.
  const merged: Array<Record<string, unknown>> = [...corporateAlerts];

  for (const dbItem of dbNotifs) {
    const dbTitle = String(dbItem.title || '');
    const dbBody = String(dbItem.body || '');
    const dbHref = String(dbItem.href || '');
    const dbMs = new Date(String(dbItem.created_at || '')).getTime();
    const isMirrorOfCorporate = corporateAlerts.some((corp) => {
      if (String(corp.title || '') !== dbTitle || String(corp.href || '') !== dbHref) return false;
      if (dbBody && String(corp.body || '') && String(corp.body || '') !== dbBody) return false;
      const corpMs = new Date(String(corp.created_at || '')).getTime();
      if (Number.isFinite(dbMs) && Number.isFinite(corpMs)) {
        return Math.abs(dbMs - corpMs) <= 15_000;
      }
      return String(corp.created_at || '').slice(0, 16) === String(dbItem.created_at || '').slice(0, 16);
    });
    if (!isMirrorOfCorporate) {
      merged.push(dbItem);
    }
  }

  merged.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return NextResponse.json(
    { notifications: merged.slice(0, 45) },
    { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', Pragma: 'no-cache' } },
  );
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
      await db
        .from('notifications')
        .update({ is_read: true })
        .eq('recipient_user_id', auth.user.id)
        .eq('is_read', false);
    } catch {
      /* corporate alerts already marked read */
    }
  }

  return NextResponse.json({ ok: true });
}
