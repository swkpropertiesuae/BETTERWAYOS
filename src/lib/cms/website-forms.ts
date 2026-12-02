import crypto from 'node:crypto';
import { listSettings, readSetting, writeSetting } from '@/lib/office/store';
import { triggerWebsiteRevalidate } from '@/lib/cms/service';

export interface WebsiteAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  gclid?: string;
  fbclid?: string;
  landingPage?: string;
  referrer?: string;
}

export type WebsiteFormStatus = 'New' | 'Contacted' | 'Qualified' | 'Converted' | 'Archived';

export interface WebsiteFormSubmission {
  id: string;
  eventId?: string;
  leadId?: string;
  referenceCode: string;
  formId: string;
  source: string;
  sourcePage: string;
  pageUrl?: string;
  pageTitle?: string;
  contactName: string;
  contactPhone: string;
  contactEmail?: string;
  residency?: string;
  goal?: string;
  topic?: string;
  advisor?: string;
  community?: string;
  propertyPriceAed?: number;
  monthlyIncomeAed?: number;
  downPaymentPct?: number;
  agencyName?: string;
  reraOrn?: string;
  reraBrn?: string;
  partnerRef?: string;
  slot?: string;
  notes?: string;
  locale?: string;
  country?: string;
  consent?: boolean;
  attribution?: WebsiteAttribution;
  assignedAdvisorName?: string;
  status: WebsiteFormStatus;
  receivedAt: string;
  syncedAt: string;
}

export interface WebsiteLiveChatMessage {
  id: string;
  sender: 'visitor' | 'advisor';
  text: string;
  sentAt: string;
  page?: string;
}

