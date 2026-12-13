'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  MessageCircle,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Play,
  Send,
  Settings,
  ShieldCheck,
  UserPlus,
  X,
} from '@/components/ui/icons';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import {
  formatDubaiTime,
  formatDurationClock,
  maskPhonePdpl,
  type ExternalThreadDetailDto,
  type PbxConfigDto,
  type WhatsAppConfigDto,
} from './types';

interface ExternalLinesPaneProps {
  thread: ExternalThreadDetailDto | null;
  pbxConfig: PbxConfigDto | null;
  whatsappConfig: WhatsAppConfigDto | null;
  canManageVault: boolean;
  onBackMobile: () => void;
  onReloadThread: (phoneOrVaultToken: string) => Promise<void>;
  onRefreshList: () => Promise<void>;
  onPbxCall: (args: { to?: string; vaultId?: string; contactName?: string; caseRef?: string }) => Promise<void>;
  onOpenNewExternalModal: () => void;
  onOpenSettings: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

export function ExternalLinesPane({
  thread,
  pbxConfig,
  whatsappConfig,
  canManageVault,
  onBackMobile,
  onReloadThread,
  onRefreshList,
  onPbxCall,
  onOpenNewExternalModal,
  onOpenSettings,
  onToast,
}: ExternalLinesPaneProps) {
  const [composerMode, setComposerMode] = useState<'WHATSAPP' | 'PBX_SMS' | 'INTERNAL_NOTE'>('WHATSAPP');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [maskPdpl, setMaskPdpl] = useState(false);
  const [playingRec, setPlayingRec] = useState<{ id: string; url: string; label: string } | null>(null);
  const [recBusyId, setRecBusyId] = useState<string | null>(null);
  const [leadBusy, setLeadBusy] = useState(false);
  const [waHandoffBanner, setWaHandoffBanner] = useState<{ url: string; note: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [thread?.messages.length, thread?.phoneKey]);

  useEffect(() => {
    setWaHandoffBanner(null);
  }, [thread?.phoneKey]);

  if (!thread) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-[#EFECE4] dark:bg-[#09111E] p-6 text-center space-y-4">
        <div className="size-16 rounded-2xl bg-[#070E1A] flex items-center justify-center shadow-lg border border-[#D7B158]/40">
          <MessageCircle size={28} className="text-[#179373]" />
        </div>
        <div className="max-w-md space-y-1.5">
          <h2 className="text-base font-extrabold text-[#070E1A] dark:text-white">
            Unified External Lines Inbox
          </h2>
          <p className="text-xs text-[#516075] dark:text-slate-400 leading-relaxed">
            Every external client, Bank RM, and borrower thread combines 2-way WhatsApp Business messages, Cloud PBX phone calls (with cloud recording playback), and External SMS into one timeline linked directly to Betterway CRM &amp; Lead Vault.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={onOpenNewExternalModal}
            className="px-4 h-10 rounded-xl bg-[#0E6954] hover:bg-[#179373] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <MessageCircle size={14} /> New WhatsApp / SMS / Call
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-4 h-10 rounded-xl bg-[#070E1A] text-[#D7B158] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Settings size={14} /> Configure Cloud PBX &amp; WhatsApp
          </button>
        </div>
      </div>
    );
  }

  const isHardMaskedVault = Boolean(thread.vaultLocked && !canManageVault);
  const threadToken = thread.vaultLocked && thread.vaultId ? `vault:${thread.vaultId}` : thread.phoneE164;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    setWaHandoffBanner(null);
    try {
      const res = await fetch('/api/v1/external-lines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: composerMode,
          ...(thread.vaultLocked && thread.vaultId
            ? { vaultId: thread.vaultId }
            : { phone: thread.phoneE164, contactName: thread.displayName }),
          text: text.trim(),
          caseRef: thread.caseRef,
          allowFallbackLog: !isHardMaskedVault,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        waMeUrl?: string;
        note?: string;
      };
      if (!res.ok || !data.ok) {
        onToast(data.error || 'Could not dispatch message', 'err');
        return;
      }
      setText('');
      if (!isHardMaskedVault && data.waMeUrl) {
        setWaHandoffBanner({
          url: data.waMeUrl,
          note:
            data.note ||
            'Message logged. Link WhatsApp Business Cloud API in Setup for direct send, or click below to send via WhatsApp.',
        });
      } else if (composerMode === 'PBX_SMS') {
        onToast('External SMS dispatched via Cloud PBX');
      } else if (composerMode === 'INTERNAL_NOTE') {
        onToast('Private advisor note added');
      } else {
        onToast('Sent via WhatsApp Business Cloud API');
      }
      await Promise.all([onReloadThread(threadToken), onRefreshList()]);
    } finally {
      setSending(false);
    }
  };

