import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import {
  ADMIN_ROLES,
  NOTE_COLORS,
  type CustomModulesStore,
  type DeptStickyOverride,
  type PinnedStickyBoardItem,
  type StickyBoardState,
} from '@/lib/office/types';

type StickyItem = PinnedStickyBoardItem & { ownerOnly?: boolean };

const STICKY_BOARD_KEY = 'office:sticky_board_pinned';
const STICKY_BOARD_STATE_KEY = 'office:sticky_board_state';
const OWNER_ONLY_PAGES = ['/os/executive', '/os/place', '/os/corner'];
const VALID_COLORS = new Set<string>(NOTE_COLORS);
const VALID_FONTS = new Set(['normal', 'serif', 'mono', 'handwritten']);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const DEFAULT_DEPT_SLOTS = ['dept:sales', 'dept:operations', 'dept:support'];

function safeHex(v: unknown): string | undefined {
  const s = String(v ?? '').trim();
  return HEX_RE.test(s) ? s : undefined;
}

async function readOwnerOnlyCustomSlugs(): Promise<Set<string>> {
  const store = await readSetting<CustomModulesStore | null>('office:custom_modules_v1', null);
  const slugs = new Set<string>();
  for (const m of store?.modules ?? []) {
    if (m.ownerOnly && m.slug) slugs.add(String(m.slug).toLowerCase());
  }
  return slugs;
}

function isOwnerOnlyPagePath(sourcePage: string | undefined, ownerSlugs: Set<string>): boolean {
  const base = String(sourcePage || '').split('?')[0] ?? '';
  if (OWNER_ONLY_PAGES.some((p) => base === p || base.startsWith(`${p}/`))) return true;
  if (base.startsWith('/os/custom/')) {
    const slug = base.slice('/os/custom/'.length).split('/')[0]?.toLowerCase();
    if (slug && ownerSlugs.has(slug)) return true;
  }
  return false;
}

function isOwnerOnlyItem(item: StickyItem, ownerSlugs: Set<string>): boolean {
  return Boolean(item.ownerOnly) || isOwnerOnlyPagePath(item.sourcePage, ownerSlugs);
}

function filterStateForRole(
  state: StickyBoardState & { items: StickyItem[] },
  isOwner: boolean,
  ownerSlugs: Set<string>,
): StickyBoardState {
  if (isOwner) return state;
  const visibleItems = state.items.filter((item) => !isOwnerOnlyItem(item, ownerSlugs));
  const hiddenIds = new Set(
    state.items.filter((item) => isOwnerOnlyItem(item, ownerSlugs)).map((item) => item.id),
  );
  return {
    ...state,
    items: visibleItems,
    slotOrder: state.slotOrder.filter((id) => !hiddenIds.has(id)),
  };
}

