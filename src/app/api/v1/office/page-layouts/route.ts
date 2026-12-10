import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import {
  NOTE_COLORS,
  type AddedSection,
  type CustomBlock,
  type CustomModulesStore,
  type CustomSubPage,
  type CustomSubSection,
  type PageLayout,
  type PinnedStickyBoardItem,
} from '@/lib/office/types';

/**
 * Owner's per-page Ultimate UI Customizer layout:
 * - Hidden built-in sections
 * - Added sections with nested sub-pages, sub-sections, Excel spreadsheets, tables, dashboards, templates & sticky notes
 * - Pure lifelong DB storage with ZERO backend business logic imposed on user-created reference data.
 */
const PAGE_RE = /^\/os[\w/\-?=&.]{0,200}$/;
const OWNER_ONLY_PAGES = ['/os/executive', '/os/place', '/os/corner'];
const keyFor = (page: string) => `office:page_layout:${page}`;
const STICKY_BOARD_KEY = 'office:sticky_board_pinned';
const TONES = new Set(['plain', 'green', 'gold', 'note']);
const VALID_COLORS = new Set<string>(NOTE_COLORS);
const VALID_BLOCK_KINDS = new Set(['spreadsheet', 'table', 'dashboard', 'template', 'sticky_note', 'files']);
const VALID_STICKY_FONTS_TOP = new Set(['normal', 'serif', 'mono', 'handwritten']);
const HEX_RE_TOP = /^#[0-9a-fA-F]{6}$/;
const MAX_LAYOUT_BYTES = 1_500_000;

async function isOwnerOnlyPage(page: string): Promise<boolean> {
  const base = page.split('?')[0] ?? page;
  if (OWNER_ONLY_PAGES.some((p) => base === p || base.startsWith(`${p}/`))) return true;
  if (base.startsWith('/os/custom/')) {
    const slug = base.slice('/os/custom/'.length).split('/')[0]?.toLowerCase();
    if (slug) {
      const store = await readSetting<CustomModulesStore | null>('office:custom_modules_v1', null);
      if (store?.modules?.some((m) => m.ownerOnly && String(m.slug || '').toLowerCase() === slug)) {
        return true;
      }
    }
  }
  return false;
}

