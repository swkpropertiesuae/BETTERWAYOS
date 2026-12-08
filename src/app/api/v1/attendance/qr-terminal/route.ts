import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { requireSession } from '@/lib/auth/session';
import { generateRotatingQrToken, generateStaffBadgeQrToken, ipMatchesCidrList } from '@/lib/attendance/hikvision';
import { generateFixedWallQrToken, loadAttendanceKioskConfig } from '@/lib/attendance/kiosk';
import { OFFICIAL_OFFICE_WIFI, normalizeOfficeBranchWifi } from '@/lib/attendance/office-network';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { todayDubaiIso } from '@/lib/pipeline/service';
import { extractTrustedClientIp } from '@/lib/security/guards';

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const canOperateKiosk =
    auth.user.role === 'OWNER' || auth.user.role === 'OFFICE_ADMIN' || auth.user.role === 'HR_MANAGER';
  const canViewTeamAttendance =
    canOperateKiosk || auth.user.role === 'TEAM_MANAGER' || auth.user.role === 'OPERATIONS_MANAGER';

  const qr = generateRotatingQrToken();
  const staffBadgeToken = generateStaffBadgeQrToken(auth.user.empCode);
  const kioskConfig = canOperateKiosk ? await loadAttendanceKioskConfig() : null;
  const fixedWallQrToken = kioskConfig ? generateFixedWallQrToken(kioskConfig.fixedWallQrVersion) : null;
  const [qrDataUrl, staffBadgeQrDataUrl, fixedWallQrDataUrl] = await Promise.all([
    canOperateKiosk
      ? QRCode.toDataURL(qr.token, { width: 320, margin: 1, color: { dark: '#070e1a', light: '#ffffff' } })
      : Promise.resolve(null),
    QRCode.toDataURL(staffBadgeToken, { width: 260, margin: 1, color: { dark: '#070e1a', light: '#ffffff' } }),
    fixedWallQrToken
      ? QRCode.toDataURL(fixedWallQrToken, { width: 320, margin: 2, errorCorrectionLevel: 'H', color: { dark: '#070e1a', light: '#ffffff' } })
      : Promise.resolve(null),
  ]);

  const today = todayDubaiIso();
  const clientIp = extractTrustedClientIp(req);
  let branch: Record<string, unknown> | null = null;
  let effectiveCidr: string = OFFICIAL_OFFICE_WIFI.defaultAllowedCidr;
  let events: Array<Record<string, unknown>> = [];
  let dailyReports: Array<Record<string, unknown>> = [];

  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const db = await getSupabaseAdmin();
      let eventsQ = db
        .from('attendance_events')
        .select('*, users(name,designation,avatar_url)')
        .eq('attendance_date_dubai', today)
        .order('created_at', { ascending: false });
      let reportsQ = db
        .from('daily_close_reports')
        .select('*, users(name,designation)')
        .eq('report_date_dubai', today)
        .order('created_at', { ascending: false });
      if (!canViewTeamAttendance) {
        eventsQ = eventsQ.eq('user_id', auth.user.id);
        reportsQ = reportsQ.eq('user_id', auth.user.id);
      }
      const [branchRes, eventsRes, reportsRes] = await Promise.all([
        db.from('office_branches').select('*').eq('id', 'BR-OUDMETHA').maybeSingle(),
        eventsQ,
        reportsQ,
      ]);
      const rawBranch = (branchRes.data as Record<string, unknown> | null) ?? null;
      if (rawBranch) {
        const { normalized, upgraded } = normalizeOfficeBranchWifi(rawBranch);
        if (typeof normalized.office_ip_cidr === 'string' && normalized.office_ip_cidr.trim()) {
          effectiveCidr = normalized.office_ip_cidr;
        }
        const { office_ip_cidr: _cidr, wifi_bssid: _bssid, hikvision_local_ip: _hikIp, ...publicBranch } = normalized;
        branch = publicBranch;
        if (upgraded) {
          await db
            .from('office_branches')
            .update({
              wifi_ssid: normalized.wifi_ssid,
              office_ip_cidr: normalized.office_ip_cidr,
              shift_start_gst: normalized.shift_start_gst,
              shift_end_gst: normalized.shift_end_gst,
              grace_minutes: normalized.grace_minutes,
            })
            .eq('id', 'BR-OUDMETHA');
        }
      }
      events = (eventsRes.data as Array<Record<string, unknown>>) ?? [];
      dailyReports = (reportsRes.data as Array<Record<string, unknown>>) ?? [];
    } catch {
      /* gracefully fall back to OFFICIAL_OFFICE_WIFI defaults */
    }
  }

  const onOfficeWifiIp = Boolean(clientIp && effectiveCidr && ipMatchesCidrList(clientIp, effectiveCidr));
  const checkedInToday = events.some((e) => e.user_id === auth.user.id && e.event_kind === 'CHECK_IN');

  return NextResponse.json(
    {
      bucket: qr.bucket,
      secondsRemaining: qr.secondsRemaining,
      token: canOperateKiosk ? qr.token : null,
      qrDataUrl,
      staffBadgeToken,
      staffBadgeQrDataUrl,
      fixedWallQrDataUrl,
      onOfficeWifiIp,
      checkedInToday,
      kiosk: kioskConfig
        ? {
            kioskEnabled: kioskConfig.kioskEnabled,
            kioskLabel: kioskConfig.kioskLabel,
            pinConfigured: Boolean(kioskConfig.kioskPinHash),
            kioskPinSetAt: kioskConfig.kioskPinSetAt,
            kioskSessionVersion: kioskConfig.kioskSessionVersion,
            fixedWallQrEnabled: kioskConfig.fixedWallQrEnabled,
            fixedWallQrVersion: kioskConfig.fixedWallQrVersion,
            fixedWallQrRotatedAt: kioskConfig.fixedWallQrRotatedAt,
          }
        : null,
      officeWifi: {
        branchId: OFFICIAL_OFFICE_WIFI.branchId,
        branchName: OFFICIAL_OFFICE_WIFI.branchName,
        ssid: OFFICIAL_OFFICE_WIFI.ssid,
        geofenceRadiusM: OFFICIAL_OFFICE_WIFI.geofenceRadiusM,
      },
      canOperateKiosk,
      branch: branch ?? {
        id: OFFICIAL_OFFICE_WIFI.branchId,
        name: OFFICIAL_OFFICE_WIFI.branchName,
        wifi_ssid: OFFICIAL_OFFICE_WIFI.ssid,
        geofence_radius_m: OFFICIAL_OFFICE_WIFI.geofenceRadiusM,
        wifi_lock_enabled: true,
        geofence_lock_enabled: true,
        shift_start_gst: OFFICIAL_OFFICE_WIFI.shiftStartGst,
        shift_end_gst: OFFICIAL_OFFICE_WIFI.shiftEndGst,
        grace_minutes: OFFICIAL_OFFICE_WIFI.graceMinutes,
      },
      todayDubai: today,
      events,
      dailyReports,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
