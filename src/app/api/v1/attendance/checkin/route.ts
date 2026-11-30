import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { processOfficeQrCheckIn } from '@/lib/attendance/hikvision';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { todayDubaiIso } from '@/lib/pipeline/service';
import { clampString, extractTrustedClientIp, parseFiniteNumber } from '@/lib/security/guards';

/** Office geofence + my check-in events today, for the native app's live distance and arrival reminders. */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const db = await getSupabaseAdmin();
  const today = todayDubaiIso();
  const [{ data: branch }, { data: events }] = await Promise.all([
    db
      .from('office_branches')
      .select('id,name,latitude,longitude,geofence_radius_m,geofence_lock_enabled')
      .eq('id', 'BR-OUDMETHA')
      .maybeSingle(),
    db
      .from('attendance_events')
      .select('event_kind,dubai_time_str,created_at')
      .eq('user_id', auth.user.id)
      .eq('attendance_date_dubai', today)
      .order('created_at', { ascending: true }),
  ]);
  return NextResponse.json({ todayDubai: today, branch, events: events ?? [] });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json();
    const db = await getSupabaseAdmin();
    const today = todayDubaiIso();

    if (body.action === 'daily_close') {
      const { data: report, error } = await db
        .from('daily_close_reports')
        .upsert(
          {
            user_id: auth.user.id,
            report_date_dubai: today,
            calls_made: Math.round(parseFiniteNumber(body.callsMade, { fallback: 0, min: 0, max: 5000 })),
            enquiries_logged: Math.round(parseFiniteNumber(body.enquiriesLogged, { fallback: 0, min: 0, max: 2000 })),
            cases_progressed: Math.round(parseFiniteNumber(body.casesProgressed, { fallback: 0, min: 0, max: 500 })),
            summary_today: clampString(body.summaryToday, 2000),
            plan_tomorrow: clampString(body.planTomorrow, 2000),
          },
          { onConflict: 'user_id,report_date_dubai' },
        )
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true, report }, { status: 201 });
    }

    if (body.action === 'checkout') {
      const { data: hasReport } = await db
        .from('daily_close_reports')
        .select('id')
        .eq('user_id', auth.user.id)
        .eq('report_date_dubai', today)
        .maybeSingle();
      if (!hasReport && auth.user.role !== 'OWNER') {
        return NextResponse.json({ error: 'Submit Mandatory Daily Close Report before checking out.' }, { status: 400 });
      }
      const dubaiTimeStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dubai',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
        .format(new Date())
        .toUpperCase();
      const { data: ev, error } = await db
        .from('attendance_events')
        .insert({
          user_id: auth.user.id,
          emp_code: auth.user.empCode,
          attendance_date_dubai: today,
          source: 'OFFICE_QR',
          event_kind: 'CHECK_OUT',
          dubai_time_str: dubaiTimeStr,
          note: 'Shift Checked Out after Daily Close',
        })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true, event: ev, dubaiTimeStr });
    }

    const clientIp = extractTrustedClientIp(req);
    const res = await processOfficeQrCheckIn({
      user: auth.user,
      qrToken: clampString(body.qrToken, 80),
      clientIp,
      latitude: typeof body.latitude === 'number' && Number.isFinite(body.latitude) ? body.latitude : undefined,
      longitude: typeof body.longitude === 'number' && Number.isFinite(body.longitude) ? body.longitude : undefined,
    });
    return NextResponse.json({ ok: true, ...res }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Attendance error' }, { status: 400 });
  }
}
