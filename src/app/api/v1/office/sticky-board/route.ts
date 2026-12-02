import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { readSetting, writeSetting } from '@/lib/office/store';
import { NOTE_COLORS, type PinnedStickyBoardItem, type StickyBoardState } from '@/lib/office/types';

const STICKY_BOARD_KEY = 'office:sticky_board_pinned';
const STICKY_BOARD_STATE_KEY = 'office:sticky_board_state';
const VALID_COLORS = new Set<string>(NOTE_COLORS);
const DEFAULT_DEPT_SLOTS = ['dept:sales', 'dept:operations', 'dept:support'];

async function readFullBoardState(): Promise<StickyBoardState> {
  const [itemsRaw, stateRaw] = await Promise.all([
    readSetting<PinnedStickyBoardItem[]>(STICKY_BOARD_KEY, []),
    readSetting<Partial<StickyBoardState> | null>(STICKY_BOARD_STATE_KEY, null),
  ]);
  const items = Array.isArray(itemsRaw) ? itemsRaw : [];
  const hiddenDepts = Array.isArray(stateRaw?.hiddenDepts)
    ? stateRaw!.hiddenDepts.filter((x): x is string => typeof x === 'string')
    : [];
  const baseOrder = Array.isArray(stateRaw?.slotOrder) ? stateRaw!.slotOrder : [...DEFAULT_DEPT_SLOTS];
  const mergedOrder = [...baseOrder];
  for (const d of DEFAULT_DEPT_SLOTS) {
    if (!mergedOrder.includes(d)) mergedOrder.push(d);
  }
  for (const item of items) {
    if (!mergedOrder.includes(item.id)) mergedOrder.push(item.id);
  }
  const validIds = new Set([...DEFAULT_DEPT_SLOTS, ...items.map((i) => i.id)]);
  return {
    items,
    slotOrder: mergedOrder.filter((id) => validIds.has(id)),
    hiddenDepts,
  };
}

/**
 * Lifelong DB storage for the Home 3-sticky-note board:
 * - Pinned/moved sticky notes from any page or Office Notes
 * - Unified drag-and-drop slot ordering (reorder, swap, or replace department slots with custom sticky notes!)
 */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const state = await readFullBoardState();
  return NextResponse.json({ items: state.items, state });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  try {
    const body = (await req.json()) as {
      action?: 'upsert' | 'remove' | 'reorder' | 'reorder_slots' | 'replace_dept' | 'restore_depts' | 'toggle_dept';
      item?: Partial<PinnedStickyBoardItem>;
      id?: string;
      orderIds?: string[];
      slotOrder?: string[];
      deptKey?: string;
      insertBeforeSlotId?: string;
    };
    const state = await readFullBoardState();
    let list = [...state.items];
    let slotOrder = [...state.slotOrder];
    let hiddenDepts = [...state.hiddenDepts];
    const now = new Date().toISOString();

    if (body.action === 'remove' && body.id) {
      list = list.filter((x) => x.id !== body.id);
      slotOrder = slotOrder.filter((x) => x !== body.id);
      await Promise.all([
        writeSetting(STICKY_BOARD_KEY, list, auth.user.id),
        writeSetting(STICKY_BOARD_STATE_KEY, { slotOrder, hiddenDepts }, auth.user.id),
      ]);
      return NextResponse.json({ ok: true, items: list, state: { items: list, slotOrder, hiddenDepts } });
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
      list = next;
      await writeSetting(STICKY_BOARD_KEY, list, auth.user.id);
      return NextResponse.json({ ok: true, items: list, state: { items: list, slotOrder, hiddenDepts } });
    }

    if (body.action === 'reorder_slots' && Array.isArray(body.slotOrder)) {
      const clean = body.slotOrder.filter((x): x is string => typeof x === 'string').slice(0, 120);
      slotOrder = clean;
      await writeSetting(STICKY_BOARD_STATE_KEY, { slotOrder, hiddenDepts }, auth.user.id);
      return NextResponse.json({ ok: true, items: list, state: { items: list, slotOrder, hiddenDepts } });
    }

    if (body.action === 'toggle_dept' && body.deptKey) {
      const dk = String(body.deptKey).slice(0, 40);
      hiddenDepts = hiddenDepts.includes(dk) ? hiddenDepts.filter((x) => x !== dk) : [...hiddenDepts, dk];
      await writeSetting(STICKY_BOARD_STATE_KEY, { slotOrder, hiddenDepts }, auth.user.id);
      return NextResponse.json({ ok: true, items: list, state: { items: list, slotOrder, hiddenDepts } });
    }

    if (body.action === 'restore_depts') {
      hiddenDepts = [];
      await writeSetting(STICKY_BOARD_STATE_KEY, { slotOrder, hiddenDepts }, auth.user.id);
      return NextResponse.json({ ok: true, items: list, state: { items: list, slotOrder, hiddenDepts } });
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

    list = existing ? list.map((x) => (x.id === id ? rec : x)) : [...list, rec];

    // If replacing a department slot directly via drag-and-drop replace!
    if (body.action === 'replace_dept' && body.deptKey) {
      const deptSlotId = `dept:${body.deptKey}`;
      if (!hiddenDepts.includes(body.deptKey)) hiddenDepts.push(body.deptKey);
      const pos = slotOrder.indexOf(deptSlotId);
      slotOrder = slotOrder.filter((x) => x !== id);
      if (pos >= 0) slotOrder.splice(pos, 0, id);
      else slotOrder.push(id);
    } else if (!slotOrder.includes(id)) {
      if (body.insertBeforeSlotId && slotOrder.includes(body.insertBeforeSlotId)) {
        slotOrder.splice(slotOrder.indexOf(body.insertBeforeSlotId), 0, id);
      } else {
        slotOrder.push(id);
      }
    }

    await Promise.all([
      writeSetting(STICKY_BOARD_KEY, list.slice(0, 100), auth.user.id),
      writeSetting(STICKY_BOARD_STATE_KEY, { slotOrder, hiddenDepts }, auth.user.id),
    ]);
    return NextResponse.json({ ok: true, item: rec, items: list, state: { items: list, slotOrder, hiddenDepts } });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Sticky board error' }, { status: 400 });
  }
}
