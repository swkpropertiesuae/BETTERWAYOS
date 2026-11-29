'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Globe, Lock, MapPin, Shield, Wifi } from '@/components/ui/icons';
import { PageHeader, StatusPill } from '@/components/os/UiKit';

interface SettingsPayload {
  branch: Record<string, unknown> | null;
  settings: Record<string, unknown>;
  websiteUrl: string;
  hikvisionWebhookUrl: string;
  canEditSecurity: boolean;
}

export default function SettingsPage() {
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [wifiSsid, setWifiSsid] = useState('Betterway-OudMetha-5G');
  const [ipCidr, setIpCidr] = useState('127.0.0.1/32,10.0.0.0/8,192.168.0.0/16');
  const [geoRadius, setGeoRadius] = useState('150');
  const [wifiLock, setWifiLock] = useState(true);
  const [geoLock, setGeoLock] = useState(true);
  const [hikSerial, setHikSerial] = useState('DS-K1T342MFX-OUDMETHA');
  const [hikIp, setHikIp] = useState('192.168.1.201');
  const [hikMode, setHikMode] = useState<'SINGLE_ENTRY_READER' | 'DUAL_READER'>('SINGLE_ENTRY_READER');
  const [shiftStart, setShiftStart] = useState('09:00');
  const [graceMin, setGraceMin] = useState('15');

  const load = useCallback(async () => {
    const r = await fetch('/api/v1/settings', { cache: 'no-store' });
    if (!r.ok) return;
    const j = (await r.json()) as SettingsPayload;
    setData(j);
    if (j.branch) {
      setWifiSsid(String(j.branch.wifi_ssid || 'Betterway-OudMetha-5G'));
      setIpCidr(String(j.branch.office_ip_cidr || ''));
      setGeoRadius(String(j.branch.geofence_radius_m || 150));
      setWifiLock(Boolean(j.branch.wifi_lock_enabled));
      setGeoLock(Boolean(j.branch.geofence_lock_enabled));
      setHikSerial(String(j.branch.hikvision_device_serial || 'DS-K1T342MFX-OUDMETHA'));
      setHikIp(String(j.branch.hikvision_local_ip || '192.168.1.201'));
      setHikMode((j.branch.hikvision_reader_mode as 'SINGLE_ENTRY_READER' | 'DUAL_READER') || 'SINGLE_ENTRY_READER');
      setShiftStart(String(j.branch.shift_start_gst || '09:00'));
      setGraceMin(String(j.branch.grace_minutes ?? 15));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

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
            office_ip_cidr: ipCidr,
            geofence_radius_m: Number(geoRadius),
            wifi_lock_enabled: wifiLock,
            geofence_lock_enabled: geoLock,
            hikvision_device_serial: hikSerial,
            hikvision_local_ip: hikIp,
            hikvision_reader_mode: hikMode,
            shift_start_gst: shiftStart,
            grace_minutes: Number(graceMin),
          },
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Settings save failed');
      setNotice('Oud Metha Office Wi-Fi & GPS Geofence QR settings saved cleanly.');
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Owner-Locked Security · Al Nasr Plaza Oud Metha · QR Geofence · Website Sync"
        title="Settings &"
        accent="Office Security"
        subtitle="Configure Oud Metha office Wi-Fi CIDR, GPS geofence lock, 20-second Reception QR shift rules, and live BetterwayMortgages.com two-way webhook connectivity."
      />

      {error && <div className="rounded-xl border border-[var(--bw-danger-line)]/40 bg-[var(--bw-danger-tint)] p-3 text-xs font-semibold text-[var(--bw-danger)]">{error}</div>}
      {notice && (
        <div className="rounded-xl border border-[var(--bw-primary-line)]/35 bg-[var(--bw-primary-tint)] dark:bg-[var(--bw-primary-tint)]/30 p-3 text-xs font-semibold text-[var(--bw-primary-ink)] dark:text-[var(--bw-primary-bright)] flex items-center gap-2">
          <CheckCircle2 size={14} /> {notice}
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-5">
        <form onSubmit={saveSecurity} className="lg:col-span-2 rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold flex items-center gap-1.5">
              <MapPin size={15} className="text-[var(--bw-emerald)]" /> Oud Metha HQ — Al Nasr Plaza (Plot 319-310)
            </h2>
            <StatusPill label={data?.canEditSecurity ? 'Owner Write Enabled' : 'Read-Only (Owner Required)'} tone={data?.canEditSecurity ? 'emerald' : 'gold'} />
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1">
                <Wifi size={11} className="inline mr-1" /> Office Wi-Fi SSID
              </label>
              <input
                disabled={!data?.canEditSecurity}
                value={wifiSsid}
                onChange={(e) => setWifiSsid(e.target.value)}
                className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1">
                Allowed Office IP / CIDR List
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
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1">Shift Start (GST)</label>
                <input
                  disabled={!data?.canEditSecurity}
                  value={shiftStart}
                  onChange={(e) => setShiftStart(e.target.value)}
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
                  className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 font-mono-num"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-2">
              <input disabled={!data?.canEditSecurity} type="checkbox" checked={wifiLock} onChange={(e) => setWifiLock(e.target.checked)} />
              Enforce Oud Metha Office Wi-Fi IP Lock
            </label>
            <label className="flex items-center gap-2">
              <input disabled={!data?.canEditSecurity} type="checkbox" checked={geoLock} onChange={(e) => setGeoLock(e.target.checked)} />
              Enforce GPS Geofence Lock
            </label>
          </div>

          {data?.canEditSecurity ? (
            <button disabled={busy} className="rounded-xl bg-[var(--bw-primary-hover)] text-white px-5 py-2.5 text-xs font-bold">
              {busy ? 'Saving…' : 'Save Owner Security Configuration'}
            </button>
          ) : (
            <div className="rounded-xl bg-[var(--bw-warning)]/10 border border-[var(--bw-warning-line)]/30 p-3 text-xs flex items-center gap-2">
              <Lock size={14} className="text-[var(--bw-warning)]" /> Only Owners (Warda Kapadia or Shabib Siraj) can modify geofence or Wi-Fi security settings.
            </div>
          )}
        </form>

        <div className="space-y-4">
          <div className="rounded-2xl bg-[var(--bw-primary-hover)] text-white border border-[var(--bw-gold)]/35 p-5 space-y-2.5">
            <h3 className="text-sm font-extrabold flex items-center gap-1.5 text-[var(--bw-gold-bright)]">
              <Shield size={15} /> Reception QR Attendance Active
            </h3>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Staff check-in runs via the 20-second rotating cryptographic QR code at Al Nasr Plaza, Oud Metha with Wi-Fi CIDR &amp; GPS geofence verification, automatically posting Check-In cards to <strong>#attendance-checkin</strong>. Optional door hardware integration is currently paused.
            </p>
          </div>

          <div className="rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-5 space-y-2.5 text-xs">
            <h3 className="text-sm font-extrabold flex items-center gap-1.5">
              <Globe size={15} className="text-[var(--bw-emerald)]" /> Website &amp; OS Two-Way Sync
            </h3>
            <div>
              <span className="text-[var(--bw-muted)]">Connected Public Website:</span>{' '}
              <strong className="font-mono-num">{data?.websiteUrl}</strong>
            </div>
            <div>
              <span className="text-[var(--bw-muted)]">Live CMS Feed:</span>{' '}
              <code className="text-[11px] text-[var(--bw-emerald)]">/api/v1/public/cms</code>
            </div>
            <div>
              <span className="text-[var(--bw-muted)]">Website Lead Intake Webhook:</span>{' '}
              <code className="text-[11px] text-[var(--bw-emerald)]">/api/v1/intake/leads</code>
            </div>
            <div className="pt-2 border-t border-[var(--bw-line)] flex items-center gap-1.5 text-[11px] text-[var(--bw-primary-ink)] dark:text-[var(--bw-primary-bright)] font-semibold">
              <Shield size={13} /> Zero SWK Public Branding Guard Enforced
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