function cleanId(raw: unknown, prefix: string): string {
  const s = String(raw ?? '').replace(/[^\w-]/g, '').slice(0, 60);
  return s || `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function safeHexTop(v: unknown): string | undefined {
  const s = String(v ?? '').trim();
  return HEX_RE_TOP.test(s) ? s : undefined;
}

function sanitizeBlock(raw: unknown): CustomBlock | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Partial<CustomBlock>;
  const kind = VALID_BLOCK_KINDS.has(String(b.kind)) ? b.kind! : 'template';
  return {
    id: cleanId(b.id, 'blk'),
    kind,
    title: String(b.title ?? '').slice(0, 160),
    ...(b.spreadsheet ? { spreadsheet: b.spreadsheet } : {}),
    ...(b.table ? { table: b.table } : {}),
    ...(b.dashboard ? { dashboard: b.dashboard } : {}),
    ...(b.template ? { template: b.template } : {}),
    ...(Array.isArray(b.files) ? { files: b.files.slice(0, 100) } : {}),
    ...(b.stickyNote
      ? {
          stickyNote: {
            color: VALID_COLORS.has(String(b.stickyNote.color))
              ? b.stickyNote.color
              : 'yellow',
            customBgHex: safeHexTop(b.stickyNote.customBgHex),
            customTextHex: safeHexTop(b.stickyNote.customTextHex),
            fontStyle: VALID_STICKY_FONTS_TOP.has(String(b.stickyNote.fontStyle))
              ? b.stickyNote.fontStyle
              : undefined,
            fontSizePx: Number.isFinite(Number(b.stickyNote.fontSizePx))
              ? Math.min(22, Math.max(10, Math.round(Number(b.stickyNote.fontSizePx))))
              : undefined,
            title: String(b.stickyNote.title ?? '').slice(0, 160),
            body: String(b.stickyNote.body ?? '').slice(0, 8000),
            checklist: Array.isArray(b.stickyNote.checklist) ? b.stickyNote.checklist.slice(0, 100) : undefined,
            tags: Array.isArray(b.stickyNote.tags)
              ? b.stickyNote.tags.map((t) => String(t).trim().slice(0, 32)).filter(Boolean).slice(0, 10)
              : undefined,
            pinnedToStickyBoard: Boolean(b.stickyNote.pinnedToStickyBoard),
          },
        }
      : {}),
    createdAt: b.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeSubSection(raw: unknown): CustomSubSection | null {
  if (!raw || typeof raw !== 'object') return null;
  const ss = raw as Partial<CustomSubSection>;
  return {
    id: cleanId(ss.id, 'sub'),
    title: String(ss.title ?? 'Sub-section').slice(0, 140),
    blocks: (Array.isArray(ss.blocks) ? ss.blocks : []).slice(0, 50).map(sanitizeBlock).filter(Boolean) as CustomBlock[],
  };
}

function sanitizeSubPage(raw: unknown): CustomSubPage | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<CustomSubPage>;
  return {
    id: cleanId(p.id, 'pg'),
    title: String(p.title ?? 'Page').slice(0, 140),
    description: p.description ? String(p.description).slice(0, 500) : undefined,
    blocks: (Array.isArray(p.blocks) ? p.blocks : []).slice(0, 50).map(sanitizeBlock).filter(Boolean) as CustomBlock[],
    subSections: (Array.isArray(p.subSections) ? p.subSections : [])
      .slice(0, 30)
      .map(sanitizeSubSection)
      .filter(Boolean) as CustomSubSection[],
  };
}

type PinnedStickyItemWithOwner = PinnedStickyBoardItem & { ownerOnly?: boolean };

function collectPinnedStickiesFromLayout(
  page: string,
  added: AddedSection[],
  ownerOnly: boolean,
): PinnedStickyItemWithOwner[] {
  const now = new Date().toISOString();
  const found: PinnedStickyItemWithOwner[] = [];

  for (const sec of added) {
    if (sec.position === 'sticky-board' || sec.pinnedToStickyBoard) {
      found.push({
        id: `pin_sec_${sec.id}`,
        sourcePage: page,
        sourceSectionId: sec.id,
        title: sec.title || 'Sticky Note',
        body: sec.body || '',
        color: sec.stickyColor ?? 'yellow',
        ...(ownerOnly ? { ownerOnly: true } : {}),
        createdAt: sec.createdAt || now,
        updatedAt: now,
      });
    }

    const inspectBlocks = (blocks?: CustomBlock[]) => {
      for (const blk of blocks ?? []) {
        if (blk.kind === 'sticky_note' && blk.stickyNote?.pinnedToStickyBoard) {
          found.push({
            id: `pin_blk_${blk.id}`,
            sourcePage: page,
            sourceSectionId: sec.id,
            sourceBlockId: blk.id,
            title: blk.stickyNote.title || blk.title || 'Sticky Note',
            body: blk.stickyNote.body || '',
            color: blk.stickyNote.color ?? 'yellow',
            customBgHex: blk.stickyNote.customBgHex,
            customTextHex: blk.stickyNote.customTextHex,
            fontStyle: blk.stickyNote.fontStyle,
            fontSizePx: blk.stickyNote.fontSizePx,
            checklist: blk.stickyNote.checklist,
            tags: blk.stickyNote.tags,
            ...(ownerOnly ? { ownerOnly: true } : {}),
            createdAt: blk.createdAt || now,
            updatedAt: now,
          });
        }
      }
    };

    inspectBlocks(sec.blocks);
    for (const pg of sec.pages ?? []) {
      inspectBlocks(pg.blocks);
      for (const ss of pg.subSections ?? []) {
        inspectBlocks(ss.blocks);
      }
    }
  }

  return found;
}

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const page = new URL(req.url).searchParams.get('page') ?? '';
  if (!PAGE_RE.test(page)) return NextResponse.json({ error: 'Bad page' }, { status: 400 });
  if (auth.user.role !== 'OWNER' && (await isOwnerOnlyPage(page))) {
    return NextResponse.json({ error: 'OWNER_ONLY: Page layout restricted.' }, { status: 403 });
  }
  return NextResponse.json({ layout: await readSetting<PageLayout>(keyFor(page), { hidden: [], added: [] }) });
}

export async function PUT(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
    return NextResponse.json({ error: 'Only Owners and Office Admin can customise pages.' }, { status: 403 });
  }

  const rawText = await req.text();
  if (rawText.length > MAX_LAYOUT_BYTES) {
    return NextResponse.json({ error: 'Page layout payload exceeds 1.5 MB limit.' }, { status: 413 });
  }

  let body: { page?: string; layout?: Partial<PageLayout> };
  try {
    body = JSON.parse(rawText || '{}') as { page?: string; layout?: Partial<PageLayout> };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }
  const page = String(body.page ?? '');
  if (!PAGE_RE.test(page)) return NextResponse.json({ error: 'Bad page' }, { status: 400 });
  if (auth.user.role !== 'OWNER' && (await isOwnerOnlyPage(page))) {
    return NextResponse.json({ error: 'OWNER_ONLY: Executive private pages can only be edited by Owners.' }, { status: 403 });
  }

  const hidden = (Array.isArray(body.layout?.hidden) ? body.layout!.hidden : [])
    .map((h) => String(h).slice(0, 120))
    .slice(0, 200);

  const now = new Date().toISOString();
  const added: AddedSection[] = (Array.isArray(body.layout?.added) ? body.layout!.added : [])
    .slice(0, 60)
    .map((a) => ({
      id: cleanId(a.id, 'sec'),
      title: String(a.title ?? '').slice(0, 160),
      body: String(a.body ?? '').slice(0, 16_000),
      position: (a.position === 'top' || a.position === 'sticky-board' ? a.position : 'bottom') as AddedSection['position'],
      tone: TONES.has(String(a.tone)) ? a.tone! : 'plain',
      stickyColor: a.stickyColor && VALID_COLORS.has(String(a.stickyColor)) ? a.stickyColor : undefined,
      pinnedToStickyBoard: Boolean(a.pinnedToStickyBoard || a.position === 'sticky-board'),
      pages: (Array.isArray(a.pages) ? a.pages : []).slice(0, 40).map(sanitizeSubPage).filter(Boolean) as CustomSubPage[],
      blocks: (Array.isArray(a.blocks) ? a.blocks : []).slice(0, 50).map(sanitizeBlock).filter(Boolean) as CustomBlock[],
      createdAt: a.createdAt || now,
      updatedAt: now,
    }));

  const renamedRaw = body.layout?.renamed;
  const renamed: Record<string, { title?: string }> = {};
  if (renamedRaw && typeof renamedRaw === 'object' && !Array.isArray(renamedRaw)) {
    for (const [k, v] of Object.entries(renamedRaw).slice(0, 200)) {
      if (v && typeof v === 'object' && typeof (v as { title?: unknown }).title === 'string') {
        const t = (v as { title: string }).title.trim().slice(0, 140);
        if (t) renamed[String(k).slice(0, 120)] = { title: t };
      }
    }
  }

  const HEX_RE = /^#[0-9a-fA-F]{6}$/;
  const safeHexOpt = (v: unknown): string | undefined => {
    const s = String(v ?? '').trim();
    return HEX_RE.test(s) ? s : undefined;
  };
  const VALID_STICKY_FONTS = new Set(['normal', 'serif', 'mono', 'handwritten']);

  const freeStickies = (Array.isArray(body.layout?.freeStickies) ? body.layout!.freeStickies : [])
    .slice(0, 60)
    .map((fs) => ({
      id: cleanId(fs.id, 'fstk'),
      title: String(fs.title ?? '').slice(0, 140),
      body: String(fs.body ?? '').slice(0, 4000),
      color: VALID_COLORS.has(String(fs.color)) ? fs.color : ('yellow' as const),
      customBgHex: safeHexOpt(fs.customBgHex),
      customTextHex: safeHexOpt(fs.customTextHex),
      widthPx: Number.isFinite(Number(fs.widthPx)) ? Math.min(520, Math.max(200, Math.round(Number(fs.widthPx)))) : undefined,
      fontSizePx: Number.isFinite(Number(fs.fontSizePx)) ? Math.min(22, Math.max(10, Math.round(Number(fs.fontSizePx)))) : undefined,
      fontStyle: VALID_STICKY_FONTS.has(String(fs.fontStyle)) ? fs.fontStyle : undefined,
      rotationDeg: Number.isFinite(Number(fs.rotationDeg)) ? Math.min(8, Math.max(-8, Number(fs.rotationDeg))) : undefined,
      tags: Array.isArray(fs.tags) ? fs.tags.map((t) => String(t).trim().slice(0, 32)).filter(Boolean).slice(0, 10) : undefined,
      xPct: Number.isFinite(Number(fs.xPct)) ? Math.min(82, Math.max(0, Math.round(Number(fs.xPct)))) : 60,
      yPx: Number.isFinite(Number(fs.yPx)) ? Math.min(8000, Math.max(0, Math.round(Number(fs.yPx)))) : 40,
      checklist: Array.isArray(fs.checklist) ? fs.checklist.slice(0, 80) : undefined,
      createdAt: fs.createdAt || now,
      updatedAt: now,
    }));

  const textOverrides: Record<string, string> = {};
  if (body.layout?.textOverrides && typeof body.layout.textOverrides === 'object' && !Array.isArray(body.layout.textOverrides)) {
    for (const [k, v] of Object.entries(body.layout.textOverrides).slice(0, 400)) {
      if (typeof v === 'string') textOverrides[String(k).slice(0, 160)] = v.slice(0, 1000);
    }
  }

  const VALID_SHADOWS = new Set(['none', 'sm', 'md', 'lg']);
  const VALID_TRANSFORMS = new Set(['none', 'uppercase', 'capitalize']);
  const VALID_ACCENTS = new Set(['none', 'gold-top', 'emerald-left', '21st-beam', '21st-glass']);

  const elementStyles: NonNullable<PageLayout['elementStyles']> = {};
  if (body.layout?.elementStyles && typeof body.layout.elementStyles === 'object' && !Array.isArray(body.layout.elementStyles)) {
    for (const [k, v] of Object.entries(body.layout.elementStyles).slice(0, 400)) {
      if (!v || typeof v !== 'object') continue;
      elementStyles[String(k).slice(0, 160)] = {
        text: typeof v.text === 'string' ? v.text.slice(0, 1000) : undefined,
        color: safeHexOpt(v.color),
        bgColor: safeHexOpt(v.bgColor),
        borderColor: safeHexOpt(v.borderColor),
        fontSizePx: Number.isFinite(Number(v.fontSizePx)) ? Math.min(64, Math.max(9, Math.round(Number(v.fontSizePx)))) : undefined,
        fontWeight: typeof v.fontWeight === 'string' && /^[3-9]00$/.test(v.fontWeight) ? v.fontWeight : undefined,
        fontStyle: v.fontStyle === 'italic' ? 'italic' : v.fontStyle === 'normal' ? 'normal' : undefined,
        textTransform: VALID_TRANSFORMS.has(String(v.textTransform)) ? v.textTransform : undefined,
        borderRadiusPx: Number.isFinite(Number(v.borderRadiusPx)) ? Math.min(48, Math.max(0, Math.round(Number(v.borderRadiusPx)))) : undefined,
        paddingPx: Number.isFinite(Number(v.paddingPx)) ? Math.min(48, Math.max(0, Math.round(Number(v.paddingPx)))) : undefined,
        shadow: VALID_SHADOWS.has(String(v.shadow)) ? v.shadow : undefined,
        hidden: typeof v.hidden === 'boolean' ? v.hidden : undefined,
      };
    }
  }

  const sectionStyles: NonNullable<PageLayout['sectionStyles']> = {};
  if (body.layout?.sectionStyles && typeof body.layout.sectionStyles === 'object' && !Array.isArray(body.layout.sectionStyles)) {
    for (const [k, v] of Object.entries(body.layout.sectionStyles).slice(0, 200)) {
      if (!v || typeof v !== 'object') continue;
      sectionStyles[String(k).slice(0, 160)] = {
        bgColor: safeHexOpt(v.bgColor),
        textColor: safeHexOpt(v.textColor),
        borderColor: safeHexOpt(v.borderColor),
        radiusPx: Number.isFinite(Number(v.radiusPx)) ? Math.min(40, Math.max(0, Math.round(Number(v.radiusPx)))) : undefined,
        shadow: VALID_SHADOWS.has(String(v.shadow)) ? v.shadow : undefined,
        accentStyle: VALID_ACCENTS.has(String(v.accentStyle)) ? v.accentStyle : undefined,
      };
    }
  }

  const layout: PageLayout = { hidden, added, renamed, freeStickies, textOverrides, elementStyles, sectionStyles };
  const pageLockId = `page_layout_${page.replace(/[^\w-]/g, '_').slice(0, 48)}`;
  await withSharedLock(pageLockId, async () => {
    await writeSetting(keyFor(page), layout, auth.user.id);
  });

  // Sync any sticky notes from this page that were pinned to the Home 3-sticky-note board (preserve office-note pins)
  const pageIsOwnerOnly = await isOwnerOnlyPage(page);
  await withSharedLock('sticky_board', async () => {
    const existingBoard = await readSetting<PinnedStickyItemWithOwner[]>(STICKY_BOARD_KEY, []);
    const preserved = existingBoard.filter((item) => item.sourcePage !== page || Boolean(item.sourceOfficeNoteId));
    const fromThisPage = collectPinnedStickiesFromLayout(page, added, pageIsOwnerOnly);
    await writeSetting(STICKY_BOARD_KEY, [...preserved, ...fromThisPage].slice(0, 100), auth.user.id);
  });

  await logAudit(auth.user, 'app_settings', keyFor(page), 'OWNER_PAGE_LAYOUT_UPDATED', {
    page,
    hiddenCount: hidden.length,
    addedCount: added.length,
  }).catch(() => {});

  return NextResponse.json({ ok: true, layout });
}
