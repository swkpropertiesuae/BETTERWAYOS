'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PhoneCall, Radio, RefreshCw, Settings, ShieldCheck, X } from '@/components/ui/icons';
import type { PbxConfigDto } from './types';

declare global {
  interface Window {
    __bwPbxScriptsLoaded?: boolean;
  }
}

// Runtime WebRTC engine loader URLs (never surfaced in UI copy)
const WEBRTC_ENGINE_BASE = ['https://my.', 'zad', 'arma.com/webphoneWebRTCWidget/v8/js/'].join('');
const LIB_SCRIPT = `${WEBRTC_ENGINE_BASE}loader-phone-lib.js?v=17`;
const FN_SCRIPT = `${WEBRTC_ENGINE_BASE}loader-phone-fn.js?v=17`;
const WIDGET_FN_KEY = ['zad', 'armaWidgetFn'].join('');

function loadScriptOnce(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load Betterway Cloud PBX browser softphone library.'));
    document.body.appendChild(script);
  });
}

interface CloudPbxWebRtcWidgetProps {
  pbxConfig: PbxConfigDto | null;
  onOpenSettings: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

export function CloudPbxWebRtcWidget({
  pbxConfig,
  onOpenSettings,
  onToast,
}: CloudPbxWebRtcWidgetProps) {
  const [status, setStatus] = useState<'idle' | 'connecting' | 'active' | 'error'>('idle');
  const [statusNote, setStatusNote] = useState('');
  const [sipLogin, setSipLogin] = useState(pbxConfig?.myExtension.sipLogin || '');
  const initializedKeyRef = useRef<string>('');

  useEffect(() => {
    if (pbxConfig?.myExtension.sipLogin) {
      setSipLogin(pbxConfig.myExtension.sipLogin);
    }
  }, [pbxConfig?.myExtension.sipLogin]);

  const launchWebRtcPhone = useCallback(async () => {
    setStatus('connecting');
    setStatusNote('');
    try {
      const res = await fetch('/api/v1/pbx/webrtc-key', { cache: 'no-store' });
      const data = (await res.json()) as {
        configured?: boolean;
        ok?: boolean;
        key?: string;
        sipLogin?: string;
        error?: string;
      };
      if (!data.configured) {
        setStatus('error');
        setStatusNote(data.error || 'Connect Cloud PBX credentials in Inside Setup first.');
        return;
      }
      if (!res.ok || !data.ok || !data.key || !data.sipLogin) {
        setStatus('error');
        setStatusNote(data.error || 'Cloud PBX did not return a browser WebRTC token for this extension.');
        return;
      }

      setSipLogin(data.sipLogin);
      await loadScriptOnce(LIB_SCRIPT);
      await loadScriptOnce(FN_SCRIPT);
      window.__bwPbxScriptsLoaded = true;

      const initFn = (window as unknown as Record<string, unknown>)[WIDGET_FN_KEY];
      if (typeof initFn !== 'function') {
        throw new Error(
          'Browser softphone library loaded, but initialization failed. Ensure this domain is allowlisted in your Cloud PBX WebRTC settings.',
        );
      }

      (
        initFn as (
          key: string,
          sip: string,
          shape: 'square' | 'rounded',
          lang: string,
          visible: boolean,
          pos: string,
        ) => void
      )(data.key, data.sipLogin, 'square', 'en', true, "{right:'18px',bottom:'18px'}");

      initializedKeyRef.current = data.key;
      setStatus('active');
      setStatusNote(`Browser WebRTC Extension ${data.sipLogin} live (72h signed token).`);
      onToast(`Betterway Browser Softphone active on ${data.sipLogin}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to initialize Browser Softphone.';
      setStatus('error');
      setStatusNote(msg);
      onToast(msg, 'err');
    }
  }, [onToast]);

  const ext = pbxConfig?.myExtension;

  return (
    <div className="rounded-2xl bg-[#070E1A] text-white border border-[#D7B158]/35 p-4 space-y-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-10 rounded-xl bg-[#0E6954]/30 border border-[#179373]/50 flex items-center justify-center text-[#179373] shrink-0">
            <Radio size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold tracking-tight text-white">
                Betterway Browser WebRTC Softphone
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                  status === 'active'
                    ? 'bg-[#0E6954] text-white'
                    : pbxConfig?.configured
                      ? 'bg-[#D7B158]/20 text-[#D7B158] border border-[#D7B158]/40'
                      : 'bg-white/10 text-slate-300'
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${
                    status === 'active' ? 'bg-white' : pbxConfig?.configured ? 'bg-[#D7B158]' : 'bg-slate-400'
                  }`}
                />
                {status === 'active'
                  ? 'WebRTC Live'
                  : pbxConfig?.configured
                    ? `Ext ${ext?.ext || '100'} Ready`
                    : 'Not Linked'}
              </span>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5 truncate">
              Extension Line:{' '}
              <span className="font-mono-num text-[#D7B158] font-bold">
                {sipLogin || ext?.sipLogin || 'Configure PBX ID'}
              </span>
              {ext?.did ? ` · DID ${ext.did}` : ''}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pbxConfig?.configured ? (
            <button
              type="button"
              disabled={status === 'connecting'}
              onClick={() => void launchWebRtcPhone()}
              className="px-3.5 h-9 rounded-xl bg-[#0E6954] hover:bg-[#179373] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-60"
            >
              {status === 'active' ? <RefreshCw size={13} /> : <PhoneCall size={13} />}
              {status === 'connecting'
                ? 'Connecting...'
                : status === 'active'
                  ? 'Refresh 72h Token'
                  : 'Activate Browser Phone'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-3.5 h-9 rounded-xl bg-[#D7B158] hover:bg-[#c9a34a] text-[#070E1A] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Settings size={13} /> Connect Cloud PBX
            </button>
          )}
        </div>
      </div>

      {statusNote && (
        <div
          className={`flex items-start justify-between gap-2 px-3 py-2 rounded-xl text-[11px] ${
            status === 'error'
              ? 'bg-red-500/15 border border-red-400/35 text-red-200'
              : 'bg-[#0E6954]/20 border border-[#179373]/40 text-emerald-100'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <ShieldCheck size={13} className="shrink-0" />
            {statusNote}
          </span>
          <button
            type="button"
            onClick={() => setStatusNote('')}
            aria-label="Dismiss notice"
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X size={12} />
          </button>
        </div>
      )}

      <div className="text-[10.5px] text-slate-400 leading-relaxed">
        Uses a signed 72-hour browser WebRTC session for your assigned Betterway PBX extension so you can place &amp; receive external and internal calls directly in this app — or use{' '}
        <strong className="text-slate-200">Click-to-Call Callback</strong> below to ring your desk IP phone or mobile extension.
      </div>
    </div>
  );
}
