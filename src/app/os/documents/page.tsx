'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  FilePlus,
  FileText,
  Image as ImageIcon,
  MapPin,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Stamp,
  Users,
  X,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { PageHeader, StatusPill } from '@/components/os/UiKit';
import {
  DEFAULT_LETTERHEAD_PRESETS,
  DOCUMENT_STUDIO_CATEGORIES,
  DOCUMENT_STUDIO_TEMPLATES,
  type DocumentStudioCategoryId,
  type DocumentStudioTemplate,
  type LetterheadAddressPreset,
} from '@/lib/domain/document-studio-templates';
import { extractTemplatePlaceholders, fillTemplateText } from '@/lib/workspace/domain';
import {
  buildBrandedDocumentHtml,
  downloadJpegDocument,
  downloadPngDocument,
  downloadWordDocument,
  printBrandedDocument,
  type ExportDocumentPayload,
} from '@/lib/workspace/exporters';

interface LetterheadState {
  company: string;
  tagline: string;
  address: string;
  footerAddress: string;
  syncFooterAddress: boolean;
  phone: string;
  email: string;
  web: string;
  licence: string;
  trn: string;
  signatoryName: string;
  signatoryTitle: string;
  letterheadStyle: 'emerald-gloss' | 'classic-white' | 'gold-sovereign';
  footerNote: string;
  watermarkText: string;
  showLetterhead: boolean;
  showFooter: boolean;
  showWatermark: boolean;
  showSeal: boolean;
  addressPresets: LetterheadAddressPreset[];
}

const INITIAL_LETTERHEAD: LetterheadState = {
  company: 'BETTERWAY MORTGAGES LLC',
  tagline: 'UAE CBUAE-Aligned Mortgage Advisory · AED 0 Broker Fee',
  address: DEFAULT_LETTERHEAD_PRESETS[0].address,
  footerAddress: DEFAULT_LETTERHEAD_PRESETS[0].address,
  syncFooterAddress: true,
  phone: DEFAULT_LETTERHEAD_PRESETS[0].phone,
  email: 'advisory@betterwaymortgages.com',
  web: 'betterwaymortgages.ae',
  licence: 'DET Licence #1193921 · DUL CC5804',
  trn: '',
  signatoryName: 'Warda Kapadia',
  signatoryTitle: 'Founder & Managing Director',
  letterheadStyle: 'emerald-gloss',
  footerNote:
    'Betterway Mortgages LLC · UAE Mortgage Advisory · AED 0 Client Broker Fee · Subject to CBUAE regulations & PDPL confidentiality.',
  watermarkText: 'BETTERWAY MORTGAGES LLC',
  showLetterhead: true,
  showFooter: true,
  showWatermark: true,
  showSeal: true,
  addressPresets: DEFAULT_LETTERHEAD_PRESETS,
};

function todayDubaiIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
}

