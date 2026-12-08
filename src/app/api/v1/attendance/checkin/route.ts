import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import {
  isClientOnOfficeWifiIp,
  processFixedKioskBadgeScan,
  processOfficeQrCheckIn,
  processOfficeWifiCheckIn,
} from '@/lib/attendance/hikvision';
import { OFFICIAL_OFFICE_WIFI, isLegacyPlaceholderSsid } from '@/lib/attendance/office-network';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { todayDubaiIso } from '@/lib/pipeline/service';
import { clampString, extractTrustedClientIp, parseFiniteNumber } from '@/lib/security/guards';

const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' };

/** Office Wi-Fi status, geofence & today's check-in events for native app & web check-in. */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const db = await getSupabaseAdmin();
  const today = todayDubaiIso();
  const h = await headers();
  const clientIp = extractTrustedClientIp({ headers: h } as unknown as Request);
  const [{ data: branch }, { data: events }, onOfficeWifiIp] = await Promise.all([
    db
      .from('office_branches')
      .select('id,name,latitude,longitude,geofence_radius_m,geofence_lock_enabled,wifi_ssid,wifi_lock_enabled')
      .eq('id', 'BR-OUDMETHA')
      .maybeSingle(),
    db
      .from('attendance_events')
      .select('event_kind,dubai_time_str,created_at')
      .eq('user_id', auth.user.id)
      .eq('attendance_date_dubai', today)
      .order('created_at', { ascending: true }),
    isClientOnOfficeWifiIp(clientIp),
  ]);

  const safeBranch = branch
    ? {
        ...branch,
        wifi_ssid: isLegacyPlaceholderSsid(branch.wifi_ssid)
          ? OFFICIAL_OFFICE_WIFI.ssid
          : branch.wifi_ssid,
      }
    : {
        id: OFFICIAL_OFFICE_WIFI.branchId,
        name: OFFICIAL_OFFICE_WIFI.branchName,
        latitude: OFFICIAL_OFFICE_WIFI.latitude,
        longitude: OFFICIAL_OFFICE_WIFI.longitude,
        geofence_radius_m: OFFICIAL_OFFICE_WIFI.geofenceRadiusM,
        geofence_lock_enabled: true,
        wifi_ssid: OFFICIAL_OFFICE_WIFI.ssid,
        wifi_lock_enabled: true,
      };

  return NextResponse.json(
    {
      todayDubai: today,
      branch: safeBranch,
      onOfficeWifiIp,
      officeLanCidr: OFFICIAL_OFFICE_WIFI.lanCidr,
      officeWifiSsid: safeBranch.wifi_ssid,
      events: events ?? [],
    },
    { headers: NO_STORE },
  );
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
      const { data: todayEvents } = await db
        .from('attendance_events')
        .select('id,event_kind')
        .eq('user_id', auth.user.id)
        .eq('attendance_date_dubai', today);
      const hasCheckIn = (todayEvents ?? []).some((e) => e.event_kind === 'CHECK_IN');
      if (!hasCheckIn) {
        return NextResponse.json({ error: 'Cannot check out before checking in today.' }, { status: 400 });
      }
      const hasCheckOut = (todayEvents ?? []).some((e) => e.event_kind === 'CHECK_OUT');
      if (hasCheckOut) {
        return NextResponse.json({ error: 'CONFLICT: You have already checked out today.' }, { status: 409 });
      }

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
    const wifiSsid = body.wifiSsid ? clampString(body.wifiSsid, 80) : undefined;
    const localIp = body.localIp ? clampString(body.localIp, 64) : undefined;
    const latitude = typeof body.latitude === 'number' && Number.isFinite(body.latitude) ? body.latitude : undefined;
    const longitude = typeof body.longitude === 'number' && Number.isFinite(body.longitude) ? body.longitude : undefined;

    if (body.action === 'wifi_checkin') {
      const wifiRes = await processOfficeWifiCheckIn({
        user: auth.user,
        clientIp,
        localIp,
        wifiSsid,
        latitude,
        longitude,
      });
      return NextResponse.json({ ok: true, mode: 'wifi_checkin', ...wifiRes }, { status: 201, headers: NO_STORE });
    }

    if (body.action === 'kiosk_badge_scan' || String(body.qrToken || '').startsWith('BWSTAFF:')) {
      const kioskRes = await processFixedKioskBadgeScan({
        kioskActor: auth.user,
        badgeToken: clampString(body.badgeToken || body.qrToken, 80),
        clientIp,
        wifiSsid,
        latitude,
        longitude,
      });
      return NextResponse.json({ ok: true, mode: 'kiosk_badge_scan', ...kioskRes }, { status: 201, headers: NO_STORE });
    }

    const res = await processOfficeQrCheckIn({
      user: auth.user,
      qrToken: clampString(body.qrToken, 80),
      clientIp,
      localIp,
      wifiSsid,
      latitude,
      longitude,
    });
    return NextResponse.json({ ok: true, ...res }, { status: 201, headers: NO_STORE });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Attendance error';
    return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
  }
}
