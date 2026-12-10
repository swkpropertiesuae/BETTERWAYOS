import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { createOwnerApproval, logAudit } from '@/lib/auth/approvals';
import { scrubPiiForLlm } from '@/lib/ai/pii-shield';
import { clampString } from '@/lib/security/guards';
import { DOCUMENT_STUDIO_TEMPLATES, type DocumentStudioTemplate } from '@/lib/domain/document-studio-templates';
import { readSetting, withSharedLock, writeSetting } from '@/lib/office/store';

const CUSTOM_TPL_KEY = 'document_studio_custom_templates';

const MORTGAGE_GLOSSARY: Record<string, Record<string, string>> = {
  ar: { 'Pre-Approval': 'الموافقة المبدئية', 'Down Payment': 'الدفعة المقدمة', 'Title Deed': 'سند الملكية', 'Valuation': 'تقييم العقار', 'Zero Broker Fee': 'بدون عمولة وسيط' },
  hi: { 'Pre-Approval': 'प्री-अप्रूवल', 'Down Payment': 'डाउन पेमेंट', 'Title Deed': 'टाइटल डीड', 'Valuation': 'संपत्ति मूल्यांकन', 'Zero Broker Fee': 'शून्य ब्रोकर शुल्क' },
  ur: { 'Pre-Approval': 'پیشگی منظوری', 'Down Payment': 'ابتدائی ادائیگی', 'Title Deed': 'ملکیت کی دستاویز', 'Valuation': 'جائیداد کی قیمت کا اندازہ', 'Zero Broker Fee': 'زیرو بروکر فیس' },
  ru: { 'Pre-Approval': 'Предварительное одобрение', 'Down Payment': 'Первоначальный взнос', 'Title Deed': 'Свидетельство о собственности', 'Valuation': 'Оценка недвижимости', 'Zero Broker Fee': 'Без комиссии брокера' },
  fr: { 'Pre-Approval': 'Pré-approbation', 'Down Payment': 'Apport initial', 'Title Deed': 'Titre de propriété', 'Valuation': 'Évaluation bancaire', 'Zero Broker Fee': 'Zéro frais de courtage' },
  zh: { 'Pre-Approval': '贷款预批', 'Down Payment': '首付款', 'Title Deed': '产权证', 'Valuation': '银行房产评估', 'Zero Broker Fee': '零中介费' },
  tl: { 'Pre-Approval': 'Paunang Pag-apruba', 'Down Payment': 'Paunang Bayad', 'Title Deed': 'Titulo ng Ari-arian', 'Valuation': 'Pagsusuri ng Halaga', 'Zero Broker Fee': 'Walang Bayad sa Broker' },
  ml: { 'Pre-Approval': 'പ്രീ-അപ്രൂവൽ', 'Down Payment': 'ഡൗൺ പേയ്‌മെന്റ്', 'Title Deed': 'ഉടമസ്ഥാവകാശ രേഖ', 'Valuation': 'വസ്തു മൂല്യനിർണ്ണയം', 'Zero Broker Fee': 'സീറോ ബ്രോക്കർ ഫീസ്' },
};

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const db = await getSupabaseAdmin();

  let docsQ = db.from('word_documents').select('*').order('created_at', { ascending: false }).limit(80);
  if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
    docsQ = docsQ.eq('created_by', auth.user.id);
  }

  const [{ data: docs }, { data: templates }, customTemplates] = await Promise.all([
    docsQ,
    db.from('document_templates').select('*').eq('status', 'Active').order('code', { ascending: true }),
    readSetting<DocumentStudioTemplate[]>(CUSTOM_TPL_KEY, []),
  ]);
  const dbTemplates = templates ?? [];
  const customList = Array.isArray(customTemplates) ? customTemplates : [];
  const seen = new Set<string>();
  const mergedTemplates: any[] = [];
  for (const t of [...DOCUMENT_STUDIO_TEMPLATES, ...customList, ...dbTemplates]) {
    if (!t?.code || seen.has(t.code)) continue;
    seen.add(t.code);
    mergedTemplates.push(t);
  }
  return NextResponse.json({ docs: docs ?? [], templates: mergedTemplates });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = await req.json();
    if (body.kind === 'create_template') {
      if (
        auth.user.role !== 'OWNER' &&
        auth.user.role !== 'OFFICE_ADMIN' &&
        auth.user.role !== 'OPERATIONS_MANAGER'
      ) {
        return NextResponse.json(
          { error: 'FORBIDDEN: Only Owners, Office Admin, or Operations Manager can publish shared document templates.' },
          { status: 403 },
        );
      }
      const title = clampString(body.title, 180);
      const bodyTemplate = clampString(body.bodyTemplate || body.bodyText, 40_000);
      if (!title || !bodyTemplate) {
        return NextResponse.json({ error: 'Template title and body are required.' }, { status: 400 });
      }
      const saved = await withSharedLock('document_studio_custom_templates', async () => {
        const existing = await readSetting<DocumentStudioTemplate[]>(CUSTOM_TPL_KEY, []);
        const list = Array.isArray(existing) ? existing : [];
        const existingSameTitle = list.find((t) => t.title.trim().toLowerCase() === title.trim().toLowerCase());
        if (existingSameTitle) {
          const updatedTpl: DocumentStudioTemplate = {
            ...existingSameTitle,
            category: clampString(body.category || existingSameTitle.category || 'Company Ops, DSA & Finance', 80),
            categoryId: (body.categoryId || existingSameTitle.categoryId || 'company_ops_dsa') as DocumentStudioTemplate['categoryId'],
            stageTag: clampString(body.stageTag || existingSameTitle.stageTag || 'Custom Template', 40),
            audience: (body.audience || existingSameTitle.audience || 'Client') as DocumentStudioTemplate['audience'],
            body_template: bodyTemplate,
          };
          const nextList = [updatedTpl, ...list.filter((t) => t.code !== existingSameTitle.code)].slice(0, 60);
          await writeSetting(CUSTOM_TPL_KEY, nextList, auth.user.id);
          return { template: updatedTpl, updated: true as const };
        }
        const code = `BW-CUSTOM-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        const newTpl: DocumentStudioTemplate = {
          id: `custom-${Date.now()}`,
          code,
          title,
          category: clampString(body.category || 'Company Ops, DSA & Finance', 80),
          categoryId: (body.categoryId || 'company_ops_dsa') as DocumentStudioTemplate['categoryId'],
          stageTag: clampString(body.stageTag || 'Custom Template', 40),
          audience: (body.audience || 'Client') as DocumentStudioTemplate['audience'],
          status: 'Active',
          body_template: bodyTemplate,
        };
        await writeSetting(CUSTOM_TPL_KEY, [newTpl, ...list].slice(0, 60), auth.user.id);
        return { template: newTpl, updated: false as const };
      });
      return NextResponse.json(
        { ok: true, template: saved.template, ...(saved.updated ? { updated: true } : {}) },
        { status: saved.updated ? 200 : 201 },
      );
    }
    if (body.kind === 'translate') {
      const lang = clampString(body.targetLang || 'ar', 8).toLowerCase();
      let out = clampString(body.text || '', 20_000);
      const dict = Object.prototype.hasOwnProperty.call(MORTGAGE_GLOSSARY, lang) ? MORTGAGE_GLOSSARY[lang] : {};
      for (const [k, v] of Object.entries(dict)) {
        out = out.replace(new RegExp(k, 'gi'), `${v} (${k})`);
      }
      return NextResponse.json({ ok: true, translated: `[${lang.toUpperCase()} Glossary-Locked]\n${out}` });
    }
    if (body.kind === 'ocr') {
      const text = clampString(body.rawOcrText || '', 40_000);
      const eid = text.match(/784[-\s]?\d{4}[-\s]?\d{7}[-\s]?\d/)?.[0] || 'Not detected';
      const iban = text.match(/AE\d{2}\s?\d{3}\s?\d{4}\s?\d{4}\s?\d{4}\s?\d{4}/i)?.[0] || 'Not detected';
      const salary = text.match(/(?:AED|DHS)\s*([\d,]{4,9})/i)?.[1] || 'Not detected';
      const expiry = text.match(/\b(20\d{2}[-/]\d{2}[-/]\d{2}|\d{2}[-/]\d{2}[-/]20\d{2})\b/)?.[0] || 'Not detected';
      const shielded = scrubPiiForLlm(text);
      return NextResponse.json({
        ok: true,
        extracted: {
          emiratesIdDetected: eid !== 'Not detected',
          ibanDetected: iban !== 'Not detected',
          maskedPreview: shielded.sanitized.slice(0, 260),
          salaryAed: salary,
          expiryDate: expiry,
        },
      });
    }

    const title = clampString(body.title, 200);
    const bodyText = clampString(body.bodyText, 40_000);
    if (!title || !bodyText) {
      return NextResponse.json({ error: 'Document title and bodyText are required.' }, { status: 400 });
    }

    const db = await getSupabaseAdmin();
    const dupSince = new Date(Date.now() - 60_000).toISOString();
    const { data: recentDoc } = await db
      .from('word_documents')
      .select('*')
      .eq('created_by', auth.user.id)
      .eq('title', title)
      .gte('created_at', dupSince)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (recentDoc && String(recentDoc.body_text || '') === bodyText) {
      return NextResponse.json({ ok: true, doc: recentDoc, deduplicated: true }, { status: 200 });
    }

    const dubaiYear = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()).slice(0, 4);
    const code = `DOC-${dubaiYear}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const { data: doc, error } = await db
      .from('word_documents')
      .insert({
        doc_code: code,
        title,
        template_category: clampString(body.category || 'Mortgage Quote', 80),
        locale: body.locale === 'ar' ? 'ar' : 'en',
        body_text: bodyText,
        created_by: auth.user.id,
        seal_status: auth.user.isOwner ? 'Sealed' : 'Pending Seal',
        sealed_by: auth.user.isOwner ? auth.user.id : null,
        sealed_at: auth.user.isOwner ? new Date().toISOString() : null,
      })
      .select('*')
      .single();
    if (error || !doc) throw new Error(error?.message || 'Document create failed');

    if (!auth.user.isOwner) {
      await createOwnerApproval({
        approvalKind: 'CORPORATE_SEAL',
        referenceTable: 'word_documents',
        referenceId: doc.id,
        title: `Corporate Seal Request: ${doc.title} (${code})`,
        summary: `Prepared by ${auth.user.name}. Requires 1-of-2 Owner seal sign-off.`,
        requestedBy: auth.user.id,
      });
    }

    await logAudit(auth.user, 'word_documents', doc.id, 'WORD_DOCUMENT_CREATED', {
      docCode: code,
      sealStatus: doc.seal_status,
    });

    return NextResponse.json({ ok: true, doc }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Utilities error' }, { status: 400 });
  }
}
