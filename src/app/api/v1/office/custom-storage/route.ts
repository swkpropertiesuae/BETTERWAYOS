import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { listSettings, readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import { sanitizeHeaderFileName } from '@/lib/security/guards';
import {
  ADMIN_ROLES,
  type AddedSection,
  type CustomBlock,
  type CustomModulesStore,
  type CustomStorageFile,
  type PageLayout,
} from '@/lib/office/types';

interface StoredCustomFile extends CustomStorageFile {
  storagePath?: string | null;
  dataUrl?: string | null;
}

const MAX_BYTES = 25 * 1024 * 1024;
const INLINE_FALLBACK_MAX = 1_200_000;
const BLOCKED_EXT = /\.(exe|bat|cmd|com|msi|scr|ps1|sh|bash|vbs|js|mjs|cjs|jar|dll|so|dylib|php|phtml|asp|aspx|jsp|svg|html|htm)$/i;
const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  csv: 'text/csv',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  json: 'application/json',
  zip: 'application/zip',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
};

const safeScope = (raw: string) => raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'default';
const keyFor = (scopeKey: string) => `office:custom_storage:${safeScope(scopeKey)}`;

function layoutContainsBlock(layout: PageLayout | null | undefined, blockId: string): boolean {
  if (!layout || !Array.isArray(layout.added)) return false;
  const hasBlk = (blocks?: CustomBlock[]) => Boolean(blocks?.some((b) => b?.id === blockId));
  for (const sec of layout.added as AddedSection[]) {
    if (hasBlk(sec.blocks)) return true;
    for (const pg of sec.pages ?? []) {
      if (hasBlk(pg.blocks)) return true;
      for (const ss of pg.subSections ?? []) {
        if (hasBlk(ss.blocks)) return true;
      }
    }
  }
  return false;
}

async function isOwnerOnlyCustomStorageScope(scopeKey: string): Promise<boolean> {
  const normalized = safeScope(scopeKey);
  const lower = normalized.toLowerCase();
  if (/(?:^|[_.-])(?:executive|place|corner|owners[_.-]private)(?:[_.-]|$)/.test(lower)) {
    return true;
  }
  const modStore = await readSetting<CustomModulesStore | null>('office:custom_modules_v1', null);
  const ownerSlugs = new Set(
    (modStore?.modules ?? []).filter((m) => Boolean(m?.ownerOnly)).map((m) => String(m.slug || '').toLowerCase()),
  );
  for (const slug of ownerSlugs) {
    if (
      slug &&
      (lower === slug ||
        lower === `custom_${slug}` ||
        lower.startsWith(`custom_${slug}_`) ||
        lower.startsWith(`_os_custom_${slug}`))
    ) {
      return true;
    }
  }
  if (scopeKey.startsWith('blk_')) {
    const blockId = scopeKey.slice(4);
    const layouts = await listSettings<PageLayout>('office:page_layout:');
    for (const [pagePath, layout] of Object.entries(layouts)) {
      const base = (pagePath.split('?')[0] ?? pagePath).toLowerCase();
      const isOwnerPage =
        base === '/os/executive' ||
        base.startsWith('/os/executive/') ||
        base === '/os/place' ||
        base.startsWith('/os/place/') ||
        base === '/os/corner' ||
        base.startsWith('/os/corner/') ||
        (base.startsWith('/os/custom/') && ownerSlugs.has(base.slice('/os/custom/'.length)));
      if (isOwnerPage && layoutContainsBlock(layout, blockId)) {
        return true;
      }
    }
  }
  return false;
}

function inferMime(fileName: string): string | null {
  if (!fileName || fileName.includes('\0') || BLOCKED_EXT.test(fileName)) return null;
  const parts = fileName.toLowerCase().split('.');
  if (parts.length < 2) return null;
  const ext = parts[parts.length - 1] || '';
  return Object.prototype.hasOwnProperty.call(MIME_BY_EXT, ext) ? MIME_BY_EXT[ext] : null;
}

/**
 * Lifelong Cloud File Storage for Owner & Admin custom modules, sections, sub-pages & sub-sections.
 * Stored in Supabase Storage (`client-vault` bucket) with DB metadata in `app_settings` (`office:custom_storage:<scopeKey>`).
 * No backend business logic or forced backup hooks — accessible on every device until explicitly deleted.
 */
