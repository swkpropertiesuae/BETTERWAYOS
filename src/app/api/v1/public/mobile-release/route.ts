import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCurrentSessionUser } from '@/lib/auth/session';
import { readSetting, writeSetting } from '@/lib/office/store';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { checkRateLimit, clampString, extractTrustedClientIp, timingSafeStringEqual } from '@/lib/security/guards';

const STORE_KEY = 'office:mobile_release_latest';
const REPO = 'swkpropertiesuae/BETTERWAYOS';
const RELEASE_TAG = 'mobile-latest';
const CACHE_TTL_MS = 5 * 60 * 1000;

export interface MobileReleaseAsset {
  name: string;
  url: string;
  sizeBytes?: number;
  updatedAt?: string;
}

export interface MobileReleaseInfo {
  version: string;
  tag: string;
  title: string;
  notes: string;
  publishedAt: string;
  releaseUrl: string;
  commitSha?: string;
  workflowRunUrl?: string;
  source: 'webhook' | 'github' | 'fallback';
  assets: {
    androidApk: MobileReleaseAsset | null;
    androidAab: MobileReleaseAsset | null;
    iosIpa: MobileReleaseAsset | null;
    iosSim: MobileReleaseAsset | null;
  };
  checkedAt: string;
}

const FALLBACK_RELEASE: MobileReleaseInfo = {
  version: '4.0.0',
  tag: RELEASE_TAG,
  title: 'Betterway Mortgages app v4.0.0 (Android APK/AAB & iOS)',
  notes:
    'Native Android & iOS app automatically rebuilt and published on every green-tick merge to main.',
  publishedAt: '2026-01-01T00:00:00.000Z',
  releaseUrl: `https://github.com/${REPO}/releases/tag/${RELEASE_TAG}`,
  source: 'fallback',
  assets: {
    androidApk: null,
    androidAab: null,
    iosIpa: null,
    iosSim: null,
  },
  checkedAt: new Date(0).toISOString(),
};

let ghCache: { expiresAt: number; data: MobileReleaseInfo | null } = {
  expiresAt: 0,
  data: null,
};

function extractVersion(titleOrName: string): string {
  const m = titleOrName.match(/v?(\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.]+)?)/);
  return m ? m[1] : '4.0.0';
}

function pickAsset(
  assets: Array<{ name?: string; browser_download_url?: string; size?: number; updated_at?: string }>,
  matcher: (name: string) => boolean,
): MobileReleaseAsset | null {
  const found = assets.find((a) => typeof a.name === 'string' && typeof a.browser_download_url === 'string' && matcher(a.name.toLowerCase()));
  if (!found || !found.name || !found.browser_download_url) return null;
  return {
    name: found.name,
    url: found.browser_download_url,
    sizeBytes: typeof found.size === 'number' ? found.size : undefined,
    updatedAt: typeof found.updated_at === 'string' ? found.updated_at : undefined,
  };
}

