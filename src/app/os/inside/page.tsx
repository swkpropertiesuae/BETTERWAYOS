'use client';

import { onLivePing } from '@/lib/live/client';
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  BellOff,
  BellRing,
  Briefcase,
  Building2,
  CheckCheck,
  ExternalLink,
  Hash,
  Info,
  Lock,
  MapPin,
  MessagesSquare,
  Phone,
  PhoneCall,
  Pin,
  PinOff,
  Reply,
  Search,
  Send,
  ShieldAlert,
  Smile,
  Video,
  X,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { startLiveKitCall } from '@/components/os/LiveKitCallOverlay';
import { BrowserPushToggleButton, emitInsideSummaryRefresh } from '@/components/os/InsideLiveNotifier';
import { PageHeader, StaffAvatar, StatusPill } from '@/components/os/UiKit';
import { AttachmentChips, AttachmentPicker } from '@/components/os/AttachmentPicker';
import { uploadFilesToScope, type AttachmentItem } from '@/lib/workspace/attachments-types';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import { BETTERWAY_EXTENSIONS, dialViaSip } from '@/lib/sip-store';

interface ChannelDef {
  id: string;
  label: string;
  desc: string;
  badge: string;
  ownerOnly?: boolean;
}

const INSIDE_CHANNELS: ChannelDef[] = [
  {
    id: 'attendance-checkin',
    label: 'attendance-checkin',
    desc: 'Live feed populated automatically when staff scan the Al Nasr Plaza Oud Metha Reception QR.',
    badge: 'Live QR',
  },
  {
    id: 'general',
    label: 'general-desk',
    desc: 'Daily Betterway Dubai desk announcements, team huddles, and leadership updates.',
    badge: 'Company',
  },
  {
    id: 'bank-desk',
    label: 'bank-rm-updates',
    desc: '2026 UAE bank rate drops, zero-PF promos, APL developer approvals & RM desk changes.',
    badge: '18 Banks',
  },
  {
    id: 'pre-approvals',
    label: 'pre-approvals',
    desc: 'Steps 01–06 submissions, credit queries, AECB flags & pre-approval letter sign-offs.',
    badge: 'Credit',
  },
  {
    id: 'progression',
    label: 'valuations-and-fol',
    desc: 'Steps 07–09 valuation panel bookings, Final Offer Letters (FOL) & developer NOCs.',
    badge: 'Operations',
  },
  {
    id: 'disbursals',
    label: 'disbursals-payouts',
    desc: 'Steps 10–12 DLD Trustee transfers, Manager Cheques & bank DSA invoice confirmations.',
    badge: 'Closing',
  },
  {
    id: 'urgent-alerts',
    label: 'urgent-alerts-sos',
    desc: 'Time-critical SLA escalations, Form F expiry warnings & live Field GPS SOS dispatches.',
    badge: 'SLA / SOS',
  },
  {
    id: 'owners-private',
    label: 'owners-private',
    desc: 'Strictly private channel for Warda Kapadia & Shabib Siraj only.',
    badge: 'Owners Only',
    ownerOnly: true,
  },
];

const QUICK_REACTIONS = ['👍', '❤️', '✅', '🔥', '🙏'];
const COMPOSER_EMOJIS = ['👍', '✅', '🏦', '📄', '🔑', '📍', '🎉', '🙏', '📞', '⏱️'];

interface ChatMsg {
  id: string;
  channel: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  sender_avatar?: string;
  message_kind: 'TEXT' | 'CHECKIN_CARD' | 'ALERT' | 'SOS';
  body: string;
  metadata?: {
    reactions?: Record<string, string[]>;
    cardType?: 'LOCATION' | 'CASE_CARD';
    mapsLink?: string;
    lat?: number;
    lng?: number;
    caseCode?: string;
    bankName?: string;
    loanAmount?: string;
    replyTo?: { id: string; senderName: string; excerpt: string };
    attachments?: AttachmentItem[];
  };
  created_at: string;
}

function makeDmChannelId(userA: string, userB: string): string {
  const [first, second] = [userA, userB].sort();
  return `dm:${first}:${second}`;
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

function formatDubaiDayLabel(iso: string): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' });
    const dStr = fmt.format(new Date(iso));
    const todayStr = fmt.format(new Date());
    const yestStr = fmt.format(new Date(Date.now() - 86_400_000));
    if (dStr === todayStr) return 'Today · Dubai GST';
    if (dStr === yestStr) return 'Yesterday';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return 'Today';
  }
}