export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const url = new URL(req.url);
  const scopeKey = safeScope(url.searchParams.get('scopeKey') || 'default');
  if (auth.user.role !== 'OWNER' && (await isOwnerOnlyCustomStorageScope(scopeKey))) {
    return NextResponse.json({ error: 'OWNER_ONLY: Custom storage scope is restricted to Owners.' }, { status: 403 });
  }
  const id = url.searchParams.get('id')?.trim();
  const download = url.searchParams.get('download') === '1';

  const list = await readSetting<StoredCustomFile[]>(keyFor(scopeKey), []);

  if (download && id) {
    const target = list.find((f) => f.id === id);
    if (!target) return NextResponse.json({ error: 'File not found' }, { status: 404 });

    const downloadHeaders = (contentType: string) => ({
      'Content-Type': contentType || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${sanitizeHeaderFileName(target.name, 'file')}"`,
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });

    if (target.storagePath) {
      const db = await getSupabaseAdmin();
      const { data, error } = await db.storage.from('client-vault').download(target.storagePath);
      if (!error && data) {
        const buf = Buffer.from(await data.arrayBuffer());
        return new NextResponse(buf, {
          status: 200,
          headers: downloadHeaders(target.mimeType || 'application/octet-stream'),
        });
      }
    }

    if (target.dataUrl) {
      const m = /^data:([^;]+);base64,(.+)$/.exec(target.dataUrl);
      if (m) {
        const buf = Buffer.from(m[2], 'base64');
        return new NextResponse(buf, {
          status: 200,
          headers: downloadHeaders(m[1] || target.mimeType || 'application/octet-stream'),
        });
      }
    }
    return NextResponse.json({ error: 'Stored file content unavailable.' }, { status: 404 });
  }

  return NextResponse.json({
    files: list.map(({ storagePath: _sp, dataUrl: _du, ...rest }) => rest),
  });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!ADMIN_ROLES.has(auth.user.role)) {
    return NextResponse.json({ error: 'Only Owners and Office Admin can upload files into custom workspace storage.' }, { status: 403 });
  }

  try {
    const formData = await req.formData();
    const scopeKey = safeScope(String(formData.get('scopeKey') || 'default'));
    if (auth.user.role !== 'OWNER' && (await isOwnerOnlyCustomStorageScope(scopeKey))) {
      return NextResponse.json({ error: 'OWNER_ONLY: Only Owners can upload files into executive private storage.' }, { status: 403 });
    }
    const rawFiles = [...formData.getAll('files'), ...formData.getAll('file')].filter(
      (f): f is File => f instanceof File && f.size > 0,
    );
    if (rawFiles.length === 0) {
      return NextResponse.json({ error: 'Select at least one file to store.' }, { status: 400 });
    }

    const db = await getSupabaseAdmin();
    const added: StoredCustomFile[] = [];
    const now = new Date().toISOString();

    for (const file of rawFiles.slice(0, 12)) {
      if (file.size > MAX_BYTES) {
        return NextResponse.json({ error: `${file.name} exceeds 25 MB limit.` }, { status: 400 });
      }
      const mimeType = inferMime(file.name);
      if (!mimeType) {
        return NextResponse.json({ error: `Unsupported or blocked file type: ${file.name}` }, { status: 400 });
      }

      const id = `cfile_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 100);
      const storagePath = `custom-workspace/${scopeKey}/${Date.now()}-${safeName}`;
      const buf = Buffer.from(await file.arrayBuffer());

      let savedStoragePath: string | null = null;
      let savedDataUrl: string | null = null;

      const { error: upErr } = await db.storage.from('client-vault').upload(storagePath, buf, {
        contentType: mimeType,
        upsert: false,
      });

      if (!upErr) {
        savedStoragePath = storagePath;
      } else if (file.size <= INLINE_FALLBACK_MAX) {
        savedDataUrl = `data:${mimeType};base64,${buf.toString('base64')}`;
      } else {
        throw new Error(`Cloud storage upload failed for ${safeName}: ${upErr.message}`);
      }

      added.push({
        id,
        name: sanitizeHeaderFileName(file.name, 'file'),
        mimeType,
        sizeBytes: file.size,
        storagePath: savedStoragePath,
        dataUrl: savedDataUrl,
        downloadUrl: `/api/v1/office/custom-storage?scopeKey=${encodeURIComponent(scopeKey)}&id=${encodeURIComponent(id)}&download=1`,
        uploadedByName: auth.user.name,
        uploadedAt: now,
      });
    }

    const next = await withSharedLock(`custom_storage_${scopeKey}`, async () => {
      const existing = await readSetting<StoredCustomFile[]>(keyFor(scopeKey), []);
      const merged = [...existing, ...added].slice(-200);
      await writeSetting(keyFor(scopeKey), merged, auth.user.id);
      return merged;
    });

    return NextResponse.json(
      {
        ok: true,
        added: added.map(({ storagePath: _sp, dataUrl: _du, ...rest }) => rest),
        files: next.map(({ storagePath: _sp, dataUrl: _du, ...rest }) => rest),
      },
      { status: 201 },
    );
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Storage upload failed' }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!ADMIN_ROLES.has(auth.user.role)) {
    return NextResponse.json({ error: 'Only Owners and Office Admin can delete custom workspace files.' }, { status: 403 });
  }

  const url = new URL(req.url);
  const scopeKey = safeScope(url.searchParams.get('scopeKey') || 'default');
  if (auth.user.role !== 'OWNER' && (await isOwnerOnlyCustomStorageScope(scopeKey))) {
    return NextResponse.json({ error: 'OWNER_ONLY: Restricted executive custom storage scope.' }, { status: 403 });
  }
  const id = url.searchParams.get('id')?.trim();
  if (!id) return NextResponse.json({ error: 'File id required.' }, { status: 400 });

  const { next, removedPath } = await withSharedLock(`custom_storage_${scopeKey}`, async () => {
    const existing = await readSetting<StoredCustomFile[]>(keyFor(scopeKey), []);
    const target = existing.find((f) => f.id === id);
    const filtered = existing.filter((f) => f.id !== id);
    await writeSetting(keyFor(scopeKey), filtered, auth.user.id);
    return { next: filtered, removedPath: target?.storagePath ?? null };
  });
  if (removedPath) {
    const db = await getSupabaseAdmin();
    await db.storage.from('client-vault').remove([removedPath]).catch(() => undefined);
  }

  return NextResponse.json({
    ok: true,
    files: next.map(({ storagePath: _sp, dataUrl: _du, ...rest }) => rest),
  });
}
