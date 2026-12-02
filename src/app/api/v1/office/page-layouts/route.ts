import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { readSetting, writeSetting } from '@/lib/office/store';
import {
  NOTE_COLORS,
  type AddedSection,
  type CustomBlock,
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
const MAX_LAYOUT_BYTES = 1_500_000;

function isOwnerOnlyPage(page: string): boolean {
  const base = page.split('?')[0] ?? page;
  return OWNER_ONLY_PAGES.some((p) => base === p || base.startsWith(`${p}/`));
}

function cleanId(raw: unknown, prefix: string): string {
  const s = String(raw ?? '').replace(/[^\w-]/g, '').slice(0, 60);
  return s || `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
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
            title: String(b.stickyNote.title ?? '').slice(0, 160),
            body: String(b.stickyNote.body ?? '').slice(0, 8000),
            checklist: Array.isArray(b.stickyNote.checklist) ? b.stickyNote.checklist.slice(0, 100) : undefined,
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

function collectPinnedStickiesFromLayout(page: string, added: AddedSection[]): PinnedStickyBoardItem[] {
  const now = new Date().toISOString();
  const found: PinnedStickyBoardItem[] = [];

  for (const sec of added) {
    if (sec.position === 'sticky-board' || sec.pinnedToStickyBoard) {
      found.push({
        id: `pin_sec_${sec.id}`,
        sourcePage: page,
        sourceSectionId: sec.id,
        title: sec.title || 'Sticky Note',
        body: sec.body || '',
        color: sec.stickyColor ?? 'yellow',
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
            checklist: blk.stickyNote.checklist,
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
  if (isOwnerOnlyPage(page) && auth.user.role !== 'OWNER') {
    return NextResponse.json({ error: 'OWNER_ONLY: Page layout restricted.' }, { status: 403 });
  }
  return NextResponse.json({ layout: await readSetting<PageLayout>(keyFor(page), { hidden: [], added: [] }) });
}

export async function PUT(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER') return NextResponse.json({ error: 'Only the Owner can customise pages' }, { status: 403 });

  const rawText = await req.text();
  if (rawText.length > MAX_LAYOUT_BYTES) {
    return NextResponse.json({ error: 'Page layout payload exceeds 1.5 MB limit.' }, { status: 413 });
  }

  const body = JSON.parse(rawText || '{}') as { page?: string; layout?: Partial<PageLayout> };
  const page = String(body.page ?? '');
  if (!PAGE_RE.test(page)) return NextResponse.json({ error: 'Bad page' }, { status: 400 });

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

  const freeStickies = (Array.isArray(body.layout?.freeStickies) ? body.layout!.freeStickies : [])
    .slice(0, 60)
    .map((fs) => ({
      id: cleanId(fs.id, 'fstk'),
      title: String(fs.title ?? '').slice(0, 140),
      body: String(fs.body ?? '').slice(0, 4000),
      color: VALID_COLORS.has(String(fs.color)) ? fs.color : ('yellow' as const),
      xPct: Number.isFinite(Number(fs.xPct)) ? Math.min(82, Math.max(0, Math.round(Number(fs.xPct)))) : 60,
      yPx: Number.isFinite(Number(fs.yPx)) ? Math.min(8000, Math.max(0, Math.round(Number(fs.yPx)))) : 40,
      checklist: Array.isArray(fs.checklist) ? fs.checklist.slice(0, 50) : undefined,
      createdAt: fs.createdAt || now,
      updatedAt: now,
    }));

  const layout: PageLayout = { hidden, added, renamed, freeStickies };
  await writeSetting(keyFor(page), layout, auth.user.id);

  // Sync any sticky notes from this page that were pinned to the Home 3-sticky-note board (preserve office-note pins)
  const existingBoard = await readSetting<PinnedStickyBoardItem[]>(STICKY_BOARD_KEY, []);
  const preserved = existingBoard.filter((item) => item.sourcePage !== page || Boolean(item.sourceOfficeNoteId));
  const fromThisPage = collectPinnedStickiesFromLayout(page, added);
  await writeSetting(STICKY_BOARD_KEY, [...preserved, ...fromThisPage].slice(0, 100), auth.user.id);

  await logAudit(auth.user, 'app_settings', keyFor(page), 'OWNER_PAGE_LAYOUT_UPDATED', {
    page,
    hiddenCount: hidden.length,
    addedCount: added.length,
  }).catch(() => {});

  return NextResponse.json({ ok: true, layout });
}