export default function DocumentStudioPage() {
  const { user, canCustomise, toast } = useOs();

  const [templates, setTemplates] = useState<DocumentStudioTemplate[]>(DOCUMENT_STUDIO_TEMPLATES);
  const [savedDocs, setSavedDocs] = useState<any[]>([]);
  const [caseLogins, setCaseLogins] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);

  const [activeCategory, setActiveCategory] = useState<'all' | DocumentStudioCategoryId>('all');
  const [searchQ, setSearchQ] = useState('');
  const [selectedTpl, setSelectedTpl] = useState<DocumentStudioTemplate>(DOCUMENT_STUDIO_TEMPLATES[0]);
  const [docTitle, setDocTitle] = useState(DOCUMENT_STUDIO_TEMPLATES[0].title);
  const [rawTemplate, setRawTemplate] = useState(DOCUMENT_STUDIO_TEMPLATES[0].body_template);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [workspaceMode, setWorkspaceMode] = useState<'form' | 'editor' | 'preview' | 'signature'>('form');

  // Letterhead & Editable Footer Address Studio state
  const [lh, setLh] = useState<LetterheadState>(INITIAL_LETTERHEAD);
  const [letterheadOpen, setLetterheadOpen] = useState(true);
  const [savingLh, setSavingLh] = useState(false);
  const [newBranchLabel, setNewBranchLabel] = useState('');
  const [newBranchAddress, setNewBranchAddress] = useState('');

  // Custom Template Modal
  const [newTplOpen, setNewTplOpen] = useState(false);
  const [newTplTitle, setNewTplTitle] = useState('');
  const [newTplCat, setNewTplCat] = useState<DocumentStudioCategoryId>('company_ops_dsa');
  const [newTplBody, setNewTplBody] = useState(
    'DATE: [Document_Date]\nTO: [Recipient_Name]\n\nSUBJECT: [Subject_Line]\n\nDear [Recipient_Name],\n\n[Document_Body]\n\nSincerely,\nBetterway Mortgages LLC',
  );
  const [savingDoc, setSavingDoc] = useState(false);
  const [copied, setCopied] = useState(false);

  // Digital Signature Pad state
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [typedSignature, setTypedSignature] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [wsRes, lhRes, clRes, crmRes] = await Promise.all([
        fetch('/api/v1/utilities/word-studio', { cache: 'no-store' }),
        fetch('/api/v1/office/letterhead', { cache: 'no-store' }),
        fetch('/api/v1/case-logins', { cache: 'no-store' }).catch(() => null),
        fetch('/api/v1/crm/leads', { cache: 'no-store' }).catch(() => null),
      ]);
      if (wsRes.ok) {
        const ws = await wsRes.json();
        const merged = (ws.templates ?? []) as DocumentStudioTemplate[];
        if (merged.length > 0) setTemplates(merged);
        setSavedDocs(ws.docs ?? []);
      }
      if (lhRes.ok) {
        const lhd = await lhRes.json();
        if (lhd.letterhead) {
          const s = lhd.letterhead;
          setLh((prev) => ({
            ...prev,
            company: s.company || prev.company,
            tagline: s.tagline || prev.tagline,
            address: s.address || prev.address,
            footerAddress: s.footerAddress || s.address || prev.footerAddress,
            syncFooterAddress: !s.footerAddress || s.footerAddress === s.address,
            phone: s.phone || prev.phone,
            email: s.email || prev.email,
            web: s.web || prev.web,
            licence: s.licence || prev.licence,
            trn: s.trn || '',
            signatoryName: s.signatoryName || prev.signatoryName,
            signatoryTitle: s.signatoryTitle || prev.signatoryTitle,
            letterheadStyle: s.letterheadStyle || prev.letterheadStyle,
            footerNote: s.footerNote || prev.footerNote,
            watermarkText: s.watermarkText || prev.watermarkText,
            addressPresets:
              Array.isArray(s.addressPresets) && s.addressPresets.length > 0 ? s.addressPresets : prev.addressPresets,
          }));
        }
      }
      if (clRes?.ok) {
        const cl = await clRes.json();
        setCaseLogins(cl.caseLogins ?? cl.items ?? []);
      }
      if (crmRes?.ok) {
        const cr = await crmRes.json();
        setLeads(cr.leads ?? []);
      }
    } catch {
      /* ignore offline fallback */
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectTemplate = (tpl: DocumentStudioTemplate) => {
    setSelectedTpl(tpl);
    setDocTitle(tpl.title);
    setRawTemplate(tpl.body_template);
    const today = todayDubaiIso();
    const extracted = extractTemplatePlaceholders(tpl.body_template);
    const defaults: Record<string, string> = {};
    for (const f of extracted) {
      if (/date/i.test(f.token)) defaults[f.token] = today;
      if (/advisor_name/i.test(f.token) && user?.name) defaults[f.token] = user.name;
      if (/advisor_email/i.test(f.token) && user?.email) defaults[f.token] = user.email;
    }
    setFieldValues(defaults);
  };

  // Auto-fill placeholders from any active Case Login or CRM Lead
  const autoFillFromCaseLogin = (cl: any) => {
    if (!cl) return;
    const main = cl.mainApplicant ?? {};
    const co = cl.coBorrower ?? {};
    const prop = cl.propertyDetails ?? {};
    const primaryBank =
      (Array.isArray(cl.bankLogins) && cl.bankLogins[0]?.bankName) ||
      (Array.isArray(prop.preferredBanks) && prop.preferredBanks[0]) ||
      cl.targetBank ||
      'Emirates NBD';
    const propValue = prop.propertyValueAed ?? cl.propertyValueAed;
    const reqLoan = prop.requestedLoanAed ?? cl.loanAmountAed;
    const today = todayDubaiIso();
    const map: Record<string, string> = {
      Case_Ref_ID: cl.refId || '',
      Applicant_Full_Name: main.fullName || '',
      Co_Borrower_Full_Name: co.fullName || '',
      Official_Email_ID: main.workEmail || main.personalEmail || '',
      Co_Borrower_Work_Email: co.workEmail || co.personalEmail || '',
      Applicant_Mobile_No: main.phone || '',
      Applicant_ID_No: main.emiratesId || main.passportNo || '',
      Co_Borrower_ID_No: co.emiratesId || co.passportNo || '',
      Co_Borrower_Relationship: co.relationshipToMain || cl.coBorrowerRelationship || '',
      Employer_Company_Name: main.employerOrCompanyName || '',
      Employer_Or_Company: main.employerOrCompanyName || '',
      Nationality: main.nationality || '',
      Applicant_Age: main.ageYears ? String(main.ageYears) : '',
      Property_Community: prop.community || cl.propertyCommunity || '',
      Property_Value_AED: propValue ? Number(propValue).toLocaleString('en-US') : '',
      Requested_Loan_AED: reqLoan ? Number(reqLoan).toLocaleString('en-US') : '',
      Approved_Loan_AED: reqLoan ? Number(reqLoan).toLocaleString('en-US') : '',
      Bank_Name: primaryBank,
      Monthly_Salary_AED: main.monthlyIncomeAed ? Number(main.monthlyIncomeAed).toLocaleString('en-US') : '',
      Combined_Monthly_Income_AED: String(
        (Number(main.monthlyIncomeAed || 0) + Number(co.monthlyIncomeAed || 0)).toLocaleString('en-US'),
      ),
      Annual_CTO_AED: main.annualTurnover12mAed ? Number(main.annualTurnover12mAed).toLocaleString('en-US') : '',
      Company_Share_Pct: main.companySharePct ? String(main.companySharePct) : '',
      Temp_Password: cl.clientPortal?.tempPasswordIssuedOnce || cl.portalTempPassword || '(Issued on Case Login)',
      Advisor_Name: cl.createdByName || user?.name || '',
      Advisor_Email: user?.email || 'advisory@betterwaymortgages.com',
      Mandate_Date: today,
      Login_Date: today,
      Consent_Date: today,
      Submission_Date: today,
      Proposal_Date: today,
    };
    setFieldValues((prev) => ({ ...prev, ...map }));
    toast(`Auto-filled fields from Case Login ${cl.refId} (${main.fullName || 'Client'})`);
  };

  const autoFillFromLead = (lead: any) => {
    if (!lead) return;
    const today = todayDubaiIso();
    const fullName = lead.contact_name || lead.full_name || lead.name || '';
    const phone = lead.contact_phone || lead.phone || '';
    const email = lead.contact_email || lead.email || '';
    const propVal = lead.property_price_aed ?? lead.property_value_aed;
    const reqLoan = lead.requested_loan_aed ?? lead.loan_amount_aed;
    setFieldValues((prev) => ({
      ...prev,
      Applicant_Full_Name: fullName,
      Applicant_Mobile_No: phone,
      Official_Email_ID: email,
      Property_Community: lead.community || lead.property_type || '',
      Property_Value_AED: propVal ? Number(propVal).toLocaleString('en-US') : '',
      Requested_Loan_AED: reqLoan ? Number(reqLoan).toLocaleString('en-US') : '',
      Monthly_Salary_AED: lead.monthly_income_aed ? Number(lead.monthly_income_aed).toLocaleString('en-US') : '',
      Advisor_Name: user?.name || '',
      Mandate_Date: today,
      Proposal_Date: today,
    }));
    toast(`Auto-filled fields from ${fullName || 'Lead'}`);
  };

  const filteredTemplates = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return templates.filter((t) => {
      const catMatch =
        activeCategory === 'all' ||
        t.categoryId === activeCategory ||
        t.category?.toLowerCase().includes(activeCategory.replace(/_/g, ' '));
      if (!catMatch) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        (t.category || '').toLowerCase().includes(q) ||
        (t.stageTag || '').toLowerCase().includes(q)
      );
    });
  }, [templates, activeCategory, searchQ]);

  const fields = useMemo(() => extractTemplatePlaceholders(rawTemplate), [rawTemplate]);
  const renderedBody = useMemo(() => fillTemplateText(rawTemplate, fieldValues), [rawTemplate, fieldValues]);

  const resolvedFooterAddress = lh.syncFooterAddress ? lh.address : lh.footerAddress;

  const exportPayload: ExportDocumentPayload = useMemo(
    () => ({
      filename: `${selectedTpl.code}_${docTitle.slice(0, 36).replace(/[^A-Za-z0-9]+/g, '_')}`,
      badge: `${selectedTpl.stageTag || 'OFFICIAL DOCUMENT'} · ${selectedTpl.code}`,
      title: docTitle,
      subtitle: `${selectedTpl.category} · Prepared by ${user?.name || 'Betterway Mortgages LLC'}`,
      bodyText: renderedBody,
      sealedBy: lh.showSeal ? (user?.isOwner ? user.name : lh.signatoryName || 'Managing Director') : undefined,
      branding: {
        showLetterhead: lh.showLetterhead,
        showFooter: lh.showFooter,
        showWatermark: lh.showWatermark,
        showSeal: lh.showSeal,
        companyName: lh.company,
        companyTagline: lh.tagline,
        companyAddress: lh.address,
        footerAddress: resolvedFooterAddress,
        companyContact: `${lh.phone} · ${lh.email}`,
        companyWeb: lh.web,
        detLicence: lh.licence,
        trn: lh.trn,
        signatoryName: lh.signatoryName,
        signatoryTitle: lh.signatoryTitle,
        signatureDataUrl: signatureDataUrl || undefined,
        letterheadStyle: lh.letterheadStyle,
        footerNote: lh.footerNote,
        watermarkText: lh.watermarkText,
        bypassPreview: true,
      },
    }),
    [selectedTpl, docTitle, renderedBody, user, lh, resolvedFooterAddress, signatureDataUrl],
  );

  const livePreviewHtml = useMemo(() => buildBrandedDocumentHtml(exportPayload), [exportPayload]);

  const saveCompanyLetterhead = async () => {
    setSavingLh(true);
    try {
      const res = await fetch('/api/v1/office/letterhead', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          letterhead: {
            company: lh.company,
            tagline: lh.tagline,
            address: lh.address,
            footerAddress: resolvedFooterAddress,
            phone: lh.phone,
            email: lh.email,
            web: lh.web,
            licence: lh.licence,
            trn: lh.trn,
            signatoryName: lh.signatoryName,
            signatoryTitle: lh.signatoryTitle,
            letterheadStyle: lh.letterheadStyle,
            footerNote: lh.footerNote,
            watermarkText: lh.watermarkText,
            addressPresets: lh.addressPresets,
          },
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(out.error || 'Could not save default letterhead', 'err');
        return;
      }
      toast('Company letterhead & address saved across all devices.');
    } catch {
      toast('Network error while saving company letterhead.', 'err');
    } finally {
      setSavingLh(false);
    }
  };

  const addBranchPreset = () => {
    if (!newBranchLabel.trim() || !newBranchAddress.trim()) return;
    const preset: LetterheadAddressPreset = {
      id: `branch-${Date.now()}`,
      label: newBranchLabel.trim(),
      address: newBranchAddress.trim(),
      phone: lh.phone,
    };
    setLh((p) => ({
      ...p,
      address: preset.address,
      footerAddress: p.syncFooterAddress ? preset.address : p.footerAddress,
      addressPresets: [...p.addressPresets, preset],
    }));
    setNewBranchLabel('');
    setNewBranchAddress('');
    toast(`Added & selected branch address "${preset.label}".`);
  };

  const saveDocumentRecord = async () => {
    setSavingDoc(true);
    try {
      const res = await fetch('/api/v1/utilities/word-studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: docTitle,
          category: selectedTpl.category,
          bodyText: renderedBody,
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(out.error || 'Failed to archive document', 'err');
        return;
      }
      toast(
        out.doc.seal_status === 'Sealed'
          ? `Archived & Owner-Sealed (${out.doc.doc_code})!`
          : `Archived (${out.doc.doc_code}) — queued for Owner Corporate Seal.`,
      );
      await loadAll();
    } catch {
      toast('Network error while archiving document.', 'err');
    } finally {
      setSavingDoc(false);
    }
  };

  const saveCustomTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTplTitle.trim() || !newTplBody.trim()) return;
    const catMeta = DOCUMENT_STUDIO_CATEGORIES.find((c) => c.id === newTplCat);
    try {
      const res = await fetch('/api/v1/utilities/word-studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'create_template',
          title: newTplTitle.trim(),
          categoryId: newTplCat,
          category: catMeta?.label || 'Company Ops, DSA & Finance',
          stageTag: 'Custom Studio Template',
          bodyTemplate: newTplBody,
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(out.error || 'Could not create custom template', 'err');
        return;
      }
      toast(`Created custom template ${out.template.code}`);
      setNewTplOpen(false);
      setNewTplTitle('');
      await loadAll();
      selectTemplate(out.template);
    } catch {
      toast('Network error while saving custom template.', 'err');
    }
  };

  // Signature pad helpers
  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width ? canvas.width / rect.width : 1;
    const scaleY = rect.height ? canvas.height / rect.height : 1;
    ctx.strokeStyle = '#063d30';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
  };
  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width ? canvas.width / rect.width : 1;
    const scaleY = rect.height ? canvas.height / rect.height : 1;
    ctx.lineTo((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
    ctx.stroke();
  };
  const endDraw = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = sigCanvasRef.current;
    if (canvas) setSignatureDataUrl(canvas.toDataURL('image/png'));
  };
  const clearSignature = () => {
    const canvas = sigCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSignatureDataUrl('');
  };
  const renderTypedSignature = () => {
    if (!typedSignature.trim()) return;
    const c = document.createElement('canvas');
    c.width = 420;
    c.height = 120;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#063d30';
    ctx.font = 'italic 44px "Iowan Old Style", "Palatino Linotype", Georgia, serif';
    ctx.fillText(typedSignature.trim(), 16, 76);
    setSignatureDataUrl(c.toDataURL('image/png'));
    toast('Typed signatory stamp applied to document.');
  };

  return (
    <div className="space-y-5 pb-10">
      <PageHeader
        eyebrow="Betterway Corporate Document Studio · 40+ Official Templates · 7 Departments"
        title="Corporate Document"
        accent="Studio"
        subtitle="Draft, auto-fill from CRM & Case Logins, customize corporate letterhead & branch/footer address, add digital signature, and export to A4 PDF, Word, PNG or JPEG for every mortgage stage & company operation."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLetterheadOpen((v) => !v)}
              className="bw-btn bw-btn-outline"
            >
              <MapPin size={14} className="text-[var(--bw-primary)]" />
              {letterheadOpen ? 'Hide Letterhead & Address' : 'Edit Letterhead & Address'}
            </button>
            <button
              type="button"
              onClick={() => setNewTplOpen(true)}
              className="bw-btn bw-btn-obsidian"
            >
              <FilePlus size={14} /> New Template
            </button>
          </div>
        }
      />

      {/* ==================== EDITABLE CORPORATE LETTERHEAD & FOOTER ADDRESS STUDIO ==================== */}
      {letterheadOpen && (
        <section className="bw-card overflow-hidden" aria-label="Editable Corporate Letterhead and Footer Address">
          <div className="px-5 py-3.5 bg-[linear-gradient(166deg,rgba(255,255,255,0.10),transparent_48%),linear-gradient(135deg,#042c22_0%,#074637_52%,#0b5c48_100%)] text-white flex flex-wrap items-center justify-between gap-3 border-b border-[#d7b158]/35">
            <div className="flex items-center gap-2.5">
              <Building2 size={16} className="text-[#ecd9a2]" />
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#ecd9a2]">
                  Corporate Letterhead, Header &amp; Footer Address Control
                </div>
                <div className="text-[12.5px] font-semibold text-white">
                  Switch branch office address or enter any custom address — updates header &amp; footer live on every export.
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canCustomise && (
                <button
                  type="button"
                  onClick={() => void saveCompanyLetterhead()}
                  disabled={savingLh}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#d7b158] hover:bg-[#ecd9a2] text-[#042c22] px-3.5 py-1.5 text-[11.5px] font-extrabold transition cursor-pointer"
                >
                  <Save size={13} /> {savingLh ? 'Saving…' : 'Save as Company Default'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setLetterheadOpen(false)}
                className="rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-[11px] font-bold text-white cursor-pointer"
              >
                Collapse
              </button>
            </div>
          </div>

          <div className="p-5 space-y-4">
            {/* Quick Branch Address Presets */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--bw-muted)]">
                Quick Office Branch Address Switcher
              </div>
              <div className="flex flex-wrap gap-2">
                {lh.addressPresets.map((preset) => {
                  const active = lh.address === preset.address;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setLh((p) => ({
                          ...p,
                          address: preset.address,
                          phone: preset.phone || p.phone,
                          footerAddress: p.syncFooterAddress ? preset.address : p.footerAddress,
                        }))
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold border transition cursor-pointer ${
                        active
                          ? 'bg-[#063d30] text-[#ecd9a2] border-[#d7b158]'
                          : 'bg-[var(--bw-soft)] text-[var(--bw-ink)] border-[var(--bw-line-strong)] hover:border-[var(--bw-primary)]'
                      }`}
                    >
                      <MapPin size={12} /> {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Editable Letterhead & Footer Address Fields */}
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 text-xs">
              <label className="space-y-1 md:col-span-2">
                <span className="font-bold text-[var(--bw-ink)]">Header Office Address (Editable)</span>
                <input
                  value={lh.address}
                  onChange={(e) =>
                    setLh((p) => ({
                      ...p,
                      address: e.target.value,
                      footerAddress: p.syncFooterAddress ? e.target.value : p.footerAddress,
                    }))
                  }
                  className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
                  placeholder="Enter office address for document letterhead..."
                />
              </label>

              <label className="space-y-1 md:col-span-2">
                <span className="flex items-center justify-between font-bold text-[var(--bw-ink)]">
                  <span>Footer Address (Editable)</span>
                  <span className="inline-flex items-center gap-1.5 font-normal text-[11px] text-[var(--bw-muted)]">
                    <input
                      type="checkbox"
                      checked={lh.syncFooterAddress}
                      onChange={(e) =>
                        setLh((p) => ({
                          ...p,
                          syncFooterAddress: e.target.checked,
                          footerAddress: e.target.checked ? p.address : p.footerAddress,
                        }))
                      }
                    />
                    Same as header
                  </span>
                </span>
                <input
                  value={resolvedFooterAddress}
                  disabled={lh.syncFooterAddress}
                  onChange={(e) => setLh((p) => ({ ...p, footerAddress: e.target.value }))}
                  className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs disabled:opacity-60"
                  placeholder="Custom footer branch / correspondence address..."
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[var(--bw-ink)]">Company Legal Name</span>
                <input
                  value={lh.company}
                  onChange={(e) => setLh((p) => ({ ...p, company: e.target.value }))}
                  className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[var(--bw-ink)]">Phone &amp; Desk Contact</span>
                <input
                  value={lh.phone}
                  onChange={(e) => setLh((p) => ({ ...p, phone: e.target.value }))}
                  className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[var(--bw-ink)]">Official Email</span>
                <input
                  value={lh.email}
                  onChange={(e) => setLh((p) => ({ ...p, email: e.target.value }))}
                  className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[var(--bw-ink)]">DET Licence / DUL</span>
                <input
                  value={lh.licence}
                  onChange={(e) => setLh((p) => ({ ...p, licence: e.target.value }))}
                  className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[var(--bw-ink)]">UAE VAT TRN (Optional)</span>
                <input
                  value={lh.trn}
                  onChange={(e) => setLh((p) => ({ ...p, trn: e.target.value }))}
                  placeholder="e.g. 1004XXXXXXXXX003"
                  className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[var(--bw-ink)]">Authorised Signatory</span>
                <input
                  value={lh.signatoryName}
                  onChange={(e) => setLh((p) => ({ ...p, signatoryName: e.target.value }))}
                  className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[var(--bw-ink)]">Signatory Title</span>
                <input
                  value={lh.signatoryTitle}
                  onChange={(e) => setLh((p) => ({ ...p, signatoryTitle: e.target.value }))}
                  className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[var(--bw-ink)]">Letterhead Theme</span>
                <select
                  value={lh.letterheadStyle}
                  onChange={(e) =>
                    setLh((p) => ({
                      ...p,
                      letterheadStyle: e.target.value as LetterheadState['letterheadStyle'],
                    }))
                  }
                  className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs font-semibold"
                >
                  <option value="emerald-gloss">Glossy Institutional Emerald (Flagship)</option>
                  <option value="classic-white">Classic Executive White (Print-Light)</option>
                  <option value="gold-sovereign">Sovereign Champagne Gold</option>
                </select>
              </label>
            </div>

            {/* Footer Legal Line + Toggles + Add New Branch Address */}
            <div className="grid gap-3 lg:grid-cols-12 items-end pt-2 border-t border-[var(--bw-line)] text-xs">
              <label className="space-y-1 lg:col-span-5">
                <span className="font-bold text-[var(--bw-ink)]">Footer Legal &amp; Regulatory Line</span>
                <input
                  value={lh.footerNote}
                  onChange={(e) => setLh((p) => ({ ...p, footerNote: e.target.value }))}
                  className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
                />
              </label>

              <div className="lg:col-span-4 flex flex-wrap gap-2 items-center">
                <input
                  value={newBranchLabel}
                  onChange={(e) => setNewBranchLabel(e.target.value)}
                  placeholder="New branch label"
                  className="h-9 flex-1 min-w-[110px] rounded-xl border border-[var(--bw-line-strong)] px-2.5 text-xs"
                />
                <input
                  value={newBranchAddress}
                  onChange={(e) => setNewBranchAddress(e.target.value)}
                  placeholder="New branch address..."
                  className="h-9 flex-[1.5] min-w-[140px] rounded-xl border border-[var(--bw-line-strong)] px-2.5 text-xs"
                />
                <button
                  type="button"
                  onClick={addBranchPreset}
                  className="h-9 px-3 rounded-xl bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] border border-[var(--bw-primary-line)] font-bold hover:bg-[var(--bw-primary)] hover:text-white transition cursor-pointer"
                >
                  <Plus size={14} />
                </button>
              </div>

              <div className="lg:col-span-3 flex flex-wrap gap-2 justify-end">
                {(
                  [
                    ['showLetterhead', 'Header'],
                    ['showFooter', 'Footer'],
                    ['showWatermark', 'Watermark'],
                    ['showSeal', 'Seal'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={lh[key]}
                      onChange={(e) => setLh((p) => ({ ...p, [key]: e.target.checked }))}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ==================== 7-STAGE / DEPARTMENT FILTER STRIP ==================== */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveCategory('all')}
          className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition cursor-pointer ${
            activeCategory === 'all'
              ? 'bg-[#063d30] text-[#ecd9a2] border-[#d7b158]'
              : 'bg-[var(--bw-card)] text-[var(--bw-body)] border-[var(--bw-line)] hover:border-[var(--bw-primary)]'
          }`}
        >
          All Documents ({templates.length})
        </button>
        {DOCUMENT_STUDIO_CATEGORIES.map((cat) => {
          const count = templates.filter((t) => t.categoryId === cat.id).length;
          const active = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition cursor-pointer ${
                active
                  ? 'bg-[#063d30] text-[#ecd9a2] border-[#d7b158]'
                  : 'bg-[var(--bw-card)] text-[var(--bw-body)] border-[var(--bw-line)] hover:border-[var(--bw-primary)]'
              }`}
            >
              <span className="font-mono-num opacity-75 mr-1">{cat.num}</span>
              {cat.label} ({count})
            </button>
          );
        })}
      </div>

      {/* ==================== MAIN SPLIT WORKSPACE (LEFT TEMPLATE BROWSER + RIGHT LIVE STUDIO) ==================== */}
      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* Left: Template Catalog Browser */}
        <aside className="lg:col-span-4 bw-card p-4 space-y-3">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search 40+ templates (NOC, FOL, HR, VAT, KYC...)"
              className="h-9 w-full rounded-xl border border-[var(--bw-line-strong)] pl-9 pr-3 text-xs"
            />
          </div>

          <div className="max-h-[680px] overflow-y-auto space-y-1.5 pr-1">
            {filteredTemplates.map((tpl) => {
              const selected = tpl.code === selectedTpl.code;
              return (
                <button
                  key={tpl.code}
                  type="button"
                  onClick={() => selectTemplate(tpl)}
                  className={`w-full text-left rounded-xl p-3 border transition cursor-pointer ${
                    selected
                      ? 'bg-[linear-gradient(135deg,#053529,#0b5c48)] text-white border-[#d7b158] shadow-md'
                      : 'bg-[var(--bw-soft)]/70 hover:bg-[var(--bw-card)] border-[var(--bw-line)] text-[var(--bw-ink)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-mono-num text-[10px] font-bold uppercase tracking-wider ${
                        selected ? 'text-[#ecd9a2]' : 'text-[var(--bw-primary)]'
                      }`}
                    >
                      {tpl.code}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                        selected ? 'bg-white/15 text-white' : 'bg-[var(--bw-card)] text-[var(--bw-muted)] border border-[var(--bw-line)]'
                      }`}
                    >
                      {tpl.audience || 'Official'}
                    </span>
                  </div>
                  <div className="mt-1 text-[12.5px] font-bold leading-snug">{tpl.title}</div>
                  <div className={`mt-0.5 text-[10.5px] ${selected ? 'text-emerald-100/80' : 'text-[var(--bw-muted)]'}`}>
                    {tpl.stageTag || tpl.category}
                  </div>
                </button>
              );
            })}
            {filteredTemplates.length === 0 && (
              <div className="py-8 text-center text-xs text-[var(--bw-muted)]">
                No templates match &ldquo;{searchQ}&rdquo;.
              </div>
            )}
          </div>
        </aside>

        {/* Right: Active Document Workbench */}
        <section className="lg:col-span-8 bw-card p-5 space-y-4">
          {/* Top Document Bar + CRM / Case Login 1-Click Auto-Fill */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--bw-line)]">
            <div className="flex-1 min-w-[260px] space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill label={selectedTpl.code} tone="navy" />
                <StatusPill label={selectedTpl.stageTag || selectedTpl.category} tone="emerald" />
              </div>
              <input
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                aria-label="Document title"
                className="w-full font-display text-lg font-bold text-[var(--bw-ink)] bg-transparent border-b border-transparent hover:border-[var(--bw-line-strong)] focus:border-[var(--bw-primary)] py-0.5 outline-none"
              />
            </div>

            {/* Live CRM / Case Login Auto-Fill Selector */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {caseLogins.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    const found = caseLogins.find((c) => c.id === val || c.refId === val);
                    if (found) autoFillFromCaseLogin(found);
                  }}
                  className="h-9 rounded-xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold-tint)] px-3 text-xs font-bold text-[var(--bw-gold-deep)]"
                >
                  <option value="">Auto-fill from Case Login…</option>
                  {caseLogins.map((c) => (
                    <option key={c.id || c.refId} value={c.id || c.refId}>
                      {c.refId} · {c.mainApplicant?.fullName || 'Client'}
                    </option>
                  ))}
                </select>
              )}
              {leads.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    const found = leads.find((l) => String(l.id) === val);
                    if (found) autoFillFromLead(found);
                  }}
                  className="h-9 rounded-xl border border-[var(--bw-primary-line)] bg-[var(--bw-card)] px-3 text-xs font-bold text-[var(--bw-primary-ink)]"
                >
                  <option value="">Auto-fill from Lead…</option>
                  {leads.slice(0, 25).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.contact_name || l.full_name || l.name || l.reference_code || 'Lead'}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Export Toolbar + Workspace Mode Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] p-1 text-xs font-bold">
              {(
                [
                  ['form', `Smart Fields (${fields.length})`, Settings2],
                  ['editor', 'Direct Editor', Edit3],
                  ['preview', 'Live A4 Letterhead Preview', Eye],
                  ['signature', 'Signature Pad', Stamp],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setWorkspaceMode(id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                    workspaceMode === id
                      ? 'bg-[#063d30] text-[#ecd9a2] shadow-sm'
                      : 'text-[var(--bw-body)] hover:text-[var(--bw-ink)]'
                  }`}
                >
                  <Icon size={13} /> {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => printBrandedDocument(exportPayload)}
                className="bw-btn bw-btn-obsidian !min-h-8 !py-1 !px-3 !text-xs"
              >
                <Printer size={13} /> Print / PDF
              </button>
              <button
                type="button"
                onClick={() => downloadWordDocument(exportPayload)}
                className="bw-btn bw-btn-primary !min-h-8 !py-1 !px-3 !text-xs"
              >
                <FileText size={13} /> Word (.doc)
              </button>
              <button
                type="button"
                onClick={() => void downloadPngDocument(exportPayload)}
                className="bw-btn bw-btn-outline !min-h-8 !py-1 !px-2.5 !text-xs"
              >
                <ImageIcon size={13} /> PNG
              </button>
              <button
                type="button"
                onClick={() => void downloadJpegDocument(exportPayload)}
                className="bw-btn bw-btn-outline !min-h-8 !py-1 !px-2.5 !text-xs"
              >
                JPEG
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(renderedBody);
                  setCopied(true);
                  toast('Document body copied for email or WhatsApp.');
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="bw-btn bw-btn-outline !min-h-8 !py-1 !px-2.5 !text-xs"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />} Copy
              </button>
              <button
                type="button"
                onClick={() => void saveDocumentRecord()}
                disabled={savingDoc}
                className="bw-btn bw-btn-gold !min-h-8 !py-1 !px-3 !text-xs"
              >
                <Stamp size={13} /> {savingDoc ? 'Saving…' : user?.isOwner ? 'Save & Seal' : 'Save & Request Seal'}
              </button>
            </div>
          </div>

          {/* Mode 1: Smart Auto-Extracted Placeholder Form */}
          {workspaceMode === 'form' && (
            <div className="space-y-4">
              {fields.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 text-xs">
                  {fields.map((f) => (
                    <label key={f.token} className="space-y-1">
                      <span className="font-semibold text-[var(--bw-ink)]">{f.label}</span>
                      <input
                        type={f.inputType === 'date' ? 'date' : f.inputType === 'email' ? 'email' : 'text'}
                        value={fieldValues[f.token] ?? ''}
                        onChange={(e) => setFieldValues((p) => ({ ...p, [f.token]: e.target.value }))}
                        placeholder={`[${f.token}]`}
                        className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
                      />
                    </label>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--bw-muted)]">
                  No bracketed placeholders remaining — switch to Direct Editor or Live A4 Preview.
                </p>
              )}

              <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4">
                <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">
                  <span>Rendered Document Body Preview</span>
                  <button
                    type="button"
                    onClick={() => setWorkspaceMode('preview')}
                    className="text-[var(--bw-primary)] hover:underline cursor-pointer"
                  >
                    Open Full A4 Letterhead Preview →
                  </button>
                </div>
                <pre className="m-0 whitespace-pre-wrap font-sans text-[12.5px] leading-relaxed text-[var(--bw-ink)] max-h-[320px] overflow-y-auto">
                  {renderedBody}
                </pre>
              </div>
            </div>
          )}

          {/* Mode 2: Free Direct Text Editor */}
          {workspaceMode === 'editor' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[var(--bw-muted)]">
                <span>Edit every word or add custom [Placeholder_Tokens] freely.</span>
                <button
                  type="button"
                  onClick={() => setRawTemplate(selectedTpl.body_template)}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--bw-primary)] hover:underline cursor-pointer"
                >
                  <RotateCcw size={12} /> Reset to Official Template
                </button>
              </div>
              <textarea
                value={rawTemplate}
                onChange={(e) => setRawTemplate(e.target.value)}
                rows={20}
                className="w-full rounded-2xl border border-[var(--bw-line-strong)] p-4 font-mono text-[12.5px] leading-relaxed"
              />
            </div>
          )}

          {/* Mode 3: Live A4 Corporate Letterhead & Footer Preview */}
          {workspaceMode === 'preview' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--bw-muted)]">
                <span>
                  Live A4 Sheet · Header: <strong className="text-[var(--bw-ink)]">{lh.address}</strong> · Footer:{' '}
                  <strong className="text-[var(--bw-ink)]">{resolvedFooterAddress}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => printBrandedDocument(exportPayload)}
                  className="font-bold text-[var(--bw-primary)] hover:underline cursor-pointer"
                >
                  Print / Save Exact PDF →
                </button>
              </div>
              <div className="overflow-hidden rounded-2xl border border-[var(--bw-line-strong)] bg-[#edf5f2]">
                <iframe
                  title="Corporate A4 Document Preview"
                  sandbox=""
                  srcDoc={livePreviewHtml}
                  className="w-full h-[720px] border-0 bg-white"
                />
              </div>
            </div>
          )}

          {/* Mode 4: Digital Signature & Signatory Stamp Pad */}
          {workspaceMode === 'signature' && (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <div className="text-xs font-bold text-[var(--bw-ink)]">Draw Signature (Mouse / Touch / Stylus)</div>
                  <canvas
                    ref={sigCanvasRef}
                    width={420}
                    height={150}
                    onPointerDown={startDraw}
                    onPointerMove={moveDraw}
                    onPointerUp={endDraw}
                    onPointerLeave={endDraw}
                    className="w-full h-[150px] rounded-2xl border-2 border-dashed border-[var(--bw-primary-line)] bg-white touch-none cursor-crosshair"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={clearSignature}
                      className="bw-btn bw-btn-outline !min-h-8 !text-xs"
                    >
                      Clear Canvas
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkspaceMode('preview')}
                      className="bw-btn bw-btn-primary !min-h-8 !text-xs"
                    >
                      Preview on Letterhead
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="text-xs font-bold text-[var(--bw-ink)]">Or Generate Styled Executive Signature</div>
                  <div className="flex gap-2">
                    <input
                      value={typedSignature}
                      onChange={(e) => setTypedSignature(e.target.value)}
                      placeholder="e.g. Warda Kapadia"
                      className="h-10 flex-1 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={renderTypedSignature}
                      className="bw-btn bw-btn-obsidian !min-h-10 !text-xs"
                    >
                      Generate
                    </button>
                  </div>
                  {signatureDataUrl && (
                    <div className="rounded-2xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold-tint)] p-3">
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--bw-gold-deep)] mb-1">
                        Active Signature Attached to Document
                      </div>
                      <img src={signatureDataUrl} alt="Active signature" className="max-h-16 bg-white/80 rounded-lg p-1" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* ==================== ARCHIVED & SEALED COMPANY DOCUMENTS ==================== */}
      <section className="bw-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="m-0 font-display text-base font-bold text-[var(--bw-ink)]">
              Saved &amp; Corporate-Sealed Document Register ({savedDocs.length})
            </h2>
            <p className="m-0 text-xs text-[var(--bw-muted)]">
              Every archived letter, mandate, invoice, HR certificate, and compliance form with Owner Seal status.
            </p>
          </div>
          <Link href="/os/ai" className="bw-btn bw-btn-outline !min-h-8 !text-xs no-underline">
            <Users size={13} /> Draft Custom Letter with In-House AI →
          </Link>
        </div>

        {savedDocs.length > 0 ? (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {savedDocs.slice(0, 12).map((d: any) => (
              <div
                key={d.id || d.doc_code}
                className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3.5 flex flex-col justify-between gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono-num text-[10px] font-bold text-[var(--bw-primary)]">{d.doc_code}</div>
                    <div className="font-bold text-xs text-[var(--bw-ink)] truncate">{d.title}</div>
                    <div className="text-[11px] text-[var(--bw-muted)]">{d.template_category}</div>
                  </div>
                  <StatusPill
                    label={d.seal_status || 'Draft'}
                    tone={d.seal_status === 'Sealed' ? 'emerald' : 'gold'}
                  />
                </div>
                <div className="flex gap-1.5 pt-2 border-t border-[var(--bw-line)]">
                  <button
                    type="button"
                    onClick={() => {
                      setDocTitle(d.title);
                      setRawTemplate(d.body_text || '');
                      setFieldValues({});
                      setWorkspaceMode('preview');
                      toast(`Loaded ${d.doc_code} into live preview.`);
                    }}
                    className="text-[11px] font-bold text-[var(--bw-primary)] hover:underline cursor-pointer"
                  >
                    Open in Preview
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[var(--bw-line-strong)] p-6 text-center text-xs text-[var(--bw-muted)]">
            <CheckCircle2 size={18} className="mx-auto mb-1 text-[var(--bw-primary)]" />
            Save any document above to archive it here with a unique `DOC-YYYY-XXXX` reference and Owner Seal workflow.
          </div>
        )}
      </section>

      {/* ==================== CREATE CUSTOM TEMPLATE MODAL ==================== */}
      {newTplOpen && (
        <div className="fixed inset-0 z-[125] grid place-items-center bg-[#04241c]/65 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-[22px] border border-[var(--bw-line-strong)] bg-[var(--bw-card)] p-5 sm:p-6 shadow-2xl space-y-4">
            <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-[linear-gradient(90deg,#053b2e,#0e6954,#d7b158,#074435)]" />
            <div className="flex items-center justify-between">
              <h3 className="m-0 font-display text-lg font-bold text-[var(--bw-ink)]">Create Custom Reusable Template</h3>
              <button
                type="button"
                onClick={() => setNewTplOpen(false)}
                className="grid size-8 place-items-center rounded-full border border-[var(--bw-line-strong)] cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <form onSubmit={saveCustomTemplate} className="space-y-3 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="font-bold">Template Title</span>
                  <input
                    required
                    value={newTplTitle}
                    onChange={(e) => setNewTplTitle(e.target.value)}
                    placeholder="e.g. Custom Developer Waiver Letter"
                    className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Stage / Department</span>
                  <select
                    value={newTplCat}
                    onChange={(e) => setNewTplCat(e.target.value as DocumentStudioCategoryId)}
                    className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3"
                  >
                    {DOCUMENT_STUDIO_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.num}. {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-bold">Template Body (Use [Field_Name] for auto-fill fields)</span>
                <textarea
                  required
                  rows={10}
                  value={newTplBody}
                  onChange={(e) => setNewTplBody(e.target.value)}
                  className="w-full rounded-xl border border-[var(--bw-line-strong)] p-3 font-mono text-xs"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setNewTplOpen(false)} className="bw-btn bw-btn-outline">
                  Cancel
                </button>
                <button type="submit" className="bw-btn bw-btn-obsidian">
                  Save Template to Library
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