async function fetchGitHubLatestRelease(forceRefresh: boolean): Promise<MobileReleaseInfo | null> {
  if (!forceRefresh && ghCache.data && Date.now() < ghCache.expiresAt) {
    return ghCache.data;
  }
  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'BetterwayOS-MobileReleaseChecker/4.1',
    };
    const token = process.env.GITHUB_TOKEN?.trim() || process.env.GH_TOKEN?.trim();
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/${RELEASE_TAG}`, {
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return ghCache.data;

    const json = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      html_url?: string;
      published_at?: string;
      created_at?: string;
      target_commitish?: string;
      assets?: Array<{ name?: string; browser_download_url?: string; size?: number; updated_at?: string }>;
    };

    const rawAssets = Array.isArray(json.assets) ? json.assets : [];
    const androidApk = pickAsset(rawAssets, (n) => n.endsWith('.apk'));
    const androidAab = pickAsset(rawAssets, (n) => n.endsWith('.aab'));
    const iosIpa = pickAsset(rawAssets, (n) => n.endsWith('.ipa'));
    const iosSim = pickAsset(rawAssets, (n) => n.includes('simulator') && n.endsWith('.zip'));

    // Most recent asset timestamp often updates even when the rolling tag's original published_at does not.
    const timestamps = [
      json.published_at,
      json.created_at,
      androidApk?.updatedAt,
      androidAab?.updatedAt,
      iosIpa?.updatedAt,
      iosSim?.updatedAt,
    ]
      .filter((t): t is string => Boolean(t))
      .sort();
    const latestTimestamp = timestamps[timestamps.length - 1] || new Date().toISOString();

    const title = json.name || FALLBACK_RELEASE.title;
    const version = extractVersion(androidApk?.name || iosIpa?.name || title);

    const parsed: MobileReleaseInfo = {
      version,
      tag: json.tag_name || RELEASE_TAG,
      title,
      notes: (json.body || FALLBACK_RELEASE.notes).slice(0, 1200),
      publishedAt: latestTimestamp,
      releaseUrl: json.html_url || FALLBACK_RELEASE.releaseUrl,
      commitSha: json.target_commitish ? String(json.target_commitish).slice(0, 12) : undefined,
      source: 'github',
      assets: { androidApk, androidAab, iosIpa, iosSim },
      checkedAt: new Date().toISOString(),
    };

    ghCache = { expiresAt: Date.now() + CACHE_TTL_MS, data: parsed };
    return parsed;
  } catch {
    return ghCache.data;
  }
}

/**
 * GET /api/v1/public/mobile-release
 * Returns the latest published Betterway Android APK/AAB & iOS IPA release info.
 * Combines the webhook-persisted DB record (`office:mobile_release_latest`) with live GitHub Release metadata.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const refresh = url.searchParams.get('refresh') === '1';

    const [stored, live] = await Promise.all([
      readSetting<MobileReleaseInfo | null>(STORE_KEY, null),
      fetchGitHubLatestRelease(refresh),
    ]);

    let release: MobileReleaseInfo = FALLBACK_RELEASE;
    if (stored && live) {
      const storedTs = Date.parse(stored.publishedAt || '') || 0;
      const liveTs = Date.parse(live.publishedAt || '') || 0;
      const primary = liveTs >= storedTs ? live : stored;
      const secondary = liveTs >= storedTs ? stored : live;
      release = {
        ...secondary,
        ...primary,
        assets: {
          androidApk: primary.assets?.androidApk ?? secondary.assets?.androidApk ?? null,
          androidAab: primary.assets?.androidAab ?? secondary.assets?.androidAab ?? null,
          iosIpa: primary.assets?.iosIpa ?? secondary.assets?.iosIpa ?? null,
          iosSim: primary.assets?.iosSim ?? secondary.assets?.iosSim ?? null,
        },
        checkedAt: new Date().toISOString(),
      };
    } else if (live) {
      release = live;
    } else if (stored) {
      release = { ...stored, checkedAt: new Date().toISOString() };
    }

    return NextResponse.json({
      ok: true,
      release,
      repoUrl: `https://github.com/${REPO}`,
      releasesPageUrl: `https://github.com/${REPO}/releases/tag/${RELEASE_TAG}`,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Unable to check mobile release' },
      { status: 500 },
    );
  }
}

/**
 * POST /api/v1/public/mobile-release
 * Called by GitHub Actions (`mobile-android-ios.yml`) whenever a new Android APK/AAB or iOS IPA is published
 * after a green-tick merge to `main`, or manually by an authenticated Owner to re-broadcast an update notice.
 * Persists the latest release metadata and creates an in-OS notification for every active Betterway OS user.
 */