function BetterwayInsideInner() {
  const { user, toast } = useOs();
  const searchParams = useSearchParams();
  const dmParam = searchParams?.get('dm') || '';

  const [railTab, setRailTab] = useState<'all' | 'channels' | 'direct' | 'pinned'>('all');
  const [mobilePane, setMobilePane] = useState<'list' | 'chat'>('chat');
  const [searchQ, setSearchQ] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [summaries, setSummaries] = useState<
    Record<string, { id?: string; sender_id?: string; sender_name: string; body: string; created_at: string; count: number; unread?: number; muted?: boolean }>
  >({});
  const [body, setBody] = useState('');
  const [chatFiles, setChatFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<{ id: string; senderName: string; excerpt: string } | null>(null);
  const [showEmojiBar, setShowEmojiBar] = useState(false);
  const [showCaseComposer, setShowCaseComposer] = useState(false);
  const [caseDraft, setCaseDraft] = useState({ caseCode: 'BW-2026-041', bankName: 'Emirates NBD', loanAmount: 'AED 2,800,000', note: 'Pre-approval received — booking CBRE valuation.' });
  const [showInfo, setShowInfo] = useState(false);
  const [pinnedThreads, setPinnedThreads] = useState<string[]>(['attendance-checkin', 'bank-desk']);
  const [mutedThreads, setMutedThreads] = useState<string[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastReadAckRef = useRef<string>('');

  const visibleChannels = useMemo(
    () => INSIDE_CHANNELS.filter((c) => !c.ownerOnly || user?.isOwner),
    [user?.isOwner],
  );

  const dmPeers = useMemo(
    () => OFFICIAL_ROSTER.filter((m) => m.id !== user?.id && m.id !== 'USR-00'),
    [user?.id],
  );

  // The open thread lives in the URL: ?tab=<channel> (listed in the SWKOS sidebar, src/lib/os-nav.ts)
  // or ?dm=<staff id> (also the deep link from the SIP Call Desk). No parameter opens #attendance-checkin.
  const router = useRouter();
  const tabParam = searchParams?.get('tab') || '';
  const activeThread =
    dmParam && user?.id && dmParam !== user.id
      ? makeDmChannelId(user.id, dmParam)
      : visibleChannels.some((c) => c.id === tabParam)
        ? tabParam
        : 'attendance-checkin';
  const openChannel = (id: string) => {
    setMobilePane('chat');
    router.replace(id === 'attendance-checkin' ? '/os/inside' : `/os/inside?tab=${encodeURIComponent(id)}`, { scroll: false });
  };
  const openDm = (peerId: string) => {
    setMobilePane('chat');
    router.replace(`/os/inside?dm=${encodeURIComponent(peerId)}`, { scroll: false });
  };

  // Persist pinned/muted thread preferences per authenticated user
  useEffect(() => {
    if (!user?.id) return;
    try {
      const savedPins = window.localStorage.getItem(`bw_inside_pins_v1:${user.id}`);
      const savedMutes = window.localStorage.getItem(`bw_inside_mutes_v1:${user.id}`);
      if (savedPins) {
        const parsed = JSON.parse(savedPins);
        if (Array.isArray(parsed)) setPinnedThreads(parsed.filter((x): x is string => typeof x === 'string'));
      }
      if (savedMutes) {
        const parsed = JSON.parse(savedMutes);
        if (Array.isArray(parsed)) setMutedThreads(parsed.filter((x): x is string => typeof x === 'string'));
      }
    } catch {
      /* ignore */
    }
  }, [user?.id]);

  const togglePinThread = (id: string) => {
    const next = pinnedThreads.includes(id)
      ? pinnedThreads.filter((x) => x !== id)
      : [id, ...pinnedThreads];
    setPinnedThreads(next);
    if (user?.id) {
      try {
        window.localStorage.setItem(`bw_inside_pins_v1:${user.id}`, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
  };

  const toggleMuteThread = (id: string) => {
    const muted = !mutedThreads.includes(id);
    const next = muted ? [...mutedThreads, id] : mutedThreads.filter((x) => x !== id);
    setMutedThreads(next);
    if (user?.id) {
      try {
        window.localStorage.setItem(`bw_inside_mutes_v1:${user.id}`, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
    void fetch('/api/v1/chat/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: id, muted }),
    })
      .then(() => emitInsideSummaryRefresh())
      .catch(() => {});
  };

  const loadThread = useCallback(async (ch: string, signal?: AbortSignal) => {
    try {
      const [msgRes, sumRes] = await Promise.all([
        fetch(`/api/v1/chat?channel=${encodeURIComponent(ch)}`, { cache: 'no-store', signal }),
        fetch('/api/v1/chat?summary=1', { cache: 'no-store', signal }),
      ]);
      if (signal?.aborted) return;
      if (msgRes.ok) {
        const d = await msgRes.json();
        if (!signal?.aborted) setMessages(d.messages ?? []);
      }
      if (sumRes.ok) {
        const s = await sumRes.json();
        if (!signal?.aborted) {
          setSummaries(s.channels ?? {});
          if (Array.isArray(s.muted)) setMutedThreads(s.muted);
        }
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadThread(activeThread, controller.signal);
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadThread(activeThread, controller.signal);
      }
    }, 2_500);
    // Any new chat or receipt ping refreshes both the open thread and left-rail unread badges immediately.
    const offLive = onLivePing((p) => {
      if (p.event === 'chat' || p.event === 'receipt') void loadThread(activeThread, controller.signal);
    });
    const onVisible = () => {
      if (document.visibilityState === 'visible') void loadThread(activeThread, controller.signal);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      clearInterval(id);
      offLive();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [activeThread, loadThread]);

  // Mark the open thread read on the server whenever incoming messages from colleagues are viewed.
  const newestIncomingId = useMemo(() => {
    if (!user?.id) return null;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].sender_id !== user.id) return messages[i].id;
    }
    return null;
  }, [messages, user?.id]);

  useEffect(() => {
    if (!newestIncomingId || document.visibilityState !== 'visible') return;
    const key = `${activeThread}:${newestIncomingId}`;
    if (lastReadAckRef.current === key) return;
    lastReadAckRef.current = key;
    void fetch('/api/v1/chat/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: activeThread, read: true }),
    })
      .then(() => emitInsideSummaryRefresh())
      .catch(() => {});
  }, [activeThread, newestIncomingId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, activeThread]);

  const activeChannelDef = visibleChannels.find((c) => c.id === activeThread) ?? null;
  const activeDmPeer = useMemo(() => {
    if (!activeThread.startsWith('dm:') || !user?.id) return null;
    const parts = activeThread.split(':');
    const peerId = parts[1] === user.id ? parts[2] : parts[1];
    return OFFICIAL_ROSTER.find((m) => m.id === peerId) ?? null;
  }, [activeThread, user?.id]);

  const activePeerExt = useMemo(() => {
    if (!activeDmPeer) return null;
    return BETTERWAY_EXTENSIONS.find((e) => e.userId === activeDmPeer.id) ?? null;
  }, [activeDmPeer]);

  const postMessage = async (payload: {
    text: string;
    messageKind?: 'TEXT' | 'ALERT';
    metadata?: Record<string, unknown>;
  }): Promise<boolean> => {
    if (!payload.text.trim()) return false;
    setSending(true);
    try {
      const meta = {
        ...(payload.metadata || {}),
        ...(replyTo ? { replyTo } : {}),
      };
      const r = await fetch('/api/v1/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: activeThread,
          body: payload.text.trim(),
          messageKind: payload.messageKind || 'TEXT',
          metadata: meta,
        }),
      });
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        toast(err.error || 'Could not send message', 'err');
        return false;
      }
      setBody('');
      setReplyTo(null);
      setShowEmojiBar(false);
      await loadThread(activeThread);
      emitInsideSummaryRefresh();
      return true;
    } catch {
      toast('Network error while sending message', 'err');
      return false;
    } finally {
      setSending(false);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() && chatFiles.length === 0) return;
    let uploaded: AttachmentItem[] = [];
    if (chatFiles.length > 0) {
      try {
        uploaded = await uploadFilesToScope(chatFiles, 'inside-chat', `${activeThread}-${Date.now()}`);
      } catch (err: unknown) {
        toast(err instanceof Error ? err.message : 'Attachment upload failed', 'err');
        return;
      }
    }
    const textToSend =
      body.trim() || `Shared ${uploaded.length} attachment${uploaded.length > 1 ? 's' : ''}: ${uploaded.map((u) => u.name).join(', ')}`;
    const sent = await postMessage({
      text: textToSend,
      metadata: uploaded.length > 0 ? { attachments: uploaded } : undefined,
    });
    if (sent) setChatFiles([]);
  };

  const handleShareLocation = () => {
    const sendPin = async (lat: number, lng: number, label: string) => {
      const mapsLink = `https://maps.google.com/?q=${lat},${lng}`;
      const sent = await postMessage({
        text: `Shared live location: ${label} (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        metadata: { cardType: 'LOCATION', lat, lng, mapsLink },
      });
      if (sent) {
        toast('Live location pin posted to Betterway Inside');
      }
    };

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => void sendPin(pos.coords.latitude, pos.coords.longitude, 'Live Dubai Field GPS'),
        () => void sendPin(25.2367, 55.3112, 'Betterway HQ · Oud Metha / Umm Hurair 2'),
        { timeout: 4000 },
      );
    } else {
      void sendPin(25.2367, 55.3112, 'Betterway HQ · Oud Metha / Umm Hurair 2');
    }
  };

  const handleShareCaseCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const sent = await postMessage({
      text: `${caseDraft.caseCode} · ${caseDraft.bankName} · ${caseDraft.loanAmount} — ${caseDraft.note}`,
      metadata: {
        cardType: 'CASE_CARD',
        caseCode: caseDraft.caseCode,
        bankName: caseDraft.bankName,
        loanAmount: caseDraft.loanAmount,
      },
    });
    if (sent) {
      setShowCaseComposer(false);
      toast(`Posted Mortgage Case Card ${caseDraft.caseCode}`);
    }
  };

  const toggleReaction = async (messageId: string, emoji: string) => {
    const r = await fetch('/api/v1/chat', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId, emoji }),
    });
    if (r.ok) {
      const d = await r.json();
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          if (d.message) return d.message;
          if (d.reactions && typeof d.reactions === 'object') {
            return { ...m, metadata: { ...(m.metadata || {}), reactions: d.reactions } };
          }
          return m;
        }),
      );
    }
  };

  const q = searchQ.trim().toLowerCase();
  const filteredChannels = visibleChannels.filter((c) => {
    if (railTab === 'direct') return false;
    if (railTab === 'pinned' && !pinnedThreads.includes(c.id)) return false;
    if (q && !`${c.label} ${c.desc} ${c.badge}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const filteredPeers = dmPeers.filter((m) => {
    const dmId = user?.id ? makeDmChannelId(user.id, m.id) : `dm:${m.id}`;
    if (railTab === 'channels') return false;
    if (railTab === 'pinned' && !pinnedThreads.includes(dmId)) return false;
    if (q && !`${m.name} ${m.designation} ${m.department}`.toLowerCase().includes(q)) return false;
    return true;
  });

  // Group messages by Dubai calendar day
  const groupedMessages = useMemo(() => {
    const groups: Array<{ day: string; items: ChatMsg[] }> = [];
    for (const msg of messages) {
      const day = formatDubaiDayLabel(msg.created_at);
      const last = groups[groups.length - 1];
      if (!last || last.day !== day) {
        groups.push({ day, items: [msg] });
      } else {
        last.items.push(msg);
      }
    }
    return groups;
  }, [messages]);

  const isPinned = pinnedThreads.includes(activeThread);
  const isMuted = mutedThreads.includes(activeThread);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Betterway Inside · Internal Messaging, Bank Desk Channels & Direct Staff Chat"
        title="Betterway"
        accent="Inside"
        subtitle="Dedicated company channels, 1-on-1 staff direct messages, automatic Oud Metha QR check-in cards, mortgage case shares, and 1-click SIP & LiveKit calls."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/inside"
              className="bw-btn text-xs py-2 min-h-[36px] bg-[#0E6954] hover:bg-[#179373] text-white border border-[#179373]/40"
            >
              <ExternalLink size={13} /> Launch Standalone Inside App
            </Link>
            <BrowserPushToggleButton onToast={toast} />
            <Link href="/os/sip-calls" className="bw-btn bw-btn-obsidian text-xs py-2 min-h-[36px]">
              <PhoneCall size={13} className="text-[var(--bw-primary-bright)]" /> Open SIP Call Desk
            </Link>
          </div>
        }
      />

      {/* Mobile Pane Switcher (< lg): clean single-pane navigation between Channels and Active Chat */}
      <div className="lg:hidden grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] text-xs font-extrabold">
        <button
          type="button"
          onClick={() => setMobilePane('list')}
          className={`py-2 rounded-xl cursor-pointer transition ${
            mobilePane === 'list' ? 'bg-[var(--bw-panel)] text-white shadow-sm' : 'text-[var(--bw-muted)]'
          }`}
        >
          Channels &amp; Team
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('chat')}
          className={`py-2 rounded-xl cursor-pointer transition truncate px-2 ${
            mobilePane === 'chat' ? 'bg-[var(--bw-panel)] text-white shadow-sm' : 'text-[var(--bw-muted)]'
          }`}
        >
          {activeDmPeer ? activeDmPeer.name : `#${activeChannelDef?.label || activeThread}`}
        </button>
      </div>

      {/* Main Split Messaging Studio */}
      <div className="grid lg:grid-cols-12 gap-4 items-stretch">
        {/* LEFT RAIL: Search, Tabs, Channels & Direct Messages */}
        <aside
          className={`${
            mobilePane === 'list' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-4 xl:col-span-3 bw-card p-3.5 flex-col gap-3 min-h-[420px] max-h-[75dvh] lg:min-h-[520px] lg:max-h-[calc(100dvh-180px)]`}
        >
          <label className="flex items-center gap-2 px-3 h-9 rounded-full bg-[var(--bw-soft)] border border-[var(--bw-line)] focus-within:border-[var(--bw-primary)]">
            <Search size={13} className="text-[var(--bw-muted)] shrink-0" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search channels or team..."
              className="flex-1 min-w-0 bg-transparent outline-none text-xs"
            />
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--bw-soft)] text-[10.5px] font-extrabold">
            {(
              [
                ['all', 'All'],
                ['channels', 'Channels'],
                ['direct', 'Direct'],
                ['pinned', 'Pinned'],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRailTab(id)}
                className={`py-1.5 rounded-lg cursor-pointer transition ${
                  railTab === id ? 'bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] shadow-xs' : 'text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto space-y-4 pe-0.5">
            {filteredChannels.length > 0 && (
              <div className="space-y-1">
                <div className="px-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-muted)] flex items-center justify-between">
                  <span>Mortgage Channels</span>
                  <span>{filteredChannels.length}</span>
                </div>
                {filteredChannels.map((c) => {
                  const active = activeThread === c.id;
                  const last = summaries[c.id];
                  const unread = last?.unread ?? 0;
                  const pinned = pinnedThreads.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => openChannel(c.id)}
                      className={`w-full p-2.5 rounded-xl text-start transition cursor-pointer ${
                        active
                          ? 'bg-[var(--bw-panel)] text-white shadow-md'
                          : unread > 0
                            ? 'bg-[#0E6954]/10 border border-[#0E6954]/40 text-[var(--bw-ink)]'
                            : 'hover:bg-[var(--bw-soft)] text-[var(--bw-ink)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-bold text-xs flex items-center gap-1.5 truncate">
                          {c.ownerOnly ? (
                            <Lock size={12} className={active ? 'text-[var(--bw-gold-soft)]' : 'text-[var(--bw-gold-deep)]'} />
                          ) : (
                            <Hash size={12} className={active ? 'text-[var(--bw-primary-bright)]' : 'text-[var(--bw-primary)]'} />
                          )}
                          <span className="truncate">{c.label}</span>
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {pinned && <Pin size={10} className={active ? 'text-[var(--bw-gold-soft)]' : 'text-[var(--bw-gold-deep)]'} />}
                          {unread > 0 && !active ? (
                            <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#0E6954] text-white text-[10px] font-extrabold">
                              {unread > 99 ? '99+' : unread}
                            </span>
                          ) : (
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold ${
                                active ? 'bg-white/12 text-[var(--bw-primary-bright)]' : 'bg-[var(--bw-soft)] text-[var(--bw-muted)]'
                              }`}
                            >
                              {c.badge}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className={`text-[10.5px] truncate mt-0.5 ${active ? 'text-slate-300' : unread > 0 ? 'font-semibold text-[var(--bw-ink)]' : 'text-[var(--bw-muted)]'}`}>
                        {last ? `${last.sender_name}: ${last.body}` : c.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {filteredPeers.length > 0 && (
              <div className="space-y-1">
                <div className="px-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-muted)] flex items-center justify-between">
                  <span>Direct Messages</span>
                  <span>{filteredPeers.length}</span>
                </div>
                {filteredPeers.map((peer) => {
                  const dmId = user?.id ? makeDmChannelId(user.id, peer.id) : `dm:${peer.id}`;
                  const active = activeThread === dmId;
                  const last = summaries[dmId];
                  const unread = last?.unread ?? 0;
                  const ext = BETTERWAY_EXTENSIONS.find((e) => e.userId === peer.id);
                  return (
                    <button
                      key={peer.id}
                      type="button"
                      onClick={() => openDm(peer.id)}
                      className={`w-full p-2.5 rounded-xl text-start transition cursor-pointer flex items-center gap-2.5 ${
                        active
                          ? 'bg-[var(--bw-panel)] text-white shadow-md'
                          : unread > 0
                            ? 'bg-[#0E6954]/10 border border-[#0E6954]/40 text-[var(--bw-ink)]'
                            : 'hover:bg-[var(--bw-soft)] text-[var(--bw-ink)]'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <StaffAvatar name={peer.name} avatarUrl={peer.avatarUrl} initials={peer.initials} size="sm" />
                        <span className="absolute -bottom-0.5 -end-0.5 size-2.5 rounded-full bg-[var(--bw-primary-mid)] ring-2 ring-white dark:ring-[var(--bw-card)]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-xs truncate">{peer.name}</span>
                          {unread > 0 && !active ? (
                            <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#0E6954] text-white text-[10px] font-extrabold shrink-0">
                              {unread > 99 ? '99+' : unread}
                            </span>
                          ) : ext ? (
                            <span className={`text-[9.5px] font-mono-num font-bold ${active ? 'text-[var(--bw-gold-soft)]' : 'text-[var(--bw-muted)]'}`}>
                              Ext {ext.ext}
                            </span>
                          ) : null}
                        </div>
                        <div className={`text-[10.5px] truncate ${active ? 'text-slate-300' : unread > 0 ? 'font-semibold text-[var(--bw-ink)]' : 'text-[var(--bw-muted)]'}`}>
                          {last ? last.body : peer.designation}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER THREAD CANVAS */}
        <section
          className={`${
            mobilePane === 'chat' ? 'flex' : 'hidden lg:flex'
          } ${
            showInfo ? 'lg:col-span-5 xl:col-span-6' : 'lg:col-span-8 xl:col-span-9'
          } bw-card flex-col overflow-hidden min-h-[460px] lg:min-h-[600px] max-h-[75dvh] lg:max-h-[720px]`}
        >
          {/* Glossy Black Thread Header */}
          <div className="px-4 sm:px-5 py-3.5 bg-[var(--bw-panel)] text-white border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobilePane('list')}
                className="lg:hidden size-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Back to channels"
              >
                <ArrowLeft size={14} />
              </button>
              {activeDmPeer ? (
                <StaffAvatar
                  name={activeDmPeer.name}
                  avatarUrl={activeDmPeer.avatarUrl}
                  initials={activeDmPeer.initials}
                  size="sm"
                />
              ) : (
                <span className="size-9 rounded-xl bg-white/10 border border-[var(--bw-primary-mid)]/40 text-[var(--bw-primary-bright)] flex items-center justify-center shrink-0">
                  {activeChannelDef?.ownerOnly ? <Lock size={16} className="text-[var(--bw-gold-soft)]" /> : <Hash size={16} />}
                </span>
              )}
              <div className="min-w-0">
                <div className="font-display font-extrabold text-sm flex items-center gap-2 truncate">
                  {activeDmPeer ? activeDmPeer.name : `#${activeChannelDef?.label || activeThread}`}
                  {activeDmPeer && (
                    <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-[var(--bw-primary-mid)]/15 text-[var(--bw-primary-bright)] text-[9.5px] font-bold">
                      Online · {activePeerExt ? `Ext ${activePeerExt.ext}` : 'Dubai'}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-300 truncate">
                  {activeDmPeer
                    ? `${activeDmPeer.designation} · ${activeDmPeer.department}`
                    : activeChannelDef?.desc || 'Betterway internal channel'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  startLiveKitCall(
                    activeDmPeer
                      ? { calleeId: activeDmPeer.id, video: false }
                      : { channel: activeThread, video: false },
                  )
                }
                className="px-3 py-1.5 rounded-full bg-[var(--bw-primary)] hover:bg-[var(--bw-primary-hover)] text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
                title={activeDmPeer ? `LiveKit Voice Call with ${activeDmPeer.name}` : 'Start LiveKit Desk Voice Call'}
              >
                <Phone size={12} /> Voice Call
              </button>
              <button
                type="button"
                onClick={() =>
                  startLiveKitCall(
                    activeDmPeer
                      ? { calleeId: activeDmPeer.id, video: true }
                      : { channel: activeThread, video: true },
                  )
                }
                className="px-3 py-1.5 rounded-full bg-[#D7B158] hover:brightness-105 text-[#070E1A] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
                title={activeDmPeer ? `LiveKit Video Call with ${activeDmPeer.name}` : 'Start LiveKit Desk Video Call'}
              >
                <Video size={12} /> Video
              </button>
              {activeDmPeer && activePeerExt && (
                <button
                  type="button"
                  onClick={() => {
                    dialViaSip({
                      number: `Ext ${activePeerExt.ext}`,
                      name: activeDmPeer.name,
                      category: 'Internal Ext',
                      direction: 'INTERNAL',
                    });
                    toast(`Dialing ${activeDmPeer.name} on SIP Ext ${activePeerExt.ext}`);
                  }}
                  className="hidden sm:inline-flex px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[var(--bw-primary-bright)] text-[11px] font-bold items-center gap-1 cursor-pointer transition"
                >
                  <PhoneCall size={11} /> Ext {activePeerExt.ext}
                </button>
              )}

              <button
                type="button"
                onClick={() => togglePinThread(activeThread)}
                className={`size-8 rounded-full flex items-center justify-center cursor-pointer transition ${
                  isPinned ? 'bg-[var(--bw-gold-soft)] text-[var(--bw-panel)]' : 'bg-white/10 hover:bg-white/20 text-slate-200'
                }`}
                title={isPinned ? 'Unpin thread' : 'Pin thread'}
              >
                {isPinned ? <PinOff size={13} /> : <Pin size={13} />}
              </button>
              <button
                type="button"
                onClick={() => toggleMuteThread(activeThread)}
                className={`size-8 rounded-full flex items-center justify-center cursor-pointer transition ${
                  isMuted ? 'bg-[var(--bw-warning)]/30 text-[var(--bw-gold-soft)]' : 'bg-white/10 hover:bg-white/20 text-slate-200'
                }`}
                title={isMuted ? 'Unmute notifications' : 'Mute notifications'}
              >
                {isMuted ? <BellOff size={13} /> : <BellRing size={13} />}
              </button>
              <button
                type="button"
                onClick={() => setShowInfo((v) => !v)}
                className={`size-8 rounded-full flex items-center justify-center cursor-pointer transition ${
                  showInfo ? 'bg-[var(--bw-primary-mid)] text-[var(--bw-panel)]' : 'bg-white/10 hover:bg-white/20 text-slate-200'
                }`}
                title="Thread details"
              >
                <Info size={13} />
              </button>
            </div>
          </div>

          {/* Messages Scroll Viewport */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 bg-[var(--bw-soft)]/35">
            {groupedMessages.length === 0 ? (
              <div className="py-16 text-center space-y-2 max-w-md mx-auto">
                <div className="size-12 rounded-2xl bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] flex items-center justify-center mx-auto shadow-md">
                  <MessagesSquare size={20} />
                </div>
                <div className="font-display font-extrabold text-sm">
                  {activeDmPeer ? `Start a private conversation with ${activeDmPeer.name}` : `Welcome to #${activeChannelDef?.label || activeThread}`}
                </div>
                <p className="text-xs text-[var(--bw-muted)]">
                  {activeThread === 'attendance-checkin'
                    ? 'Staff QR check-ins from Al Nasr Plaza Oud Metha reception post here automatically.'
                    : 'Share bank rate updates, attach mortgage case cards, drop live field location pins, or dial teammates directly on SIP.'}
                </p>
              </div>
            ) : (
              groupedMessages.map((grp) => (
                <div key={grp.day} className="space-y-3">
                  <div className="flex items-center justify-center">
                    <span className="px-3 py-0.5 rounded-full bg-white dark:bg-[var(--bw-soft)] border border-[var(--bw-line)] text-[10px] font-extrabold text-[var(--bw-muted)] shadow-xs">
                      {grp.day}
                    </span>
                  </div>

                  {grp.items.map((m) => {
                    const isMine = m.sender_id === user?.id;
                    const reactions = m.metadata?.reactions ?? {};
                    const reactionEntries = Object.entries(reactions).filter(([, arr]) => Array.isArray(arr) && arr.length > 0);
                    return (
                      <div key={m.id} className={`flex items-start gap-2.5 ${isMine ? 'flex-row-reverse' : ''}`}>
                        <StaffAvatar
                          name={m.sender_name}
                          avatarUrl={m.sender_avatar || null}
                          initials={m.sender_name.slice(0, 2).toUpperCase()}
                          size="sm"
                        />
                        <div className={`max-w-[85%] sm:max-w-[78%] space-y-1 ${isMine ? 'items-end flex flex-col' : ''}`}>
                          <div
                            className={`rounded-2xl px-4 py-3 border text-xs shadow-xs group relative ${
                              m.message_kind === 'SOS'
                                ? 'bg-[var(--bw-danger-tint)] dark:bg-[var(--bw-danger-tint)]/50 border-[var(--bw-danger-line)] text-[var(--bw-danger)] dark:text-[var(--bw-danger-soft)]'
                                : m.message_kind === 'CHECKIN_CARD'
                                  ? 'bg-[var(--bw-primary-tint)] dark:bg-[var(--bw-primary-tint)] border-[var(--bw-primary-line)] dark:border-[var(--bw-primary-line)]'
                                  : m.message_kind === 'ALERT'
                                    ? 'bg-[var(--bw-gold-tint)] dark:bg-[var(--bw-gold-tint)] border-[var(--bw-gold)]'
                                    : isMine
                                      ? 'bg-[var(--bw-panel)] text-white border-[var(--bw-primary-mid)]/35'
                                      : 'bg-white dark:bg-[var(--bw-soft)] border-[var(--bw-line)] text-[var(--bw-ink)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3 mb-1">
                              <div className="font-extrabold text-[11px] flex items-center gap-1.5">
                                <span className={isMine && m.message_kind === 'TEXT' ? 'text-[var(--bw-primary-bright)]' : ''}>
                                  {m.sender_name}
                                </span>
                                {m.message_kind === 'CHECKIN_CARD' && <StatusPill label="Verified QR Check-In" tone="emerald" />}
                                {m.message_kind === 'SOS' && <StatusPill label="FIELD SOS" tone="red" />}
                                {m.message_kind === 'ALERT' && <StatusPill label="SLA Alert" tone="gold" />}
                              </div>
                              <span
                                className={`text-[10px] font-mono-num flex items-center gap-1 ${
                                  isMine && m.message_kind === 'TEXT' ? 'text-slate-400' : 'text-[var(--bw-muted)]'
                                }`}
                              >
                                {formatDubaiTime(m.created_at)}
                                {isMine && <CheckCheck size={12} className="text-[var(--bw-primary-bright)]" />}
                              </span>
                            </div>

                            {m.metadata?.replyTo && (
                              <div
                                className={`mb-2 px-2.5 py-1.5 rounded-lg border-s-2 border-[var(--bw-primary-mid)] text-[10.5px] ${
                                  isMine && m.message_kind === 'TEXT' ? 'bg-white/10 text-slate-300' : 'bg-[var(--bw-soft)] text-[var(--bw-muted)]'
                                }`}
                              >
                                <div className="font-bold">{m.metadata.replyTo.senderName}</div>
                                <div className="truncate">{m.metadata.replyTo.excerpt}</div>
                              </div>
                            )}

                            {m.metadata?.cardType === 'CASE_CARD' && (
                              <div
                                className={`mb-2 p-2.5 rounded-xl border text-[11px] space-y-1 ${
                                  isMine ? 'bg-white/8 border-[var(--bw-gold-soft)]/40' : 'bg-[var(--bw-soft)] border-[var(--bw-line)]'
                                }`}
                              >
                                <div className="font-extrabold flex items-center gap-1.5 text-[var(--bw-primary)]">
                                  <Briefcase size={12} /> Mortgage Case · {m.metadata.caseCode}
                                </div>
                                <div className="font-mono-num font-bold">
                                  {m.metadata.bankName} · {m.metadata.loanAmount}
                                </div>
                              </div>
                            )}

                            <p className="leading-relaxed whitespace-pre-wrap">{m.body}</p>

                            {Array.isArray(m.metadata?.attachments) && m.metadata.attachments.length > 0 && (
                              <AttachmentChips attachments={m.metadata.attachments} compact />
                            )}

                            {typeof m.metadata?.mapsLink === 'string' &&
                              /^https:\/\/(maps\.google\.com|www\.google\.com|google\.com|maps\.app\.goo\.gl)\//i.test(m.metadata.mapsLink) && (
                              <a
                                href={m.metadata.mapsLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bw-primary)] text-white text-[10.5px] font-semibold hover:bg-[var(--bw-panel-deep)]"
                              >
                                <MapPin size={11} /> Open Live Pin in Google Maps <ExternalLink size={10} />
                              </a>
                            )}
                          </div>

                          {/* Reactions + Quick Actions Row */}
                          <div className="flex flex-wrap items-center gap-1 px-1">
                            {reactionEntries.map(([emoji, users]) => {
                              const reacted = Boolean(user?.id && users.includes(user.id));
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => void toggleReaction(m.id, emoji)}
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                                    reacted
                                      ? 'bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] border-[var(--bw-primary-mid)]/50'
                                      : 'bg-white dark:bg-[var(--bw-soft)] border-[var(--bw-line)]'
                                  }`}
                                >
                                  {emoji} {users.length}
                                </button>
                              );
                            })}

                            <div className="inline-flex items-center gap-0.5 opacity-60 hover:opacity-100 transition">
                              {QUICK_REACTIONS.slice(0, 3).map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => void toggleReaction(m.id, em)}
                                  className="size-6 rounded-full hover:bg-black/10 text-[11px] flex items-center justify-center cursor-pointer"
                                  title={`React ${em}`}
                                >
                                  {em}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() =>
                                  setReplyTo({
                                    id: m.id,
                                    senderName: m.sender_name,
                                    excerpt: m.body.slice(0, 90),
                                  })
                                }
                                className="size-6 rounded-full hover:bg-black/10 text-[var(--bw-muted)] flex items-center justify-center cursor-pointer"
                                title="Reply"
                              >
                                <Reply size={11} />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>

          {/* Optional Mortgage Case Card Composer Sheet */}
          {showCaseComposer && (
            <form
              onSubmit={handleShareCaseCard}
              className="px-4 py-3 bg-[var(--bw-gold-tint)] dark:bg-[var(--bw-card)] border-t border-[var(--bw-line)] space-y-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-extrabold flex items-center gap-1.5 text-[var(--bw-primary-ink)] dark:text-[var(--bw-primary-bright)]">
                  <Briefcase size={13} /> Share Mortgage Case Update Card
                </span>
                <button type="button" onClick={() => setShowCaseComposer(false)} className="cursor-pointer">
                  <X size={14} />
                </button>
              </div>
              <div className="grid sm:grid-cols-3 gap-2">
                <input
                  value={caseDraft.caseCode}
                  onChange={(e) => setCaseDraft({ ...caseDraft, caseCode: e.target.value })}
                  placeholder="Case Ref"
                  className="h-8 px-2.5 rounded-lg border border-[var(--bw-line)] bg-white dark:bg-[var(--bw-card)] font-mono-num font-bold"
                />
                <input
                  value={caseDraft.bankName}
                  onChange={(e) => setCaseDraft({ ...caseDraft, bankName: e.target.value })}
                  placeholder="UAE Bank"
                  className="h-8 px-2.5 rounded-lg border border-[var(--bw-line)] bg-white dark:bg-[var(--bw-card)]"
                />
                <input
                  value={caseDraft.loanAmount}
                  onChange={(e) => setCaseDraft({ ...caseDraft, loanAmount: e.target.value })}
                  placeholder="Loan Amount"
                  className="h-8 px-2.5 rounded-lg border border-[var(--bw-line)] bg-white dark:bg-[var(--bw-card)] font-mono-num"
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={caseDraft.note}
                  onChange={(e) => setCaseDraft({ ...caseDraft, note: e.target.value })}
                  placeholder="Status milestone note..."
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-[var(--bw-line)] bg-white dark:bg-[var(--bw-card)]"
                />
                <button type="submit" className="px-4 h-8 shrink-0 rounded-lg bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] font-extrabold cursor-pointer">
                  Post Card
                </button>
              </div>
            </form>
          )}

          {/* Reply Preview Bar */}
          {replyTo && (
            <div className="px-4 py-2 bg-[var(--bw-primary-tint)] dark:bg-[var(--bw-primary-tint)] border-t border-[var(--bw-primary-line)] flex items-center justify-between text-[11px]">
              <div className="truncate">
                <strong>Replying to {replyTo.senderName}:</strong> {replyTo.excerpt}
              </div>
              <button type="button" onClick={() => setReplyTo(null)} className="cursor-pointer ms-2">
                <X size={13} />
              </button>
            </div>
          )}

          {/* Emoji Picker Strip */}
          {showEmojiBar && (
            <div className="px-4 py-2 bg-white dark:bg-[var(--bw-card)] border-t border-[var(--bw-line)] flex flex-wrap gap-1.5">
              {COMPOSER_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setBody((p) => `${p}${em}`)}
                  className="size-8 rounded-lg hover:bg-[var(--bw-soft)] text-base flex items-center justify-center cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          {/* Composer Bar */}
          <form onSubmit={handleSendText} className="p-3.5 bg-white dark:bg-[var(--bw-card)] border-t border-[var(--bw-line)] space-y-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setShowCaseComposer((v) => !v)}
                className="px-2.5 py-1 rounded-full bg-[var(--bw-soft)] hover:bg-[var(--bw-panel)] hover:text-[var(--bw-primary-bright)] border border-[var(--bw-line)] font-bold inline-flex items-center gap-1 cursor-pointer transition"
              >
                <Briefcase size={11} /> Case Card
              </button>
              <button
                type="button"
                onClick={handleShareLocation}
                className="px-2.5 py-1 rounded-full bg-[var(--bw-soft)] hover:bg-[var(--bw-panel)] hover:text-[var(--bw-primary-bright)] border border-[var(--bw-line)] font-bold inline-flex items-center gap-1 cursor-pointer transition"
              >
                <MapPin size={11} /> Live Pin
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() =>
                  void postMessage({
                    text: body.trim() || 'Priority SLA reminder — please review pending FOL & valuation timeline.',
                    messageKind: 'ALERT',
                  })
                }
                className="px-2.5 py-1 rounded-md bg-[var(--bw-gold-tint)] hover:bg-[var(--bw-panel)] hover:text-[var(--bw-gold-soft)] text-[var(--bw-gold-deep)] border border-[var(--bw-gold-soft)] font-semibold inline-flex items-center gap-1 cursor-pointer transition disabled:opacity-50"
              >
                <ShieldAlert size={11} /> SLA Alert
              </button>
              <button
                type="button"
                onClick={() => setShowEmojiBar((v) => !v)}
                className="px-2.5 py-1 rounded-md bg-[var(--bw-soft)] border border-[var(--bw-line)] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Smile size={11} /> Emoji
              </button>
            </div>

            <AttachmentPicker files={chatFiles} onChange={setChatFiles} label="Attach File" compact />

            <div className="flex items-center gap-2">
              <input
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={
                  activeDmPeer
                    ? `Direct message ${activeDmPeer.name}...`
                    : `Message #${activeChannelDef?.label || activeThread}...`
                }
                className="flex-1 min-w-0 h-9 px-3.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs outline-none focus:border-[var(--bw-primary)]"
              />
              <button
                type="submit"
                disabled={sending || (!body.trim() && chatFiles.length === 0)}
                className="bw-btn bw-btn-obsidian h-9 px-3.5 sm:px-4 shrink-0 text-xs disabled:opacity-50"
              >
                <Send size={13} className="text-[var(--bw-primary-bright)]" /> Send
              </button>
            </div>
          </form>
        </section>

        {/* RIGHT INFO PANEL (Toggleable) */}
        {showInfo && (
          <aside className="lg:col-span-3 bw-card p-4 space-y-4 max-h-[calc(100dvh-180px)] overflow-y-auto text-xs">
            <div className="sticky top-0 z-10 -mx-4 -mt-4 px-4 py-3 bg-[var(--bw-card)] flex items-center justify-between gap-2 border-b border-[var(--bw-line)]">
              <button
                type="button"
                onClick={() => setShowInfo(false)}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--bw-ink)] cursor-pointer"
                aria-label="Back to messages"
              >
                <ArrowLeft size={12} /> Back
              </button>
              <span className="font-display font-extrabold truncate">Thread Details</span>
              <button type="button" onClick={() => setShowInfo(false)} className="cursor-pointer" aria-label="Close thread details">
                <X size={14} />
              </button>
            </div>

            {activeDmPeer ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <StaffAvatar
                    name={activeDmPeer.name}
                    avatarUrl={activeDmPeer.avatarUrl}
                    initials={activeDmPeer.initials}
                    size="md"
                  />
                  <div>
                    <div className="font-extrabold text-sm">{activeDmPeer.name}</div>
                    <div className="text-[11px] text-[var(--bw-muted)]">{activeDmPeer.designation}</div>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--bw-soft)] space-y-1">
                  <div><strong>Department:</strong> {activeDmPeer.department}</div>
                  <div><strong>Email:</strong> {activeDmPeer.email}</div>
                  {activePeerExt && <div><strong>SIP Extension:</strong> Ext {activePeerExt.ext}</div>}
                </div>
                {activePeerExt && (
                  <button
                    type="button"
                    onClick={() =>
                      dialViaSip({
                        number: `Ext ${activePeerExt.ext}`,
                        name: activeDmPeer.name,
                        category: 'Internal Ext',
                        direction: 'INTERNAL',
                      })
                    }
                    className="bw-btn bw-btn-primary w-full text-xs py-2 min-h-[36px]"
                  >
                    <PhoneCall size={13} /> Call Ext {activePeerExt.ext} via SIP
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-[var(--bw-soft)] space-y-1">
                  <div className="font-extrabold">#{activeChannelDef?.label || activeThread}</div>
                  <p className="text-[11px] text-[var(--bw-muted)]">{activeChannelDef?.desc}</p>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--bw-muted)]">
                    Betterway Desk Members ({BETTERWAY_EXTENSIONS.length})
                  </div>
                  {BETTERWAY_EXTENSIONS.map((ext) => (
                    <div key={ext.ext} className="flex items-center justify-between gap-2 py-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <StaffAvatar name={ext.name} avatarUrl={ext.avatarUrl} initials={ext.initials} size="sm" />
                        <div className="min-w-0">
                          <div className="font-bold truncate">{ext.name}</div>
                          <div className="text-[10px] text-[var(--bw-muted)]">Ext {ext.ext}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          dialViaSip({
                            number: `Ext ${ext.ext}`,
                            name: ext.name,
                            category: 'Internal Ext',
                            direction: 'INTERNAL',
                          })
                        }
                        className="size-7 rounded-full bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] flex items-center justify-center cursor-pointer shrink-0"
                        title={`Call ${ext.name}`}
                      >
                        <Phone size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

export default function BetterwayInsidePage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-[var(--bw-muted)]">Loading Betterway Inside...</div>}>
      <BetterwayInsideInner />
    </Suspense>
  );
}
