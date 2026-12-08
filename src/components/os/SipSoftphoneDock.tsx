'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowUpRight,
  CircleDot,
  Grid3X3,
  Mic,
  MicOff,
  Pause,
  Phone,
  PhoneCall,
  PhoneForwarded,
  PhoneIncoming,
  PhoneOff,
  Play,
  X,
} from '@/components/ui/icons';
import {
  answerIncomingSipCall,
  BETTERWAY_EXTENSIONS,
  dialViaSip,
  formatCallDuration,
  getExtensionForEmail,
  hangupSipCall,
  playDtmfTone,
  sendSipDtmf,
  setSipDockExpanded,
  toggleSipHold,
  toggleSipMute,
  toggleSipRecording,
  transferSipCall,
  updateActiveSipMeta,
  useSipPhone,
} from '@/lib/sip-store';
import type { SessionUser } from '@/lib/domain/types';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

export function SipSoftphoneDock({ user }: { user: SessionUser | null }) {
  const pathname = usePathname();
  const { config, activeCall, dockExpanded } = useSipPhone();
  const [dialInput, setDialInput] = useState('');
  const [showDtmf, setShowDtmf] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferExt, setTransferExt] = useState(() => {
    const first = BETTERWAY_EXTENSIONS.find((e) => e.ext === '104') ?? BETTERWAY_EXTENSIONS[0];
    return first ? `Ext ${first.ext} (${first.name})` : '104';
  });
  const [elapsedSec, setElapsedSec] = useState(0);

  const myExt = getExtensionForEmail(user?.email);

  useEffect(() => {
    if (!activeCall?.connectedAtMs) {
      setElapsedSec(0);
      return;
    }
    const tick = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - activeCall.connectedAtMs!) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeCall?.connectedAtMs]);

  if (!user || pathname === '/login' || pathname?.startsWith('/portal')) return null;

  // Compact docked pill when minimized & idle (clears mobile bottom tab bar up to 768px and leaves bottom content accessible)
  if (!dockExpanded && !activeCall) {
    return (
      <div className="fixed bottom-[calc(74px+env(safe-area-inset-bottom,0px))] min-[769px]:bottom-5 end-3 min-[769px]:end-5 z-[70] no-print flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSipDockExpanded(true)}
          className="h-9.5 px-3.5 rounded-full bg-[var(--bw-panel)] hover:bg-[var(--bw-panel-raised)] text-white border border-[var(--bw-gold)]/45 hover:border-[var(--bw-gold)] shadow-[var(--bw-shadow-floating)] inline-flex items-center gap-2 text-[11.5px] font-bold cursor-pointer transition"
          title="Open Betterway SIP Softphone"
        >
          <span className="size-2 rounded-full bg-[var(--bw-primary-bright)]" />
          <Phone size={13} className="text-[var(--bw-primary-bright)]" />
          <span>SIP Ext {myExt.ext}</span>
          <span className="text-[10px] font-semibold text-[var(--bw-gold-soft)] hidden sm:inline">· Ready</span>
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Betterway SIP Softphone Dock"
      className="fixed bottom-[calc(74px+env(safe-area-inset-bottom,0px))] min-[769px]:bottom-5 end-3 min-[769px]:end-5 z-[75] w-[324px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-146px)] min-[769px]:max-h-[calc(100dvh-88px)] flex flex-col rounded-[14px] bg-[var(--bw-panel)] text-white border border-[var(--bw-panel-line)] border-t-2 border-t-[var(--bw-gold)] shadow-[var(--bw-shadow-floating)] overflow-hidden no-print"
    >
      {/* Top Bar */}
      <div className="shrink-0 px-4 py-3 bg-[var(--bw-panel-deep)] border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`size-2 rounded-full shrink-0 ${
              activeCall ? 'bg-[var(--bw-primary-bright)]' : config.registered ? 'bg-[var(--bw-primary-mid)]' : 'bg-[var(--bw-gold)]'
            }`}
          />
          <div className="min-w-0">
            <div className="text-[11.5px] font-extrabold truncate">
              Betterway SIP · Ext {myExt.ext}
            </div>
            <div className="text-[9.5px] text-slate-400 truncate">
              {config.sipDomain} · {config.codec}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Link
            href="/os/sip-calls"
            className="size-7 rounded-full bg-white/8 hover:bg-white/18 text-[var(--bw-gold-soft)] flex items-center justify-center transition"
            title="Open Full SIP Call Desk"
          >
            <ArrowUpRight size={13} />
          </Link>
          {!activeCall && (
            <button
              type="button"
              onClick={() => setSipDockExpanded(false)}
              className="size-7 rounded-full bg-white/8 hover:bg-white/18 text-slate-300 flex items-center justify-center cursor-pointer transition"
              aria-label="Minimize SIP Softphone"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
      {activeCall ? (
        <div className="p-4 space-y-3.5">
          {/* Active Call Banner */}
          <div className="p-3.5 rounded-2xl bg-white/[0.06] border border-white/12 text-center space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--bw-primary-mid)]/15 text-[var(--bw-primary-bright)] text-[10px] font-extrabold uppercase tracking-wider">
              {activeCall.direction === 'INBOUND' ? <PhoneIncoming size={11} /> : <PhoneCall size={11} />}
              {activeCall.state === 'RINGING'
                ? 'Incoming Call'
                : activeCall.state === 'DIALING'
                  ? 'Dialing via SIP...'
                  : activeCall.state === 'ON_HOLD'
                    ? 'On Hold'
                    : `Connected · ${formatCallDuration(elapsedSec)}`}
            </div>
            <div className="font-display text-base font-extrabold text-white truncate pt-0.5">{activeCall.remoteName}</div>
            <div className="font-mono-num text-xs text-[var(--bw-gold-soft)]">{activeCall.remoteNumber}</div>
            {activeCall.recording && activeCall.state === 'CONNECTED' && (
              <div className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--bw-danger-soft)]">
                <CircleDot size={10} className="animate-pulse" /> Recording Call (CBUAE Audit)
              </div>
            )}
            {activeCall.dtmfHistory && (
              <div className="text-[10.5px] font-mono-num text-slate-300">DTMF: {activeCall.dtmfHistory}</div>
            )}
          </div>

          {activeCall.state === 'RINGING' ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={answerIncomingSipCall}
                className="py-2.5 rounded-full bg-[var(--bw-primary)] hover:bg-[var(--bw-primary-hover)] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Phone size={14} /> Answer
              </button>
              <button
                type="button"
                onClick={() => hangupSipCall('No Answer')}
                className="py-2.5 rounded-full bg-[var(--bw-danger)] hover:bg-[var(--bw-danger)] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <PhoneOff size={14} /> Decline
              </button>
            </div>
          ) : (
            <>
              {/* In-Call Controls */}
              <div className="grid grid-cols-4 gap-1.5 text-[10px] font-bold">
                <button
                  type="button"
                  onClick={toggleSipMute}
                  className={`py-2 rounded-xl flex flex-col items-center gap-1 cursor-pointer transition ${
                    activeCall.muted ? 'bg-[var(--bw-warning)] text-black' : 'bg-white/10 hover:bg-white/18 text-white'
                  }`}
                >
                  {activeCall.muted ? <MicOff size={14} /> : <Mic size={14} />}
                  {activeCall.muted ? 'Muted' : 'Mute'}
                </button>
                <button
                  type="button"
                  onClick={toggleSipHold}
                  className={`py-2 rounded-xl flex flex-col items-center gap-1 cursor-pointer transition ${
                    activeCall.onHold ? 'bg-[var(--bw-gold-soft)] text-black' : 'bg-white/10 hover:bg-white/18 text-white'
                  }`}
                >
                  {activeCall.onHold ? <Play size={14} /> : <Pause size={14} />}
                  {activeCall.onHold ? 'Resume' : 'Hold'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDtmf((v) => !v);
                    setShowTransfer(false);
                  }}
                  className={`py-2 rounded-xl flex flex-col items-center gap-1 cursor-pointer transition ${
                    showDtmf ? 'bg-[var(--bw-primary-mid)] text-black' : 'bg-white/10 hover:bg-white/18 text-white'
                  }`}
                >
                  <Grid3X3 size={14} />
                  Keypad
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowTransfer((v) => !v);
                    setShowDtmf(false);
                  }}
                  className={`py-2 rounded-xl flex flex-col items-center gap-1 cursor-pointer transition ${
                    showTransfer ? 'bg-[var(--bw-primary-mid)] text-black' : 'bg-white/10 hover:bg-white/18 text-white'
                  }`}
                >
                  <PhoneForwarded size={14} />
                  Transfer
                </button>
              </div>

              {showDtmf && (
                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  {KEYS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => sendSipDtmf(k)}
                      className="h-9 rounded-xl bg-white/10 hover:bg-[var(--bw-primary-mid)] hover:text-black font-mono-num font-extrabold text-sm cursor-pointer transition"
                    >
                      {k}
                    </button>
                  ))}
                </div>
              )}

              {showTransfer && (
                <div className="p-2.5 rounded-xl bg-white/[0.06] border border-white/12 space-y-2 text-[11px]">
                  <div className="font-bold text-[var(--bw-gold-soft)]">Blind Transfer to Extension</div>
                  <div className="flex gap-1.5">
                    <select
                      value={transferExt}
                      onChange={(e) => setTransferExt(e.target.value)}
                      className="flex-1 h-8 px-2 rounded-lg bg-[var(--bw-panel)] border border-white/15 text-xs text-white"
                    >
                      {BETTERWAY_EXTENSIONS.map((ext) => (
                        <option key={ext.ext} value={`Ext ${ext.ext} (${ext.name})`}>
                          Ext {ext.ext} · {ext.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => transferSipCall(transferExt)}
                      className="px-3 h-8 rounded-lg bg-[var(--bw-primary-mid)] text-black font-extrabold cursor-pointer"
                    >
                      Send
                    </button>
                  </div>
                </div>
              )}

              {/* Quick Case Tag & Record Toggle */}
              <div className="flex items-center gap-1.5">
                <input
                  value={activeCall.caseRef}
                  onChange={(e) => updateActiveSipMeta({ caseRef: e.target.value })}
                  placeholder="Case Ref (e.g. BW-2026-041)"
                  className="flex-1 h-8 px-2.5 rounded-lg bg-white/8 border border-white/12 text-[11px] text-white placeholder:text-slate-400 outline-none focus:border-[var(--bw-primary-mid)]"
                />
                <button
                  type="button"
                  onClick={toggleSipRecording}
                  className={`h-8 px-2.5 rounded-lg text-[10.5px] font-bold cursor-pointer border ${
                    activeCall.recording
                      ? 'bg-[var(--bw-danger)]/20 border-[var(--bw-danger-line)]/50 text-[var(--bw-danger-soft)]'
                      : 'bg-white/8 border-white/12 text-slate-300'
                  }`}
                >
                  {activeCall.recording ? 'REC ON' : 'REC OFF'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => hangupSipCall()}
                className="w-full py-2.5 rounded-full bg-[var(--bw-danger)] hover:bg-[var(--bw-danger)] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-lg transition"
              >
                <PhoneOff size={14} /> End Call &amp; Log CDR
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="p-4 space-y-3">
          <div className="flex items-center gap-1.5">
            <input
              value={dialInput}
              onChange={(e) => setDialInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && dialInput.trim()) {
                  dialViaSip({ number: dialInput, category: 'Borrower' });
                  setDialInput('');
                }
              }}
              placeholder="+971 50 ... or Ext 104"
              className="flex-1 h-9 px-3 rounded-xl bg-white/10 border border-white/15 font-mono-num text-xs text-white placeholder:text-slate-400 outline-none focus:border-[var(--bw-primary-mid)]"
            />
            <button
              type="button"
              onClick={() => {
                if (!dialInput.trim()) return;
                dialViaSip({ number: dialInput, category: 'Borrower' });
                setDialInput('');
              }}
              className="h-9 px-3.5 rounded-xl bg-[var(--bw-primary)] hover:bg-[var(--bw-primary-hover)] text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <Phone size={13} /> Call
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  playDtmfTone(k);
                  setDialInput((prev) => `${prev}${k}`);
                }}
                className="h-8 rounded-lg bg-white/8 hover:bg-white/18 font-mono-num font-bold text-xs cursor-pointer transition"
              >
                {k}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-white/10 text-[10.5px]">
            <Link href="/os/sip-calls" className="text-[var(--bw-primary-bright)] font-bold hover:underline">
              Extensions &amp; call log →
            </Link>
            <button
              type="button"
              onClick={() => setDialInput('')}
              className="text-slate-400 hover:text-white cursor-pointer font-semibold"
            >
              Clear
            </button>
          </div>
        </div>
      )}
      </div>
    </aside>
  );
}