async function readFullBoardState(): Promise<StickyBoardState & { items: StickyItem[] }> {
  const [itemsRaw, stateRaw] = await Promise.all([
    readSetting<StickyItem[]>(STICKY_BOARD_KEY, []),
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
  const isOwner = auth.user.role === 'OWNER';
  const [state, ownerSlugs] = await Promise.all([readFullBoardState(), isOwner ? Promise.resolve(new Set<string>()) : readOwnerOnlyCustomSlugs()]);
  const safeState = filterStateForRole(state, isOwner, ownerSlugs);
  return NextResponse.json({ items: safeState.items, state: safeState });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!ADMIN_ROLES.has(auth.user.role)) {
    return NextResponse.json({ error: 'Only Owners and Office Admin can customise the Home sticky board.' }, { status: 403 });
  }
  const isOwner = auth.user.role === 'OWNER';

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
      item?: Partial<StickyItem>;
      id?: string;
      orderIds?: string[];
      slotOrder?: string[];
      deptKey?: string;
      override?: DeptStickyOverride;
      insertBeforeSlotId?: string;
    };

    return await withSharedLock('sticky_board', async () => {
      const [state, ownerSlugs] = await Promise.all([readFullBoardState(), readOwnerOnlyCustomSlugs()]);
      let list = [...state.items];
      let slotOrder = [...state.slotOrder];
      let hiddenDepts = [...state.hiddenDepts];
      const deptOverrides: Record<string, DeptStickyOverride> = { ...(state.deptOverrides ?? {}) };
      const now = new Date().toISOString();

      const saveStateOnly = () =>
        writeSetting(STICKY_BOARD_STATE_KEY, { slotOrder, hiddenDepts, deptOverrides }, auth.user.id);

      const respond = (extra?: Record<string, unknown>) => {
        const safeState = filterStateForRole({ items: list, slotOrder, hiddenDepts, deptOverrides }, isOwner, ownerSlugs);
        return NextResponse.json({ ok: true, ...(extra ?? {}), items: safeState.items, state: safeState });
      };

      if (body.action === 'update_dept' && body.deptKey) {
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
        return respond();
      }

      if (body.action === 'reset_dept' && body.deptKey) {
        delete deptOverrides[String(body.deptKey).slice(0, 40)];
        await saveStateOnly();
        return respond();
      }

      if (body.action === 'remove' && body.id) {
        const target = list.find((x) => x.id === body.id);
        if (target && !isOwner && isOwnerOnlyItem(target, ownerSlugs)) {
          return NextResponse.json({ error: 'OWNER_ONLY: Executive sticky notes cannot be removed by non-Owners.' }, { status: 403 });
        }
        list = list.filter((x) => x.id !== body.id);
        slotOrder = slotOrder.filter((x) => x !== body.id);
        await Promise.all([writeSetting(STICKY_BOARD_KEY, list, auth.user.id), saveStateOnly()]);
        return respond();
      }

      if (body.action === 'reorder' && Array.isArray(body.orderIds)) {
        const byId = new Map(list.map((x) => [x.id, x]));
        const next: StickyItem[] = [];
        for (const id of body.orderIds) {
          const hit = byId.get(id);
          if (hit && (isOwner || !isOwnerOnlyItem(hit, ownerSlugs))) {
            next.push(hit);
            byId.delete(id);
          }
        }
        for (const rem of byId.values()) next.push(rem);
        list = next;
        await writeSetting(STICKY_BOARD_KEY, list, auth.user.id);
        return respond();
      }

      if (body.action === 'reorder_slots' && Array.isArray(body.slotOrder)) {
        const validIds = new Set([...DEFAULT_DEPT_SLOTS, ...list.map((i) => i.id)]);
        const ownerOnlyIds = new Set(list.filter((i) => isOwnerOnlyItem(i, ownerSlugs)).map((i) => i.id));
        const clean = Array.from(
          new Set(
            body.slotOrder.filter(
              (x): x is string => typeof x === 'string' && validIds.has(x) && (isOwner || !ownerOnlyIds.has(x)),
            ),
          ),
        ).slice(0, 120);
        for (const id of validIds) {
          if (!clean.includes(id)) clean.push(id);
        }
        slotOrder = clean;
        await saveStateOnly();
        return respond();
      }

      if (body.action === 'toggle_dept' && body.deptKey) {
        const dk = String(body.deptKey).slice(0, 40);
        hiddenDepts = hiddenDepts.includes(dk) ? hiddenDepts.filter((x) => x !== dk) : [...hiddenDepts, dk];
        await saveStateOnly();
        return respond();
      }

      if (body.action === 'restore_depts') {
        hiddenDepts = [];
        await saveStateOnly();
        return respond();
      }

      const incoming = body.item;
      if (!incoming || (!incoming.title?.trim() && !incoming.body?.trim())) {
        return NextResponse.json({ error: 'Sticky note title or body required.' }, { status: 400 });
      }
      const id = String(incoming.id || `pin_note_${Date.now().toString(36)}`).replace(/[^\w-]/g, '').slice(0, 80);
      const existing = list.find((x) => x.id === id);
      const nextSourcePage = String(incoming.sourcePage || existing?.sourcePage || '/os').slice(0, 120);
      const itemIsOwnerOnly =
        Boolean(existing && isOwnerOnlyItem(existing, ownerSlugs)) ||
        isOwnerOnlyPagePath(nextSourcePage, ownerSlugs) ||
        Boolean(incoming.ownerOnly);

      if (!isOwner && itemIsOwnerOnly) {
        return NextResponse.json({ error: 'OWNER_ONLY: Executive sticky notes cannot be created or edited by non-Owners.' }, { status: 403 });
      }

      const rec: StickyItem = {
        id,
        sourcePage: nextSourcePage,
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
        ...(itemIsOwnerOnly ? { ownerOnly: true } : {}),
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
      return respond({ item: rec });
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Sticky board error' }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!ADMIN_ROLES.has(auth.user.role)) {
    return NextResponse.json({ error: 'Only Owners and Office Admin can delete Home sticky notes.' }, { status: 403 });
  }
  const id = new URL(req.url).searchParams.get('id')?.trim();
  if (!id) return NextResponse.json({ error: 'Missing sticky note id.' }, { status: 400 });
  const isOwner = auth.user.role === 'OWNER';

  return withSharedLock('sticky_board', async () => {
    const [state, ownerSlugs] = await Promise.all([readFullBoardState(), readOwnerOnlyCustomSlugs()]);
    const target = state.items.find((x) => x.id === id);
    if (target && !isOwner && isOwnerOnlyItem(target, ownerSlugs)) {
      return NextResponse.json({ error: 'OWNER_ONLY: Executive sticky notes cannot be removed by non-Owners.' }, { status: 403 });
    }
    const list = state.items.filter((x) => x.id !== id);
    const slotOrder = state.slotOrder.filter((x) => x !== id);
    await Promise.all([
      writeSetting(STICKY_BOARD_KEY, list, auth.user.id),
      writeSetting(
        STICKY_BOARD_STATE_KEY,
        { slotOrder, hiddenDepts: state.hiddenDepts, deptOverrides: state.deptOverrides },
        auth.user.id,
      ),
    ]);
    const safeState = filterStateForRole(
      { items: list, slotOrder, hiddenDepts: state.hiddenDepts, deptOverrides: state.deptOverrides },
      isOwner,
      ownerSlugs,
    );
    return NextResponse.json({ ok: true, items: safeState.items, state: safeState });
  });
}
