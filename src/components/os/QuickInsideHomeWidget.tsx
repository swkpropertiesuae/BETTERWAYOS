'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  CheckCheck,
  Hash,
  Lock,
  MessagesSquare,
  Phone,
  Send,
  Video,
} from '@/components/ui/icons';
import { useOs } from './OsProvider';
import { startLiveKitCall } from './LiveKitCallOverlay';
import {
  BrowserPushToggleButton,
  channelHrefForUser,
  emitInsideSummaryRefresh,
  getLastInsideUnreadSnapshot,
  INSIDE_UNREAD_EVENT,
  type InsideChannelSummary,
  type InsideUnreadSnapshot,
} from './InsideLiveNotifier';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import { onLivePing } from '@/lib/live/client';

interface QuickMsg {
  id: string;
  channel: string;
  sender_id: string;
  sender_name: string;
  body: string;
  message_kind: string;
  created_at: string;
}

const DESK_CHANNELS: Array<{ id: string; label: string; ownerOnly?: boolean }> = [
  { id: 'general', label: 'general-desk' },
  { id: 'bank-desk', label: 'bank-rm-updates' },
  { id: 'pre-approvals', label: 'pre-approvals' },
  { id: 'urgent-alerts', label: 'urgent-alerts' },
  { id: 'attendance-checkin', label: 'attendance-checkin' },
  { id: 'owners-private', label: 'owners-private', ownerOnly: true },
];

function makeDmId(a: string, b: string): string {
  const [x, y] = [a, b].sort();
  return `dm:${x}:${y}`;
}

function formatDubaiTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
      .format(new Date(iso))
      .toUpperCase();
  } catch {
    return '';
  }
}

/**
 * Highlighted Quick Betterway Inside live messaging hub embedded directly on the OS Home page (`/os`).
 * Shows live unread counts, surfaces unread chats/DMs first, auto-updates messages in real time,
 * lets staff enable instant browser push in 1 click, call via LiveKit, and send/reply right from Home.
 */