function isAllowedGitHubReleaseUrl(candidate: string): boolean {
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (host === 'github.com') {
      return u.pathname.toLowerCase().startsWith(`/${REPO.toLowerCase()}/`);
    }
    return host === 'objects.githubusercontent.com' || host === 'release-assets.githubusercontent.com';
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  try {
    const clientIp = extractTrustedClientIp(req);
    const rate = checkRateLimit(`mobile-release-post:${clientIp}`, 15, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
    }

    const rawText = await req.text();
    if (rawText.length > 64 * 1024) {
      return NextResponse.json({ error: 'Payload too large' }, { status: 413 });
    }

    const sessionUser = await getCurrentSessionUser();
    const isOwnerSession = sessionUser?.role === 'OWNER';

    if (!isOwnerSession) {
      const secret = process.env.BW_CMS_REVALIDATE_SECRET?.trim() || process.env.BW_INTAKE_HMAC_SECRET?.trim();
      const sigHeader = req.headers.get('x-betterway-signature');
      if (!secret) {
        return NextResponse.json(
          { error: 'MOBILE_RELEASE_WEBHOOK_UNCONFIGURED: Owner session or signing secret required.' },
          { status: 503 },
        );
      }
      if (!sigHeader) {
        return NextResponse.json({ error: 'Missing x-betterway-signature HMAC header' }, { status: 401 });
      }
      const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawText).digest('hex')}`;
      if (!timingSafeStringEqual(sigHeader, expected)) {
        return NextResponse.json({ error: 'Invalid HMAC signature' }, { status: 401 });
      }
    }

    const b = JSON.parse(rawText || '{}') as Record<string, unknown>;
    const version = clampString(b.version ?? '4.0.0', 40) || '4.0.0';
    const tag = clampString(b.tag ?? RELEASE_TAG, 60) || RELEASE_TAG;
    const title = clampString(b.title ?? `Betterway Mortgages app v${version} (Android APK/AAB & iOS)`, 180);
    const notes = clampString(b.notes ?? FALLBACK_RELEASE.notes, 1200);
    const publishedAt = clampString(b.publishedAt ?? new Date().toISOString(), 60) || new Date().toISOString();
    const rawReleaseUrl = clampString(b.releaseUrl ?? FALLBACK_RELEASE.releaseUrl, 400);
    const releaseUrl = isAllowedGitHubReleaseUrl(rawReleaseUrl) ? rawReleaseUrl : FALLBACK_RELEASE.releaseUrl;
    const commitSha = b.commitSha ? clampString(b.commitSha, 40) : undefined;
    const rawWorkflowUrl = b.workflowRunUrl ? clampString(b.workflowRunUrl, 400) : '';
    const workflowRunUrl = rawWorkflowUrl && isAllowedGitHubReleaseUrl(rawWorkflowUrl) ? rawWorkflowUrl : undefined;

    const rawAssets = (b.assets && typeof b.assets === 'object' ? b.assets : {}) as Record<string, unknown>;
    const parseAsset = (v: unknown): MobileReleaseAsset | null => {
      if (!v || typeof v !== 'object') return null;
      const obj = v as Record<string, unknown>;
      const url = clampString(obj.url ?? '', 500);
      const name = clampString(obj.name ?? '', 180);
      if (!url || !name || !isAllowedGitHubReleaseUrl(url)) return null;
      return {
        name,
        url,
        sizeBytes: typeof obj.sizeBytes === 'number' ? obj.sizeBytes : undefined,
        updatedAt: publishedAt,
      };
    };

    const existing = await readSetting<MobileReleaseInfo | null>(STORE_KEY, null);
    const release: MobileReleaseInfo = {
      version,
      tag,
      title,
      notes,
      publishedAt,
      releaseUrl,
      commitSha,
      workflowRunUrl,
      source: 'webhook',
      assets: {
        androidApk: parseAsset(rawAssets.androidApk) ?? existing?.assets?.androidApk ?? null,
        androidAab: parseAsset(rawAssets.androidAab) ?? existing?.assets?.androidAab ?? null,
        iosIpa: parseAsset(rawAssets.iosIpa) ?? existing?.assets?.iosIpa ?? null,
        iosSim: parseAsset(rawAssets.iosSim) ?? existing?.assets?.iosSim ?? null,
      },
      checkedAt: new Date().toISOString(),
    };

    await writeSetting(STORE_KEY, release, sessionUser?.id ?? 'SYSTEM');
    ghCache = { expiresAt: Date.now() + CACHE_TTL_MS, data: release };

    // Notify all active OS users inside the in-OS notification bell as well.
    let notifiedUsers = 0;
    try {
      const db = await getSupabaseAdmin();
      const { data: activeUsers } = await db
        .from('users')
        .select('id')
        .eq('active', true);

      const userIds: string[] = (activeUsers ?? [])
        .map((u: { id?: string }) => u.id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0);
      if (userIds.length > 0) {
        const availablePlatforms = [
          release.assets.androidApk ? 'Android APK' : null,
          release.assets.iosIpa ? 'iOS IPA' : null,
        ]
          .filter(Boolean)
          .join(' & ') || 'Android & iOS';

        await db.from('notifications').insert(
          userIds.map((uid: string) => ({
            recipient_user_id: uid,
            severity: 'info',
            title: `Mobile App Update Ready: v${release.version}`,
            body: `A new Betterway Mortgages ${availablePlatforms} build was published after a verified merge. Open Mobile Apps to download & update.`,
            href: '/os/utilities?tab=mobile',
          })),
        );
        notifiedUsers = userIds.length;
      }
    } catch {
      // Non-fatal if DB notification table is unavailable in offline test runs
    }

    return NextResponse.json({
      ok: true,
      release,
      notifiedUsers,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Unable to save mobile release notification' },
      { status: 500 },
    );
  }
}
