import { NextResponse } from 'next/server';
import { getCurrentSessionUser } from '@/lib/auth/session';
import { getLatestInsideRelease } from '@/lib/inside/release';

export const dynamic = 'force-dynamic';

/**
 * GET /api/v1/public/inside-release
 * Public metadata for the standalone Betterway Inside Android APK download portal (/inside/download).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  // Forced refresh hits GitHub; only honour it for authenticated staff.
  const refresh = url.searchParams.get('refresh') === '1' && Boolean(await getCurrentSessionUser());
  const release = await getLatestInsideRelease(refresh);

  return NextResponse.json(
    {
      ok: true,
      release: {
        version: release.version,
        buildNumber: release.buildNumber,
        publishedAt: release.publishedAt,
        hasAndroidApk: Boolean(release.androidApk?.url),
        androidApkName: release.androidApk?.name ?? null,
        androidSizeBytes: release.androidApk?.sizeBytes ?? null,
        downloadPath: '/api/v1/public/inside-download',
      },
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
