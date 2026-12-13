'use client';

import React, { useMemo, useState } from 'react';
import {
  Clock,
  Delete,
  Download,
  Eye,
  EyeOff,
  Lock,
  MessageCircle,
  MessagesSquare,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Play,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Users,
} from '@/components/ui/icons';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import { playDtmfTone } from '@/lib/sip-store';
import { StaffAvatar } from '@/components/os/UiKit';
import { CloudPbxWebRtcWidget } from './CloudPbxWebRtcWidget';
import {
  formatDubaiTime,
  formatDurationClock,
  maskPhonePdpl,
  type PbxActiveCallDto,
  type PbxCdrDto,
  type PbxConfigDto,
} from './types';

const DIALPAD_KEYS: Array<{ digit: string; letters: string }> = [
  { digit: '1', letters: '' },
  { digit: '2', letters: 'ABC' },
  { digit: '3', letters: 'DEF' },
  { digit: '4', letters: 'GHI' },
  { digit: '5', letters: 'JKL' },
  { digit: '6', letters: 'MNO' },
  { digit: '7', letters: 'PQRS' },
  { digit: '8', letters: 'TUV' },
  { digit: '9', letters: 'WXYZ' },
  { digit: '*', letters: '' },
  { digit: '0', letters: '+' },
  { digit: '#', letters: '' },
];

const OUTCOMES = [
  'Connected',
  'FOL Confirmed',
  'Valuation Booked',
  'Docs Requested',
  'Callback Scheduled',
  'Voicemail',
  'No Answer',
];

interface CloudPbxPhoneDeskProps {
  pbxConfig: PbxConfigDto | null;
  activeCalls: PbxActiveCallDto[];
  calls: PbxCdrDto[];
  extensionStatuses: Record<string, boolean>;
  canManageVault: boolean;
  onRefreshCalls: (syncPbx?: boolean) => Promise<void>;
  onPlacePbxCall: (args: { to?: string; vaultId?: string; contactName?: string; caseRef?: string }) => Promise<void>;
  onSendPbxSms: (args: { number?: string; vaultId?: string; message: string; contactName?: string }) => Promise<void>;
  onOpenExternalThread: (phoneOrVaultToken: string, name?: string) => void;
  onOpenDm: (userId: string) => void;
  onOpenSettings: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
  initialDial?: { number: string; name?: string; caseRef?: string } | null;
}

