import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { deleteSetting, readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import type { CustomModuleDef, CustomModulesStore, CustomModuleTone, ModuleOverride } from '@/lib/office/types';

const STORE_KEY = 'office:custom_modules_v1';
const VALID_TONES = new Set<CustomModuleTone>(['navy', 'champ', 'oasis', 'ocean', 'dune', 'plum']);
const EMPTY_STORE: CustomModulesStore = {
  eyebrow: 'Sections',
  heading: 'All sections',
  modules: [],
  overrides: {},
  order: [],
};

function cleanSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || `module-${Date.now().toString(36)}`
  );
}

function visibleStoreForRole(store: CustomModulesStore, role: string): CustomModulesStore {
  if (role === 'OWNER') return store;
  const hiddenKeys = new Set(store.modules.filter((m) => m.ownerOnly).map((m) => m.key));
  return {
    ...store,
    modules: store.modules.filter((m) => !m.ownerOnly),
    order: store.order.filter((k) => !hiddenKeys.has(k)),
  };
}

/**
 * Lifelong DB storage for God-Level "All sections" customisation:
 * - Add unlimited Owner-defined custom modules (each gets its own full page at /os/custom/<slug>)
 * - Rename, edit description, recolor, hide/restore, or reorder any of the 19 built-in modules or custom modules
 * - Rename the "All sections" heading/eyebrow itself
 * Zero backend business logic imposed — persisted forever across all devices until deleted.
 */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const store = await readSetting<CustomModulesStore>(STORE_KEY, EMPTY_STORE);
  const safeStore: CustomModulesStore = {
    eyebrow: store?.eyebrow || 'Sections',
    heading: store?.heading || 'All sections',
    modules: Array.isArray(store?.modules) ? store.modules : [],
    overrides: store?.overrides && typeof store.overrides === 'object' ? store.overrides : {},
    order: Array.isArray(store?.order) ? store.order : [],
  };
  return NextResponse.json({ store: visibleStoreForRole(safeStore, auth.user.role) });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
    return NextResponse.json({ error: 'Only Owners and Office Admin can customise modules.' }, { status: 403 });
  }
  const isOwner = auth.user.role === 'OWNER';

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action ?? '');

    return await withSharedLock('custom_modules', async () => {
      const cur = await readSetting<CustomModulesStore>(STORE_KEY, EMPTY_STORE);
      const store: CustomModulesStore = {
        eyebrow: cur?.eyebrow || 'Sections',
        heading: cur?.heading || 'All sections',
        modules: Array.isArray(cur?.modules) ? [...cur.modules] : [],
        overrides: cur?.overrides && typeof cur.overrides === 'object' ? { ...cur.overrides } : {},
        order: Array.isArray(cur?.order) ? [...cur.order] : [],
      };
      const now = new Date().toISOString();

      if (action === 'add_module' || action === 'update_module') {
        const label = String(body.label ?? '').trim().slice(0, 80);
        if (!label) return NextResponse.json({ error: 'Module name is required.' }, { status: 400 });
        const blurb = String(body.blurb ?? '').trim().slice(0, 180) || 'Custom Owner workspace with sub-pages, sheets, tables & storage';
        const tone: CustomModuleTone = VALID_TONES.has(String(body.tone) as CustomModuleTone)
          ? (String(body.tone) as CustomModuleTone)
          : 'oasis';
        const iconName = String(body.iconName ?? 'Layers').replace(/[^a-zA-Z0-9]/g, '').slice(0, 32) || 'Layers';
        const ownerOnly = Boolean(body.ownerOnly);
        if (ownerOnly && !isOwner) {
          return NextResponse.json({ error: 'OWNER_ONLY: Only Owners can create or configure Owner-only modules.' }, { status: 403 });
        }

        if (action === 'update_module' && typeof body.key === 'string') {
          const existingMod = store.modules.find((m) => m.key === body.key);
          if (!existingMod) return NextResponse.json({ error: 'Module not found.' }, { status: 404 });
          if (existingMod.ownerOnly && !isOwner) {
            return NextResponse.json({ error: 'OWNER_ONLY: Only Owners can modify Owner-only modules.' }, { status: 403 });
          }
          store.modules = store.modules.map((m) =>
            m.key === body.key ? { ...m, label, blurb, tone, iconName, ownerOnly, updatedAt: now } : m,
          );
        } else {
          const baseSlug = cleanSlug(String(body.slug ?? label));
          let slug = baseSlug;
          let n = 2;
          while (store.modules.some((m) => m.slug === slug)) {
            slug = `${baseSlug}-${n++}`;
          }
          const mod: CustomModuleDef = {
            key: `custom_${slug}`,
            slug,
            label,
            blurb,
            tone,
            iconName,
            ownerOnly,
            createdAt: now,
            updatedAt: now,
          };
          store.modules.push(mod);
          if (!store.order.includes(mod.key)) store.order.push(mod.key);
        }
        await writeSetting(STORE_KEY, store, auth.user.id);
        await logAudit(auth.user, 'app_settings', STORE_KEY, 'CUSTOM_MODULE_SAVED', { action, label }).catch(() => {});
        return NextResponse.json(
          { ok: true, store: visibleStoreForRole(store, auth.user.role) },
          { status: action === 'add_module' ? 201 : 200 },
        );
      }

      if (action === 'delete_module') {
        const key = String(body.key ?? '');
        const targetMod = store.modules.find((m) => m.key === key);
        if (targetMod?.ownerOnly && !isOwner) {
          return NextResponse.json({ error: 'OWNER_ONLY: Only Owners can delete Owner-only modules.' }, { status: 403 });
        }
        store.modules = store.modules.filter((m) => m.key !== key);
        store.order = store.order.filter((k) => k !== key);
        delete store.overrides[key];
        await writeSetting(STORE_KEY, store, auth.user.id);
        if (targetMod?.slug) {
          await deleteSetting(`office:page_layout:/os/custom/${targetMod.slug}`).catch(() => undefined);
        }
        return NextResponse.json({ ok: true, store: visibleStoreForRole(store, auth.user.role) });
      }

      if (action === 'override_module') {
        const key = String(body.key ?? '').trim().slice(0, 80);
        if (!key) return NextResponse.json({ error: 'Module key is required.' }, { status: 400 });
        const targetMod = store.modules.find((m) => m.key === key);
        if ((targetMod?.ownerOnly || key === 'executive' || key === 'place' || key === 'corner') && !isOwner) {
          return NextResponse.json({ error: 'OWNER_ONLY: Only Owners can override Owner-only modules.' }, { status: 403 });
        }
        if (body.reset === true) {
          delete store.overrides[key];
        } else {
          const prev = store.overrides[key] ?? {};
          const nextOv: ModuleOverride = {
            label: typeof body.label === 'string' ? body.label.trim().slice(0, 80) || undefined : prev.label,
            blurb: typeof body.blurb === 'string' ? body.blurb.trim().slice(0, 180) || undefined : prev.blurb,
            tone:
              body.tone && VALID_TONES.has(String(body.tone) as CustomModuleTone)
                ? (String(body.tone) as CustomModuleTone)
                : prev.tone,
            hidden: typeof body.hidden === 'boolean' ? body.hidden : prev.hidden,
          };
          store.overrides[key] = nextOv;
        }
        await writeSetting(STORE_KEY, store, auth.user.id);
        return NextResponse.json({ ok: true, store: visibleStoreForRole(store, auth.user.role) });
      }

      if (action === 'reorder') {
        const order = Array.isArray(body.order)
          ? Array.from(new Set(body.order.filter((k): k is string => typeof k === 'string').map((k) => k.slice(0, 80)))).slice(0, 120)
          : [];
        store.order = order;
        await writeSetting(STORE_KEY, store, auth.user.id);
        return NextResponse.json({ ok: true, store: visibleStoreForRole(store, auth.user.role) });
      }

      if (action === 'rename_header') {
        if (typeof body.eyebrow === 'string') store.eyebrow = body.eyebrow.trim().slice(0, 60) || 'Sections';
        if (typeof body.heading === 'string') store.heading = body.heading.trim().slice(0, 80) || 'All sections';
        await writeSetting(STORE_KEY, store, auth.user.id);
        return NextResponse.json({ ok: true, store: visibleStoreForRole(store, auth.user.role) });
      }

      return NextResponse.json({ error: 'Unknown custom-modules action.' }, { status: 400 });
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Custom modules error' }, { status: 400 });
  }
}
