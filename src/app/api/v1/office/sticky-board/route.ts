import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { readSetting, writeSetting } from '@/lib/office/store';
import {
  ADMIN_ROLES,
  NOTE_COLORS,
  type DeptStickyOverride,
  type PinnedStickyBoardItem,
  type StickyBoardState,
} from '@/lib/office/types';

const STICKY_BOARD_KEY = 'office:sticky_board_pinned';
const STICKY_BOARD_STATE_KEY = 'office:sticky_board_state';
const VALID_COLORS = new Set<string>(NOTE_COLORS);
const VALID_FONTS = new Set(['normal', 'serif', 'mono', 'handwritten']);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const DEFAULT_DEPT_SLOTS = ['dept:sales', 'dept:operations', 'dept:support'];

function safeHex(v: unknown): string | undefined {
  const s = String(v ?? '').trim();
  return HEX_RE.test(s) ? s : undefined;
}

async function readFullBoardState(): Promise<StickyBoardState> {
  const [itemsRaw, stateRaw] = await Promise.all([
    readSetting<PinnedStickyBoardItem[]>(STICKY_BOARD_KEY, []),
    readSetting<Partial<StickyBoardState> | null>(STICKY_BOARD_STATE_KEY, null),
  ]);
  const items = Array.isArray(itemsRaw) ? itemsRaw : [];
  const hiddenDepts = Array.isArray(stateRaw?.hiddenDepts)
    ? stateRaw!.hiddenDepts.filter((x): x is string => typeof x === 'string')
    : [];
  const deptOverrides: Record<string, DeptStickyOverride> =
    stateRaw?.deptOverrides && typeof stateRaw.deptOverrides === 'object' && !Array.isArray(stateRaw.deptOverrides)
      ? stateRaw.deptOverrides
      : {};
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
    deptOverrides,
  };
}