export function CloudPbxPhoneDesk({
  pbxConfig,
  activeCalls,
  calls,
  extensionStatuses,
  canManageVault,
  onRefreshCalls,
  onPlacePbxCall,
  onSendPbxSms,
  onOpenExternalThread,
  onOpenDm,
  onOpenSettings,
  onToast,
  initialDial,
}: CloudPbxPhoneDeskProps) {
  const [subTab, setSubTab] = useState<'dialer' | 'extensions' | 'history'>('dialer');
  const [dialNumber, setDialNumber] = useState(initialDial?.number || '+971 ');
  const [dialName, setDialName] = useState(initialDial?.name || '');
  const [dialCaseRef, setDialCaseRef] = useState(initialDial?.caseRef || '');
  const [smsDraft, setSmsDraft] = useState('');
  const [showSmsBox, setShowSmsBox] = useState(false);
  const [dialBusy, setDialBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [cdrFilter, setCdrFilter] = useState<'ALL' | 'INBOUND' | 'OUTBOUND' | 'MISSED' | 'RECORDED'>('ALL');
  const [cdrQuery, setCdrQuery] = useState('');
  const [maskPdpl, setMaskPdpl] = useState(pbxConfig?.pdplMaskDefault ?? true);
  const [playingRec, setPlayingRec] = useState<{ callId: string; url: string; label: string } | null>(null);
  const [recLoadingId, setRecLoadingId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [noteOutcome, setNoteOutcome] = useState('Connected');

  const myExt = pbxConfig?.myExtension;

  const staffExtensions = useMemo(() => {
    const extMap = pbxConfig?.extensionMap || {};
    return OFFICIAL_ROSTER.map((member, idx) => {
      const mapped = extMap[member.id];
      const ext = mapped?.ext || (member.id === 'USR-00' ? '100' : String(101 + idx));
      const online = extensionStatuses[ext];
      return {
        userId: member.id,
        name: member.name,
        designation: member.designation,
        department: member.department,
        avatarUrl: member.avatarUrl,
        initials: member.initials,
        ext,
        sipLogin: mapped?.sipLogin || (pbxConfig?.pbxId ? `${pbxConfig.pbxId}-${ext}` : ext),
        online,
      };
    });
  }, [pbxConfig, extensionStatuses]);

  const filteredCalls = useMemo(() => {
    const q = cdrQuery.trim().toLowerCase();
    return calls.filter((c) => {
      if (cdrFilter === 'INBOUND' && c.direction !== 'INBOUND') return false;
      if (cdrFilter === 'OUTBOUND' && c.direction !== 'OUTBOUND') return false;
      if (cdrFilter === 'MISSED' && c.status !== 'MISSED') return false;
      if (cdrFilter === 'RECORDED' && !c.hasRecording && !c.callIdWithRec) return false;
      if (q && !`${c.remoteName} ${c.remoteNumber} ${c.extension} ${c.matchedCaseRef || ''} ${c.notes || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [calls, cdrFilter, cdrQuery]);

  const stats = useMemo(() => {
    const total = calls.length;
    const answered = calls.filter((c) => c.status === 'ANSWERED').length;
    const missed = calls.filter((c) => c.status === 'MISSED').length;
    const talkSec = calls.reduce((s, c) => s + (c.durationSec || 0), 0);
    return { total, answered, missed, talkSec };
  }, [calls]);

  const handleDialSubmit = async () => {
    const target = dialNumber.trim();
    if (!target || target === '+971') {
      onToast('Enter a UAE phone number or extension first', 'err');
      return;
    }
    setDialBusy(true);
    try {
      await onPlacePbxCall({
        to: target,
        contactName: dialName.trim() || undefined,
        caseRef: dialCaseRef.trim() || undefined,
      });
    } finally {
      setDialBusy(false);
    }
  };

  const handleSmsSubmit = async () => {
    const target = dialNumber.trim();
    if (!target || target === '+971' || !smsDraft.trim()) {
      onToast('Enter a phone number and SMS text', 'err');
      return;
    }
    setDialBusy(true);
    try {
      await onSendPbxSms({
        number: target,
        message: smsDraft.trim(),
        contactName: dialName.trim() || undefined,
      });
      setSmsDraft('');
      setShowSmsBox(false);
    } finally {
      setDialBusy(false);
    }
  };

  const handlePlayRecording = async (row: PbxCdrDto) => {
    setRecLoadingId(row.id);
    try {
      const qs = new URLSearchParams();
      if (row.callIdWithRec) qs.set('call_id', row.callIdWithRec);
      else qs.set('pbx_call_id', row.pbxCallId);
      const r = await fetch(`/api/v1/pbx/recording?${qs.toString()}`, { cache: 'no-store' });
      const d = (await r.json()) as { ok?: boolean; link?: string; error?: string };
      if (!r.ok || !d.link) {
        onToast(d.error || 'Recording not available yet on Cloud PBX', 'err');
        return;
      }
      setPlayingRec({
        callId: row.id,
        url: d.link,
        label: `${row.remoteName} · Ext ${row.extension} (${formatDurationClock(row.durationSec)})`,
      });
    } finally {
      setRecLoadingId(null);
    }
  };

  const saveCallNote = async (row: PbxCdrDto) => {
    const r = await fetch('/api/v1/pbx/calls', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: row.id, notes: noteText, outcome: noteOutcome }),
    });
    if (r.ok) {
      onToast('Call notes & disposition saved');
      setEditingNoteId(null);
      await onRefreshCalls(false);
    } else {
      onToast('Could not save call note', 'err');
    }
  };

  const exportCsv = () => {
    const csvCell = (v: unknown) => {
      const s = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = 'ID,Direction,Contact,Number,Extension,Status,DurationSec,CaseRef,Outcome,StartedAt,Notes';
    const rows = filteredCalls.map((c) =>
      [
        c.id,
        c.direction,
        c.remoteName,
        c.vaultLocked && !canManageVault ? '••••••••••••' : maskPhonePdpl(c.remoteNumber, maskPdpl),
        c.extension,
        c.status,
        c.durationSec,
        c.matchedCaseRef || '',
        c.outcome || c.disposition,
        c.startedAt,
        c.notes || '',
      ]
        .map(csvCell)
        .join(','),
    );
    const blob = new Blob(['\ufeff', [header, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Betterway_PBX_Call_Log_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    onToast('Exported Betterway PBX Call Log (.csv)');
  };

  const callCdrRow = (row: PbxCdrDto) => {
    if (row.vaultLocked && row.vaultId) {
      void onPlacePbxCall({ vaultId: row.vaultId, contactName: row.remoteName, caseRef: row.matchedCaseRef });
      return;
    }
    void onPlacePbxCall({ to: row.remoteNumber, contactName: row.remoteName, caseRef: row.matchedCaseRef });
  };

  const openThreadForCdr = (row: PbxCdrDto) => {
    if (row.vaultLocked && row.vaultId) {
      onOpenExternalThread(`vault:${row.vaultId}`, row.remoteName);
      return;
    }
    onOpenExternalThread(row.remoteNumber, row.remoteName);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F1EFE9] dark:bg-[#0B1220] p-4 sm:p-6 pb-20 md:pb-6 space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[10.5px] font-extrabold uppercase tracking-[0.16em] text-[#8A6518] dark:text-[#D7B158]">
            Betterway Inside · Cloud PBX Extensions &amp; Voice Desk
          </div>
          <h1 className="text-xl font-extrabold text-[#070E1A] dark:text-white mt-0.5">
            Betterway Softphone &amp; External Lines Desk
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex p-1 rounded-xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/10 dark:border-white/10 text-xs font-extrabold">
            {(
              [
                ['dialer', 'Softphone & Dialpad'],
                ['extensions', `Extensions (${staffExtensions.length})`],
                ['history', `Call Log (${calls.length})`],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
                  subTab === id
                    ? 'bg-[#070E1A] text-[#D7B158] dark:bg-[#0E6954] dark:text-white'
                    : 'text-[#516075] dark:text-slate-300 hover:text-[#070E1A]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={syncBusy}
            onClick={async () => {
              setSyncBusy(true);
              try {
                await onRefreshCalls(true);
              } finally {
                setSyncBusy(false);
              }
            }}
            className="h-9 px-3.5 rounded-xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/12 dark:border-white/12 text-xs font-extrabold text-[#070E1A] dark:text-white inline-flex items-center gap-1.5 cursor-pointer hover:border-[#0E6954]"
          >
            <RefreshCw size={13} />
            {syncBusy ? 'Syncing PBX...' : 'Sync PBX Log'}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="h-9 px-3.5 rounded-xl bg-[#070E1A] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#111f35]"
          >
            <Settings size={13} className="text-[#D7B158]" /> PBX Setup
          </button>
        </div>
      </div>

      {/* Live WebRTC Browser Phone Widget Card */}
      <CloudPbxWebRtcWidget
        pbxConfig={pbxConfig}
        onOpenSettings={onOpenSettings}
        onToast={onToast}
      />

      {/* Live Active Calls Strip */}
      {activeCalls.length > 0 && (
        <div className="rounded-2xl bg-[#0E6954] text-white p-4 space-y-2 shadow-md">
          <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-100 flex items-center gap-1.5">
            <PhoneIncoming size={14} /> Active Cloud PBX Calls ({activeCalls.length})
          </div>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {activeCalls.map((ac) => (
              <div
                key={ac.pbxCallId}
                className="p-3 rounded-xl bg-[#070E1A]/70 border border-white/15 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-extrabold truncate flex items-center gap-1.5">
                    {ac.vaultLocked && <Lock size={11} className="text-[#D7B158] shrink-0" />}
                    <span>{ac.matchedContactName || ac.callerNumber}</span>
                  </div>
                  <div className="text-[11px] font-mono-num text-[#D7B158]">
                    {ac.direction} · Ext {ac.extension} · {ac.state}
                    {ac.matchedCaseRef ? ` · ${ac.matchedCaseRef}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    ac.vaultLocked && ac.vaultId
                      ? onOpenExternalThread(`vault:${ac.vaultId}`, ac.matchedContactName)
                      : onOpenExternalThread(
                          ac.direction === 'OUTBOUND' ? ac.destinationNumber : ac.callerNumber,
                          ac.matchedContactName,
                        )
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#D7B158] text-[#070E1A] text-[11px] font-extrabold shrink-0 cursor-pointer"
                >
                  Open Thread
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Inline Cloud Recording Player Bar */}
      {playingRec && (
        <div className="rounded-2xl bg-white dark:bg-[#111C2E] border-2 border-[#0E6954] p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0E6954] dark:text-[#179373]">
              Cloud PBX Call Recording
            </div>
            <div className="text-xs font-extrabold text-[#070E1A] dark:text-white truncate">{playingRec.label}</div>
          </div>
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <audio controls autoPlay src={playingRec.url} className="w-full h-9" />
            <button
              type="button"
              onClick={() => setPlayingRec(null)}
              className="px-2.5 py-1.5 rounded-lg border border-[#070E1A]/15 text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/10 dark:border-white/10 p-3.5">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#516075] dark:text-slate-400">Your PBX Ext</div>
          <div className="text-lg font-extrabold font-mono-num text-[#070E1A] dark:text-white mt-0.5">
            Ext {myExt?.ext || 'not assigned'}
          </div>
          <div className="text-[10.5px] text-[#0E6954] dark:text-[#179373] font-bold truncate">
            {pbxConfig?.configured
                ? `PBX ${pbxConfig.pbxId || 'Linked'}`
                : 'Awaiting PBX Setup'}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/10 dark:border-white/10 p-3.5">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#516075] dark:text-slate-400">Logged Calls</div>
          <div className="text-lg font-extrabold font-mono-num text-[#070E1A] dark:text-white mt-0.5">{stats.total}</div>
          <div className="text-[10.5px] text-[#516075] dark:text-slate-400 font-semibold">{stats.answered} answered</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/10 dark:border-white/10 p-3.5">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#516075] dark:text-slate-400">Missed Calls</div>
          <div className="text-lg font-extrabold font-mono-num text-red-600 dark:text-red-400 mt-0.5">{stats.missed}</div>
          <div className="text-[10.5px] text-[#516075] dark:text-slate-400 font-semibold">1-click callback ready</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/10 dark:border-white/10 p-3.5">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#516075] dark:text-slate-400">Total Talk Time</div>
          <div className="text-lg font-extrabold font-mono-num text-[#8A6518] dark:text-[#D7B158] mt-0.5">
            {formatDurationClock(stats.talkSec)}
          </div>
          <div className="text-[10.5px] text-[#516075] dark:text-slate-400 font-semibold">CBUAE Cloud Recorded</div>
        </div>
      </div>

      {/* TAB 1: DIALER */}
      {subTab === 'dialer' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/10 dark:border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-[#070E1A] dark:text-white">Cloud PBX Click-to-Call Dialpad</h2>
                <p className="text-[11px] text-[#516075] dark:text-slate-400">
                  Rings Ext {myExt?.ext || 'not assigned'} &amp; bridges to client with company Caller ID
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#0E6954]/12 text-[#0E6954] dark:text-[#179373] text-[10.5px] font-extrabold font-mono-num">
                Ext {myExt?.ext || 'not assigned'}
              </span>
            </div>

            <div className="space-y-2.5">
              <div className="relative">
                <input
                  value={dialNumber}
                  onChange={(e) => setDialNumber(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleDialSubmit();
                  }}
                  placeholder="+971 50 ... or Ext 104"
                  className="w-full h-12 px-4 pe-10 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/15 dark:border-white/15 font-mono-num text-lg font-extrabold text-[#070E1A] dark:text-white outline-none focus:border-[#0E6954]"
                />
                {dialNumber && (
                  <button
                    type="button"
                    onClick={() => setDialNumber((p) => p.slice(0, -1))}
                    aria-label="Backspace"
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 size-8 rounded-full hover:bg-black/10 flex items-center justify-center text-[#516075] cursor-pointer"
                  >
                    <Delete size={16} />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 text-[10.5px] font-bold">
                {['+971 50 ', '+971 52 ', '+971 55 ', '+971 58 ', '+971 4 ', '10'].map((pre) => (
                  <button
                    key={pre}
                    type="button"
                    onClick={() => setDialNumber(pre)}
                    className="px-2.5 py-1 rounded-full bg-[#F1EFE9] dark:bg-[#070E1A] hover:bg-[#070E1A] hover:text-[#D7B158] border border-[#070E1A]/10 dark:border-white/10 cursor-pointer transition"
                  >
                    {pre === '10' ? 'Ext 10x' : pre.trim()}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <input
                  value={dialName}
                  onChange={(e) => setDialName(e.target.value)}
                  placeholder="Contact / Bank RM Name"
                  className="h-9 px-3 rounded-xl border border-[#070E1A]/12 dark:border-white/12 bg-[#F1EFE9] dark:bg-[#070E1A] text-[#070E1A] dark:text-white outline-none"
                />
                <input
                  value={dialCaseRef}
                  onChange={(e) => setDialCaseRef(e.target.value)}
                  placeholder="Case / Lead Ref (opt.)"
                  className="h-9 px-3 rounded-xl border border-[#070E1A]/12 dark:border-white/12 bg-[#F1EFE9] dark:bg-[#070E1A] text-[#070E1A] dark:text-white font-mono-num outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {DIALPAD_KEYS.map((k) => (
                <button
                  key={k.digit}
                  type="button"
                  onClick={() => {
                    playDtmfTone(k.digit);
                    setDialNumber((p) => `${p}${k.digit}`);
                  }}
                  className="h-13 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] hover:bg-[#070E1A] hover:text-white border border-[#070E1A]/10 dark:border-white/10 flex flex-col items-center justify-center cursor-pointer transition group"
                >
                  <span className="font-mono-num text-lg font-extrabold leading-none">{k.digit}</span>
                  {k.letters && (
                    <span className="text-[9px] font-bold tracking-widest text-[#516075] group-hover:text-[#D7B158] mt-0.5">
                      {k.letters}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={dialBusy}
                onClick={() => void handleDialSubmit()}
                className="h-11 rounded-xl bg-[#0E6954] hover:bg-[#179373] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-60"
              >
                <PhoneCall size={15} /> {dialBusy ? 'Dialing...' : 'Place PBX Call'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const t = dialNumber.trim();
                  if (!t || t === '+971') {
                    onToast('Enter a number to open External WhatsApp/SMS thread', 'err');
                    return;
                  }
                  onOpenExternalThread(t, dialName.trim() || undefined);
                }}
                className="h-11 rounded-xl bg-[#070E1A] hover:bg-[#132138] text-[#D7B158] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <MessageCircle size={15} /> WhatsApp / Thread
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowSmsBox((v) => !v)}
              className="w-full py-2 rounded-xl border border-[#070E1A]/15 dark:border-white/15 text-xs font-bold text-[#070E1A] dark:text-slate-200 hover:bg-[#F1EFE9] dark:hover:bg-white/5 cursor-pointer"
            >
              {showSmsBox ? 'Hide Quick External SMS' : '+ Send Quick External SMS to This Number'}
            </button>

            {showSmsBox && (
              <div className="p-3 rounded-xl bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#D7B158]/40 space-y-2">
                <textarea
                  rows={2}
                  value={smsDraft}
                  onChange={(e) => setSmsDraft(e.target.value)}
                  placeholder="Type SMS message via Betterway Cloud PBX..."
                  className="w-full p-2.5 rounded-lg bg-white dark:bg-[#111C2E] border border-[#070E1A]/12 text-xs outline-none"
                />
                <button
                  type="button"
                  disabled={dialBusy}
                  onClick={() => void handleSmsSubmit()}
                  className="px-3.5 py-2 rounded-lg bg-[#D7B158] text-[#070E1A] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send size={13} /> Dispatch External SMS
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-2xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/10 dark:border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-[#070E1A] dark:text-white flex items-center gap-1.5">
                    <Users size={15} className="text-[#0E6954]" /> Betterway PBX Extensions
                  </h3>
                  <p className="text-[11px] text-[#516075] dark:text-slate-400">
                    1-click intercom call via Betterway Cloud PBX or jump straight to Internal DM
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('extensions')}
                  className="text-xs font-extrabold text-[#0E6954] hover:underline cursor-pointer"
                >
                  All →
                </button>
              </div>
              <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {staffExtensions.map((ext) => (
                  <div
                    key={ext.userId}
                    className="p-3 rounded-xl bg-[#F1EFE9]/80 dark:bg-[#070E1A] border border-[#070E1A]/8 dark:border-white/10 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="relative shrink-0">
                        <StaffAvatar name={ext.name} avatarUrl={ext.avatarUrl} initials={ext.initials} size="sm" />
                        <span
                          className={`absolute -bottom-0.5 -end-0.5 size-2.5 rounded-full border-2 border-white dark:border-[#070E1A] ${
                            ext.online === true
                              ? 'bg-[#179373]'
                              : ext.online === false
                                ? 'bg-slate-400'
                                : 'bg-[#D7B158]'
                          }`}
                          title={ext.online === true ? 'PBX Online' : ext.online === false ? 'PBX Offline' : 'Mapped Extension'}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold truncate text-[#070E1A] dark:text-white">{ext.name}</div>
                        <div className="text-[10.5px] font-mono-num font-bold text-[#0E6954] dark:text-[#179373]">
                          Ext {ext.ext}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onPlacePbxCall({ to: ext.ext, contactName: ext.name })}
                        className="size-8 rounded-full bg-[#0E6954] hover:bg-[#179373] text-white flex items-center justify-center cursor-pointer"
                        title={`Call ${ext.name} (Ext ${ext.ext})`}
                      >
                        <Phone size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDm(ext.userId)}
                        className="size-8 rounded-full bg-white dark:bg-[#111C2E] border border-[#070E1A]/12 dark:border-white/12 text-[#070E1A] dark:text-white flex items-center justify-center cursor-pointer"
                        title={`Direct Message ${ext.name}`}
                      >
                        <MessagesSquare size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/10 dark:border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-[#070E1A] dark:text-white flex items-center gap-1.5">
                  <Clock size={14} className="text-[#0E6954]" /> Latest Cloud PBX Calls
                </h3>
                <button
                  type="button"
                  onClick={() => setSubTab('history')}
                  className="text-xs font-extrabold text-[#0E6954] hover:underline cursor-pointer"
                >
                  Full Call Log →
                </button>
              </div>
              {calls.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#F1EFE9]/70 dark:bg-[#070E1A] text-center space-y-1.5">
                  <div className="text-xs font-extrabold text-[#070E1A] dark:text-white">No PBX calls logged yet</div>
                  <p className="text-[11px] text-[#516075] dark:text-slate-400">
                    Place a call from the dialpad, sync PBX statistics, or configure your Cloud PBX webhook in Setup to stream live inbound and outbound calls.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {calls.slice(0, 5).map((row) => (
                    <div
                      key={row.id}
                      className="p-3 rounded-xl bg-[#F1EFE9]/70 dark:bg-[#070E1A] border border-[#070E1A]/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`size-8 rounded-xl flex items-center justify-center shrink-0 ${
                            row.status === 'MISSED'
                              ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                              : row.direction === 'INBOUND'
                                ? 'bg-[#0E6954]/15 text-[#0E6954] dark:text-[#179373]'
                                : 'bg-[#070E1A] text-[#D7B158]'
                          }`}
                        >
                          {row.status === 'MISSED' ? (
                            <PhoneMissed size={14} />
                          ) : row.direction === 'INBOUND' ? (
                            <PhoneIncoming size={14} />
                          ) : (
                            <PhoneOutgoing size={14} />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="font-extrabold text-[#070E1A] dark:text-white truncate flex items-center gap-1.5">
                            {row.vaultLocked && <Lock size={11} className="text-[#8A6518] dark:text-[#D7B158] shrink-0" />}
                            <span>{row.remoteName}</span>
                          </div>
                          <div className="text-[10.5px] text-[#516075] dark:text-slate-400 font-mono-num">
                            {row.vaultLocked && !canManageVault
                              ? '••••••••••••'
                              : maskPhonePdpl(row.remoteNumber, maskPdpl)}{' '}
                            · Ext {row.extension} · {formatDurationClock(row.durationSec)} · {formatDubaiTime(row.startedAt)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {(row.hasRecording || row.callIdWithRec) && (
                          <button
                            type="button"
                            disabled={recLoadingId === row.id}
                            onClick={() => void handlePlayRecording(row)}
                            className="px-2.5 py-1 rounded-full bg-[#0E6954]/15 text-[#0E6954] dark:text-[#179373] font-extrabold text-[10.5px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Play size={10} /> {recLoadingId === row.id ? '...' : 'Rec'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => callCdrRow(row)}
                          className="px-2.5 py-1 rounded-full bg-[#070E1A] text-[#D7B158] font-bold text-[10.5px] cursor-pointer"
                        >
                          Redial
                        </button>
                        <button
                          type="button"
                          onClick={() => openThreadForCdr(row)}
                          className="px-2.5 py-1 rounded-full border border-[#070E1A]/15 dark:border-white/15 font-bold text-[10.5px] cursor-pointer"
                        >
                          Chat
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EXTENSIONS */}
      {subTab === 'extensions' && (
        <div className="rounded-2xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/10 dark:border-white/10 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-[#070E1A] dark:text-white">Betterway Staff PBX Extensions Directory</h2>
              <p className="text-[11px] text-[#516075] dark:text-slate-400">
                Customize staff extension numbers anytime under Setup → Betterway Cloud PBX.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-3 py-1.5 rounded-xl bg-[#070E1A] text-[#D7B158] text-xs font-extrabold cursor-pointer"
            >
              Edit Extension Mapping
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {staffExtensions.map((ext) => (
              <div
                key={ext.userId}
                className="p-4 rounded-2xl bg-[#F1EFE9]/80 dark:bg-[#070E1A] border border-[#070E1A]/10 dark:border-white/10 flex flex-col justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <StaffAvatar name={ext.name} avatarUrl={ext.avatarUrl} initials={ext.initials} size="md" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate text-[#070E1A] dark:text-white">{ext.name}</div>
                    <div className="text-[11px] text-[#516075] dark:text-slate-400 truncate">{ext.designation}</div>
                    <div className="text-[11px] font-mono-num font-bold text-[#0E6954] dark:text-[#179373] mt-0.5">
                      Ext {ext.ext} · <span className="text-[#8A6518] dark:text-[#D7B158]">{ext.sipLogin}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onPlacePbxCall({ to: ext.ext, contactName: ext.name })}
                    className="flex-1 py-2 rounded-xl bg-[#0E6954] hover:bg-[#179373] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Phone size={12} /> Call Ext {ext.ext}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDm(ext.userId)}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/12 dark:border-white/12 text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <MessagesSquare size={12} /> Chat
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: FULL CALL HISTORY & RECORDINGS */}
      {subTab === 'history' && (
        <div className="rounded-2xl bg-white dark:bg-[#111C2E] border border-[#070E1A]/10 dark:border-white/10 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  ['ALL', 'All Calls'],
                  ['INBOUND', 'Inbound'],
                  ['OUTBOUND', 'Outbound'],
                  ['MISSED', 'Missed'],
                  ['RECORDED', 'With Recording'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCdrFilter(id)}
                  className={`px-3 py-1.5 rounded-full font-extrabold cursor-pointer transition ${
                    cdrFilter === id
                      ? 'bg-[#070E1A] text-[#D7B158]'
                      : 'bg-[#F1EFE9] dark:bg-[#070E1A]/60 text-[#516075] dark:text-slate-300'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canManageVault && (
                <button
                  type="button"
                  onClick={() => setMaskPdpl((v) => !v)}
                  className="px-3 py-1.5 rounded-full border border-[#070E1A]/15 dark:border-white/15 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {maskPdpl ? <EyeOff size={13} className="text-[#0E6954]" /> : <Eye size={13} />}
                  {maskPdpl ? 'PDPL Masked' : 'Full Numbers'}
                </button>
              )}
              <label className="flex items-center gap-1.5 px-3 h-9 rounded-full bg-[#F1EFE9] dark:bg-[#070E1A] border border-[#070E1A]/12 dark:border-white/12">
                <Search size={13} className="text-[#516075]" />
                <input
                  value={cdrQuery}
                  onChange={(e) => setCdrQuery(e.target.value)}
                  placeholder="Search caller, ext, ref..."
                  className="bg-transparent text-xs outline-none w-44"
                />
              </label>
              <button
                type="button"
                onClick={exportCsv}
                className="h-9 px-3.5 rounded-full bg-[#D7B158] text-[#070E1A] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download size={12} /> Export CSV
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[820px]">
              <thead>
                <tr className="bg-[#070E1A] text-white text-[10.5px] uppercase tracking-wider">
                  <th className="py-3 px-3.5 text-start rounded-tl-xl">Caller / Contact</th>
                  <th className="py-3 px-3 text-start">Number</th>
                  <th className="py-3 px-3 text-start">Ext / Staff</th>
                  <th className="py-3 px-3 text-start">Status &amp; Duration</th>
                  <th className="py-3 px-3 text-start">Notes &amp; Case Ref</th>
                  <th className="py-3 px-3 text-end rounded-tr-xl">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#070E1A]/10 dark:divide-white/10">
                {filteredCalls.map((row) => (
                  <tr key={row.id} className="hover:bg-[#F1EFE9]/60 dark:hover:bg-white/[0.03]">
                    <td className="py-3 px-3.5">
                      <div className="font-extrabold text-[#070E1A] dark:text-white flex items-center gap-1.5">
                        {row.vaultLocked && <Lock size={11} className="text-[#8A6518] dark:text-[#D7B158] shrink-0" />}
                        <span>{row.remoteName}</span>
                      </div>
                      <div className="text-[10.5px] text-[#516075] dark:text-slate-400">
                        {row.direction} · {formatDubaiTime(row.startedAt)} · {row.source}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono-num font-bold">
                      {row.vaultLocked && !canManageVault ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#070E1A] text-[#D7B158] text-[10px]">
                          <Lock size={9} /> ••••••••••••
                        </span>
                      ) : (
                        maskPhonePdpl(row.remoteNumber, maskPdpl)
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-mono-num font-bold text-[#0E6954] dark:text-[#179373]">Ext {row.extension}</div>
                      {row.staffName && <div className="text-[10.5px] text-[#516075] dark:text-slate-400">{row.staffName}</div>}
                    </td>
                    <td className="py-3 px-3 space-y-1">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          row.status === 'MISSED' || row.status === 'FAILED'
                            ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                            : 'bg-[#0E6954]/15 text-[#0E6954] dark:text-[#179373]'
                        }`}
                      >
                        {row.outcome || row.status}
                      </span>
                      <div className="text-[10.5px] font-mono-num text-[#516075] dark:text-slate-400">
                        {formatDurationClock(row.durationSec)}
                      </div>
                    </td>
                    <td className="py-3 px-3 max-w-[240px]">
                      {editingNoteId === row.id ? (
                        <div className="space-y-1.5">
                          <select
                            value={noteOutcome}
                            onChange={(e) => setNoteOutcome(e.target.value)}
                            className="w-full h-7 px-2 rounded-lg border border-[#070E1A]/15 bg-white dark:bg-[#070E1A] text-[11px]"
                          >
                            {OUTCOMES.map((o) => (
                              <option key={o} value={o}>{o}</option>
                            ))}
                          </select>
                          <input
                            value={noteText}
                            onChange={(e) => setNoteText(e.target.value)}
                            placeholder="Add mortgage call notes..."
                            className="w-full h-7 px-2 rounded-lg border border-[#070E1A]/15 bg-white dark:bg-[#070E1A] text-[11px]"
                          />
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => void saveCallNote(row)}
                              className="px-2 py-1 rounded bg-[#0E6954] text-white text-[10px] font-extrabold cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingNoteId(null)}
                              className="px-2 py-1 rounded border text-[10px] font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div>
                          {row.matchedCaseRef && (
                            <div className="text-[10.5px] font-mono-num font-extrabold text-[#8A6518] dark:text-[#D7B158]">
                              {row.matchedCaseRef}
                            </div>
                          )}
                          <div className="text-[11px] text-[#516075] dark:text-slate-300 truncate">
                            {row.notes || '—'}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(row.id);
                              setNoteText(row.notes || '');
                              setNoteOutcome(row.outcome || 'Connected');
                            }}
                            className="text-[10px] font-bold text-[#0E6954] hover:underline cursor-pointer"
                          >
                            Edit note
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        {(row.hasRecording || row.callIdWithRec) && (
                          <button
                            type="button"
                            disabled={recLoadingId === row.id}
                            onClick={() => void handlePlayRecording(row)}
                            className="px-2.5 py-1.5 rounded-full bg-[#0E6954] text-white text-[10.5px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Play size={10} /> Play
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => callCdrRow(row)}
                          className="px-2.5 py-1.5 rounded-full bg-[#070E1A] text-[#D7B158] text-[10.5px] font-bold cursor-pointer"
                        >
                          Call
                        </button>
                        <button
                          type="button"
                          onClick={() => openThreadForCdr(row)}
                          className="px-2.5 py-1.5 rounded-full border border-[#070E1A]/15 dark:border-white/15 text-[10.5px] font-bold cursor-pointer"
                        >
                          Thread
                        </button>
                        {pbxConfig?.canEdit && row.direction !== 'INTERNAL' && !row.vaultLocked && (
                          <button
                            type="button"
                            onClick={async () => {
                              const r = await fetch('/api/v1/pbx/calls', {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ action: 'blacklist_add', phone: row.remoteNumber }),
                              });
                              if (r.ok) onToast(`Added ${row.remoteNumber} to Cloud PBX blacklist`);
                            }}
                            title="Block number on Cloud PBX"
                            className="p-1.5 rounded-full text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <ShieldAlert size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredCalls.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[#516075] dark:text-slate-400">
                      No matching Cloud PBX call records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
