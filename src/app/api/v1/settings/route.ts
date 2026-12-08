import { NextResponse } from 'next/server';
import { requireOwner, requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';
import { clampString, extractTrustedClientIp, parseFiniteNumber } from '@/lib/security/guards';
import { OFFICIAL_OFFICE_WIFI, normalizeOfficeBranchWifi } from '@/lib/attendance/office-network';

const SAFE_READABLE_SETTINGS = new Set([
  'company_trn',
  'corporate_ibans',
  'eibor_snapshot',
  'catalog:default_brochure_theme',
]);

const SAFE_WRITABLE_SETTINGS = new Set([
  'company_trn',
  'corporate_ibans',
  'eibor_snapshot',
  'catalog:default_brochure_theme',
]);

const SHIFT_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const VALID_READER_MODES = new Set(['SINGLE_ENTRY_READER', 'DUAL_READER']);

function isValidCidrList(raw: string): boolean {
  const entries = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (entries.length === 0 || entries.length > 32) return false;
  for (const entry of entries) {
    const parts = entry.split('/');
    if (parts.length > 2) return false;
    const octets = parts[0].split('.');
    if (octets.length !== 4 || !octets.every((o) => /^\d{1,3}$/.test(o) && Number(o) <= 255)) {
      return false;
    }
    if (parts.length === 2) {
      if (!/^\d{1,2}$/.test(parts[1])) return false;
      const bits = Number(parts[1]);
      if (bits < 8 || bits > 32) return false;
    }
  }
  return true;
}

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
    return NextResponse.json(
      { error: 'FORBIDDEN: Office security settings are restricted to Owners & Office Admin.' },
      { status: 403 },
    );
  }
  const detectedClientIp = extractTrustedClientIp(req);
  let branch: Record<string, unknown> | null = null;
  let settingsRows: Array<{ key: string; value: unknown }> = [];
  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const db = await getSupabaseAdmin();
      const [branchRes, settingsRes] = await Promise.all([
        db.from('office_branches').select('*').eq('id', 'BR-OUDMETHA').maybeSingle(),
        db.from('app_settings').select('key,value').in('key', Array.from(SAFE_READABLE_SETTINGS)),
      ]);
      const rawBranch = (branchRes.data as Record<string, unknown> | null) ?? null;
      if (rawBranch) {
        const { normalized, upgraded } = normalizeOfficeBranchWifi(rawBranch);
        branch = normalized;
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
      settingsRows = (settingsRes.data as Array<{ key: string; value: unknown }>) ?? [];
    } catch {
      /* fallback to OFFICIAL_OFFICE_WIFI defaults */
    }
  }
  return NextResponse.json({
    branch: branch ?? {
      id: OFFICIAL_OFFICE_WIFI.branchId,
      name: OFFICIAL_OFFICE_WIFI.branchName,
      address: OFFICIAL_OFFICE_WIFI.address,
      wifi_ssid: OFFICIAL_OFFICE_WIFI.ssid,
      wifi_bssid: OFFICIAL_OFFICE_WIFI.referenceStationMac,
      office_ip_cidr: OFFICIAL_OFFICE_WIFI.defaultAllowedCidr,
      geofence_radius_m: OFFICIAL_OFFICE_WIFI.geofenceRadiusM,
      wifi_lock_enabled: true,
      geofence_lock_enabled: true,
      shift_start_gst: OFFICIAL_OFFICE_WIFI.shiftStartGst,
      shift_end_gst: OFFICIAL_OFFICE_WIFI.shiftEndGst,
      grace_minutes: OFFICIAL_OFFICE_WIFI.graceMinutes,
    },
    officeWifi: OFFICIAL_OFFICE_WIFI,
    detectedClientIp,
    settings: Object.fromEntries(settingsRows.map((s) => [s.key, s.value])),
    websiteUrl: process.env.BW_WEBSITE_URL || 'https://betterwaymortgages.ae',
    hikvisionWebhookUrl: `${process.env.NEXT_PUBLIC_APP_URL || 'https://os.betterwaymortgages.ae'}/api/v1/attendance/hikvision`,
    canEditSecurity: auth.user.role === 'OWNER' && !auth.user.isDemoAccount,
  });
}