/**
 * Lifelong DB storage for the Home 3-sticky-note board:
 * - Pinned/moved sticky notes from any page or Office Notes (fully editable title, body, checklist, tags, colors & fonts)
 * - Department sticky note overrides (editable title, subtitle, colors, KPI labels, inside checklist & tags)
 * - Unified drag-and-drop slot ordering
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
  if (!ADMIN_ROLES.has(auth.user.role)) {
    return NextResponse.json({ error: 'Only Owners and Office Admin can customise the Home sticky board.' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      action?:
        | 'upsert'
        | 'remove'
        | 'reorder'
        | 'reorder_slots'
        | 'replace_dept'
        | 'restore_depts'
        | 'toggle_dept'
        | 'update_dept'
        | 'reset_dept';
      item?: Partial<PinnedStickyBoardItem>;
      id?: string;
      orderIds?: string[];
      slotOrder?: string[];
      deptKey?: string;
      override?: DeptStickyOverride;
      insertBeforeSlotId?: string;
    };
    const state = await readFullBoardState();
    let list = [...state.items];
    let slotOrder = [...state.slotOrder];
    let hiddenDepts = [...state.hiddenDepts];
    const deptOverrides: Record<string, DeptStickyOverride> = { ...(state.deptOverrides ?? {}) };
    const now = new Date().toISOString();

    const saveStateOnly = () =>
      writeSetting(STICKY_BOARD_STATE_KEY, { slotOrder, hiddenDepts, deptOverrides }, auth.user.id);

    if (body.action === 'update_dept' && body.deptKey) {
      if (!ADMIN_ROLES.has(auth.user.role)) {
        return NextResponse.json({ error: 'Only Owners and Office Admin can edit department sticky notes.' }, { status: 403 });
      }
      const dk = String(body.deptKey).slice(0, 40);
      const ov = body.override ?? {};
      deptOverrides[dk] = {
        label: typeof ov.label === 'string' && ov.label.trim() ? ov.label.trim().slice(0, 80) : undefined,
        subtitle: typeof ov.subtitle === 'string' ? ov.subtitle.slice(0, 300) : undefined,
        color: ov.color && VALID_COLORS.has(String(ov.color)) ? ov.color : undefined,
        customBgHex: safeHex(ov.customBgHex),
        customTextHex: safeHex(ov.customTextHex),
        fontStyle: ov.fontStyle && VALID_FONTS.has(String(ov.fontStyle)) ? ov.fontStyle : undefined,
        kpiLabels:
          Array.isArray(ov.kpiLabels) && ov.kpiLabels.length === 3
            ? [
                String(ov.kpiLabels[0] ?? 'Daily').slice(0, 24),
                String(ov.kpiLabels[1] ?? 'Done').slice(0, 24),
                String(ov.kpiLabels[2] ?? 'Closings').slice(0, 24),
              ]
            : undefined,
        checklist: Array.isArray(ov.checklist)
          ? ov.checklist
              .filter((c) => c && typeof c === 'object')
              .slice(0, 60)
              .map((c) => ({
                id: String(c.id || `chk_${Date.now().toString(36)}`).slice(0, 60),
                text: String(c.text ?? '').slice(0, 240),
                done: Boolean(c.done),
              }))
          : undefined,
        tags: Array.isArray(ov.tags)
          ? ov.tags.map((t) => String(t).trim().slice(0, 32)).filter(Boolean).slice(0, 10)
          : undefined,
      };
      await saveStateOnly();
      return NextResponse.json({ ok: true, items: list, state: { items: list, slotOrder, hiddenDepts, deptOverrides } });
    }

    if (body.action === 'reset_dept' && body.deptKey) {
      if (!ADMIN_ROLES.has(auth.user.role)) {
        return NextResponse.json({ error: 'Only Owners and Office Admin can reset department sticky notes.' }, { status: 403 });
      }
      delete deptOverrides[String(body.deptKey).slice(0, 40)];
      await saveStateOnly();
      return NextResponse.json({ ok: true, items: list, state: { items: list, slotOrder, hiddenDepts, deptOverrides } });
    }

    if (body.action === 'remove' && body.id) {
      list = list.filter((x) => x.id !== body.id);
      slotOrder = slotOrder.filter((x) => x !== body.id);
      await Promise.all([writeSetting(STICKY_BOARD_KEY, list, auth.user.id), saveStateOnly()]);
      return NextResponse.json({ ok: true, items: list, state: { items: list, slotOrder, hiddenDepts, deptOverrides } });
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
      return NextResponse.json({ ok: true, items: list, state: { items: list, slotOrder, hiddenDepts, deptOverrides } });
    }

    if (body.action === 'reorder_slots' && Array.isArray(body.slotOrder)) {
      const validIds = new Set([...DEFAULT_DEPT_SLOTS, ...list.map((i) => i.id)]);
      const clean = Array.from(
        new Set(body.slotOrder.filter((x): x is string => typeof x === 'string' && validIds.has(x))),
      ).slice(0, 120);
      for (const id of validIds) {
        if (!clean.includes(id)) clean.push(id);
      }
      slotOrder = clean;
      await saveStateOnly();
      return NextResponse.json({ ok: true, items: list, state: { items: list, slotOrder, hiddenDepts, deptOverrides } });
    }

    if (body.action === 'toggle_dept' && body.deptKey) {
      if (!ADMIN_ROLES.has(auth.user.role)) {
        return NextResponse.json({ error: 'Only Owners and Office Admin can hide department slots.' }, { status: 403 });
      }
      const dk = String(body.deptKey).slice(0, 40);
      hiddenDepts = hiddenDepts.includes(dk) ? hiddenDepts.filter((x) => x !== dk) : [...hiddenDepts, dk];
      await saveStateOnly();
      return NextResponse.json({ ok: true, items: list, state: { items: list, slotOrder, hiddenDepts, deptOverrides } });
    }

    if (body.action === 'restore_depts') {
      if (!ADMIN_ROLES.has(auth.user.role)) {
        return NextResponse.json({ error: 'Only Owners and Office Admin can restore department slots.' }, { status: 403 });
      }
      hiddenDepts = [];
      await saveStateOnly();
      return NextResponse.json({ ok: true, items: list, state: { items: list, slotOrder, hiddenDepts, deptOverrides } });
    }

    const incoming = body.item;
    if (!incoming || (!incoming.title?.trim() && !incoming.body?.trim())) {
      return NextResponse.json({ error: 'Sticky note title or body required.' }, { status: 400 });
    }
    const id = String(incoming.id || `pin_note_${Date.now().toString(36)}`).replace(/[^\w-]/g, '').slice(0, 80);
    const existing = list.find((x) => x.id === id);
    const rec: PinnedStickyBoardItem = {
      id,
      sourcePage: String(incoming.sourcePage || existing?.sourcePage || '/os').slice(0, 120),
      sourceSectionId: incoming.sourceSectionId ?? existing?.sourceSectionId,
      sourceBlockId: incoming.sourceBlockId ?? existing?.sourceBlockId,
      sourceOfficeNoteId: incoming.sourceOfficeNoteId ?? existing?.sourceOfficeNoteId,
      title: String(incoming.title || 'Sticky Note').slice(0, 160),
      body: String(incoming.body || '').slice(0, 8000),
      color: VALID_COLORS.has(String(incoming.color)) ? (incoming.color as PinnedStickyBoardItem['color']) : existing?.color ?? 'yellow',
      customBgHex: incoming.customBgHex !== undefined ? safeHex(incoming.customBgHex) : existing?.customBgHex,
      customTextHex: incoming.customTextHex !== undefined ? safeHex(incoming.customTextHex) : existing?.customTextHex,
      fontStyle:
        incoming.fontStyle && VALID_FONTS.has(String(incoming.fontStyle))
          ? incoming.fontStyle
          : existing?.fontStyle,
      fontSizePx: Number.isFinite(Number(incoming.fontSizePx))
        ? Math.min(22, Math.max(10, Math.round(Number(incoming.fontSizePx))))
        : existing?.fontSizePx,
      checklist: Array.isArray(incoming.checklist) ? incoming.checklist.slice(0, 100) : existing?.checklist,
      tags: Array.isArray(incoming.tags)
        ? incoming.tags.map((t) => String(t).trim().slice(0, 32)).filter(Boolean).slice(0, 10)
        : existing?.tags,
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

    await Promise.all([writeSetting(STICKY_BOARD_KEY, list.slice(0, 100), auth.user.id), saveStateOnly()]);
    return NextResponse.json({ ok: true, item: rec, items: list, state: { items: list, slotOrder, hiddenDepts, deptOverrides } });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Sticky board error' }, { status: 400 });
  }
}