export function QuickInsideHomeWidget() {
  const { user, toast } = useOs();
  const [snapshot, setSnapshot] = useState<InsideUnreadSnapshot>(() => getLastInsideUnreadSnapshot());
  const [selectedChannel, setSelectedChannel] = useState<string>('general');
  const [messages, setMessages] = useState<QuickMsg[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const autoPickedRef = useRef(false);
  const feedRef = useRef<HTMLDivElement>(null);

  const visibleDesks = useMemo(
    () => DESK_CHANNELS.filter((c) => !c.ownerOnly || user?.isOwner),
    [user?.isOwner],
  );

  const peers = useMemo(
    () => OFFICIAL_ROSTER.filter((m) => m.id !== user?.id && m.id !== 'USR-00'),
    [user?.id],
  );

  // Sync live unread summaries from InsideLiveNotifier (and fetch immediately on mount)
  useEffect(() => {
    const onUnread = (e: Event) => {
      const detail = (e as CustomEvent<InsideUnreadSnapshot>).detail;
      if (detail) setSnapshot(detail);
    };
    window.addEventListener(INSIDE_UNREAD_EVENT, onUnread);

    if (user?.id) {
      fetch('/api/v1/chat?summary=1', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { channels?: Record<string, InsideChannelSummary>; totalUnread?: number } | null) => {
          if (!d) return;
          setSnapshot({ totalUnread: Number(d.totalUnread ?? 0), channels: d.channels ?? {} });
        })
        .catch(() => {});
    }

    return () => window.removeEventListener(INSIDE_UNREAD_EVENT, onUnread);
  }, [user?.id]);

  // On initial load, automatically spotlight the newest unread conversation (or newest active channel)
  useEffect(() => {
    if (autoPickedRef.current || !user?.id) return;
    const entries = Object.entries(snapshot.channels);
    if (entries.length === 0) return;
    autoPickedRef.current = true;
    const newestUnread = entries
      .filter(([, info]) => !info.muted && info.unread > 0)
      .sort((a, b) => (b[1].created_at || '').localeCompare(a[1].created_at || ''))[0];
    if (newestUnread) {
      setSelectedChannel(newestUnread[0]);
      return;
    }
    const newestAny = entries
      .filter(([, info]) => !info.muted)
      .sort((a, b) => (b[1].created_at || '').localeCompare(a[1].created_at || ''))[0];
    if (newestAny) setSelectedChannel(newestAny[0]);
  }, [snapshot.channels, user?.id]);

  // Fetch messages for the selected quick channel & refresh live on Realtime pings + 3s visible poll
  const loadMessages = useCallback(async (ch: string, signal?: AbortSignal) => {
    try {
      const r = await fetch(`/api/v1/chat?channel=${encodeURIComponent(ch)}`, { cache: 'no-store', signal });
      if (!r.ok || signal?.aborted) return;
      const d = (await r.json()) as { messages?: QuickMsg[] };
      if (!signal?.aborted) {
        setMessages((d.messages ?? []).slice(-10));
      }
    } catch {
      /* ignore abort or offline */
    }
  }, []);

  useEffect(() => {
    if (!user?.id || !selectedChannel) return;
    const controller = new AbortController();
    void loadMessages(selectedChannel, controller.signal);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadMessages(selectedChannel, controller.signal);
      }
    }, 3_000);
    const offLive = onLivePing((p) => {
      if (p.event === 'chat' && (!p.channel || p.channel === selectedChannel)) {
        void loadMessages(selectedChannel, controller.signal);
      }
    });
    return () => {
      controller.abort();
      window.clearInterval(id);
      offLive();
    };
  }, [loadMessages, selectedChannel, user?.id]);

  useEffect(() => {
    const el = feedRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, selectedChannel]);

  const markChannelAsRead = useCallback(async (ch: string) => {
    try {
      await fetch('/api/v1/chat/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: ch, read: true }),
      });
      emitInsideSummaryRefresh();
    } catch {
      /* best effort */
    }
  }, []);

  const selectThread = (ch: string) => {
    setSelectedChannel(ch);
    if ((snapshot.channels[ch]?.unread ?? 0) > 0) {
      void markChannelAsRead(ch);
    }
  };

  // Build quick thread pills: unread conversations floated FIRST, then recent DMs & core desks
  const quickTabs = useMemo(() => {
    const items: Array<{
      id: string;
      label: string;
      isDm: boolean;
      ownerOnly?: boolean;
      peerId?: string;
      avatarUrl?: string | null;
      initials?: string;
      unread: number;
      lastAt: string;
    }> = [];

    for (const d of visibleDesks) {
      const info = snapshot.channels[d.id];
      items.push({
        id: d.id,
        label: d.label,
        isDm: false,
        ownerOnly: d.ownerOnly,
        unread: info?.muted ? 0 : info?.unread ?? 0,
        lastAt: info?.created_at ?? '',
      });
    }

    if (user?.id) {
      for (const p of peers) {
        const dmId = makeDmId(user.id, p.id);
        const info = snapshot.channels[dmId];
        items.push({
          id: dmId,
          label: p.name.split(' ')[0],
          isDm: true,
          peerId: p.id,
          avatarUrl: p.avatarUrl,
          initials: p.initials,
          unread: info?.muted ? 0 : info?.unread ?? 0,
          lastAt: info?.created_at ?? '',
        });
      }
    }

    return items.sort((a, b) => {
      if (a.unread !== b.unread) return b.unread - a.unread;
      if (a.lastAt !== b.lastAt) return b.lastAt.localeCompare(a.lastAt);
      return Number(a.isDm) - Number(b.isDm);
    });
  }, [peers, snapshot.channels, user?.id, visibleDesks]);

  const activeDmPeer = useMemo(() => {
    if (!selectedChannel.startsWith('dm:') || !user?.id) return null;
    const parts = selectedChannel.split(':');
    const peerId = parts[1] === user.id ? parts[2] : parts[1];
    return OFFICIAL_ROSTER.find((m) => m.id === peerId) ?? null;
  }, [selectedChannel, user?.id]);

  const activeTitle = activeDmPeer
    ? activeDmPeer.name
    : `#${visibleDesks.find((d) => d.id === selectedChannel)?.label ?? selectedChannel}`;

  const activeUnread = snapshot.channels[selectedChannel]?.unread ?? 0;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const r = await fetch('/api/v1/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: selectedChannel, body: text }),
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        toast(err.error || 'Could not send message', 'err');
        return;
      }
      setDraft('');
      await loadMessages(selectedChannel);
      emitInsideSummaryRefresh();
    } finally {
      setSending(false);
    }
  };

  if (!user) return null;

  return (
    <section
      aria-label="Betterway Inside Quick Live Chat"
      data-bw-guide="home-quick-inside"
      className={`rounded-[24px] overflow-hidden border-2 bg-[var(--bw-card)] shadow-[0_18px_46px_-26px_rgba(7,14,26,0.45)] transition ${
        snapshot.totalUnread > 0
          ? 'border-[#0E6954] ring-2 ring-[#D7B158]/35'
          : 'border-[#0E6954]/45 dark:border-[#179373]/55'
      }`}
    >
      {/* HIGHLIGHTED SOVEREIGN HEADER */}
      <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-[#070E1A] via-[#0B1C24] to-[#07362A] text-white flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="relative grid size-9 shrink-0 place-items-center rounded-xl bg-[#0E6954] border border-[#D7B158]/50 text-[#ECD9A2] shadow-md">
            <MessagesSquare size={17} />
            <span className="absolute -top-1 -end-1 flex size-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D7B158] opacity-75" />
              <span className="relative inline-flex rounded-full size-2.5 bg-[#179373] ring-2 ring-[#070E1A]" />
            </span>
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="m-0 font-display text-[15px] sm:text-[16px] font-extrabold tracking-[-0.02em] text-white">
                Betterway Inside · Quick Live
              </h2>
              {snapshot.totalUnread > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#D7B158] px-2.5 py-0.5 text-[10.5px] font-extrabold text-[#070E1A] shadow-sm">
                  {snapshot.totalUnread > 99 ? '99+' : snapshot.totalUnread} unread
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-[#8adbc4]">
                  Live synced
                </span>
              )}
            </div>
            <p className="m-0 text-[11px] text-slate-300 truncate">
              Instant team messages, direct chats &amp; 1-click LiveKit calls right from Home
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <BrowserPushToggleButton onToast={toast} compact />
          <Link
            href={channelHrefForUser(selectedChannel, user.id)}
            className="inline-flex items-center gap-1 rounded-full bg-white/12 hover:bg-white/22 border border-white/15 px-3 py-1.5 text-[11px] font-bold text-white no-underline transition"
          >
            Full Inside <ArrowUpRight size={12} />
          </Link>
        </div>
      </div>

      {/* QUICK CHANNEL & DIRECT MESSAGE PILLS (UNREAD FIRST) */}
      <div className="px-3.5 sm:px-4 py-2.5 border-b border-[var(--bw-line)] bg-[var(--bw-soft)]/70 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {quickTabs.slice(0, 14).map((tab) => {
          const active = selectedChannel === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectThread(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-bold shrink-0 cursor-pointer transition border ${
                active
                  ? 'bg-[#070E1A] text-white border-[#D7B158] shadow-sm'
                  : tab.unread > 0
                    ? 'bg-[#0E6954]/14 text-[#074637] dark:text-[#8adbc4] border-[#0E6954] ring-1 ring-[#0E6954]/25'
                    : 'bg-[var(--bw-card)] text-[var(--bw-ink)] border-[var(--bw-line)] hover:border-[#0E6954]/60'
              }`}
            >
              {tab.isDm ? (
                <span className="inline-flex size-5 items-center justify-center rounded-full bg-[#0E6954] text-[9px] font-extrabold text-[#ECD9A2] shrink-0 overflow-hidden">
                  {tab.avatarUrl ? (
                    <img src={tab.avatarUrl} alt={tab.label} className="size-full object-cover object-top" />
                  ) : (
                    tab.initials || tab.label.slice(0, 2).toUpperCase()
                  )}
                </span>
              ) : tab.ownerOnly ? (
                <Lock size={11} className={active ? 'text-[#D7B158]' : 'text-[#0E6954]'} />
              ) : (
                <Hash size={11} className={active ? 'text-[#8adbc4]' : 'text-[#0E6954]'} />
              )}
              <span>{tab.label}</span>
              {tab.unread > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#0E6954] text-white text-[10px] font-extrabold">
                  {tab.unread > 99 ? '99+' : tab.unread}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ACTIVE THREAD SUBBAR + CALL BUTTONS */}
      <div className="px-4 py-2 border-b border-[var(--bw-line)] bg-[var(--bw-card)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-extrabold text-[var(--bw-ink)] truncate">{activeTitle}</span>
          {activeDmPeer && (
            <span className="hidden sm:inline text-[10.5px] text-[var(--bw-muted)] truncate">
              · {activeDmPeer.designation}
            </span>
          )}
          {activeUnread > 0 && (
            <button
              type="button"
              onClick={() => void markChannelAsRead(selectedChannel)}
              className="inline-flex items-center gap-1 rounded-full bg-[#0E6954]/12 hover:bg-[#0E6954]/20 px-2 py-0.5 text-[10px] font-bold text-[#0E6954] dark:text-[#8adbc4] cursor-pointer border-0"
            >
              <CheckCheck size={11} /> Mark read
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              startLiveKitCall(
                activeDmPeer ? { calleeId: activeDmPeer.id, video: false } : { channel: selectedChannel, video: false },
              )
            }
            className="inline-flex items-center gap-1 rounded-full bg-[#0E6954] hover:bg-[#179373] text-white px-2.5 py-1 text-[10.5px] font-bold cursor-pointer border-0 transition"
          >
            <Phone size={11} /> Call
          </button>
          <button
            type="button"
            onClick={() =>
              startLiveKitCall(
                activeDmPeer ? { calleeId: activeDmPeer.id, video: true } : { channel: selectedChannel, video: true },
              )
            }
            className="inline-flex items-center gap-1 rounded-full bg-[#D7B158] hover:brightness-105 text-[#070E1A] px-2.5 py-1 text-[10.5px] font-extrabold cursor-pointer border-0 transition"
          >
            <Video size={11} /> Video
          </button>
        </div>
      </div>

      {/* LIVE MESSAGE STREAM */}
      <div
        ref={feedRef}
        className="px-4 py-3 space-y-2 max-h-[230px] overflow-y-auto bg-[var(--bw-soft)]/35"
      >
        {messages.length === 0 ? (
          <div className="py-7 text-center text-xs text-[var(--bw-muted)]">
            No messages in <b>{activeTitle}</b> yet — type below to start the conversation instantly.
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.sender_id === user.id;
            return (
              <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[86%] rounded-2xl px-3 py-2 text-xs shadow-xs ${
                    mine
                      ? 'bg-[#070E1A] text-white rounded-ee-sm'
                      : m.message_kind === 'ALERT' || m.message_kind === 'SOS'
                        ? 'bg-[#fef2f2] dark:bg-[#2a1215] text-[#7f1d1d] dark:text-[#fecaca] border border-[#f87171]/60 rounded-es-sm'
                        : 'bg-[var(--bw-card)] text-[var(--bw-ink)] border border-[var(--bw-line)] rounded-es-sm'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 mb-0.5">
                    <span className={`text-[10px] font-extrabold ${mine ? 'text-[#ECD9A2]' : 'text-[#0E6954] dark:text-[#8adbc4]'}`}>
                      {mine ? 'You' : m.sender_name}
                    </span>
                    <span className={`text-[9.5px] ${mine ? 'text-slate-400' : 'text-[var(--bw-muted)]'}`}>
                      {formatDubaiTime(m.created_at)}
                    </span>
                  </div>
                  <div className="leading-relaxed break-words whitespace-pre-wrap">{m.body}</div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* INLINE QUICK-SEND COMPOSER RIGHT ON HOME */}
      <form
        onSubmit={(e) => void handleSend(e)}
        className="p-3 border-t border-[var(--bw-line)] bg-[var(--bw-card)] flex items-center gap-2"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Message ${activeTitle} right here…`}
          aria-label={`Quick message to ${activeTitle}`}
          className="flex-1 min-w-0 h-10 rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-4 text-xs text-[var(--bw-ink)] placeholder:text-[var(--bw-muted)] outline-none focus:border-[#0E6954] focus:ring-2 focus:ring-[#0E6954]/20"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          className="h-10 px-4 rounded-full bg-[#0E6954] hover:bg-[#179373] disabled:opacity-45 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer border-0 shadow-sm transition shrink-0"
        >
          <Send size={13} /> {sending ? 'Sending…' : 'Send'}
        </button>
      </form>
    </section>
  );
}
