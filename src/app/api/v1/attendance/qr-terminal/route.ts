import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { requireSession } from '@/lib/auth/session';
import { generateRotatingQrToken, generateStaffBadgeQrToken } from '@/lib/attendance/hikvision';
import { OFFICIAL_OFFICE_WIFI, normalizeOfficeBranchWifi } from '@/lib/attendance/office-network';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { todayDubaiIso } from '@/lib/pipeline/service';

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const qr = generateRotatingQrToken();
  const staffBadgeToken = generateStaffBadgeQrToken(auth.user.empCode);
  const [qrDataUrl, staffBadgeQrDataUrl] = await Promise.all([
    QRCode.toDataURL(qr.token, { width: 320, margin: 1, color: { dark: '#070e1a', light: '#ffffff' } }),
    QRCode.toDataURL(staffBadgeToken, { width: 260, margin: 1, color: { dark: '#070e1a', light: '#ffffff' } }),
  ]);

  const today = todayDubaiIso();
  let branch: Record<string, unknown> | null = null;
  let events: Array<Record<string, unknown>> = [];
  let dailyReports: Array<Record<string, unknown>> = [];

  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const db = await getSupabaseAdmin();
      const [branchRes, eventsRes, reportsRes] = await Promise.all([
        db.from('office_branches').select('*').eq('id', 'BR-OUDMETHA').maybeSingle(),
        db.from('attendance_events').select('*, users(name,designation,avatar_url)').eq('attendance_date_dubai', today).order('created_at', { ascending: false }),
        db.from('daily_close_reports').select('*, users(name,designation)').eq('report_date_dubai', today).order('created_at', { ascending: false }),
      ]);
      const rawBranch = (branchRes.data as Record<string, unknown> | null) ?? null;
      if (rawBranch) {
        const { normalized, upgraded } = normalizeOfficeBranchWifi(rawBranch);
        branch = normalized;
        if (upgraded) {
          void db
            .from('office_branches')
            .update({
              wifi_ssid: normalized.wifi_ssid,
              office_ip_cidr: normalized.office_ip_cidr,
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

  return NextResponse.json({
    ...qr,
    qrDataUrl,
    staffBadgeToken,
    staffBadgeQrDataUrl,
    officeWifi: OFFICIAL_OFFICE_WIFI,
    canOperateKiosk:
      auth.user.role === 'OWNER' || auth.user.role === 'OFFICE_ADMIN' || auth.user.role === 'HR_MANAGER',
    branch: branch ?? {
      id: OFFICIAL_OFFICE_WIFI.branchId,
      name: OFFICIAL_OFFICE_WIFI.branchName,
      wifi_ssid: OFFICIAL_OFFICE_WIFI.ssid,
      geofence_radius_m: OFFICIAL_OFFICE_WIFI.geofenceRadiusM,
      wifi_lock_enabled: true,
      geofence_lock_enabled: true,
      shift_start_gst: '09:00',
      grace_minutes: 15,
    },
    todayDubai: today,
    events,
    dailyReports,
  });
}