export async function PATCH(req: Request) {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;
  if (auth.user.isDemoAccount) {
    return NextResponse.json({ error: 'Demo sandbox cannot modify live office security settings.' }, { status: 403 });
  }
  try {
    const body = await req.json();
    const db = await getSupabaseAdmin();
    if (body.branch && typeof body.branch === 'object') {
      const cidrRaw = clampString(body.branch.office_ip_cidr, 400);
      if (cidrRaw && !isValidCidrList(cidrRaw)) {
        return NextResponse.json(
          { error: 'Invalid office_ip_cidr format. Use comma-separated IPv4 or CIDR (/8 to /32) entries.' },
          { status: 400 },
        );
      }
      const shiftStart = clampString(body.branch.shift_start_gst || OFFICIAL_OFFICE_WIFI.shiftStartGst, 8);
      if (!SHIFT_TIME_RE.test(shiftStart)) {
        return NextResponse.json({ error: 'shift_start_gst must be HH:MM (24-hour GST).' }, { status: 400 });
      }
      const shiftEnd = clampString(body.branch.shift_end_gst || OFFICIAL_OFFICE_WIFI.shiftEndGst, 8);
      if (!SHIFT_TIME_RE.test(shiftEnd)) {
        return NextResponse.json({ error: 'shift_end_gst must be HH:MM (24-hour GST).' }, { status: 400 });
      }
      const readerMode = VALID_READER_MODES.has(String(body.branch.hikvision_reader_mode))
        ? String(body.branch.hikvision_reader_mode)
        : 'SINGLE_ENTRY_READER';

      const geofenceRadius = Math.round(
        parseFiniteNumber(body.branch.geofence_radius_m, { fallback: 150, min: 20, max: 5000 }),
      );
      const graceMinutes = Math.round(
        parseFiniteNumber(body.branch.grace_minutes, { fallback: OFFICIAL_OFFICE_WIFI.graceMinutes, min: 0, max: 120 }),
      );

      const { error } = await db
        .from('office_branches')
        .update({
          wifi_ssid: clampString(body.branch.wifi_ssid || OFFICIAL_OFFICE_WIFI.ssid, 80),
          wifi_bssid: clampString(body.branch.wifi_bssid || OFFICIAL_OFFICE_WIFI.referenceStationMac, 64),
          office_ip_cidr: cidrRaw || OFFICIAL_OFFICE_WIFI.defaultAllowedCidr,
          geofence_radius_m: geofenceRadius,
          wifi_lock_enabled: Boolean(body.branch.wifi_lock_enabled),
          geofence_lock_enabled: Boolean(body.branch.geofence_lock_enabled),
          hikvision_device_serial: clampString(body.branch.hikvision_device_serial, 80),
          hikvision_local_ip: clampString(body.branch.hikvision_local_ip, 64),
          hikvision_reader_mode: readerMode,
          shift_start_gst: shiftStart,
          shift_end_gst: shiftEnd,
          grace_minutes: graceMinutes,
          updated_at: new Date().toISOString(),
        })
        .eq('id', 'BR-OUDMETHA');
      if (error) throw new Error(error.message);

      await logAudit(auth.user, 'office_branches', 'BR-OUDMETHA', 'SECURITY_SETTINGS_UPDATED', {
        wifiSsid: clampString(body.branch.wifi_ssid || OFFICIAL_OFFICE_WIFI.ssid, 80),
        wifiLockEnabled: Boolean(body.branch.wifi_lock_enabled),
        geofenceLockEnabled: Boolean(body.branch.geofence_lock_enabled),
        geofenceRadius,
        shiftStart,
        shiftEnd,
        graceMinutes,
      });
    }
    if (body.settingKey && body.settingValue !== undefined) {
      const key = String(body.settingKey).trim();
      if (!SAFE_WRITABLE_SETTINGS.has(key)) {
        return NextResponse.json(
          { error: 'FORBIDDEN: Unsupported or protected app_settings key.' },
          { status: 400 },
        );
      }
      await db.from('app_settings').upsert(
        { key, value: body.settingValue, updated_by: auth.user.id, updated_at: new Date().toISOString() },
        { onConflict: 'key' },
      );
      await logAudit(auth.user, 'app_settings', key, 'APP_SETTING_UPDATED', { key });
    }
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Settings update failed' }, { status: 400 });
  }
}
