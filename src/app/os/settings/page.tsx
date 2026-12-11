'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Globe,
  Lock,
  MapPin,
  QrCode,
  Radio,
  RefreshCw,
  Shield,
  ShieldCheck,
  Trash2,
  Video,
  Wifi,
} from '@/components/ui/icons';
import { PageHeader, StatusPill } from '@/components/os/UiKit';
import { OFFICIAL_OFFICE_WIFI } from '@/lib/attendance/office-network';

interface SettingsPayload {
  branch: Record<string, unknown> | null;
  officeWifi?: typeof OFFICIAL_OFFICE_WIFI;
  detectedClientIp?: string;
  settings: Record<string, unknown>;
  websiteUrl: string;
  hikvisionWebhookUrl: string;
  canEditSecurity: boolean;
}

interface LiveKitStatusPayload {
  configured: boolean;
  source: 'env' | 'settings' | 'none';
  url: string;
  apiKeyPreview: string;
  envLocked: boolean;
  updatedAt: string | null;
  canEdit: boolean;
}

interface LiveKitTestPayload {
  ok: boolean;
  latencyMs?: number;
  normalizedUrl?: string;
  activeRoomsCount?: number;
  error?: string;
}

export default function SettingsPage() {
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [cleanBusy, setCleanBusy] = useState(false);
  const [cleanConfirm, setCleanConfirm] = useState('');

  // LiveKit real calling configuration
  const [lkStatus, setLkStatus] = useState<LiveKitStatusPayload | null>(null);
  const [lkUrl, setLkUrl] = useState('');
  const [lkKey, setLkKey] = useState('');
  const [lkSecret, setLkSecret] = useState('');
  const [lkBusy, setLkBusy] = useState(false);
  const [lkTestBusy, setLkTestBusy] = useState(false);
  const [lkTestResult, setLkTestResult] = useState<LiveKitTestPayload | null>(null);

  const [wifiSsid, setWifiSsid] = useState<string>(OFFICIAL_OFFICE_WIFI.ssid);
  const [wifiBssid, setWifiBssid] = useState<string>(OFFICIAL_OFFICE_WIFI.referenceStationMac);
  const [ipCidr, setIpCidr] = useState<string>(OFFICIAL_OFFICE_WIFI.defaultAllowedCidr);
  const [geoRadius, setGeoRadius] = useState(String(OFFICIAL_OFFICE_WIFI.geofenceRadiusM));
  const [wifiLock, setWifiLock] = useState(true);
  const [geoLock, setGeoLock] = useState(true);
  const [hikSerial, setHikSerial] = useState('DS-K1T342MFX-OUDMETHA');
  const [hikIp, setHikIp] = useState('10.255.254.201');
  const [hikMode, setHikMode] = useState<'SINGLE_ENTRY_READER' | 'DUAL_READER'>('SINGLE_ENTRY_READER');
  const [shiftStart, setShiftStart] = useState<string>(OFFICIAL_OFFICE_WIFI.shiftStartGst);
  const [shiftEnd, setShiftEnd] = useState<string>(OFFICIAL_OFFICE_WIFI.shiftEndGst);
  const [graceMin, setGraceMin] = useState(String(OFFICIAL_OFFICE_WIFI.graceMinutes));

  const load = useCallback(async () => {
    const [r, lkRes] = await Promise.all([
      fetch('/api/v1/settings', { cache: 'no-store' }),
      fetch('/api/v1/settings/livekit', { cache: 'no-store' }),
    ]);
    if (lkRes.ok) {
      const lk = (await lkRes.json()) as LiveKitStatusPayload;
      setLkStatus(lk);
      if (lk.url) setLkUrl(lk.url);
    }
    if (!r.ok) return;
    const j = (await r.json()) as SettingsPayload;
    setData(j);
    if (j.branch) {
      setWifiSsid(String(j.branch.wifi_ssid || OFFICIAL_OFFICE_WIFI.ssid));
      setWifiBssid(String(j.branch.wifi_bssid || OFFICIAL_OFFICE_WIFI.referenceStationMac));
      setIpCidr(String(j.branch.office_ip_cidr || OFFICIAL_OFFICE_WIFI.defaultAllowedCidr));
      setGeoRadius(String(j.branch.geofence_radius_m || OFFICIAL_OFFICE_WIFI.geofenceRadiusM));
      setWifiLock(j.branch.wifi_lock_enabled !== undefined ? Boolean(j.branch.wifi_lock_enabled) : true);
      setGeoLock(j.branch.geofence_lock_enabled !== undefined ? Boolean(j.branch.geofence_lock_enabled) : true);
      setHikSerial(String(j.branch.hikvision_device_serial || 'DS-K1T342MFX-OUDMETHA'));
      setHikIp(String(j.branch.hikvision_local_ip || '10.255.254.201'));
      setHikMode((j.branch.hikvision_reader_mode as 'SINGLE_ENTRY_READER' | 'DUAL_READER') || 'SINGLE_ENTRY_READER');
      setShiftStart(String(j.branch.shift_start_gst || OFFICIAL_OFFICE_WIFI.shiftStartGst));
      setShiftEnd(String(j.branch.shift_end_gst || OFFICIAL_OFFICE_WIFI.shiftEndGst));
      setGraceMin(String(j.branch.grace_minutes ?? OFFICIAL_OFFICE_WIFI.graceMinutes));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveLiveKit(e: React.FormEvent) {
    e.preventDefault();
    setLkBusy(true);
    setError('');
    setNotice('');
    setLkTestResult(null);
    try {
      const r = await fetch('/api/v1/settings/livekit', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: lkUrl.trim(),
          apiKey: lkKey.trim(),
          ...(lkSecret.trim() ? { apiSecret: lkSecret.trim() } : {}),
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Could not save LiveKit credentials');
      setLkStatus(j);
      setLkUrl(j.url || lkUrl);
      setLkKey('');
      setLkSecret('');
      setNotice(`LiveKit calling server connected (${j.url}). Web OS & Mobile voice/video calls are live immediately.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'LiveKit save failed');
    } finally {
      setLkBusy(false);
    }
  }

  async function testLiveKit() {
    setLkTestBusy(true);
    setError('');
    setLkTestResult(null);
    try {
      const r = await fetch('/api/v1/settings/livekit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(lkUrl.trim() ? { url: lkUrl.trim() } : {}),
          ...(lkKey.trim() ? { apiKey: lkKey.trim() } : {}),
          ...(lkSecret.trim() ? { apiSecret: lkSecret.trim() } : {}),
        }),
      });
      const j = (await r.json()) as LiveKitTestPayload;
      setLkTestResult(j);
    } catch (err: unknown) {
      setLkTestResult({ ok: false, error: err instanceof Error ? err.message : 'Test request failed' });
    } finally {
      setLkTestBusy(false);
    }
  }

  async function clearLiveKit() {
    setLkBusy(true);
    setError('');
    setNotice('');
    setLkTestResult(null);
    try {
      const r = await fetch('/api/v1/settings/livekit', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear' }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Could not clear LiveKit settings');
      setLkStatus(j);
      setLkUrl(j.url || '');
      setLkKey('');
      setLkSecret('');
      setNotice('Cleared saved LiveKit credentials from Owner Settings.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Clear failed');
    } finally {
      setLkBusy(false);
    }
  }

  function pinDetectedOfficeIp() {
    const ip = data?.detectedClientIp?.trim();
    if (!ip || ip === '127.0.0.1' || !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
      setError('Connect from the Betterway_Mortgage office Wi-Fi to detect your live Etisalat public IPv4.');
      return;
    }
    const existing = ipCidr.split(',').map((s) => s.trim()).filter(Boolean);
    const entry = `${ip}/32`;
    if (!existing.includes(entry) && !existing.includes(ip)) {
      setIpCidr([...existing, entry].join(','));
      setNotice(`Added live office IP ${entry} to Allowed Office CIDR list. Click "Save Owner Security Configuration" to lock it.`);
    } else {
      setNotice(`Current office IP ${entry} is already pinned.`);
    }
  }

  function applyOfficialWifiPreset() {
    setWifiSsid(OFFICIAL_OFFICE_WIFI.ssid);
    setWifiBssid(OFFICIAL_OFFICE_WIFI.referenceStationMac);
    setIpCidr(OFFICIAL_OFFICE_WIFI.defaultAllowedCidr);
    setGeoRadius(String(OFFICIAL_OFFICE_WIFI.geofenceRadiusM));
    setShiftStart(OFFICIAL_OFFICE_WIFI.shiftStartGst);
    setShiftEnd(OFFICIAL_OFFICE_WIFI.shiftEndGst);
    setGraceMin(String(OFFICIAL_OFFICE_WIFI.graceMinutes));
    setWifiLock(true);
    setGeoLock(true);
    setNotice('Loaded verified Betterway_Mortgage router & 09:25–18:30 (+5m grace) duty profile. Click Save to apply.');
  }

  async function saveSecurity(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch('/api/v1/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branch: {
            wifi_ssid: wifiSsid,
            wifi_bssid: wifiBssid,
            office_ip_cidr: ipCidr,
            geofence_radius_m: Number(geoRadius),
            wifi_lock_enabled: wifiLock,
            geofence_lock_enabled: geoLock,
            hikvision_device_serial: hikSerial,
            hikvision_local_ip: hikIp,
            hikvision_reader_mode: hikMode,
            shift_start_gst: shiftStart,
            shift_end_gst: shiftEnd,
            grace_minutes: Number(graceMin),
          },
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Settings save failed');
      setNotice(`Office Wi-Fi (${wifiSsid}) & GPS Geofence QR security settings saved cleanly.`);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  async function syncStaffFromWebsite() {
    setSyncBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch('/api/v1/staff/sync-website', { method: 'POST' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Staff sync failed');
      const count = j.updatedUsers ?? j.rosterCount ?? 0;
      setNotice(`Synced ${count} real staff profiles & studio portraits from BetterwayMortgages.com (passwords untouched).`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncBusy(false);
    }
  }

  async function runProductionCleanReset() {
    setCleanBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch('/api/v1/admin/production-clean', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: cleanConfirm.trim() }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Clean reset failed');
      setCleanConfirm('');
      setNotice(
        `Production clean slate complete! Wiped dummy operational rows across ${j.clearedTables?.length ?? 0} tables while keeping all 9 real Staff & Owner logins + passwords intact.`,
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Clean reset failed');
    } finally {
      setCleanBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Owner-Locked Security · Betterway_Mortgage Wi-Fi · Cloudflare + AWS · Production Controls"
        title="Settings &"
        accent="Office Security"
        subtitle="Lock QR attendance strictly to the Betterway_Mortgage office Wi-Fi (10.255.254.0/24), sync real staff photos from BetterwayMortgages.com, and run commercial production resets."
        actions={
          <Link href="/os/qr-scanner" className="bw-btn bw-btn-gold text-xs py-2 min-h-[36px] no-underline">
            <QrCode size={13} /> Open Fixed QR Scanner
          </Link>
        }
      />

      {error && (
        <div className="rounded-xl border border-[var(--bw-danger-line)]/40 bg-[var(--bw-danger-tint)] p-3 text-xs font-semibold text-[var(--bw-danger)]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-[var(--bw-primary-line)]/35 bg-[var(--bw-primary-tint)] p-3 text-xs font-semibold text-[var(--bw-primary-ink)] flex items-center gap-2">
          <CheckCircle2 size={14} /> {notice}
        </div>
      )}

      {/* Verified Office Router Hardware Specification Banner */}
      <div className="bw-glossy-black p-5 grid md:grid-cols-4 gap-4 text-xs text-white">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[var(--bw-gold-soft)] font-bold flex items-center gap-1">
            <Wifi size={12} /> Verified Office Wi-Fi
          </div>
          <div className="font-mono-num text-base font-extrabold mt-0.5">{OFFICIAL_OFFICE_WIFI.ssid}</div>
          <div className="text-[11px] text-slate-300">{OFFICIAL_OFFICE_WIFI.protocol} · {OFFICIAL_OFFICE_WIFI.security}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Band &amp; Gateway</div>
          <div className="font-mono-num text-sm font-bold mt-0.5">{OFFICIAL_OFFICE_WIFI.gatewayIp}</div>
          <div className="text-[11px] text-slate-300">{OFFICIAL_OFFICE_WIFI.bandChannel} · LAN {OFFICIAL_OFFICE_WIFI.lanCidr}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">ISP DNS &amp; Reference MAC</div>
          <div className="font-mono-num text-[11.5px] font-bold mt-0.5">{OFFICIAL_OFFICE_WIFI.dnsServers.join(' / ')}</div>
          <div className="text-[11px] text-slate-300 font-mono-num">MAC: {OFFICIAL_OFFICE_WIFI.referenceStationMac}</div>
        </div>
        <div className="flex flex-col justify-between items-start md:items-end gap-2">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
            Detected Request IP: <span className="text-white font-mono-num">{data?.detectedClientIp || '—'}</span>
          </div>
          {data?.canEditSecurity && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={pinDetectedOfficeIp}
                className="px-3 py-1.5 rounded-lg bg-[var(--bw-primary)] hover:bg-[var(--bw-primary-hover)] text-white text-[11px] font-bold cursor-pointer"
              >
                + Pin Current Office Public IP
              </button>
              <button
                type="button"
                onClick={applyOfficialWifiPreset}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold cursor-pointer"
              >
                Load Preset
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-5">
        <form onSubmit={saveSecurity} className="lg:col-span-2 rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold flex items-center gap-1.5">
              <MapPin size={15} className="text-[var(--bw-emerald)]" /> Office 603 HQ — Umm Hurair 2 / Oud Metha
            </h2>
            <StatusPill label={data?.canEditSecurity ? 'Owner Write Enabled' : 'Read-Only (Owner Required)'} tone={data?.canEditSecurity ? 'emerald' : 'gold'} />
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1">
                <Wifi size={11} className="inline mr-1" /> Fixed Office Wi-Fi SSID
              </label>
              <input
                disabled={!data?.canEditSecurity}
                value={wifiSsid}
                onChange={(e) => setWifiSsid(e.target.value)}
                className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1">
                Office Reference MAC / BSSID
              </label>
              <input
                disabled={!data?.canEditSecurity}
                value={wifiBssid}
                onChange={(e) => setWifiBssid(e.target.value)}
                className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1">
                Allowed Office IP / CIDR List (LAN {OFFICIAL_OFFICE_WIFI.lanCidr} + Office Etisalat Public IPv4/32)
              </label>
              <input
                disabled={!data?.canEditSecurity}
                value={ipCidr}
                onChange={(e) => setIpCidr(e.target.value)}
                className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1">
                GPS Geofence Radius (meters around 25.2397, 55.3119)
              </label>
              <input
                disabled={!data?.canEditSecurity}
                type="number"
                value={geoRadius}
                onChange={(e) => setGeoRadius(e.target.value)}
                className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1">Duty Start (GST)</label>
                <input
                  disabled={!data?.canEditSecurity}
                  value={shiftStart}
                  onChange={(e) => setShiftStart(e.target.value)}
                  placeholder="09:25"
                  className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1">Grace (Min)</label>
                <input
                  disabled={!data?.canEditSecurity}
                  type="number"
                  value={graceMin}
                  onChange={(e) => setGraceMin(e.target.value)}
                  placeholder="5"
                  className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1">Duty End (GST)</label>
                <input
                  disabled={!data?.canEditSecurity}
                  value={shiftEnd}
                  onChange={(e) => setShiftEnd(e.target.value)}
                  placeholder="18:30"
                  className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-2">
              <input disabled={!data?.canEditSecurity} type="checkbox" checked={wifiLock} onChange={(e) => setWifiLock(e.target.checked)} />
              Enforce <strong>Betterway_Mortgage</strong> Office Wi-Fi &amp; IP Lock
            </label>
            <label className="flex items-center gap-2">
              <input disabled={!data?.canEditSecurity} type="checkbox" checked={geoLock} onChange={(e) => setGeoLock(e.target.checked)} />
              Enforce Oud Metha GPS Geofence Lock
            </label>
          </div>

          {data?.canEditSecurity ? (
            <button disabled={busy} className="rounded-xl bg-[var(--bw-primary-hover)] text-white px-5 py-2.5 text-xs font-bold cursor-pointer">
              {busy ? 'Saving…' : 'Save Owner Security Configuration'}
            </button>
          ) : (
            <div className="rounded-xl bg-[var(--bw-warning)]/10 border border-[var(--bw-warning-line)]/30 p-3 text-xs flex items-center gap-2">
              <Lock size={14} className="text-[var(--bw-warning)]" /> Only Owners (Warda Kapadia or Shabib Siraj) can modify geofence or Wi-Fi security settings.
            </div>
          )}
        </form>

        <div className="space-y-4">
          <div className="rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-5 space-y-3 text-xs">
            <h3 className="text-sm font-extrabold flex items-center gap-1.5">
              <Globe size={15} className="text-[var(--bw-emerald)]" /> Website Repo &amp; Real Staff Sync
            </h3>
            <p className="text-[11px] text-[var(--bw-muted)] leading-relaxed">
              Connected to <strong>swkpropertiesuae/BETTERWAYMORTGAGES</strong> ({data?.websiteUrl}). Syncs official studio portraits, bios, LinkedIn profiles, and verified UAE phone numbers for all 9 Owners &amp; Staff without touching passwords.
            </p>
            <button
              type="button"
              disabled={syncBusy}
              onClick={() => void syncStaffFromWebsite()}
              className="bw-btn bw-btn-obsidian w-full text-xs py-2"
            >
              <RefreshCw size={13} className="text-[var(--bw-gold-soft)]" />
              {syncBusy ? 'Syncing Staff & Photos…' : 'Sync Real Staff & Photos from Website'}
            </button>
            <div className="pt-2 border-t border-[var(--bw-line)] flex items-center gap-1.5 text-[11px] text-[var(--bw-primary-ink)] font-semibold">
              <ShieldCheck size={13} /> Cloudflare Edge Frontend + AWS Backend Ready
            </div>
          </div>

          {/* Owner-Only Commercial Production Clean Slate Reset */}
          <div className="rounded-2xl border border-[var(--bw-danger-line)]/40 bg-[var(--bw-danger-tint)]/50 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-extrabold text-[var(--bw-danger)] flex items-center gap-1.5">
              <DatabaseBackup size={15} /> Commercial Production Clean Reset
            </h3>
            <p className="text-[11px] text-[var(--bw-ink)] leading-relaxed">
              Permanently deletes all test/dummy leads, case logins, pipeline deals, chat messages, attendance logs, expenses, and notifications while keeping <strong>all 9 real Staff &amp; Owner accounts with their exact usernames &amp; passwords</strong> plus master bank/document catalogs intact.
            </p>
            {data?.canEditSecurity ? (
              <div className="space-y-2">
                <input
                  value={cleanConfirm}
                  onChange={(e) => setCleanConfirm(e.target.value)}
                  placeholder="Type RESET_PRODUCTION_KEEP_STAFF_ONLY"
                  className="w-full rounded-xl border border-[var(--bw-danger-line)]/40 bg-[var(--bw-card)] px-3 py-2 text-[11px] font-mono-num"
                />
                <button
                  type="button"
                  disabled={cleanBusy || cleanConfirm.trim() !== 'RESET_PRODUCTION_KEEP_STAFF_ONLY'}
                  onClick={() => void runProductionCleanReset()}
                  className="w-full rounded-xl bg-[var(--bw-danger)] disabled:opacity-45 text-white py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 size={13} /> {cleanBusy ? 'Clearing Dummy Data…' : 'Wipe Dummy Data & Keep Staff Only'}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--bw-muted)]">
                <AlertTriangle size={13} /> Owner sign-in required to execute Production Clean Reset.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* LiveKit Real Calling Server (Voice & Video SFU — Web OS + Android/iOS Mobile) */}
      <div id="livekit" className="rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold flex items-center gap-1.5">
              <Video size={15} className="text-[var(--bw-emerald)]" /> LiveKit Real Calling Server (Web &amp; Mobile Voice / Video)
            </h2>
            <p className="text-[11px] text-[var(--bw-muted)] mt-0.5">
              Powers real-time 1:1 and desk group voice/video calls across Android, iOS, and Web Betterway Inside. Works with <strong>LiveKit Cloud</strong> (free tier) or self-hosted <code>deploy/livekit</code>.
            </p>
          </div>
          <StatusPill
            label={
              lkStatus?.configured
                ? lkStatus.source === 'env'
                  ? 'Connected · Amplify Env Vars'
                  : 'Connected · OS Settings'
                : 'Not Connected Yet'
            }
            tone={lkStatus?.configured ? 'emerald' : 'gold'}
          />
        </div>

        {lkStatus?.envLocked && (
          <div className="rounded-xl bg-[var(--bw-primary-tint)] border border-[var(--bw-primary-line)]/40 p-3 text-xs text-[var(--bw-primary-ink)]">
            Active credentials are loaded from AWS Amplify environment variables (<code>LIVEKIT_URL</code>, <code>LIVEKIT_API_KEY</code>, <code>LIVEKIT_API_SECRET</code>) for <strong>{lkStatus.url}</strong> (Key: <code>{lkStatus.apiKeyPreview}</code>). Click <strong>Test Connection</strong> below to verify reachability.
          </div>
        )}

        <form onSubmit={saveLiveKit} className="grid sm:grid-cols-3 gap-3 text-xs">
          <div className="sm:col-span-3">
            <label className="block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1">
              <Radio size={11} className="inline mr-1" /> LiveKit WebSocket URL (wss://…)
            </label>
            <input
              disabled={!lkStatus?.canEdit || lkStatus?.envLocked}
              value={lkUrl}
              onChange={(e) => setLkUrl(e.target.value)}
              placeholder="wss://betterway-xxxx.livekit.cloud"
              className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
            />
          </div>
          <div className="sm:col-span-1">
            <label className="block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1">
              LiveKit API Key {lkStatus?.apiKeyPreview ? `(Saved: ${lkStatus.apiKeyPreview})` : ''}
            </label>
            <input
              disabled={!lkStatus?.canEdit || lkStatus?.envLocked}
              value={lkKey}
              onChange={(e) => setLkKey(e.target.value)}
              placeholder={lkStatus?.apiKeyPreview ? 'Enter new key to replace…' : 'APIxxxxxxxxxxxx'}
              autoComplete="off"
              className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1">
              LiveKit API Secret {lkStatus?.configured && !lkStatus?.envLocked ? '(stored securely — leave blank to keep existing)' : ''}
            </label>
            <input
              type="password"
              disabled={!lkStatus?.canEdit || lkStatus?.envLocked}
              value={lkSecret}
              onChange={(e) => setLkSecret(e.target.value)}
              placeholder={lkStatus?.configured ? '••••••••••••••••••••••••' : 'Paste LiveKit API Secret'}
              autoComplete="new-password"
              className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
            />
          </div>

          {lkTestResult && (
            <div
              className={`sm:col-span-3 rounded-xl p-3 text-xs font-semibold border ${
                lkTestResult.ok
                  ? 'bg-[var(--bw-primary-tint)] border-[var(--bw-primary-line)] text-[var(--bw-primary-ink)]'
                  : 'bg-[var(--bw-danger-tint)] border-[var(--bw-danger-line)]/40 text-[var(--bw-danger)]'
              }`}
            >
              {lkTestResult.ok
                ? `LiveKit handshake verified (${lkTestResult.latencyMs ?? 0}ms) · ${lkTestResult.normalizedUrl} · ${lkTestResult.activeRoomsCount ?? 0} active room(s). Real voice & video calls are ready!`
                : `Connection test failed: ${lkTestResult.error || 'Could not reach LiveKit server.'}`}
            </div>
          )}

          {lkStatus?.canEdit ? (
            <div className="sm:col-span-3 flex flex-wrap items-center gap-2 pt-1">
              {!lkStatus?.envLocked && (
                <button
                  type="submit"
                  disabled={lkBusy}
                  className="rounded-xl bg-[var(--bw-primary-hover)] text-white px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {lkBusy ? 'Saving…' : 'Save LiveKit Credentials'}
                </button>
              )}
              <button
                type="button"
                disabled={lkTestBusy}
                onClick={() => void testLiveKit()}
                className="rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] hover:bg-[var(--bw-panel)] hover:text-white px-4 py-2 text-xs font-bold cursor-pointer transition disabled:opacity-50"
              >
                {lkTestBusy ? 'Testing Handshake…' : 'Test LiveKit Connection'}
              </button>
              {lkStatus.source === 'settings' && (
                <button
                  type="button"
                  disabled={lkBusy}
                  onClick={() => void clearLiveKit()}
                  className="rounded-xl border border-[var(--bw-danger-line)]/40 text-[var(--bw-danger)] px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Disconnect
                </button>
              )}
            </div>
          ) : (
            <div className="sm:col-span-3 rounded-xl bg-[var(--bw-gold-tint)] border border-[var(--bw-gold-line)]/40 p-2.5 text-xs text-[var(--bw-gold-ink)] flex items-center gap-2">
              <Lock size={13} /> Only Owners &amp; Office Admin can configure LiveKit calling credentials.
            </div>
          )}
        </form>

        <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)] p-3 text-[11px] text-[var(--bw-muted)] leading-relaxed">
          <strong className="text-[var(--bw-ink)]">1-Minute LiveKit Cloud Setup:</strong> Create a free project at <strong>cloud.livekit.io</strong> → open <strong>Settings → Keys</strong> → copy the <strong>WebSocket URL</strong> (<code>wss://…livekit.cloud</code>), <strong>API Key</strong>, and <strong>API Secret</strong> above, click <strong>Test LiveKit Connection</strong>, then <strong>Save</strong>. Alternatively run <code>deploy/livekit/setup.sh</code> on your own Ubuntu VPS or set <code>LIVEKIT_URL</code>, <code>LIVEKIT_API_KEY</code>, <code>LIVEKIT_API_SECRET</code> in AWS Amplify Environment Variables.
        </div>
      </div>

      <div className="rounded-2xl bg-[var(--bw-primary-hover)] text-white border border-[var(--bw-gold)]/35 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <Shield size={15} className="text-[var(--bw-gold-soft)]" />
          <span>
            <strong>Infrastructure Architecture:</strong> Frontend &amp; Domain served via <strong>Cloudflare Edge</strong> (WAF, TLS 1.3, Worker proxy) connected to <strong>AWS Backend</strong> (<code>me-central-1</code> UAE ECS Fargate / ALB + RDS/Supabase).
          </span>
        </div>
        <span className="font-mono-num text-[11px] text-[var(--bw-gold-soft)]">Zero SWK Public Branding Guard Active</span>
      </div>
    </div>
  );
}
