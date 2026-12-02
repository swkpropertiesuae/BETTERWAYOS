import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { readSetting, writeSetting } from '@/lib/office/store';
import { NOTE_COLORS, type PinnedStickyBoardItem } from '@/lib/office/types';

const STICKY_BOARD_KEY = 'office:sticky_board_pinned';
const VALID_COLORS = new Set<string>(NOTE_COLORS);

/**
 * Lifelong DB storage for sticky notes moved/pinned into the Home 3-sticky-note board.
 * Works across every device until explicitly deleted or moved back.
 */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const items = await readSetting<PinnedStickyBoardItem[]>(STICKY_BOARD_KEY, []);
  return NextResponse.json({ items: Array.isArray(items) ? items : [] });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  try {
    const body = (await req.json()) as {
      action?: 'upsert' | 'remove' | 'reorder';
      item?: Partial<PinnedStickyBoardItem>;
      id?: string;
      orderIds?: string[];
    };
    const items = await readSetting<PinnedStickyBoardItem[]>(STICKY_BOARD_KEY, []);
    const list = Array.isArray(items) ? [...items] : [];
    const now = new Date().toISOString();

    if (body.action === 'remove' && body.id) {
      const next = list.filter((x) => x.id !== body.id);
      await writeSetting(STICKY_BOARD_KEY, next, auth.user.id);
      return NextResponse.json({ ok: true, items: next });
    }

    if (body.action === 'reorder' && Array.isArray(body.orderIds)) {
      const byId = new Map(list.map((x) => [x.id, x]));
      const next: PinnedStickyBoardItem[] = [];
      for (const id of body.orderIds) {
        const hit = byId.get(id);
        if (hit) {
          next.push(hit);
          byId.delete(id);
        }
      }
      for (const rem of byId.values()) next.push(rem);
      await writeSetting(STICKY_BOARD_KEY, next, auth.user.id);
      return NextResponse.json({ ok: true, items: next });
    }

    const incoming = body.item;
    if (!incoming || (!incoming.title?.trim() && !incoming.body?.trim())) {
      return NextResponse.json({ error: 'Sticky note title or body required.' }, { status: 400 });
    }
    const id = String(incoming.id || `pin_note_${Date.now().toString(36)}`).replace(/[^\w-]/g, '').slice(0, 80);
    const existing = list.find((x) => x.id === id);
    const rec: PinnedStickyBoardItem = {
      id,
      sourcePage: String(incoming.sourcePage || '/os').slice(0, 120),
      sourceSectionId: incoming.sourceSectionId,
      sourceBlockId: incoming.sourceBlockId,
      sourceOfficeNoteId: incoming.sourceOfficeNoteId,
      title: String(incoming.title || 'Sticky Note').slice(0, 160),
      body: String(incoming.body || '').slice(0, 8000),
      color: VALID_COLORS.has(String(incoming.color)) ? (incoming.color as PinnedStickyBoardItem['color']) : 'yellow',
      checklist: Array.isArray(incoming.checklist) ? incoming.checklist.slice(0, 100) : existing?.checklist,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const next = existing ? list.map((x) => (x.id === id ? rec : x)) : [...list, rec];
    await writeSetting(STICKY_BOARD_KEY, next.slice(0, 100), auth.user.id);
    return NextResponse.json({ ok: true, item: rec, items: next });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Sticky board error' }, { status: 400 });
  }
}
