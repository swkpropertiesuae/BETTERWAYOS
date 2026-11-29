import type { StageDef } from './types';

// Mirrors PIPELINE_STAGES in the web repo (src/lib/domain/workflow.ts); the API also returns them.
export const STAGES: StageDef[] = [
  { order: 1, code: '01_ENQUIRY', label: 'Enquiry', shortLabel: 'Enquiry', ownerDesk: 'Advisory / CRM', slaHours: 1, requiredEvidence: 'Source attributed, duplicate checked & PDPL consent logged', accentHex: '#3b5bdb' },
  { order: 2, code: '02_ELIGIBILITY', label: 'Eligibility & Fact-Find', shortLabel: 'Eligibility', ownerDesk: 'Advisory', slaHours: 12, requiredEvidence: 'CBUAE 50% DBR stress test, LTV & age cap verified', accentHex: '#1D4ED8' },
  { order: 3, code: '03_PICK_BANKS', label: 'Pick Banks', shortLabel: 'Banks', ownerDesk: 'Advisory', slaHours: 24, requiredEvidence: '1–3 partner banks shortlisted & comparison quote sent', accentHex: '#0369A1' },
  { order: 4, code: '04_COLLECT_PAPERS', label: 'Collect Papers', shortLabel: 'Papers', ownerDesk: 'Advisory / Docs', slaHours: 48, requiredEvidence: 'All mandatory Vault documents uploaded & recency verified', accentHex: '#0F766E' },
  { order: 5, code: '05_SUBMIT', label: 'Submit to Bank', shortLabel: 'Submit', ownerDesk: 'Operations', slaHours: 24, requiredEvidence: 'Bank application submitted & lender reference logged', accentHex: '#0D8A6A' },
  { order: 6, code: '06_PRE_APPROVAL', label: 'Pre-Approval', shortLabel: 'Pre-Appr.', ownerDesk: 'Operations', slaHours: 96, requiredEvidence: 'Written Pre-Approval (AIP) uploaded & expiry date set', accentHex: '#059669' },
  { order: 7, code: '07_VALUATION', label: 'Property Valuation', shortLabel: 'Valuation', ownerDesk: 'Mortgage Desk', slaHours: 72, requiredEvidence: 'Bank valuation booked, inspected & valuation value logged', accentHex: '#B45309' },
  { order: 8, code: '08_FOL', label: 'Final Offer (FOL)', shortLabel: 'FOL', ownerDesk: 'Operations', slaHours: 72, requiredEvidence: 'Final Offer Letter signed, Joint KFS & Takaful confirmed', accentHex: '#C2410C' },
  { order: 9, code: '09_DEVELOPER_NOC', label: 'Developer NOC', shortLabel: 'NOC', ownerDesk: 'Operations', slaHours: 96, requiredEvidence: 'Developer SOA settled / e-NOC issued (or Liability Letter)', accentHex: '#7C3AED' },
  { order: 10, code: '10_DISBURSAL', label: 'Transfer & Disbursal', shortLabel: 'Disbursal', ownerDesk: 'Operations', slaHours: 48, requiredEvidence: 'DLD Trustee transfer completed & bank disbursal confirmed', accentHex: '#15803D' },
  { order: 11, code: '11_COMMISSION', label: 'Commission & Payout', shortLabel: 'Commission', ownerDesk: 'Accounts / Finance', slaHours: 72, requiredEvidence: 'Bank DSA invoice matched, 5% VAT booked & partner payout cleared', accentHex: '#B8912F' },
  { order: 12, code: '12_CLIENT_CARE', label: 'Client Care & Rate-Reset', shortLabel: 'Care', ownerDesk: 'Advisory / Care', slaHours: 0, requiredEvidence: 'Handover care sent & 90-day pre-revert buyout watch scheduled', accentHex: '#0A4A3E' },
];

export const stageOf = (code: string) => STAGES.find((s) => s.code === code) ?? STAGES[0];
export const nextStageOf = (code: string) => STAGES.find((s) => s.order === stageOf(code).order + 1) ?? null;
