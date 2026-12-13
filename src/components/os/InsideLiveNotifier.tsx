'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, BellRing, MessagesSquare, Send, X } from '@/components/ui/icons';
import type { SessionUser } from '@/lib/domain/types';
import { onLivePing } from '@/lib/live/client';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import { CHAT_CHANNEL_LABELS } from '@/lib/chat/access';

export interface InsideChannelSummary {
  id: string;
  sender_id: string;
  sender_name: string;
  body: string;
  message_kind: string;
  created_at: string;
  count: number;
  unread: number;
  muted: boolean;
}

export interface InsideUnreadSnapshot {
  totalUnread: number;
  channels: Record<string, InsideChannelSummary>;
}

export const INSIDE_UNREAD_EVENT = 'bw:inside-unread';
export const INSIDE_REFRESH_EVENT = 'bw:inside-refresh-summary';

let lastSnapshot: InsideUnreadSnapshot = { totalUnread: 0, channels: {} };

export function getLastInsideUnreadSnapshot(): InsideUnreadSnapshot {
  return lastSnapshot;
}

export function emitInsideSummaryRefresh(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(INSIDE_REFRESH_EVENT));
}

export function channelDisplayLabel(channel: string, myUserId?: string): string {
  if (channel.startsWith('dm:')) {
    const parts = channel.split(':');
    const peerId = parts[1] === myUserId ? parts[2] : parts[1];
    const staff = OFFICIAL_ROSTER.find((m) => m.id === peerId);
    return staff ? staff.name : 'Direct Message';
  }
  if (channel.startsWith('grp:')) {
    const raw = channel.slice(4).trim();
    const readable = raw && !/^[0-9a-f-]{8,}$/i.test(raw)
      ? raw.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
      : '';
    return readable ? `Group · ${readable}` : 'Team Group';
  }
  return `#${CHAT_CHANNEL_LABELS[channel.toLowerCase()] ?? channel}`;
}

export function channelHrefForUser(channel: string, myUserId?: string): string {
  if (channel.startsWith('dm:')) {
    const parts = channel.split(':');
    const peerId = parts[1] === myUserId ? parts[2] : parts[1];
    if (peerId) return `/inside?dm=${encodeURIComponent(peerId)}`;
    return '/inside';
  }
  if (channel.startsWith('grp:')) {
    return `/inside?group=${encodeURIComponent(channel)}`;
  }
  return channel === 'attendance-checkin' ? '/inside' : `/inside?tab=${encodeURIComponent(channel)}`;
}

/** Crisp, subtle two-tone chime using Web Audio API (no external audio file dependency). */
export function playInsideNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const notes = [660, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.09 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.24);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    /* autoplay policy or headless browser */
  }
}

export async function requestBrowserPushPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || typeof window.Notification === 'undefined') return 'unsupported';
  if (window.Notification.permission === 'granted') return 'granted';
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
}

function getCurrentOpenInsideChannel(myUserId: string): string | null {
  if (typeof window === 'undefined') return null;
  if (!window.location.pathname.startsWith('/inside')) return null;
  const params = new URLSearchParams(window.location.search);
  const dm = params.get('dm');
  if (dm && dm !== myUserId) {
    const [a, b] = [myUserId, dm].sort();
    return `dm:${a}:${b}`;
  }
  const tab = params.get('tab');
  return tab || 'attendance-checkin';
}

interface IncomingPopup {
  id: string;
  channel: string;
  title: string;
  senderName: string;
  body: string;
  href: string;
  urgent: boolean;
  receivedAt: number;
}

/**
 * Global Betterway Inside live engine for Web OS:
 * - Polls `/api/v1/chat?summary=1` on instant Realtime `chat`/`receipt` pings + 4s visible safety poll
 * - Broadcasts live unread count to OsShell topbar, mobile tab bar & Home Quick Inside widget
 * - Fires instant Browser/OS Push Notifications + crisp chime + floating Quick-Reply popup on new messages
 */
