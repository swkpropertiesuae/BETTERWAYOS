import crypto from 'node:crypto';
import type { HikvisionEventPayload, SessionUser } from '@/lib/domain/types';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { todayDubaiIso } from '@/lib/pipeline/service';
import {
  OFFICIAL_OFFICE_WIFI,
  isAllowedOfficeWifiSsid,
  isLegacyPlaceholderSsid,
  isOfficeWifiLanIp,
  normalizeOfficeBranchWifi,
} from './office-network';
import { loadAttendanceKioskConfig, verifyFixedWallQrToken } from './kiosk';

function getHikSecret(): string {
  const s = process.env.BW_HIKVISION_HMAC_SECRET?.trim();
  if (s) return s;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CRITICAL_CONFIG: BW_HIKVISION_HMAC_SECRET must be set in production.');
  }
  return 'dev-betterway-hikvision-secret';
}

function getQrSecret(): string {
  const s = process.env.BW_SESSION_SECRET?.trim();
  if (s) return s;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CRITICAL_CONFIG: BW_SESSION_SECRET must be set in production.');
  }
  return 'dev-betterway-qr-secret';
}

function ipv4ToInt(ip: string): number | null {
  const clean = ip.replace(/^::ffff:/i, '').trim();
  const parts = clean.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    num = (num << 8) | n;
  }
  return num >>> 0;
}

