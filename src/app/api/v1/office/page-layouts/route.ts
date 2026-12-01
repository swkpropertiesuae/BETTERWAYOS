import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { readSetting, writeSetting } from '@/lib/office/store';
import type { PageLayout } from '@/lib/office/types';

/** Owner's per-page section layout: hidden built-in sections and added sections. One row per page. */
const PAGE_RE = /^\/os[\w/\-?=&.]{0,200}$/;
const OWNER_ONLY_PAGES = ['/os/executive', '/os/place', '/os/corner'];
const keyFor = (page: string) => `office:page_layout:${page}`;
const TONES = new Set(['plain', 'green', 'gold', 'note']);

function isOwnerOnlyPage(page: string): boolean {
  const base = page.split('?')[0] ?? page;
  return OWNER_ONLY_PAGES.some((p) => base === p || base.startsWith(`${p}/`));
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
  const body = (await req.json()) as { page?: string; layout?: Partial<PageLayout> };
  const page = String(body.page ?? '');
  if (!PAGE_RE.test(page)) return NextResponse.json({ error: 'Bad page' }, { status: 400 });
  const hidden = (Array.isArray(body.layout?.hidden) ? body.layout!.hidden : []).map((h) => String(h).slice(0, 120)).slice(0, 200);
  const added = (Array.isArray(body.layout?.added) ? body.layout!.added : []).slice(0, 40).map((a) => ({
    id: String(a.id ?? '').replace(/[^\w-]/g, '').slice(0, 40) || `sec_${Date.now()}`,
    title: String(a.title ?? '').slice(0, 120),
    body: String(a.body ?? '').slice(0, 8000),
    position: (a.position === 'top' ? 'top' : 'bottom') as 'top' | 'bottom',
    tone: TONES.has(String(a.tone)) ? a.tone! : 'plain',
  }));
  const layout: PageLayout = { hidden, added };
  await writeSetting(keyFor(page), layout, auth.user.id);
  await logAudit(auth.user, 'app_settings', keyFor(page), 'OWNER_PAGE_LAYOUT_UPDATED', {
    page,
    hiddenCount: hidden.length,
    addedCount: added.length,
  }).catch(() => {});
  return NextResponse.json({ ok: true, layout });
}
