import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LETTERHEAD_PRESETS,
  DOCUMENT_STUDIO_CATEGORIES,
  DOCUMENT_STUDIO_TEMPLATES,
} from '@/lib/domain/document-studio-templates';
import { buildBrandedDocumentHtml } from '@/lib/workspace/exporters';
import {
  aedAmountToWords,
  buildWhatsAppLink,
  calculateUaeMortgageTimeline,
  convertCurrency,
  parseCsvToJson,
  validateEmiratesId,
  validateUaeIban,
} from '@/lib/utilities/uae-tools';
import {
  buildBetterwaySystemPrompt,
  buildDeterministicModeResponse,
  getFreeAiProvidersStatus,
} from '@/lib/ai/free-llm-router';
import { LOCAL_WEBLLM_MODELS } from '@/lib/ai/webllm-client';

describe('Glossy Institutional Emerald Brand, Clean 21st.dev Sign-In, Document Studio, Max Utilities & $0 Free In-House AI', () => {
  it('1. Enforces Glossy Institutional Emerald consistency across Welcome Hero, Cards, Buttons & Clean 21st.dev Sign-In', () => {
    const root = process.cwd();
    const css = fs.readFileSync(path.join(root, 'src/app/globals.css'), 'utf8');
    const login = fs.readFileSync(path.join(root, 'src/app/login/page.tsx'), 'utf8');
    const signInKit = fs.readFileSync(path.join(root, 'src/components/ui/modern-animated-sign-in.tsx'), 'utf8');

    expect(css).toContain('#042c22');
    expect(css).toContain('#074637');
    expect(css).toContain('#0c624d');
    expect(css).toContain('@keyframes bwOrbitSpin');
    expect(css).toContain('@keyframes bwRipplePulse');

    expect(signInKit).toContain('TechOrbitDisplay');
    expect(signInKit).toContain('OrbitingCircles');
    expect(signInKit).toContain('Ripple');
    expect(signInKit).toContain('BoxReveal');
    expect(login).toContain('TechOrbitDisplay');
    expect(login).not.toContain('2026 UAE Mortgage Estimator');
    expect(login).not.toContain('bw-ticker-track');
  });

  it('2. Ships 40 official Document Studio templates across all 7 mortgage & company departments with zero forbidden leasing/SWK terms', () => {
    expect(DOCUMENT_STUDIO_CATEGORIES).toHaveLength(7);
    expect(DOCUMENT_STUDIO_TEMPLATES.length).toBeGreaterThanOrEqual(40);
    expect(DEFAULT_LETTERHEAD_PRESETS.length).toBeGreaterThanOrEqual(4);

    const codes = new Set<string>();
    for (const cat of DOCUMENT_STUDIO_CATEGORIES) {
      const inCat = DOCUMENT_STUDIO_TEMPLATES.filter((t) => t.categoryId === cat.id);
      expect(inCat.length, `Category ${cat.id} should have templates`).toBeGreaterThanOrEqual(4);
    }
    for (const tpl of DOCUMENT_STUDIO_TEMPLATES) {
      expect(codes.has(tpl.code), `Duplicate template code ${tpl.code}`).toBe(false);
      codes.add(tpl.code);
      expect(tpl.body_template.length).toBeGreaterThan(150);
      expect(tpl.body_template).not.toMatch(/\bswk\b/i);
      expect(tpl.body_template).not.toContain('Tenancy Contract');
      expect(tpl.body_template).not.toContain('Property Viewing');
    }
  });

  it('3. Renders Glossy Institutional Emerald letterhead, custom header address, independent footer address, DET/TRN & signature in HTML export', () => {
    const html = buildBrandedDocumentHtml({
      filename: 'Test_Letterhead',
      title: 'Official Developer e-NOC Application',
      bodyText: 'Kindly issue the e-NOC for transfer.',
      branding: {
        letterheadStyle: 'emerald-gloss',
        companyAddress: 'Gate Avenue, South Zone, DIFC, Dubai, UAE',
        footerAddress: 'Al Nasr Plaza HQ, Oud Metha, Dubai, UAE',
        detLicence: 'DET Licence #1193921 · DUL CC5804',
        trn: '100499887700003',
        signatoryName: 'Warda Kapadia',
        signatoryTitle: 'Founder & Managing Director',
      },
    });
    expect(html).toContain('Gate Avenue, South Zone, DIFC, Dubai, UAE');
    expect(html).toContain('Al Nasr Plaza HQ, Oud Metha, Dubai, UAE');
    expect(html).toContain('TRN 100499887700003');
    expect(html).toContain('Warda Kapadia');
    expect(html).toContain('#042c22');
  });

  it('4. Verifies UAE banking, compliance & operational micro-utilities (IBAN, Emirates ID, AED words EN/AR, SLA dates, FX, CSV)', () => {
    const validIban = validateUaeIban('AE070331234567890123456');
    expect(validIban.valid).toBe(true);
    expect(validIban.bankCode).toBe('033');
    expect(validIban.bankName).toContain('Mashreq');

    const badIban = validateUaeIban('AE990331234567890123456');
    expect(badIban.valid).toBe(false);

    const eid = validateEmiratesId('784-1988-4455667-1');
    expect(eid.birthYear).toBe(1988);
    expect(eid.masked).toContain('784-1988-•••••');

    const words = aedAmountToWords(2_450_000.5);
    expect(words.english).toContain('Two Million Four Hundred Fifty Thousand UAE Dirhams');
    expect(words.english).toContain('Fifty Fils Only');
    expect(words.arabicSummary).toContain('درهم إماراتي');

    const timeline = calculateUaeMortgageTimeline('2026-12-07');
    expect(timeline).toHaveLength(7);
    expect(timeline[6].label).toContain('DLD Registration Trustee');

    expect(convertCurrency(3672.5, 'AED', 'USD')).toBeCloseTo(1000, 1);
    expect(buildWhatsAppLink('050 123 4567', 'Hello')).toContain('https://wa.me/971501234567?text=Hello');
    expect(parseCsvToJson('Name,Loan\nAmina,2500000')).toEqual([{ Name: 'Amina', Loan: '2500000' }]);
  });

  it('5. Verifies 4-Tier $0 Free In-House AI Router & Tier 1 WebGPU Local LLM catalog', () => {
    const providers = getFreeAiProvidersStatus();
    expect(providers.length).toBeGreaterThanOrEqual(7);
    expect(providers.some((p) => p.id === 'webgpu_webllm' && p.configured)).toBe(true);
    expect(providers.some((p) => p.id === 'betterway_core' && p.configured)).toBe(true);
    expect(providers.some((p) => p.id === 'ollama_local')).toBe(true);
    expect(providers.some((p) => p.id === 'gemini_free')).toBe(true);
    expect(providers.some((p) => p.id === 'groq_free')).toBe(true);
    expect(LOCAL_WEBLLM_MODELS.length).toBeGreaterThanOrEqual(4);

    const sys = buildBetterwaySystemPrompt('underwriting');
    expect(sys).toContain('12M Company Turnover');
    expect(sys).toContain('AED 0 Client Broker Fee');

    const detLetter = buildDeterministicModeResponse('letter_drafter', 'Rate exception', '', 24, 6);
    expect(detLetter).toContain('BETTERWAY MORTGAGES LLC');
    const detWa = buildDeterministicModeResponse('whatsapp_reply', 'Fixed rate question', '', 24, 6);
    expect(detWa).toContain('AED 0 client broker fee');
  });
});