export interface WebsiteLiveChatSession {
  sessionId: string;
  referenceCode: string;
  visitorName: string;
  visitorPhone?: string;
  locale: string;
  page: string;
  leadId?: string;
  status: 'Open' | 'Replied' | 'Converted' | 'Closed';
  messages: WebsiteLiveChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface WebsiteSyncHealth {
  reachable: boolean;
  cmsConnected: boolean;
  statusCode?: number;
  latencyMs?: number;
  checkedAt: string;
  eiborLoaded?: boolean;
  cmsOfferCount?: number;
  cmsRateCount?: number;
  error?: string;
}

export interface WebsiteSyncConfig {
  websiteUrl: string;
  repoUrl: string;
  autoSyncEnabled: boolean;
  syncIntervalSec: number;
  lastSyncAt: string | null;
  lastHealth: WebsiteSyncHealth | null;
}

const FORM_PREFIX = 'website:form_submissions:';
const CHAT_PREFIX = 'website:live_chat:';
const CONFIG_KEY = 'website:sync_config';

export const DEFAULT_WEBSITE_SYNC_CONFIG: WebsiteSyncConfig = {
  websiteUrl: (process.env.BW_WEBSITE_URL || 'https://betterwaymortgages.com').trim().replace(/\/$/, ''),
  repoUrl: 'https://github.com/swkpropertiesuae/BETTERWAYMORTGAGES',
  autoSyncEnabled: true,
  syncIntervalSec: 300,
  lastSyncAt: null,
  lastHealth: null,
};

export function sanitizeAttribution(raw: unknown): WebsiteAttribution | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const keys: Array<keyof WebsiteAttribution> = [
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_term',
    'utm_content',
    'gclid',
    'fbclid',
    'landingPage',
    'referrer',
  ];
  const out: WebsiteAttribution = {};
  let hasAny = false;
  for (const k of keys) {
    const val = typeof r[k] === 'string' ? r[k].trim().slice(0, 200) : '';
    if (val) {
      out[k] = val;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

export async function findSubmissionByEventId(eventId: string): Promise<WebsiteFormSubmission | null> {
  if (!eventId) return null;
  const all = await listSettings<WebsiteFormSubmission>(FORM_PREFIX, 1000);
  return Object.values(all).find((s) => s?.eventId && s.eventId === eventId) ?? null;
}

export async function storeWebsiteFormSubmission(
  input: Omit<WebsiteFormSubmission, 'id' | 'status' | 'syncedAt'> & { id?: string; status?: WebsiteFormStatus },
  updatedBy = 'SYSTEM-WEBSITE',
): Promise<WebsiteFormSubmission> {
  const now = new Date().toISOString();
  const id = input.id || `WFRM-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const rec: WebsiteFormSubmission = {
    ...input,
    id,
    status: input.status ?? 'New',
    receivedAt: input.receivedAt || now,
    syncedAt: now,
  };
  await writeSetting(`${FORM_PREFIX}${id}`, rec, updatedBy);
  return rec;
}

export async function listWebsiteFormSubmissions(limit = 500): Promise<WebsiteFormSubmission[]> {
  const rows = await listSettings<WebsiteFormSubmission>(FORM_PREFIX, limit);
  return Object.values(rows)
    .filter((r): r is WebsiteFormSubmission => Boolean(r && r.id))
    .sort((a, b) => String(b.receivedAt ?? b.syncedAt ?? '').localeCompare(String(a.receivedAt ?? a.syncedAt ?? '')));
}

export async function updateWebsiteFormStatus(
  id: string,
  status: WebsiteFormStatus,
  updatedBy: string,
): Promise<WebsiteFormSubmission | null> {
  const safeId = id.replace(/[^\w-]/g, '').slice(0, 80);
  const existing = await readSetting<WebsiteFormSubmission | null>(`${FORM_PREFIX}${safeId}`, null);
  if (!existing) return null;
  const next: WebsiteFormSubmission = { ...existing, status, syncedAt: new Date().toISOString() };
  await writeSetting(`${FORM_PREFIX}${safeId}`, next, updatedBy);
  return next;
}

export async function storeWebsiteLiveChatMessage(input: {
  sessionId: string;
  visitorName: string;
  visitorPhone?: string;
  locale: string;
  page: string;
  message: string;
  sender?: 'visitor' | 'advisor';
  leadId?: string;
  updatedBy?: string;
}): Promise<WebsiteLiveChatSession> {
  const safeSession = input.sessionId.replace(/[^\w-]/g, '').slice(0, 64) || `bw_chat_${Date.now().toString(36)}`;
  const now = new Date().toISOString();
  const existing = await readSetting<WebsiteLiveChatSession | null>(`${CHAT_PREFIX}${safeSession}`, null);
  const msg: WebsiteLiveChatMessage = {
    id: `msg_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
    sender: input.sender ?? 'visitor',
    text: input.message.slice(0, 1200),
    sentAt: now,
    page: input.page,
  };
  const session: WebsiteLiveChatSession = existing
    ? {
        ...existing,
        visitorName: input.visitorName && input.visitorName !== 'Website Live Chat Visitor' ? input.visitorName : existing.visitorName,
        visitorPhone: input.visitorPhone || existing.visitorPhone,
        page: input.page || existing.page,
        leadId: input.leadId || existing.leadId,
        status: input.sender === 'advisor' ? 'Replied' : existing.status,
        messages: [...existing.messages.slice(-99), msg],
        updatedAt: now,
      }
    : {
        sessionId: safeSession,
        referenceCode: `BW-CHAT-${safeSession.slice(-6).toUpperCase()}`,
        visitorName: input.visitorName || 'Website Live Chat Visitor',
        visitorPhone: input.visitorPhone,
        locale: input.locale || 'en',
        page: input.page || '/',
        leadId: input.leadId,
        status: 'Open',
        messages: [msg],
        createdAt: now,
        updatedAt: now,
      };
  await writeSetting(`${CHAT_PREFIX}${safeSession}`, session, input.updatedBy ?? 'SYSTEM-WEBSITE');
  return session;
}

export async function listWebsiteLiveChats(limit = 200): Promise<WebsiteLiveChatSession[]> {
  const rows = await listSettings<WebsiteLiveChatSession>(CHAT_PREFIX, limit);
  return Object.values(rows)
    .filter((r): r is WebsiteLiveChatSession => Boolean(r && r.sessionId))
    .sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')));
}

export async function readWebsiteSyncConfig(): Promise<WebsiteSyncConfig> {
  const saved = await readSetting<Partial<WebsiteSyncConfig> | null>(CONFIG_KEY, null);
  return {
    ...DEFAULT_WEBSITE_SYNC_CONFIG,
    ...(saved ?? {}),
    websiteUrl: (saved?.websiteUrl || DEFAULT_WEBSITE_SYNC_CONFIG.websiteUrl).trim().replace(/\/$/, ''),
    repoUrl: saved?.repoUrl || DEFAULT_WEBSITE_SYNC_CONFIG.repoUrl,
  };
}

export async function saveWebsiteSyncConfig(
  patch: Partial<WebsiteSyncConfig>,
  updatedBy: string,
): Promise<WebsiteSyncConfig> {
  const cur = await readWebsiteSyncConfig();
  const nextUrl = patch.websiteUrl ? patch.websiteUrl.trim().replace(/\/$/, '') : cur.websiteUrl;
  const safeUrl = /^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?(?:\/.*)?$/.test(nextUrl) ? nextUrl : cur.websiteUrl;
  const interval = Number(patch.syncIntervalSec ?? cur.syncIntervalSec);
  const next: WebsiteSyncConfig = {
    ...cur,
    ...patch,
    websiteUrl: safeUrl,
    syncIntervalSec: Number.isFinite(interval) ? Math.min(3600, Math.max(30, Math.round(interval))) : cur.syncIntervalSec,
  };
  await writeSetting(CONFIG_KEY, next, updatedBy);
  return next;
}

export async function pingAndSyncWebsite(
  updatedBy: string,
  options?: { revalidateCms?: boolean },
): Promise<{ config: WebsiteSyncConfig; health: WebsiteSyncHealth; revalidate?: { triggered: boolean; status?: number } }> {
  const cfg = await readWebsiteSyncConfig();
  const base = cfg.websiteUrl;
  const started = Date.now();
  let health: WebsiteSyncHealth = {
    reachable: false,
    cmsConnected: false,
    checkedAt: new Date().toISOString(),
  };

  try {
    const res = await fetch(`${base}/api/cms/live`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    const latencyMs = Date.now() - started;
    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as {
        connected?: boolean;
        cms?: { offers?: unknown[]; rates?: unknown[] };
      };
      health = {
        reachable: true,
        cmsConnected: Boolean(json.connected),
        statusCode: res.status,
        latencyMs,
        checkedAt: new Date().toISOString(),
        cmsOfferCount: Array.isArray(json.cms?.offers) ? json.cms.offers.length : undefined,
        cmsRateCount: Array.isArray(json.cms?.rates) ? json.cms.rates.length : undefined,
      };
    } else {
      health = {
        reachable: true,
        cmsConnected: false,
        statusCode: res.status,
        latencyMs,
        checkedAt: new Date().toISOString(),
        error: `Website responded with HTTP ${res.status}`,
      };
    }
  } catch (err: unknown) {
    health = {
      reachable: false,
      cmsConnected: false,
      latencyMs: Date.now() - started,
      checkedAt: new Date().toISOString(),
      error: err instanceof Error ? err.message : 'Website unreachable from server network',
    };
  }

  let revalidate: { triggered: boolean; status?: number } | undefined;
  if (options?.revalidateCms) {
    revalidate = await triggerWebsiteRevalidate();
  }

  const nextCfg = await saveWebsiteSyncConfig(
    {
      lastSyncAt: new Date().toISOString(),
      lastHealth: health,
    },
    updatedBy,
  );
  return { config: nextCfg, health, revalidate };
}
