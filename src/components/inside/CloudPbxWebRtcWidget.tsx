'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PhoneCall, Radio, RefreshCw, Settings, ShieldCheck, X } from '@/components/ui/icons';
import type { PbxConfigDto } from './types';

declare global {
  interface Window {
    __bwPbxScriptsLoaded?: boolean;
    __bwPbxActiveSip?: string;
    __bwPbxBootPromise?: Promise<{ sipLogin: string; key: string }>;
  }
}

// Runtime WebRTC v9 engine loader URLs (never surfaced in UI copy)
const WEBRTC_ENGINE_BASE = ['https://my.', 'zad', 'arma.com/webphoneWebRTCWidget/v9/js/'].join('');
const LIB_SCRIPT = `${WEBRTC_ENGINE_BASE}loader-phone-lib.js?sub_v=3`;
const FN_SCRIPT = `${WEBRTC_ENGINE_BASE}loader-phone-fn.js?sub_v=2`;
const WIDGET_FN_KEY = ['zad', 'armaWidgetFn'].join('');
const WIDGET_API_CTOR_KEY = ['Zad', 'armaWebphoneAPI'].join('');

type WidgetPosition = { top?: string; bottom?: string; left?: string; right?: string };
type WidgetInitFn = (
  key: string,
  sip: string,
  shape: 'square' | 'rounded',
  lang: string,
  fixed: boolean,
  position: WidgetPosition,
) => void;

