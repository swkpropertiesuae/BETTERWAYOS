'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  LogOut,
  MessageCircle,
  Moon,
  Radio,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
} from '@/components/ui/icons';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import { BrowserPushToggleButton } from '@/components/os/InsideLiveNotifier';
import type { PbxConfigDto, PbxExtensionMapItem, WhatsAppConfigDto } from './types';

interface InsideIntegrationsPanelProps {
  pbxConfig: PbxConfigDto | null;
  whatsappConfig: WhatsAppConfigDto | null;
  dark: boolean;
  canInstallPwa: boolean;
  onToggleDark: () => void;
  onInstallPwa: () => void;
  onLogout: () => Promise<void>;
  onReloadConfigs: () => Promise<void>;
  onSyncStatuses: (statuses: Record<string, boolean>) => void;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

export function InsideIntegrationsPanel({
  pbxConfig,
  whatsappConfig,
  dark,
  canInstallPwa,
  onToggleDark,
  onInstallPwa,
  onLogout,
  onReloadConfigs,
  onSyncStatuses,
  onToast,
}: InsideIntegrationsPanelProps) {
  // Cloud PBX form draft
  const [pbxApiKey, setPbxApiKey] = useState('');
  const [pbxApiSecret, setPbxApiSecret] = useState('');
  const [pbxId, setPbxId] = useState(pbxConfig?.pbxId || '');
  const [pbxDefaultDid, setPbxDefaultDid] = useState(pbxConfig?.defaultDid || '');
  const [pbxSmsCallerId, setPbxSmsCallerId] = useState(pbxConfig?.smsCallerId || '');
  const [pbxFallbackExt, setPbxFallbackExt] = useState(pbxConfig?.defaultFallbackExt || '100');
  const [pbxAutoRoute, setPbxAutoRoute] = useState(pbxConfig?.autoRouteToAdvisor ?? true);
  const [pbxAutoLead, setPbxAutoLead] = useState(pbxConfig?.autoCreateLeadOnUnknownCall ?? false);
  const [pbxAutoRecord, setPbxAutoRecord] = useState(pbxConfig?.autoRecordDefault ?? true);
  const [extMap, setExtMap] = useState<Record<string, PbxExtensionMapItem>>(pbxConfig?.extensionMap || {});
  const [pbxBusy, setPbxBusy] = useState(false);
  const [pbxTestResult, setPbxTestResult] = useState<{
    ok: boolean;
    message: string;
    balance?: string;
    pbxId?: string;
    extensions?: string[];
  } | null>(null);

  // WhatsApp Business Cloud API form draft
  const [waPhoneId, setWaPhoneId] = useState(whatsappConfig?.phoneNumberId || '');
  const [waWabaId, setWaWabaId] = useState(whatsappConfig?.wabaId || '');
  const [waAccessToken, setWaAccessToken] = useState('');
  const [waVerifyToken, setWaVerifyToken] = useState('');
  const [waAppSecret, setWaAppSecret] = useState('');
  const [waDisplayPhone, setWaDisplayPhone] = useState(whatsappConfig?.displayPhoneNumber || '+971 55 155 4680');
  const [waBusy, setWaBusy] = useState(false);
  const [waTestResult, setWaTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const [origin, setOrigin] = useState('https://os.betterwaymortgages.ae');

  useEffect(() => {
    if (typeof window !== 'undefined') setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    if (!pbxConfig) return;
    setPbxId(pbxConfig.pbxId || '');
    setPbxDefaultDid(pbxConfig.defaultDid || '');
    setPbxSmsCallerId(pbxConfig.smsCallerId || '');
    setPbxFallbackExt(pbxConfig.defaultFallbackExt || '100');
    setPbxAutoRoute(pbxConfig.autoRouteToAdvisor);
    setPbxAutoLead(pbxConfig.autoCreateLeadOnUnknownCall);
    setPbxAutoRecord(pbxConfig.autoRecordDefault);
    setExtMap(pbxConfig.extensionMap || {});
  }, [pbxConfig]);

  useEffect(() => {
    if (!whatsappConfig) return;
    setWaPhoneId(whatsappConfig.phoneNumberId || '');
    setWaWabaId(whatsappConfig.wabaId || '');
    setWaDisplayPhone(whatsappConfig.displayPhoneNumber || '+971 55 155 4680');
  }, [whatsappConfig]);

  const copyText = (val: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(val);
      onToast(`Copied ${label}`);
    }
  };

  const savePbx = async (e: React.FormEvent) => {
    e.preventDefault();
    setPbxBusy(true);
    try {
      const r = await fetch('/api/v1/pbx/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(pbxApiKey.trim() ? { apiKey: pbxApiKey.trim() } : {}),
          ...(pbxApiSecret.trim() ? { apiSecret: pbxApiSecret.trim() } : {}),
          pbxId,
          defaultDid: pbxDefaultDid,
          smsCallerId: pbxSmsCallerId,
          defaultFallbackExt: pbxFallbackExt,
          autoRouteToAdvisor: pbxAutoRoute,
          autoCreateLeadOnUnknownCall: pbxAutoLead,
          autoRecordDefault: pbxAutoRecord,
          extensionMap: extMap,
        }),
      });
      const d = (await r.json()) as { ok?: boolean; error?: string };
      if (!r.ok || !d.ok) {
        onToast(d.error || 'Could not save Cloud PBX configuration', 'err');
        return;
      }
      setPbxApiKey('');
      setPbxApiSecret('');
      onToast('Betterway Cloud PBX configuration & extension mapping saved');
      await onReloadConfigs();
    } finally {
      setPbxBusy(false);
    }
  };

  const testPbx = async () => {
    setPbxBusy(true);
    setPbxTestResult(null);
    try {
      const r = await fetch('/api/v1/pbx/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(pbxApiKey.trim() ? { apiKey: pbxApiKey.trim() } : {}),
          ...(pbxApiSecret.trim() ? { apiSecret: pbxApiSecret.trim() } : {}),
        }),
      });
      const d = (await r.json()) as {
        ok?: boolean;
        error?: string;
        balance?: number;
        currency?: string;
        pbxId?: string;
        pbxExtensions?: string[];
        extensionStatuses?: Record<string, boolean>;
        latencyMs?: number;
      };
      if (!r.ok || !d.ok) {
        setPbxTestResult({ ok: false, message: d.error || 'Cloud PBX handshake failed.' });
        return;
      }
      if (d.extensionStatuses) onSyncStatuses(d.extensionStatuses);
      setPbxTestResult({
        ok: true,
        message: `Connected in ${d.latencyMs || 0}ms`,
        balance: `${Number(d.balance ?? 0).toFixed(2)} ${d.currency || 'USD'}`,
        pbxId: d.pbxId,
        extensions: d.pbxExtensions,
      });
      onToast('Betterway Cloud PBX verified & synced live');
      await onReloadConfigs();
    } finally {
      setPbxBusy(false);
    }
  };

  const saveWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setWaBusy(true);
    try {
      const r = await fetch('/api/v1/external-lines/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumberId: waPhoneId,
          wabaId: waWabaId,
          ...(waAccessToken.trim() ? { accessToken: waAccessToken.trim() } : {}),
          ...(waVerifyToken.trim() ? { verifyToken: waVerifyToken.trim() } : {}),
          ...(waAppSecret.trim() ? { appSecret: waAppSecret.trim() } : {}),
          displayPhoneNumber: waDisplayPhone,
        }),
      });
      const d = (await r.json()) as { ok?: boolean; error?: string };
      if (!r.ok || !d.ok) {
        onToast(d.error || 'Failed to save WhatsApp Business Cloud config', 'err');
        return;
      }
      setWaAccessToken('');
      setWaVerifyToken('');
      setWaAppSecret('');
      onToast('WhatsApp Business Cloud API credentials saved');
      await onReloadConfigs();
    } finally {
      setWaBusy(false);
    }
  };

  const testWhatsApp = async () => {
    setWaBusy(true);
    setWaTestResult(null);
    try {
      const r = await fetch('/api/v1/external-lines/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(waPhoneId.trim() ? { phoneNumberId: waPhoneId.trim() } : {}),
          ...(waAccessToken.trim() ? { accessToken: waAccessToken.trim() } : {}),
        }),
      });
      const d = (await r.json()) as {
        ok?: boolean;
        displayPhoneNumber?: string;
        verifiedName?: string;
        qualityRating?: string;
        error?: string;
      };
      if (!r.ok || !d.ok) {
        setWaTestResult({ ok: false, message: d.error || 'WhatsApp Cloud API test failed.' });
        return;
      }
      setWaTestResult({
        ok: true,
        message: `Connected: ${d.verifiedName || 'WhatsApp Business'} (${d.displayPhoneNumber || waPhoneId}) · Quality ${d.qualityRating || 'GREEN'}`,
      });
      onToast('WhatsApp Business Cloud API verified');
    } finally {
      setWaBusy(false);
    }
  };

  const pbxWebhookUrl = `${origin}/api/v1/pbx/webhook`;
  const whatsappWebhookUrl = `${origin}/api/v1/intake/whatsapp`;
  const canEdit = Boolean(pbxConfig?.canEdit);

  return (
    <div className="h-full overflow-y-auto bg-[#F1EFE9] dark:bg-[#0B1220] p-4 sm:p-6 pb-20 md:pb-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[10.5px] font-extrabold uppercase tracking-[0.16em] text-[#8A6518] dark:text-[#D7B158]">
            Betterway Inside · Standalone Communications Hub
          </div>
          <h1 className="text-xl font-extrabold text-[#070E1A] dark:text-white">
            Cloud PBX, External Lines &amp; App Preferences
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <BrowserPushToggleButton onToast={onToast} />
          <button
            type="button"
            onClick={onToggleDark}
            className="h-9 px-3 rounded-xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/12 dark:border-white/12 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {dark ? <Sun size={14} className="text-[#D7B158]" /> : <Moon size={14} />}
            {dark ? 'Light Mode' : 'Dark Mode'}
          </button>
          <Link
            href="/inside/download"
            className="h-9 px-3.5 rounded-xl bg-[#0E6954] hover:bg-[#179373] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <Smartphone size={14} /> Android .apk &amp; iPhone App
          </Link>
          {canInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="h-9 px-3.5 rounded-xl bg-[#D7B158] text-[#070E1A] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Smartphone size={14} /> Install Desktop App
            </button>
          )}
          <Link
            href="/os"
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3 rounded-xl bg-[#070E1A] text-[#D7B158] text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            Open Betterway OS <ExternalLink size={12} />
          </Link>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="h-9 px-3 rounded-xl border border-red-300 text-red-700 dark:text-red-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut size={13} /> Sign Out
          </button>
        </div>
      </div>

      {/* SECTION 1: BETTERWAY CLOUD PBX & EXTENSIONS */}
      <section className="rounded-2xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/10 dark:border-white/10 p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="size-11 rounded-2xl bg-[#070E1A] text-[#D7B158] flex items-center justify-center shrink-0">
              <Radio size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-[#070E1A] dark:text-white">
                  Betterway Cloud PBX &amp; Extensions Integration
                </h2>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                    pbxConfig?.configured
                      ? 'bg-[#0E6954]/15 text-[#0E6954] dark:text-[#179373]'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                  }`}
                >
                  {pbxConfig?.configured ? `Connected (${pbxConfig.source})` : 'Credentials Required'}
                </span>
              </div>
              <p className="text-xs text-[#516075] dark:text-slate-400">
                Powers browser WebRTC softphone, blind Vault Lead calling, click-to-call callback, live incoming call screen-pops, automatic advisor routing, call recordings, and external SMS.
              </p>
            </div>
          </div>

          {pbxConfig?.cachedBalance && (
            <div className="px-3.5 py-2 rounded-xl bg-[#070E1A] text-white text-xs">
              <div className="text-[9.5px] uppercase text-slate-400 font-bold">PBX Balance</div>
              <div className="font-mono-num text-sm font-extrabold text-[#D7B158]">
                {pbxConfig.cachedBalance.balance.toFixed(2)} {pbxConfig.cachedBalance.currency}
              </div>
            </div>
          )}
        </div>

        {/* Copyable Cloud PBX Webhook URL */}
        <div className="p-3.5 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/10 dark:border-white/10 space-y-2 text-xs">
          <div className="font-extrabold text-[#070E1A] dark:text-white flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-[#0E6954]" /> Step 1 · Paste this Webhook URL in your Cloud PBX Portal → Integrations &amp; API → Notifications
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-white dark:bg-[#111C2E] border border-[#070E1A]/12 font-mono-num text-[11.5px] truncate">
              {pbxWebhookUrl}
            </code>
            <button
              type="button"
              onClick={() => copyText(pbxWebhookUrl, 'Cloud PBX Webhook URL')}
              className="h-9 px-3 rounded-lg bg-[#070E1A] text-[#D7B158] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy size={12} /> Copy URL
            </button>
          </div>
          <p className="text-[11px] text-[#516075] dark:text-slate-400">
            Enable all PBX call events &amp; inbound SMS notifications. Automatic echo validation and HMAC-SHA1 signature verification are built in. Also whitelist <code>{origin}</code> in your Cloud PBX WebRTC settings to enable browser calling.
          </p>
        </div>

        <form onSubmit={savePbx} className="space-y-4 text-xs">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="font-bold block mb-1">
                Cloud PBX API Key {pbxConfig?.apiKeyPreview ? `(${pbxConfig.apiKeyPreview})` : ''}
              </label>
              <input
                type="password"
                disabled={!canEdit || pbxConfig?.envLocked}
                value={pbxApiKey}
                onChange={(e) => setPbxApiKey(e.target.value)}
                placeholder={pbxConfig?.configured ? 'Leave blank to keep saved key' : 'Enter PBX API Key'}
                className="w-full h-9 px-3 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 font-mono-num"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Cloud PBX API Secret</label>
              <input
                type="password"
                disabled={!canEdit || pbxConfig?.envLocked}
                value={pbxApiSecret}
                onChange={(e) => setPbxApiSecret(e.target.value)}
                placeholder={pbxConfig?.configured ? 'Leave blank to keep saved secret' : 'Enter PBX API Secret'}
                className="w-full h-9 px-3 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 font-mono-num"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Cloud PBX ID (auto-filled on Sync)</label>
              <input
                disabled={!canEdit}
                value={pbxId}
                onChange={(e) => setPbxId(e.target.value)}
                placeholder="e.g. 123456"
                className="w-full h-9 px-3 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 font-mono-num"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Default Company Virtual DID</label>
              <input
                disabled={!canEdit}
                value={pbxDefaultDid}
                onChange={(e) => setPbxDefaultDid(e.target.value)}
                placeholder="+9714..."
                className="w-full h-9 px-3 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 font-mono-num"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">External SMS Sender / Caller ID</label>
              <input
                disabled={!canEdit}
                value={pbxSmsCallerId}
                onChange={(e) => setPbxSmsCallerId(e.target.value)}
                placeholder="Betterway or DID"
                className="w-full h-9 px-3 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 font-mono-num"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Fallback Extension (Unmatched Calls)</label>
              <input
                disabled={!canEdit}
                value={pbxFallbackExt}
                onChange={(e) => setPbxFallbackExt(e.target.value)}
                placeholder="100"
                className="w-full h-9 px-3 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 font-mono-num"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4">
            <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={pbxAutoRoute}
                onChange={(e) => setPbxAutoRoute(e.target.checked)}
              />
              Auto-route known CRM &amp; Vault callers to their assigned advisor&apos;s PBX extension
            </label>
            <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={pbxAutoLead}
                onChange={(e) => setPbxAutoLead(e.target.checked)}
              />
              Auto-create CRM Lead for unknown inbound callers
            </label>
            <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={pbxAutoRecord}
                onChange={(e) => setPbxAutoRecord(e.target.checked)}
              />
              Cloud-record calls by default (CBUAE audit)
            </label>
          </div>

          {/* Per-Staff Extension Mapping Table */}
          <div className="space-y-2 pt-2 border-t border-[#070E1A]/10 dark:border-white/10">
            <div className="font-extrabold text-[#070E1A] dark:text-white flex items-center justify-between">
              <span>Step 2 · Per-Staff PBX Extension Mapping</span>
              {pbxConfig?.cachedPbxExtensions && pbxConfig.cachedPbxExtensions.length > 0 && (
                <span className="text-[11px] font-mono-num text-[#0E6954]">
                  Synced PBX Exts: {pbxConfig.cachedPbxExtensions.join(', ')}
                </span>
              )}
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {OFFICIAL_ROSTER.map((member) => {
                const cur = extMap[member.id] || { userId: member.id, ext: member.id === 'USR-00' ? '100' : '101' };
                return (
                  <div
                    key={member.id}
                    className="p-3 rounded-xl bg-[#F1EFE9]/80 dark:bg-[#070E1A] border border-[#070E1A]/10 dark:border-white/10 space-y-2"
                  >
                    <div className="font-extrabold text-[#070E1A] dark:text-white truncate">
                      {member.name} <span className="font-normal text-[#516075]">({member.designation})</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        disabled={!canEdit}
                        value={cur.ext}
                        onChange={(e) =>
                          setExtMap((prev) => ({
                            ...prev,
                            [member.id]: { ...cur, userId: member.id, ext: e.target.value },
                          }))
                        }
                        placeholder="Ext (e.g. 101)"
                        className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#111C2E] border border-[#070E1A]/12 font-mono-num text-[11px]"
                      />
                      <input
                        disabled={!canEdit}
                        value={cur.sipLogin || ''}
                        onChange={(e) =>
                          setExtMap((prev) => ({
                            ...prev,
                            [member.id]: { ...cur, userId: member.id, sipLogin: e.target.value },
                          }))
                        }
                        placeholder={pbxId ? `${pbxId}-${cur.ext}` : 'Custom SIP login'}
                        className="h-8 px-2.5 rounded-lg bg-white dark:bg-[#111C2E] border border-[#070E1A]/12 font-mono-num text-[11px]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {pbxTestResult && (
            <div
              className={`p-3 rounded-xl text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
                pbxTestResult.ok
                  ? 'bg-[#0E6954]/12 border border-[#0E6954]/30 text-[#0E6954] dark:text-[#179373]'
                  : 'bg-red-50 dark:bg-red-950/40 border border-red-300 text-red-700 dark:text-red-300'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} />
                {pbxTestResult.message}
                {pbxTestResult.balance ? ` · Balance ${pbxTestResult.balance}` : ''}
                {pbxTestResult.pbxId ? ` · PBX #${pbxTestResult.pbxId}` : ''}
                {pbxTestResult.extensions?.length ? ` · Extensions: ${pbxTestResult.extensions.join(', ')}` : ''}
              </span>
            </div>
          )}

          {canEdit ? (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={pbxBusy}
                className="h-10 px-4 rounded-xl bg-[#0E6954] hover:bg-[#179373] text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save size={14} /> Save Cloud PBX Config &amp; Extensions
              </button>
              <button
                type="button"
                disabled={pbxBusy}
                onClick={() => void testPbx()}
                className="h-10 px-4 rounded-xl bg-[#070E1A] text-[#D7B158] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={14} /> Test &amp; Sync Live PBX
              </button>
              {pbxConfig?.configured && !pbxConfig.envLocked && (
                <button
                  type="button"
                  disabled={pbxBusy}
                  onClick={async () => {
                    const r = await fetch('/api/v1/pbx/config', {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'clear' }),
                    });
                    if (r.ok) {
                      onToast('Cleared saved Cloud PBX credentials');
                      await onReloadConfigs();
                    }
                  }}
                  className="h-10 px-3 rounded-xl border border-red-300 text-red-600 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 size={13} /> Disconnect
                </button>
              )}
            </div>
          ) : (
            <div className="text-[11px] font-semibold text-[#516075]">
              Only Owners &amp; Office Admin can modify Cloud PBX credentials. Your assigned extension is{' '}
              <strong className="font-mono-num text-[#0E6954]">Ext {pbxConfig?.myExtension.ext || '100'}</strong>.
            </div>
          )}
        </form>
      </section>

      {/* SECTION 2: WHATSAPP BUSINESS CLOUD API (2-WAY EXTERNAL LINES) */}
      <section className="rounded-2xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/10 dark:border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="size-11 rounded-2xl bg-[#0E6954] text-white flex items-center justify-center shrink-0">
              <MessageCircle size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-[#070E1A] dark:text-white">
                  WhatsApp Business Cloud API (2-Way External Lines)
                </h2>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                    whatsappConfig?.configured
                      ? 'bg-[#0E6954]/15 text-[#0E6954] dark:text-[#179373]'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                  }`}
                >
                  {whatsappConfig?.configured ? 'Cloud API Active' : 'Handoff Mode'}
                </span>
              </div>
              <p className="text-xs text-[#516075] dark:text-slate-400">
                Receive and send live client &amp; Vault Lead WhatsApp Business messages inside Betterway Inside without exposing client phone numbers.
              </p>
            </div>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/10 dark:border-white/10 space-y-2 text-xs">
          <div className="font-extrabold text-[#070E1A] dark:text-white">
            Meta WhatsApp Business Webhook Callback URL
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-white dark:bg-[#111C2E] border border-[#070E1A]/12 font-mono-num text-[11.5px] truncate">
              {whatsappWebhookUrl}
            </code>
            <button
              type="button"
              onClick={() => copyText(whatsappWebhookUrl, 'WhatsApp Webhook URL')}
              className="h-9 px-3 rounded-lg bg-[#070E1A] text-[#D7B158] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy size={12} /> Copy URL
            </button>
          </div>
        </div>

        <form onSubmit={saveWhatsApp} className="space-y-3.5 text-xs">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="font-bold block mb-1">Phone Number ID</label>
              <input
                disabled={!canEdit || whatsappConfig?.envLocked}
                value={waPhoneId}
                onChange={(e) => setWaPhoneId(e.target.value)}
                placeholder="Meta Phone Number ID"
                className="w-full h-9 px-3 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 font-mono-num"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">WABA Account ID (Optional)</label>
              <input
                disabled={!canEdit || whatsappConfig?.envLocked}
                value={waWabaId}
                onChange={(e) => setWaWabaId(e.target.value)}
                placeholder="WhatsApp Business Account ID"
                className="w-full h-9 px-3 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 font-mono-num"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Display Business Phone</label>
              <input
                disabled={!canEdit}
                value={waDisplayPhone}
                onChange={(e) => setWaDisplayPhone(e.target.value)}
                placeholder="+971 55 155 4680"
                className="w-full h-9 px-3 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 font-mono-num"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">
                Permanent Access Token {whatsappConfig?.accessTokenPreview ? `(${whatsappConfig.accessTokenPreview})` : ''}
              </label>
              <input
                type="password"
                disabled={!canEdit || whatsappConfig?.envLocked}
                value={waAccessToken}
                onChange={(e) => setWaAccessToken(e.target.value)}
                placeholder={whatsappConfig?.configured ? 'Leave blank to keep saved token' : 'EAAG...'}
                className="w-full h-9 px-3 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 font-mono-num"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Webhook Verify Token</label>
              <input
                type="password"
                disabled={!canEdit || whatsappConfig?.envLocked}
                value={waVerifyToken}
                onChange={(e) => setWaVerifyToken(e.target.value)}
                placeholder={whatsappConfig?.verifyTokenConfigured ? 'Saved (leave blank to keep)' : 'Custom verify token'}
                className="w-full h-9 px-3 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 font-mono-num"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Meta App Secret (HMAC-SHA256)</label>
              <input
                type="password"
                disabled={!canEdit || whatsappConfig?.envLocked}
                value={waAppSecret}
                onChange={(e) => setWaAppSecret(e.target.value)}
                placeholder={whatsappConfig?.appSecretConfigured ? 'Saved (leave blank to keep)' : 'Meta App Secret'}
                className="w-full h-9 px-3 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 font-mono-num"
              />
            </div>
          </div>

          {waTestResult && (
            <div
              className={`p-3 rounded-xl text-xs font-bold ${
                waTestResult.ok
                  ? 'bg-[#0E6954]/12 border border-[#0E6954]/30 text-[#0E6954] dark:text-[#179373]'
                  : 'bg-red-50 dark:bg-red-950/40 border border-red-300 text-red-700 dark:text-red-300'
              }`}
            >
              {waTestResult.message}
            </div>
          )}

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={waBusy}
                className="h-10 px-4 rounded-xl bg-[#0E6954] hover:bg-[#179373] text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save size={14} /> Save WhatsApp Cloud API
              </button>
              <button
                type="button"
                disabled={waBusy}
                onClick={() => void testWhatsApp()}
                className="h-10 px-4 rounded-xl bg-[#070E1A] text-[#D7B158] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={14} /> Test Connection
              </button>
              {whatsappConfig?.configured && !whatsappConfig.envLocked && (
                <button
                  type="button"
                  disabled={waBusy}
                  onClick={async () => {
                    const r = await fetch('/api/v1/external-lines/config', {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'clear' }),
                    });
                    if (r.ok) {
                      onToast('Cleared saved WhatsApp Cloud credentials');
                      await onReloadConfigs();
                    }
                  }}
                  className="h-10 px-3 rounded-xl border border-red-300 text-red-600 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 size={13} /> Disconnect
                </button>
              )}
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