export function ipMatchesCidrList(clientIp: string, cidrList: string): boolean {
  const ip = clientIp.replace(/^::ffff:/i, '').trim();
  if (!ip) return false;
  const entries = String(cidrList || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  // Fail-closed when CIDR list is empty
  if (entries.length === 0) return false;
  if (ip === '::1' && entries.some((e) => e === '::1' || e === '127.0.0.1' || e === '127.0.0.1/32')) return true;

  const clientNum = ipv4ToInt(ip);
  for (const entry of entries) {
    if (entry === ip) return true;
    const slashParts = entry.split('/');
    if (slashParts.length > 2) continue;
    const [net, bitsStr] = slashParts;
    const netNum = ipv4ToInt(net);
    if (clientNum === null || netNum === null) continue;
    let bits = 32;
    if (bitsStr !== undefined) {
      if (!/^\d{1,2}$/.test(bitsStr)) continue;
      bits = Number(bitsStr);
      // Disallow /0..7 overly broad wildcards (prevents 10.0.0.0/ trailing-slash /0 bypass)
      if (!Number.isInteger(bits) || bits < 8 || bits > 32) continue;
    }
    const mask = (~0 << (32 - bits)) >>> 0;
    if ((clientNum & mask) === (netNum & mask)) return true;
  }
  return false;
}

export function signHikvisionPayload(rawBody: string): string {
  return `sha256=${crypto.createHmac('sha256', getHikSecret()).update(rawBody).digest('hex')}`;
}

export function verifyHikvisionSignature(rawBody: string, headerSig: string | null | undefined): boolean {
  if (!headerSig) return false;
  const expected = signHikvisionPayload(rawBody);
  const a = Buffer.from(headerSig.trim());
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** 20-second rotating cryptographic HMAC Reception QR token. */
export function generateRotatingQrToken(nowMs = Date.now()) {
  const bucket = Math.floor(nowMs / 20_000);
  const sig = crypto.createHmac('sha256', getQrSecret()).update(`BW-QR:${bucket}`).digest('hex').slice(0, 16);
  const token = `BWQR-${bucket}-${sig}`;
  const secondsRemaining = 20 - Math.floor((nowMs % 20_000) / 1000);
  return { token, bucket, secondsRemaining };
}

export function verifyRotatingQrToken(token: string, nowMs = Date.now()): boolean {
  if (!token || !token.startsWith('BWQR-')) return false;
  const parts = token.split('-');
  if (parts.length !== 3) return false;
  const [, bucketStr, sig] = parts;
  if (!/^\d{1,12}$/.test(bucketStr) || !/^[0-9a-f]{16}$/i.test(sig)) return false;
  const bucket = Number(bucketStr);
  const currentBucket = Math.floor(nowMs / 20_000);
  // Allow current window or previous 20s window for scan latency; reject future buckets
  const diff = currentBucket - bucket;
  if (diff < 0 || diff > 1) return false;
  const expected = crypto.createHmac('sha256', getQrSecret()).update(`BW-QR:${bucket}`).digest('hex').slice(0, 16);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Cryptographically signed Staff Digital Badge QR token for the Fixed Reception Desk Scanner. */
export function generateStaffBadgeQrToken(empCode: string): string {
  const clean = empCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const sig = crypto.createHmac('sha256', getQrSecret()).update(`BW-STAFF-BADGE:${clean}`).digest('hex').slice(0, 16);
  return `BWSTAFF:${clean}:${sig}`;
}

export function verifyStaffBadgeQrToken(token: string): string | null {
  const trimmed = String(token || '').trim();
  if (!trimmed.startsWith('BWSTAFF:')) return null;
  const parts = trimmed.split(':');
  if (parts.length !== 3) return null;
  const [, empCode, sig] = parts;
  if (!empCode || !/^[A-Z0-9-]{3,20}$/.test(empCode) || !/^[0-9a-f]{16}$/i.test(sig)) return null;
  const expected = crypto.createHmac('sha256', getQrSecret()).update(`BW-STAFF-BADGE:${empCode}`).digest('hex').slice(0, 16);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return empCode;
}

export function haversineDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function getDubaiTimeAndLateMinutes(
  shiftStart: string = OFFICIAL_OFFICE_WIFI.shiftStartGst,
  graceMinutes: number = OFFICIAL_OFFICE_WIFI.graceMinutes,
  date = new Date(),
) {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(safeDate);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 9);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const dubaiTimeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
    .format(safeDate)
    .toUpperCase();

  const [sh, sm] = String(shiftStart || OFFICIAL_OFFICE_WIFI.shiftStartGst).split(':').map(Number);
  const shiftMins = (Number.isFinite(sh) ? sh : 9) * 60 + (Number.isFinite(sm) ? sm : 25) + graceMinutes;
  const curMins = h * 60 + m;
  const lateMinutes = Math.max(0, curMins - shiftMins);
  return { dubaiTimeStr, lateMinutes };
}

async function postTeamGroupCheckInCard(params: {
  userId: string;
  userName: string;
  userRole: string;
  avatarUrl: string | null;
  sourceLabel: string;
  dubaiTimeStr: string;
  lateMinutes: number;
  branchName: string;
}) {
  const db = await getSupabaseAdmin();
  const statusTag = params.lateMinutes > 0 ? `Late by ${params.lateMinutes}m` : 'On Time';
  await db.from('chat_messages').insert({
    channel: 'attendance-checkin',
    sender_id: params.userId,
    sender_name: params.userName,
    sender_role: params.userRole,
    sender_avatar: params.avatarUrl || '',
    message_kind: 'CHECKIN_CARD',
    body: `✅ ${params.userName} checked in at ${params.dubaiTimeStr} GST via ${params.sourceLabel} (${params.branchName}) · ${statusTag}`,
    metadata: {
      dubaiTime: params.dubaiTimeStr,
      lateMinutes: params.lateMinutes,
      source: params.sourceLabel,
      branch: params.branchName,
    },
  });
}

/**
 * Processes an Oud Metha Hikvision door fingerprint unlock event:
 * - Single Entry Reader (default): 1st unlock of Dubai GST day = CHECK_IN + auto-post to #attendance-checkin;
 *   subsequent mid-day door unlocks = DOOR_REENTRY (no false check-out, no spam).
 * - Dual Reader: EXIT reader logs CHECK_OUT cleanly.
 */
export async function processHikvisionDoorEvent(payload: HikvisionEventPayload) {
  const db = await getSupabaseAdmin();
  const { data: user } = await db
    .from('users')
    .select('id,emp_code,name,role,avatar_url')
    .eq('emp_code', payload.employeeNoString.trim().toUpperCase())
    .eq('active', true)
    .maybeSingle();

  if (!user) throw new Error(`Unknown Hikvision employee code: ${payload.employeeNoString}`);

  const { data: branch } = await db.from('office_branches').select('*').eq('id', 'BR-OUDMETHA').maybeSingle();
  const readerMode = branch?.hikvision_reader_mode || 'SINGLE_ENTRY_READER';
  const parsedTime = payload.eventTime ? new Date(payload.eventTime) : new Date();
  const when = Number.isNaN(parsedTime.getTime()) ? new Date() : parsedTime;
  const eventDubaiDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(when);

  const { data: todaysEvents } = await db
    .from('attendance_events')
    .select('id,event_kind,created_at,device_serial')
    .eq('user_id', user.id)
    .eq('attendance_date_dubai', eventDubaiDate)
    .order('created_at', { ascending: false });

  const deviceSerial = payload.deviceSerial || branch?.hikvision_device_serial || 'HIKVISION-OUDMETHA';

  const recentSameDoor = (todaysEvents ?? []).find((e) => {
    if (String(e.device_serial || '') !== deviceSerial) return false;
    const prevMs = e.created_at ? Date.parse(String(e.created_at)) : NaN;
    return Number.isFinite(prevMs) && Math.abs(when.getTime() - prevMs) < 60_000;
  });
  if (recentSameDoor) {
    return { event: recentSameDoor, postedGroupMessage: false, deduplicated: true, user };
  }

  const hasCheckedIn = (todaysEvents ?? []).some((e) => e.event_kind === 'CHECK_IN');
  const latestEventKind = (todaysEvents ?? [])[0]?.event_kind;
  let eventKind: 'CHECK_IN' | 'DOOR_REENTRY' | 'CHECK_OUT' = 'CHECK_IN';
  if (
    readerMode === 'DUAL_READER' &&
    payload.readerDirection === 'EXIT' &&
    hasCheckedIn &&
    latestEventKind !== 'CHECK_OUT'
  ) {
    eventKind = 'CHECK_OUT';
  } else if (hasCheckedIn) {
    eventKind = 'DOOR_REENTRY';
  }

  const { dubaiTimeStr, lateMinutes } = getDubaiTimeAndLateMinutes(
    branch?.shift_start_gst || OFFICIAL_OFFICE_WIFI.shiftStartGst,
    branch?.grace_minutes ?? OFFICIAL_OFFICE_WIFI.graceMinutes,
    when,
  );

  const { data: event, error } = await db
    .from('attendance_events')
    .insert({
      user_id: user.id,
      emp_code: user.emp_code,
      attendance_date_dubai: eventDubaiDate,
      source: 'HIKVISION_DOOR',
      event_kind: eventKind,
      dubai_time_str: dubaiTimeStr,
      late_minutes: eventKind === 'CHECK_IN' ? lateMinutes : 0,
      device_serial: deviceSerial,
      note: `Hikvision Door (${payload.verifyMode || 'fingerprint'}) · ${readerMode}`,
    })
    .select('*')
    .single();

  if (error || !event) throw new Error(`Hikvision attendance write failed: ${error?.message}`);

  let postedGroupMessage = false;
  if (eventKind === 'CHECK_IN') {
    await postTeamGroupCheckInCard({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      avatarUrl: user.avatar_url,
      sourceLabel: 'Hikvision Door Fingerprint',
      dubaiTimeStr,
      lateMinutes,
      branchName: branch?.name || 'Al Nasr Plaza, Oud Metha',
    });
    postedGroupMessage = true;
  }

  return { event, postedGroupMessage, user };
}

export function verifyOfficeWifiConnection(params: {
  clientIp?: string;
  localIp?: string;
  wifiSsid?: string;
  configuredSsid?: string | null;
  configuredCidr?: string | null;
}): {
  verified: boolean;
  method: 'office_public_ip' | 'office_wifi_lan' | 'none';
  publicIpMatch: boolean;
  lanIpMatch: boolean;
} {
  const ssidAllowed = isAllowedOfficeWifiSsid(params.wifiSsid, params.configuredSsid);
  const publicIpMatch = Boolean(
    ssidAllowed && params.clientIp && params.configuredCidr && ipMatchesCidrList(params.clientIp, params.configuredCidr),
  );
  const lanIpMatch = Boolean(ssidAllowed && params.localIp && isOfficeWifiLanIp(params.localIp));
  if (publicIpMatch) {
    return { verified: true, method: 'office_public_ip', publicIpMatch: true, lanIpMatch };
  }
  if (lanIpMatch) {
    return { verified: true, method: 'office_wifi_lan', publicIpMatch: false, lanIpMatch: true };
  }
  return { verified: false, method: 'none', publicIpMatch: false, lanIpMatch: false };
}

/** Server-only boolean check: true when a request's trusted IP belongs to the configured office Wi-Fi network. */
export async function isClientOnOfficeWifiIp(clientIp: string | null | undefined): Promise<boolean> {
  if (!clientIp) return false;
  try {
    const db = await getSupabaseAdmin();
    const { data: branch } = await db.from('office_branches').select('office_ip_cidr').eq('id', 'BR-OUDMETHA').maybeSingle();
    const cidr = branch?.office_ip_cidr || OFFICIAL_OFFICE_WIFI.defaultAllowedCidr;
    return Boolean(cidr && ipMatchesCidrList(clientIp, cidr));
  } catch {
    return ipMatchesCidrList(clientIp, OFFICIAL_OFFICE_WIFI.defaultAllowedCidr);
  }
}

export async function processOfficeQrCheckIn(params: {
  user: SessionUser;
  qrToken: string;
  clientIp?: string;
  localIp?: string;
  wifiSsid?: string;
  latitude?: number;
  longitude?: number;
}) {
  const cleanToken = String(params.qrToken || '').trim();
  let qrKind: 'rotating' | 'fixed_wall' = 'rotating';
  let fixedWallVersion: number | null = null;

  if (cleanToken.startsWith('BWFIXED:')) {
    const kioskCfg = await loadAttendanceKioskConfig();
    if (!kioskCfg.fixedWallQrEnabled) {
      throw new Error('Printable Fixed Wall QR check-in is disabled by Admin. Please scan the live 20-second Reception screen.');
    }
    const wallCheck = verifyFixedWallQrToken(cleanToken, kioskCfg.fixedWallQrVersion);
    if (!wallCheck.ok) {
      throw new Error(wallCheck.reason);
    }
    qrKind = 'fixed_wall';
    fixedWallVersion = wallCheck.version;
  } else if (!verifyRotatingQrToken(cleanToken)) {
    throw new Error('Expired or invalid 20-second Reception QR code. Scan the live screen or Fixed Wall QR again.');
  }

  const db = await getSupabaseAdmin();
  const { data: branch } = await db.from('office_branches').select('*').eq('id', 'BR-OUDMETHA').maybeSingle();
  const requiredSsid = isLegacyPlaceholderSsid(branch?.wifi_ssid)
    ? OFFICIAL_OFFICE_WIFI.ssid
    : String(branch?.wifi_ssid).trim();

  const wifiCheck = verifyOfficeWifiConnection({
    clientIp: params.clientIp,
    localIp: params.localIp,
    wifiSsid: params.wifiSsid,
    configuredSsid: requiredSsid,
    configuredCidr: branch?.office_ip_cidr || OFFICIAL_OFFICE_WIFI.defaultAllowedCidr,
  });

  const hasValidCoords =
    params.latitude !== undefined &&
    params.longitude !== undefined &&
    Number.isFinite(params.latitude) &&
    Number.isFinite(params.longitude) &&
    params.latitude >= -90 &&
    params.latitude <= 90 &&
    params.longitude >= -180 &&
    params.longitude <= 180;

  const branchLat = Number.isFinite(Number(branch?.latitude)) ? Number(branch?.latitude) : OFFICIAL_OFFICE_WIFI.latitude;
  const branchLng = Number.isFinite(Number(branch?.longitude)) ? Number(branch?.longitude) : OFFICIAL_OFFICE_WIFI.longitude;
  const geofenceRadiusM = Number(branch?.geofence_radius_m || OFFICIAL_OFFICE_WIFI.geofenceRadiusM || 150);

  let distanceM: number | null = hasValidCoords
    ? haversineDistanceMeters(branchLat, branchLng, params.latitude!, params.longitude!)
    : null;

  // Hardcoded Betterway_Mortgage Office Wi-Fi check: once verified on office Wi-Fi (10.255.254.0/24 or Office Public IP),
  // indoor concrete GPS meter drift never blocks check-in; geofence remains enforced when NOT verified on office Wi-Fi.
  const requireGeofence = Boolean(branch?.geofence_lock_enabled) || qrKind === 'fixed_wall';
  if (requireGeofence && !wifiCheck.verified) {
    if (!hasValidCoords) {
      throw new Error(
        qrKind === 'fixed_wall'
          ? `Connect to "${requiredSsid}" office Wi-Fi (10.255.254.0/24) or allow GPS location to scan the Fixed Wall QR.`
          : `Connect to "${requiredSsid}" office Wi-Fi (10.255.254.0/24) or allow GPS location for office check-in.`,
      );
    }
    distanceM = haversineDistanceMeters(branchLat, branchLng, params.latitude!, params.longitude!);
    if (distanceM > geofenceRadiusM) {
      throw new Error(
        `Connect to "${requiredSsid}" office Wi-Fi (10.255.254.0/24) to check in (GPS shows ${distanceM}m away; max ${geofenceRadiusM}m).`,
      );
    }
  }

  if (branch?.wifi_lock_enabled && !wifiCheck.verified) {
    if (params.wifiSsid && !isAllowedOfficeWifiSsid(params.wifiSsid, requiredSsid)) {
      throw new Error(`Office Wi-Fi Lock active: connect strictly to "${requiredSsid}" (detected "${params.wifiSsid}").`);
    }
    if (branch.office_ip_cidr && (!params.clientIp || !ipMatchesCidrList(params.clientIp, branch.office_ip_cidr))) {
      throw new Error(`Office Wi-Fi Lock active: connect to "${requiredSsid}" (${OFFICIAL_OFFICE_WIFI.lanCidr}).`);
    }
  }

  const normBranch = branch ? normalizeOfficeBranchWifi(branch as Record<string, unknown>).normalized : null;
  const todayDubai = todayDubaiIso();
  const { dubaiTimeStr, lateMinutes } = getDubaiTimeAndLateMinutes(
    String(normBranch?.shift_start_gst || OFFICIAL_OFFICE_WIFI.shiftStartGst),
    Number(normBranch?.grace_minutes ?? OFFICIAL_OFFICE_WIFI.graceMinutes),
  );

  const { data: existing } = await db
    .from('attendance_events')
    .select('id')
    .eq('user_id', params.user.id)
    .eq('attendance_date_dubai', todayDubai)
    .eq('event_kind', 'CHECK_IN')
    .limit(1)
    .maybeSingle();

  const eventKind = existing ? 'DOOR_REENTRY' : 'CHECK_IN';
  const qrNote =
    qrKind === 'fixed_wall'
      ? `Fixed Wall QR (V${fixedWallVersion}) · Wi-Fi ${requiredSsid}`
      : `Reception QR · Wi-Fi ${requiredSsid}`;
  const sourceLabel =
    qrKind === 'fixed_wall'
      ? `Fixed Wall QR V${fixedWallVersion} (${requiredSsid})`
      : `Reception QR (${requiredSsid})`;

  const { data: event, error } = await db
    .from('attendance_events')
    .insert({
      user_id: params.user.id,
      emp_code: params.user.empCode,
      attendance_date_dubai: todayDubai,
      source: 'OFFICE_QR',
      event_kind: eventKind,
      dubai_time_str: dubaiTimeStr,
      late_minutes: eventKind === 'CHECK_IN' ? lateMinutes : 0,
      client_ip: params.clientIp || params.localIp || '',
      latitude: hasValidCoords ? params.latitude! : null,
      longitude: hasValidCoords ? params.longitude! : null,
      distance_m: distanceM,
      note: qrNote,
    })
    .select('*')
    .single();
  if (error || !event) throw new Error(error?.message || 'QR Check-In failed');

  if (eventKind === 'CHECK_IN') {
    await postTeamGroupCheckInCard({
      userId: params.user.id,
      userName: params.user.name,
      userRole: params.user.role,
      avatarUrl: params.user.avatarUrl,
      sourceLabel,
      dubaiTimeStr,
      lateMinutes,
      branchName: branch?.name || OFFICIAL_OFFICE_WIFI.branchName,
    });
  }

  return {
    event,
    dubaiTimeStr,
    lateMinutes,
    distanceM,
    wifiSsid: requiredSsid,
    qrKind,
    wifiVerified: wifiCheck.verified,
  };
}

/**
 * Direct Hardcoded Office Wi-Fi Check-In:
 * Once connected to `Betterway_Mortgage` office Wi-Fi (verified via hardcoded router LAN 10.255.254.0/24
 * or pinned office Etisalat public IP), staff can check in immediately without indoor GPS meter drift blocking them.
 */
export async function processOfficeWifiCheckIn(params: {
  user: SessionUser;
  clientIp?: string;
  localIp?: string;
  wifiSsid?: string;
  latitude?: number;
  longitude?: number;
}) {
  const db = await getSupabaseAdmin();
  const { data: branch } = await db.from('office_branches').select('*').eq('id', 'BR-OUDMETHA').maybeSingle();
  const requiredSsid = isLegacyPlaceholderSsid(branch?.wifi_ssid)
    ? OFFICIAL_OFFICE_WIFI.ssid
    : String(branch?.wifi_ssid).trim();

  const wifiCheck = verifyOfficeWifiConnection({
    clientIp: params.clientIp,
    localIp: params.localIp,
    wifiSsid: params.wifiSsid,
    configuredSsid: requiredSsid,
    configuredCidr: branch?.office_ip_cidr || OFFICIAL_OFFICE_WIFI.defaultAllowedCidr,
  });

  if (!wifiCheck.verified) {
    throw new Error(
      `FORBIDDEN: Connect to "${requiredSsid}" office Wi-Fi (${OFFICIAL_OFFICE_WIFI.lanCidr}) to check in.`,
    );
  }

  const hasValidCoords =
    params.latitude !== undefined &&
    params.longitude !== undefined &&
    Number.isFinite(params.latitude) &&
    Number.isFinite(params.longitude) &&
    params.latitude >= -90 &&
    params.latitude <= 90 &&
    params.longitude >= -180 &&
    params.longitude <= 180;

  const branchLat = Number.isFinite(Number(branch?.latitude)) ? Number(branch?.latitude) : OFFICIAL_OFFICE_WIFI.latitude;
  const branchLng = Number.isFinite(Number(branch?.longitude)) ? Number(branch?.longitude) : OFFICIAL_OFFICE_WIFI.longitude;
  const distanceM = hasValidCoords
    ? haversineDistanceMeters(branchLat, branchLng, params.latitude!, params.longitude!)
    : null;

  const normBranch = branch ? normalizeOfficeBranchWifi(branch as Record<string, unknown>).normalized : null;
  const todayDubai = todayDubaiIso();
  const { dubaiTimeStr, lateMinutes } = getDubaiTimeAndLateMinutes(
    String(normBranch?.shift_start_gst || OFFICIAL_OFFICE_WIFI.shiftStartGst),
    Number(normBranch?.grace_minutes ?? OFFICIAL_OFFICE_WIFI.graceMinutes),
  );

  const { data: existing } = await db
    .from('attendance_events')
    .select('id')
    .eq('user_id', params.user.id)
    .eq('attendance_date_dubai', todayDubai)
    .eq('event_kind', 'CHECK_IN')
    .limit(1)
    .maybeSingle();

  const eventKind = existing ? 'DOOR_REENTRY' : 'CHECK_IN';
  const proofTag = wifiCheck.method === 'office_wifi_lan' ? `LAN ${params.localIp}` : `Office IP`;
  const sourceLabel = `Office Wi-Fi (${requiredSsid})`;

  const { data: event, error } = await db
    .from('attendance_events')
    .insert({
      user_id: params.user.id,
      emp_code: params.user.empCode,
      attendance_date_dubai: todayDubai,
      source: 'OFFICE_QR',
      event_kind: eventKind,
      dubai_time_str: dubaiTimeStr,
      late_minutes: eventKind === 'CHECK_IN' ? lateMinutes : 0,
      client_ip: params.clientIp || params.localIp || '',
      latitude: hasValidCoords ? params.latitude! : null,
      longitude: hasValidCoords ? params.longitude! : null,
      distance_m: distanceM,
      note: `Office Wi-Fi Check-In · ${requiredSsid} (${proofTag})`,
    })
    .select('*')
    .single();
  if (error || !event) throw new Error(error?.message || 'Office Wi-Fi Check-In failed');

  if (eventKind === 'CHECK_IN') {
    await postTeamGroupCheckInCard({
      userId: params.user.id,
      userName: params.user.name,
      userRole: params.user.role,
      avatarUrl: params.user.avatarUrl,
      sourceLabel,
      dubaiTimeStr,
      lateMinutes,
      branchName: branch?.name || OFFICIAL_OFFICE_WIFI.branchName,
    });
  }

  return {
    event,
    eventKind,
    dubaiTimeStr,
    lateMinutes,
    distanceM,
    wifiSsid: requiredSsid,
    verificationMethod: wifiCheck.method,
  };
}

/**
 * Fixed Reception Desk Scanner Mode:
 * Authorized office kiosk (Owner / Office Admin / HR terminal OR PIN-unlocked Standalone Reception Tablet)
 * scans any employee's signed Digital Badge QR (`BWSTAFF:<empCode>:<sig>`) to log
 * instant Check-In without the staff member needing to unlock their own phone.
 */
export async function processFixedKioskBadgeScan(params: {
  kioskActor?: SessionUser;
  standaloneKioskLabel?: string;
  badgeToken: string;
  clientIp?: string;
  wifiSsid?: string;
  latitude?: number;
  longitude?: number;
}) {
  const isStandalone = Boolean(params.standaloneKioskLabel && !params.kioskActor);
  if (!isStandalone) {
    if (
      !params.kioskActor ||
      (params.kioskActor.role !== 'OWNER' &&
        params.kioskActor.role !== 'OFFICE_ADMIN' &&
        params.kioskActor.role !== 'HR_MANAGER')
    ) {
      throw new Error('FORBIDDEN: Fixed Reception Kiosk Scanner requires Owner, HR, or Office Admin terminal.');
    }
  }

  const empCode = verifyStaffBadgeQrToken(params.badgeToken);
  if (!empCode) {
    throw new Error('Invalid or tampered Staff Digital Badge QR code.');
  }

  const db = await getSupabaseAdmin();
  const [{ data: branch }, { data: staffUser }] = await Promise.all([
    db.from('office_branches').select('*').eq('id', 'BR-OUDMETHA').maybeSingle(),
    db
      .from('users')
      .select('id,emp_code,name,role,designation,avatar_url')
      .eq('emp_code', empCode)
      .eq('active', true)
      .maybeSingle(),
  ]);

  if (!staffUser) {
    throw new Error(`No active Betterway staff account found for badge ${empCode}.`);
  }

  const requiredSsid = isLegacyPlaceholderSsid(branch?.wifi_ssid)
    ? OFFICIAL_OFFICE_WIFI.ssid
    : String(branch?.wifi_ssid).trim();
  if (branch?.wifi_lock_enabled) {
    if (params.wifiSsid && !isAllowedOfficeWifiSsid(params.wifiSsid, requiredSsid)) {
      throw new Error(`Fixed Scanner must be connected to "${requiredSsid}" Wi-Fi.`);
    }
    if (branch.office_ip_cidr && (!params.clientIp || !ipMatchesCidrList(params.clientIp, branch.office_ip_cidr))) {
      throw new Error(`Fixed Scanner IP Lock active: connect kiosk to ${requiredSsid} (${branch.office_ip_cidr}).`);
    }
  }

  const normKioskBranch = branch ? normalizeOfficeBranchWifi(branch as Record<string, unknown>).normalized : null;
  const todayDubai = todayDubaiIso();
  const { dubaiTimeStr, lateMinutes } = getDubaiTimeAndLateMinutes(
    String(normKioskBranch?.shift_start_gst || OFFICIAL_OFFICE_WIFI.shiftStartGst),
    Number(normKioskBranch?.grace_minutes ?? OFFICIAL_OFFICE_WIFI.graceMinutes),
  );

  const { data: existing } = await db
    .from('attendance_events')
    .select('id')
    .eq('user_id', staffUser.id)
    .eq('attendance_date_dubai', todayDubai)
    .eq('event_kind', 'CHECK_IN')
    .limit(1)
    .maybeSingle();

  const eventKind = existing ? 'DOOR_REENTRY' : 'CHECK_IN';
  const kioskOriginLabel = isStandalone
    ? `Standalone Tablet (${params.standaloneKioskLabel!.slice(0, 48)})`
    : `Kiosk ${params.kioskActor!.empCode}`;

  const { data: event, error } = await db
    .from('attendance_events')
    .insert({
      user_id: staffUser.id,
      emp_code: staffUser.emp_code,
      attendance_date_dubai: todayDubai,
      source: 'OFFICE_QR',
      event_kind: eventKind,
      dubai_time_str: dubaiTimeStr,
      late_minutes: eventKind === 'CHECK_IN' ? lateMinutes : 0,
      client_ip: params.clientIp || '',
      latitude: params.latitude ?? null,
      longitude: params.longitude ?? null,
      note: `Fixed Reception QR Scanner · ${kioskOriginLabel} · Wi-Fi ${requiredSsid}`,
    })
    .select('*')
    .single();

  if (error || !event) throw new Error(error?.message || 'Fixed Kiosk check-in failed');

  if (eventKind === 'CHECK_IN') {
    await postTeamGroupCheckInCard({
      userId: staffUser.id,
      userName: staffUser.name,
      userRole: staffUser.role,
      avatarUrl: staffUser.avatar_url,
      sourceLabel: isStandalone
        ? `Reception Tablet Kiosk (${requiredSsid})`
        : `Fixed Reception QR Scanner (${requiredSsid})`,
      dubaiTimeStr,
      lateMinutes,
      branchName: branch?.name || OFFICIAL_OFFICE_WIFI.branchName,
    });
  }

  return {
    event,
    eventKind,
    dubaiTimeStr,
    lateMinutes,
    staff: {
      id: staffUser.id,
      empCode: staffUser.emp_code,
      name: staffUser.name,
      designation: staffUser.designation,
      avatarUrl: staffUser.avatar_url,
    },
  };
}
