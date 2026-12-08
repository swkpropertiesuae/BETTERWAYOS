import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { readSetting, withSharedLock, writeSetting } from '@/lib/office/store';
import { CUSTOMISABLE_FORMS, PAGE_SCOPES, type CustomField, type FormLayouts } from '@/lib/office/types';

const KEY = 'office:form_layouts';
const TYPES = new Set(['text', 'number', 'date', 'textarea', 'select']);

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  return NextResponse.json({ layouts: await readSetting<FormLayouts>(KEY, {}) });
}

/** Owner & Office Admin only: replace one form's layout `{ form, layout: { fields, hidden } }`. */
export async function PUT(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
    return NextResponse.json({ error: 'Only Owners and Office Admin can customise forms.' }, { status: 403 });
  }
  const body = (await req.json()) as { form?: string; layout?: { fields?: CustomField[]; hidden?: string[] } };
  const form = String(body.form ?? '');
  if (!(form in CUSTOMISABLE_FORMS) && !(form in PAGE_SCOPES) && !/^master:[a-z_]{2,40}$/.test(form)) return NextResponse.json({ error: 'Unknown form' }, { status: 400 });
  const fields = (Array.isArray(body.layout?.fields) ? body.layout!.fields : [])
    .filter((f) => f && typeof f.key === 'string' && typeof f.label === 'string' && TYPES.has(f.type))
    .slice(0, 60)
    .map((f) => ({
      key: f.key.replace(/[^a-z0-9_]/gi, '_').slice(0, 40),
      label: f.label.slice(0, 80),
      type: f.type,
      section: String(f.section || 'Additional details').slice(0, 60),
      options: Array.isArray(f.options) ? f.options.map((o) => String(o).slice(0, 60)).slice(0, 30) : undefined,
    }));
  const hidden = (Array.isArray(body.layout?.hidden) ? body.layout!.hidden : []).map((h) => String(h).slice(0, 40)).slice(0, 80);
  const all = await withSharedLock('form_layouts', async () => {
    const cur = await readSetting<FormLayouts>(KEY, {});
    const next: FormLayouts = { ...cur, [form]: { fields, hidden } };
    await writeSetting(KEY, next, auth.user.id);
    return next;
  });
  await logAudit(auth.user, 'app_settings', KEY, 'OWNER_FORM_LAYOUT_UPDATED', {
    form,
    fieldCount: fields.length,
    hiddenCount: hidden.length,
  }).catch(() => {});
  return NextResponse.json({ ok: true, layouts: all });
}