export function InsideLiveNotifier({
  user,
  onToast,
}: {
  user: SessionUser | null;
  onToast: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const router = useRouter();
  const [popups, setPopups] = useState<IncomingPopup[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const seenRef = useRef<Map<string, string>>(new Map());
  const seededRef = useRef(false);
  const inFlightRef = useRef(false);

  const dismissPopup = useCallback((id: string) => {
    setPopups((prev) => prev.filter((p) => p.id !== id));
    setDrafts((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const syncSummary = useCallback(async () => {
    if (!user?.id || inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const res = await fetch('/api/v1/chat?summary=1', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        channels?: Record<string, InsideChannelSummary>;
        totalUnread?: number;
      };
      const channels = data.channels ?? {};
      const totalUnread = Number(data.totalUnread ?? 0);
      lastSnapshot = { totalUnread, channels };
      window.dispatchEvent(new CustomEvent<InsideUnreadSnapshot>(INSIDE_UNREAD_EVENT, { detail: lastSnapshot }));

      if (!seededRef.current) {
        seenRef.current.clear();
        for (const [ch, info] of Object.entries(channels)) {
          if (info?.id) seenRef.current.set(ch, info.id);
        }
        seededRef.current = true;
        return;
      }

      const openChannel = getCurrentOpenInsideChannel(user.id);
      const tabVisible = document.visibilityState === 'visible';

      for (const [ch, info] of Object.entries(channels)) {
        if (!info?.id) continue;
        const prevId = seenRef.current.get(ch);
        if (prevId === info.id) continue;
        seenRef.current.set(ch, info.id);

        // Skip self messages or muted threads
        if (info.sender_id === user.id || info.muted) continue;

        // If user is already viewing this exact thread in the foreground, skip redundant popup
        if (tabVisible && openChannel === ch) continue;

        const title = channelDisplayLabel(ch, user.id);
        const href = channelHrefForUser(ch, user.id);
        const urgent = info.message_kind === 'ALERT' || info.message_kind === 'SOS';
        const preview = info.body || 'Shared an attachment';

        playInsideNotificationChime();

        // Fire native Browser/OS push notification if user enabled notifications
        if (typeof window !== 'undefined' && typeof window.Notification !== 'undefined' && window.Notification.permission === 'granted') {
          try {
            const osTitle = ch.startsWith('dm:') ? `${info.sender_name} · Betterway Inside` : `${title} · ${info.sender_name}`;
            const n = new window.Notification(osTitle, {
              body: preview,
              icon: '/brand/betterway-app-icon-dark-squircle-512x512.png',
              badge: '/brand/betterway-app-icon-dark-squircle-512x512.png',
              tag: `bw-inside-${ch}`,
            });
            n.onclick = () => {
              window.focus();
              router.push(href);
              n.close();
            };
          } catch {
            /* ignore browser notification errors */
          }
        }

        const popup: IncomingPopup = {
          id: `${info.id}-${ch}`,
          channel: ch,
          title,
          senderName: info.sender_name,
          body: preview,
          href,
          urgent,
          receivedAt: Date.now(),
        };
        setPopups((prev) => [popup, ...prev.filter((p) => p.channel !== ch)].slice(0, 3));
      }
    } catch {
      /* offline or transient error */
    } finally {
      inFlightRef.current = false;
    }
  }, [router, user?.id]);

  // Reset tracking when user changes
  useEffect(() => {
    seededRef.current = false;
    seenRef.current.clear();
    setPopups([]);
    if (!user?.id) {
      lastSnapshot = { totalUnread: 0, channels: {} };
      return;
    }
    void syncSummary();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncSummary();
      }
    }, 4_000);
    const offLive = onLivePing((p) => {
      if (p.event === 'chat' || p.event === 'receipt') {
        void syncSummary();
      }
    });
    const onRefresh = () => void syncSummary();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void syncSummary();
    };
    window.addEventListener(INSIDE_REFRESH_EVENT, onRefresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      offLive();
      window.removeEventListener(INSIDE_REFRESH_EVENT, onRefresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [syncSummary, user?.id]);

  // Auto-expire popups after 18s unless user is actively typing a quick reply
  useEffect(() => {
    if (!popups.length) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setPopups((prev) =>
        prev.filter((p) => {
          if ((drafts[p.id] ?? '').trim().length > 0) return true;
          return now - p.receivedAt < 18_000;
        }),
      );
    }, 2_000);
    return () => window.clearInterval(id);
  }, [drafts, popups.length]);

  const sendQuickReply = async (popup: IncomingPopup, e: React.FormEvent) => {
    e.preventDefault();
    const text = (drafts[popup.id] ?? '').trim();
    if (!text || sendingId) return;
    setSendingId(popup.id);
    try {
      const res = await fetch('/api/v1/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: popup.channel, body: text }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        onToast(err.error || 'Could not send quick reply', 'err');
        return;
      }
      await fetch('/api/v1/chat/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: popup.channel, read: true }),
      }).catch(() => {});
      onToast(`Quick reply sent to ${popup.title}`);
      dismissPopup(popup.id);
      emitInsideSummaryRefresh();
    } finally {
      setSendingId(null);
    }
  };

  if (!user || popups.length === 0) return null;

  return (
    <div
      className="fixed bottom-[calc(var(--bw-shell-bottom,0px)+12px)] sm:bottom-5 end-3 sm:end-5 z-[145] flex flex-col gap-2.5 w-[min(370px,calc(100vw-1.5rem))] pointer-events-none no-print"
      aria-live="polite"
      aria-label="Betterway Inside live message notifications"
    >
      {popups.map((popup) => (
        <div
          key={popup.id}
          className={`pointer-events-auto rounded-2xl border shadow-2xl overflow-hidden ${
            popup.urgent
              ? 'bg-[#070E1A] border-[#D7B158] ring-2 ring-[#D7B158]/40'
              : 'bg-[#070E1A] border-[#179373]/70 ring-1 ring-[#179373]/30'
          } text-white`}
        >
          <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#0E6954]/35 via-[#070E1A] to-[#070E1A] border-b border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="relative flex size-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#179373] opacity-75" />
                <span className="relative inline-flex rounded-full size-2.5 bg-[#D7B158]" />
              </span>
              <MessagesSquare size={14} className="text-[#D7B158] shrink-0" />
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#ECD9A2] truncate">
                {popup.urgent ? 'Urgent Inside Alert' : 'Betterway Inside · Live'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  dismissPopup(popup.id);
                  router.push(popup.href);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-[#0E6954] hover:bg-[#179373] px-2.5 py-1 text-[10.5px] font-bold text-white cursor-pointer border-0 transition"
              >
                Open <ArrowUpRight size={11} />
              </button>
              <button
                type="button"
                onClick={() => dismissPopup(popup.id)}
                aria-label="Dismiss notification"
                className="grid size-6 place-items-center rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer border-0"
              >
                <X size={12} />
              </button>
            </div>
          </div>

          <div className="p-3.5 space-y-2.5">
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-white truncate">{popup.senderName}</span>
                <span className="text-[10px] font-bold text-[#8adbc4] truncate">{popup.title}</span>
              </div>
              <p className="m-0 mt-1 text-xs text-slate-200 leading-relaxed line-clamp-3 break-words">
                {popup.body}
              </p>
            </div>

            <form onSubmit={(e) => void sendQuickReply(popup, e)} className="flex items-center gap-1.5">
              <input
                value={drafts[popup.id] ?? ''}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [popup.id]: e.target.value }))}
                placeholder={`Quick reply to ${popup.title}…`}
                className="flex-1 min-w-0 h-8 rounded-full bg-white/10 border border-white/15 px-3 text-xs text-white placeholder:text-slate-400 outline-none focus:border-[#D7B158]"
              />
              <button
                type="submit"
                disabled={sendingId === popup.id || !(drafts[popup.id] ?? '').trim()}
                className="h-8 px-3 rounded-full bg-[#D7B158] hover:brightness-105 disabled:opacity-45 text-[#070E1A] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer border-0 transition shrink-0"
              >
                <Send size={11} /> {sendingId === popup.id ? 'Sending…' : 'Reply'}
              </button>
            </form>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Compact helper banner button used in Home & Inside to activate instant OS/browser push alerts. */
export function BrowserPushToggleButton({
  onToast,
  compact = false,
}: {
  onToast?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  compact?: boolean;
}) {
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>('default');

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.Notification === 'undefined') {
      setPerm('unsupported');
      return;
    }
    setPerm(window.Notification.permission);
  }, []);

  if (perm === 'unsupported') return null;

  const handleClick = async () => {
    if (perm === 'granted') {
      playInsideNotificationChime();
      try {
        new window.Notification('Betterway Inside · Instant Push Active', {
          body: 'Live sound + desktop/mobile browser push alerts are active for all incoming team messages.',
          icon: '/brand/betterway-app-icon-dark-squircle-512x512.png',
        });
      } catch {
        /* ignore */
      }
      onToast?.('Instant Push & Live Chime verified — notifications are active');
      return;
    }
    const next = await requestBrowserPushPermission();
    setPerm(next);
    if (next === 'granted') {
      playInsideNotificationChime();
      try {
        new window.Notification('Betterway Inside · Push Enabled', {
          body: 'You will now receive instant live alerts whenever a team member messages you.',
          icon: '/brand/betterway-app-icon-dark-squircle-512x512.png',
        });
      } catch {
        /* ignore */
      }
      onToast?.('Instant Push Notifications enabled for Betterway Inside!');
    } else if (next === 'denied') {
      onToast?.('Browser blocked notifications — allow notifications for this site in browser settings.', 'info');
    }
  };

  if (perm === 'granted') {
    return (
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Browser Instant Push is ON — click to test alert sound & banner"
        className={`inline-flex items-center gap-1.5 rounded-full bg-[#0E6954]/30 hover:bg-[#0E6954]/50 border border-[#179373]/60 text-[#8adbc4] font-bold cursor-pointer transition ${
          compact ? 'px-2.5 py-1 text-[10.5px]' : 'px-3 py-1.5 text-[11px]'
        }`}
      >
        <BellRing size={12} /> Push Live
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      title="Enable instant browser/OS push alerts for incoming Betterway Inside messages"
      className={`inline-flex items-center gap-1.5 rounded-full bg-[#D7B158] hover:brightness-105 text-[#070E1A] font-extrabold cursor-pointer border-0 shadow-sm transition ${
        compact ? 'px-2.5 py-1 text-[10.5px]' : 'px-3 py-1.5 text-[11px]'
      }`}
    >
      <BellRing size={12} /> {perm === 'denied' ? 'Push Blocked' : 'Enable Instant Push'}
    </button>
  );
}
