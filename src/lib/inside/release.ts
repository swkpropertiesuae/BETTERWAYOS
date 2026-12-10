export const INSIDE_REPO = 'swkpropertiesuae/BETTERWAYOS';
export const INSIDE_RELEASE_TAG = 'inside-latest';
const CACHE_TTL_MS = 3 * 60 * 1000;

export interface InsideApkAsset {
  name: string;
  url: string;
  sizeBytes?: number;
  updatedAt?: string;
}

export interface InsideReleaseInfo {
  version: string;
  buildNumber: number;
  tag: string;
  title: string;
  publishedAt: string;
  releaseUrl: string;
  androidApk: InsideApkAsset | null;
  source: 'github' | 'fallback';
}

export const FALLBACK_INSIDE_RELEASE: InsideReleaseInfo = {
  version: '1.0.0',
  buildNumber: 1,
  tag: INSIDE_RELEASE_TAG,
  title: 'Betterway Inside Android App v1.0.0',
  publishedAt: '2026-01-01T00:00:00.000Z',
  releaseUrl: `https://github.com/${INSIDE_REPO}/releases/tag/${INSIDE_RELEASE_TAG}`,
  androidApk: null,
  source: 'fallback',
};

let cache: { expiresAt: number; data: InsideReleaseInfo | null } = {
  expiresAt: 0,
  data: null,
};

function extractVersion(text: string): string {
  const m = text.match(/v?(\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.]+)?)/);
  return m ? m[1] : '1.0.0';
}

function extractBuildNumber(text: string): number {
  const m = /\bbuild\s+(\d{1,6})\b/i.exec(text || '');
  return m ? Number(m[1]) : 1;
}

export async function getLatestInsideRelease(forceRefresh = false): Promise<InsideReleaseInfo> {
  if (!forceRefresh && cache.data && Date.now() < cache.expiresAt) {
    return cache.data;
  }
  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'BetterwayInside-ReleaseChecker/1.0',
    };
    const token = process.env.GITHUB_TOKEN?.trim() || process.env.GH_TOKEN?.trim();
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`https://api.github.com/repos/${INSIDE_REPO}/releases/tags/${INSIDE_RELEASE_TAG}`, {
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      return cache.data ?? FALLBACK_INSIDE_RELEASE;
    }

    const json = (await res.json()) as {
      tag_name?: string;
      name?: string;
      html_url?: string;
      published_at?: string;
      created_at?: string;
      assets?: Array<{ name?: string; browser_download_url?: string; size?: number; updated_at?: string }>;
    };

    const rawAssets = Array.isArray(json.assets) ? json.assets : [];
    const found = rawAssets
      .filter(
        (a) =>
          typeof a.name === 'string' &&
          typeof a.browser_download_url === 'string' &&
          a.name.toLowerCase().endsWith('.apk'),
      )
      .sort((x, y) => Date.parse(y.updated_at || '') - Date.parse(x.updated_at || '') || 0)[0];

    const androidApk: InsideApkAsset | null =
      found && found.name && found.browser_download_url
        ? {
            name: found.name,
            url: found.browser_download_url,
            sizeBytes: typeof found.size === 'number' ? found.size : undefined,
            updatedAt: typeof found.updated_at === 'string' ? found.updated_at : undefined,
          }
        : null;

    const title = json.name || FALLBACK_INSIDE_RELEASE.title;
    const parsed: InsideReleaseInfo = {
      version: extractVersion(androidApk?.name || title),
      buildNumber: extractBuildNumber(title),
      tag: json.tag_name || INSIDE_RELEASE_TAG,
      title,
      publishedAt: androidApk?.updatedAt || json.published_at || json.created_at || FALLBACK_INSIDE_RELEASE.publishedAt,
      releaseUrl: json.html_url || FALLBACK_INSIDE_RELEASE.releaseUrl,
      androidApk,
      source: 'github',
    };

    cache = { expiresAt: Date.now() + CACHE_TTL_MS, data: parsed };
    return parsed;
  } catch {
    return cache.data ?? FALLBACK_INSIDE_RELEASE;
  }
}