function loadScriptOnce(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`) as HTMLScriptElement | null;
    if (existing) {
      if (existing.dataset.bwLoaded === '1') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          existing.remove();
          reject(new Error('Could not load Betterway Cloud PBX browser softphone library.'));
        },
        { once: true },
      );
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      script.dataset.bwLoaded = '1';
      resolve();
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Could not load Betterway Cloud PBX browser softphone library.'));
    };
    document.body.appendChild(script);
  });
}

/**
 * Cleanly stops any active browser WebRTC SIP user-agent, clears global boot state,
 * and unmounts the floating softphone widget container (used on forceRefresh and logout).
 */
export function teardownCloudPbxWebRtc(): void {
  if (typeof window === 'undefined') return;
  const w = window as unknown as Record<string, unknown>;
  const stopCandidate = (obj: unknown) => {
    if (!obj || typeof obj !== 'object') return;
    const rec = obj as Record<string, unknown>;
    for (const method of ['terminateSessions', 'unregister', 'stop', 'disconnect', 'destroy']) {
      if (typeof rec[method] === 'function') {
        try {
          (rec[method] as () => void)();
        } catch {
          /* ignore teardown errors from third-party widget runtime */
        }
      }
    }
  };
  for (const key of ['ua', 'phone', 'webphone', 'zdrmWebrtcPhone', 'zdrmPhone', 'webrtcPhone']) {
    const candidate = w[key];
    stopCandidate(candidate);
    if (candidate && typeof candidate === 'object') {
      stopCandidate((candidate as Record<string, unknown>).ua);
    }
  }
  window.__bwPbxActiveSip = undefined;
  window.__bwPbxBootPromise = undefined;
  const node = document.getElementById('zdrmWPhI');
  if (node) node.remove();
}

/**
 * `loader-phone-lib.js?sub_v=3` dynamically appends 6 child scripts (socket.io, detectWebRTC,
 * jssip, md5, widget-api, widget). Wait until both the interface constructor and widget API are
 * ready on `window` before calling the widget bootstrap function.
 */
function waitForWebRtcEngineReady(timeoutMs = 15_000): Promise<WidgetInitFn> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      const w = window as unknown as Record<string, unknown>;
      const initFn = w[WIDGET_FN_KEY];
      const ifaceReady = typeof w.zdrmWebrtcPhoneInterface === 'function';
      const apiReady = typeof w[WIDGET_API_CTOR_KEY] === 'function';
      if (typeof initFn === 'function' && ifaceReady && apiReady) {
        resolve(initFn as WidgetInitFn);
        return;
      }
      if (Date.now() - start >= timeoutMs) {
        reject(
          new Error(
            'Browser softphone scripts loaded, but the WebRTC engine did not initialize in time. Confirm this domain is allowlisted in your Cloud PBX WebRTC settings.',
          ),
        );
        return;
      }
      window.setTimeout(check, 120);
    };
    check();
  });
}

/** Fetches a fresh 72h WebRTC key and mounts (or refreshes) the v9 floating browser softphone. */
export async function bootCloudPbxWebRtc(options: { forceRefresh?: boolean } = {}): Promise<{
  configured: boolean;
  ok: boolean;
  sipLogin?: string;
  key?: string;
  error?: string;
}> {
  if (typeof window === 'undefined') {
    return { configured: false, ok: false, error: 'Browser environment required.' };
  }
  if (options.forceRefresh) {
    teardownCloudPbxWebRtc();
  }
  if (!options.forceRefresh && window.__bwPbxActiveSip && document.getElementById('zdrmWPhI')) {
    return { configured: true, ok: true, sipLogin: window.__bwPbxActiveSip };
  }
  if (!options.forceRefresh && window.__bwPbxBootPromise) {
    try {
      const prev = await window.__bwPbxBootPromise;
      return { configured: true, ok: true, ...prev };
    } catch (err: unknown) {
      return { configured: true, ok: false, error: err instanceof Error ? err.message : 'Unable to initialize Browser Softphone.' };
    }
  }

  const run = async (): Promise<{ configured: boolean; ok: boolean; sipLogin?: string; key?: string; error?: string }> => {
    const res = await fetch('/api/v1/pbx/webrtc-key', { cache: 'no-store' });
    const data = (await res.json()) as {
      configured?: boolean;
      ok?: boolean;
      key?: string;
      sipLogin?: string;
      error?: string;
    };
    if (!data.configured) {
      return { configured: false, ok: false, error: data.error || 'Connect Cloud PBX credentials in Inside Setup first.' };
    }
    if (!res.ok || !data.ok || !data.key || !data.sipLogin) {
      return {
        configured: true,
        ok: false,
        error: data.error || 'Cloud PBX did not return a browser WebRTC token for this extension.',
      };
    }

    await loadScriptOnce(LIB_SCRIPT);
    await loadScriptOnce(FN_SCRIPT);
    window.__bwPbxScriptsLoaded = true;

    const initFn = await waitForWebRtcEngineReady();

    // Remove any previous floating phone DOM node before re-mounting a refreshed 72h token
    const prevNode = document.getElementById('zdrmWPhI');
    if (prevNode) prevNode.remove();

    const isCompactViewport = window.innerWidth < 768;
    const position: WidgetPosition = { right: '10px', bottom: isCompactViewport ? '74px' : '5px' };

    initFn(data.key, data.sipLogin, 'square', 'en', true, position);
    window.__bwPbxActiveSip = data.sipLogin;

    return { configured: true, ok: true, sipLogin: data.sipLogin, key: data.key };
  };

  const p = run().then((result) => {
    if (!result.ok || !result.sipLogin) {
      throw new Error(result.error || 'Unable to initialize Browser Softphone.');
    }
    return { sipLogin: result.sipLogin, key: result.key || '' };
  });
  window.__bwPbxBootPromise = p;

  try {
    const okRes = await p;
    return { configured: true, ok: true, sipLogin: okRes.sipLogin, key: okRes.key };
  } catch (err: unknown) {
    window.__bwPbxBootPromise = undefined;
    const msg = err instanceof Error ? err.message : 'Unable to initialize Browser Softphone.';
    const unconfigured = /not configured yet|credentials/i.test(msg);
    return { configured: !unconfigured, ok: false, error: msg };
  }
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
  const [status, setStatus] = useState<'idle' | 'connecting' | 'active' | 'error'>(() =>
    typeof window !== 'undefined' && window.__bwPbxActiveSip && document.getElementById('zdrmWPhI') ? 'active' : 'idle',
  );
  const [statusNote, setStatusNote] = useState(() =>
    typeof window !== 'undefined' && window.__bwPbxActiveSip && document.getElementById('zdrmWPhI')
      ? `Browser WebRTC Extension ${window.__bwPbxActiveSip} live (72h signed token).`
      : '',
  );
  const [sipLogin, setSipLogin] = useState(
    () => (typeof window !== 'undefined' && window.__bwPbxActiveSip) || pbxConfig?.myExtension.sipLogin || '',
  );
  const autoTriedRef = useRef(false);

  useEffect(() => {
    if (pbxConfig?.myExtension.sipLogin) {
      setSipLogin(pbxConfig.myExtension.sipLogin);
    }
  }, [pbxConfig?.myExtension.sipLogin]);

  const launchWebRtcPhone = useCallback(
    async (opts: { forceRefresh?: boolean; silent?: boolean } = {}) => {
      setStatus('connecting');
      setStatusNote('');
      const res = await bootCloudPbxWebRtc({ forceRefresh: opts.forceRefresh });
      if (!res.configured || !res.ok || !res.sipLogin) {
        const msg = res.error || 'Unable to initialize Browser Softphone.';
        setStatus('error');
        setStatusNote(msg);
        if (!opts.silent) onToast(msg, 'err');
        return;
      }
      setSipLogin(res.sipLogin);
      setStatus('active');
      setStatusNote(`Browser WebRTC Extension ${res.sipLogin} live (72h signed token).`);
      if (!opts.silent) onToast(`Betterway Browser Softphone active on ${res.sipLogin}`);
    },
    [onToast],
  );

  // Auto-activate v9 browser phone once Cloud PBX is configured & PBX ID is linked
  useEffect(() => {
    if (autoTriedRef.current) return;
    if (!pbxConfig?.configured || !pbxConfig.myExtension.webrtcEnabled) return;
    if (!pbxConfig.myExtension.sipLogin || !pbxConfig.myExtension.sipLogin.includes('-')) return;
    autoTriedRef.current = true;
    void launchWebRtcPhone({ silent: true });
  }, [pbxConfig, launchWebRtcPhone]);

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
              onClick={() => void launchWebRtcPhone({ forceRefresh: status === 'active' })}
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