  const handleCreateLead = async () => {
    if (isHardMaskedVault) return;
    setLeadBusy(true);
    try {
      const r = await fetch('/api/v1/external-lines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'CREATE_LEAD',
          phone: thread.phoneE164,
          contactName: thread.displayName,
        }),
      });
      const d = (await r.json()) as { ok?: boolean; lead?: { reference_code?: string }; error?: string };
      if (!r.ok || !d.ok) {
        onToast(d.error || 'Could not create CRM lead', 'err');
        return;
      }
      onToast(`CRM Lead created (${d.lead?.reference_code || 'Synced'})`);
      await Promise.all([onReloadThread(threadToken), onRefreshList()]);
    } finally {
      setLeadBusy(false);
    }
  };

  const handleAssign = async (userId: string) => {
    if (isHardMaskedVault) return;
    const r = await fetch('/api/v1/external-lines', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: threadToken, assignedUserId: userId }),
    });
    if (r.ok) {
      onToast('Assigned advisor updated');
      await Promise.all([onReloadThread(threadToken), onRefreshList()]);
    }
  };

  const handlePlayRecording = async (msgId: string, pbxCallId?: string, callIdWithRec?: string, label?: string) => {
    if (!pbxCallId && !callIdWithRec) return;
    setRecBusyId(msgId);
    try {
      const qs = new URLSearchParams();
      if (callIdWithRec) qs.set('call_id', callIdWithRec);
      else if (pbxCallId) qs.set('pbx_call_id', pbxCallId);
      const r = await fetch(`/api/v1/pbx/recording?${qs.toString()}`, { cache: 'no-store' });
      const d = (await r.json()) as { ok?: boolean; link?: string; error?: string };
      if (!r.ok || !d.link) {
        onToast(d.error || 'Recording unavailable on Cloud PBX', 'err');
        return;
      }
      setPlayingRec({ id: msgId, url: d.link, label: label || 'Cloud PBX Call Recording' });
    } finally {
      setRecBusyId(null);
    }
  };

  const triggerCall = () => {
    if (thread.vaultLocked && thread.vaultId) {
      void onPbxCall({ vaultId: thread.vaultId, contactName: thread.displayName, caseRef: thread.caseRef });
      return;
    }
    void onPbxCall({ to: thread.phoneE164, contactName: thread.displayName, caseRef: thread.caseRef });
  };

  return (
    <div className="h-full flex flex-col bg-[#EFECE4] dark:bg-[#09111E] min-w-0 overflow-hidden">
      {/* External Contact Header */}
      <header className="shrink-0 px-4 py-3 bg-white dark:bg-[#0E192B] border-b border-[#070E1A]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Back to external lines"
            className="md:hidden size-9 rounded-full hover:bg-[#F1EFE9] dark:hover:bg-white/10 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <ArrowLeft size={16} />
          </button>
          <div
            className={`size-10 rounded-full font-extrabold text-xs flex items-center justify-center shrink-0 ${
              thread.vaultLocked
                ? 'bg-[#070E1A] text-[#D7B158] border border-[#D7B158]/50'
                : 'bg-[#0E6954] text-white'
            }`}
          >
            {thread.vaultLocked ? (
              <Lock size={16} />
            ) : (
              thread.displayName
                .split(' ')
                .map((w) => w[0])
                .slice(0, 2)
                .join('')
                .toUpperCase() || 'EX'
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-extrabold text-[#070E1A] dark:text-white truncate">
                {thread.displayName}
              </span>
              {thread.vaultLocked && (
                <span className="px-2 py-0.5 rounded-full bg-[#070E1A] text-[#D7B158] text-[9.5px] font-black inline-flex items-center gap-1 shrink-0">
                  <Lock size={9} /> Vault Locked
                </span>
              )}
              {thread.caseRef && (
                <span className="px-2 py-0.5 rounded-full bg-[#D7B158]/20 text-[#8A6518] dark:text-[#D7B158] font-mono-num text-[10px] font-extrabold shrink-0">
                  {thread.caseRef}
                </span>
              )}
            </div>
            <div className="text-[11px] font-mono-num text-[#516075] dark:text-slate-400 flex items-center gap-2">
              {isHardMaskedVault ? (
                <span className="inline-flex items-center gap-1 font-bold text-[#8A6518] dark:text-[#D7B158]">
                  <Lock size={10} /> •••••••••••• (Permanently Hard-Masked)
                </span>
              ) : (
                <>
                  <span>{maskPhonePdpl(thread.phoneE164, maskPdpl)}</span>
                  <button
                    type="button"
                    onClick={() => setMaskPdpl((v) => !v)}
                    className="text-[#0E6954] hover:underline cursor-pointer inline-flex items-center gap-0.5 font-sans font-bold"
                  >
                    {maskPdpl ? <Eye size={11} /> : <EyeOff size={11} />}
                    {maskPdpl ? 'Reveal' : 'Mask'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isHardMaskedVault && (
            <select
              value={thread.assignedUserId || ''}
              onChange={(e) => void handleAssign(e.target.value)}
              className="h-8 px-2.5 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 dark:border-white/12 text-[11px] font-bold text-[#070E1A] dark:text-white"
              title="Assigned Betterway Advisor"
            >
              <option value="">Unassigned</option>
              {OFFICIAL_ROSTER.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          )}

          {!thread.leadId && !thread.vaultLocked && (
            <button
              type="button"
              disabled={leadBusy}
              onClick={() => void handleCreateLead()}
              className="h-8 px-3 rounded-xl bg-[#D7B158] hover:bg-[#c8a148] text-[#070E1A] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <UserPlus size={12} /> {leadBusy ? 'Saving...' : 'Create CRM Lead'}
            </button>
          )}

          <button
            type="button"
            onClick={triggerCall}
            className="h-8 px-3 rounded-xl bg-[#070E1A] hover:bg-[#13223A] text-[#D7B158] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            title={`Call via Cloud PBX Ext ${pbxConfig?.myExtension.ext || 'not assigned'}`}
          >
            <PhoneCall size={12} /> {isHardMaskedVault ? 'Blind PBX Call' : 'Cloud PBX Call'}
          </button>

          {/* NEVER render wa.me/<digits> link for Vault-locked leads! */}
          {!thread.vaultLocked && !isHardMaskedVault && (
            <a
              href={`https://wa.me/${thread.phoneE164.replace(/\D+/g, '')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-2.5 rounded-xl bg-[#0E6954]/12 text-[#0E6954] dark:text-[#179373] text-[11px] font-extrabold inline-flex items-center gap-1"
              title="Open direct wa.me"
            >
              <ExternalLink size={11} /> wa.me
            </a>
          )}
        </div>
      </header>

      {/* Hard-Masked Vault Lead Protection Strip */}
      {isHardMaskedVault && (
        <div className="shrink-0 px-4 py-2 bg-[#070E1A] text-white border-b border-[#D7B158]/35 flex items-center gap-2 text-[11px]">
          <ShieldCheck size={14} className="text-[#D7B158] shrink-0" />
          <span>
            <strong className="text-[#D7B158]">HARD-MASKED VAULT LINE:</strong> Phone number &amp; personal details are locked by Owner/Admin. Calls, WhatsApp Business messages &amp; SMS route blindly through Betterway&apos;s server.
          </span>
        </div>
      )}

      {/* Inline Call Recording Player */}
      {playingRec && (
        <div className="shrink-0 px-4 py-2.5 bg-[#070E1A] text-white border-b border-[#D7B158]/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-[#D7B158] truncate">{playingRec.label}</span>
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <audio controls autoPlay src={playingRec.url} className="w-full h-8" />
            <button type="button" onClick={() => setPlayingRec(null)} className="p-1 text-slate-300 cursor-pointer">
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Timeline Feed */}
      <div
        className="flex-1 overflow-y-auto px-4 sm:px-8 py-4 space-y-3"
        style={{
          backgroundImage: 'radial-gradient(rgba(14, 105, 84, 0.055) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      >
        {thread.messages.length === 0 && (
          <div className="py-12 text-center text-xs text-[#516075] dark:text-slate-400">
            No messages yet. Send a WhatsApp Business reply, Cloud PBX SMS, Blind Call, or Private Advisor Note below.
          </div>
        )}
        {thread.messages.map((m) => {
          const isInternalNote = m.channel === 'INTERNAL_NOTE';
          const isCall = m.channel === 'PBX_CALL';
          const isSms = m.channel === 'PBX_SMS';
          const isOutbound = m.direction === 'OUTBOUND';

          if (isInternalNote) {
            return (
              <div key={m.id} className="flex justify-center">
                <div className="max-w-lg w-full px-3.5 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-600/40 text-xs text-amber-950 dark:text-amber-100 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    <span className="inline-flex items-center gap-1">
                      <Lock size={10} /> Private Advisor Note · {m.senderName}
                    </span>
                    <span className="font-mono-num">{formatDubaiTime(m.createdAt)}</span>
                  </div>
                  <div className="whitespace-pre-wrap">{m.body}</div>
                </div>
              </div>
            );
          }

          if (isCall) {
            const missed = m.status === 'missed';
            return (
              <div key={m.id} className="flex justify-center">
                <div className="max-w-md w-full px-4 py-3 rounded-2xl bg-[#070E1A] text-white border border-[#D7B158]/35 flex items-center justify-between gap-3 text-xs shadow-sm">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`size-9 rounded-xl flex items-center justify-center shrink-0 ${
                        missed ? 'bg-red-500/20 text-red-300' : 'bg-[#0E6954]/30 text-[#179373]'
                      }`}
                    >
                      {missed ? (
                        <PhoneMissed size={16} />
                      ) : isOutbound ? (
                        <PhoneOutgoing size={16} />
                      ) : (
                        <PhoneIncoming size={16} />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="font-extrabold truncate">{m.body}</div>
                      <div className="text-[10.5px] text-slate-300 font-mono-num">
                        {m.callMeta?.extension ? `PBX Ext ${m.callMeta.extension}` : 'Cloud PBX'}
                        {m.callMeta?.durationSec ? ` · ${formatDurationClock(m.callMeta.durationSec)}` : ''} · {formatDubaiTime(m.createdAt)}
                      </div>
                    </div>
                  </div>
                  {(m.callMeta?.hasRecording || m.callMeta?.callIdWithRec) && (
                    <button
                      type="button"
                      disabled={recBusyId === m.id}
                      onClick={() =>
                        void handlePlayRecording(
                          m.id,
                          m.callMeta?.pbxCallId,
                          m.callMeta?.callIdWithRec,
                          `${thread.displayName} · Ext ${m.callMeta?.extension || ''}`,
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#D7B158] text-[#070E1A] text-[10.5px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Play size={10} /> {recBusyId === m.id ? '...' : 'Rec'}
                    </button>
                  )}
                </div>
              </div>
            );
          }

          return (
            <div key={m.id} className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[82%] sm:max-w-[68%] rounded-2xl px-3.5 py-2.5 shadow-xs text-[13px] leading-relaxed ${
                  isOutbound
                    ? isSms
                      ? 'bg-[#070E1A] text-white rounded-br-sm border border-[#D7B158]/35'
                      : 'bg-[#DDF3EC] dark:bg-[#0D4A3B] text-[#070E1A] dark:text-white rounded-br-sm border border-[#0E6954]/20'
                    : 'bg-white dark:bg-[#111C2E] text-[#070E1A] dark:text-slate-100 rounded-bl-sm border border-[#070E1A]/10 dark:border-white/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    className={`text-[10px] font-extrabold uppercase tracking-wider ${
                      isSms
                        ? isOutbound
                          ? 'text-[#D7B158]'
                          : 'text-[#8A6518]'
                        : 'text-[#0E6954] dark:text-[#179373]'
                    }`}
                  >
                    {isSms ? 'Betterway SMS' : 'WhatsApp'} · {m.senderName}
                  </span>
                </div>
                <div className="whitespace-pre-wrap break-words">{m.body}</div>
                <div className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-70 font-mono-num">
                  <span>{formatDubaiTime(m.createdAt)}</span>
                  {isOutbound && (
                    <span className={m.status === 'read' ? 'text-[#0E6954] dark:text-[#179373] opacity-100' : ''}>
                      {m.status === 'read' || m.status === 'delivered' ? (
                        <CheckCheck size={13} />
                      ) : (
                        <Check size={12} />
                      )}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Optional wa.me Handoff Banner (NEVER shown for Vault-locked leads!) */}
      {waHandoffBanner && !thread.vaultLocked && !isHardMaskedVault && (
        <div className="shrink-0 px-4 py-2.5 bg-amber-50 dark:bg-amber-950/60 border-t border-amber-300 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-amber-950 dark:text-amber-100 font-semibold">{waHandoffBanner.note}</span>
          <div className="flex items-center gap-2">
            <a
              href={waHandoffBanner.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1 rounded-lg bg-[#0E6954] text-white font-extrabold inline-flex items-center gap-1"
            >
              Open WhatsApp <ExternalLink size={11} />
            </a>
            <button type="button" onClick={() => setWaHandoffBanner(null)} className="cursor-pointer">
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Multi-Channel External Composer */}
      <footer className="shrink-0 px-4 py-3 bg-white dark:bg-[#0E192B] border-t border-[#070E1A]/10 dark:border-white/10 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold">
            {(
              [
                [
                  'WHATSAPP',
                  'WhatsApp Business',
                  whatsappConfig?.configured ? 'Cloud API Live' : isHardMaskedVault ? 'Cloud API Only' : 'Handoff',
                ],
                ['PBX_SMS', 'Betterway SMS', pbxConfig?.configured ? 'PBX Live' : 'Setup'],
                ['INTERNAL_NOTE', 'Private Advisor Note', 'Internal Only'],
              ] as const
            ).map(([id, label, tag]) => (
              <button
                key={id}
                type="button"
                onClick={() => setComposerMode(id)}
                className={`px-3 py-1 rounded-full cursor-pointer transition inline-flex items-center gap-1.5 ${
                  composerMode === id
                    ? id === 'INTERNAL_NOTE'
                      ? 'bg-amber-500 text-[#070E1A]'
                      : id === 'PBX_SMS'
                        ? 'bg-[#070E1A] text-[#D7B158]'
                        : 'bg-[#0E6954] text-white'
                    : 'bg-[#F1EFE9] dark:bg-[#070E1A] text-[#516075] dark:text-slate-300'
                }`}
              >
                <span>{label}</span>
                <span className="text-[9.5px] opacity-80">· {tag}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={triggerCall}
            className="text-[11px] font-extrabold text-[#0E6954] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <Phone size={12} /> {isHardMaskedVault ? 'Blind Call' : 'Call'} via Ext {pbxConfig?.myExtension.ext || 'not assigned'}
          </button>
        </div>

        <form onSubmit={handleSend} className="flex items-center gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              composerMode === 'INTERNAL_NOTE'
                ? 'Write a private note for Betterway staff (not sent to client)...'
                : composerMode === 'PBX_SMS'
                  ? `Send external SMS to ${thread.displayName}...`
                  : `Reply on WhatsApp to ${thread.displayName}...`
            }
            className="flex-1 h-11 px-4 rounded-2xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 dark:border-white/12 text-xs sm:text-[13px] text-[#070E1A] dark:text-white outline-none focus:border-[#0E6954]"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className={`h-11 px-5 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50 ${
              composerMode === 'INTERNAL_NOTE'
                ? 'bg-amber-500 text-[#070E1A]'
                : composerMode === 'PBX_SMS'
                  ? 'bg-[#070E1A] text-[#D7B158]'
                  : 'bg-[#0E6954] hover:bg-[#179373] text-white'
            }`}
          >
            <Send size={14} /> {sending ? 'Sending...' : 'Send'}
          </button>
        </form>
      </footer>
    </div>
  );
}
