import { EIBOR_SNAPSHOT } from './banks';
import { PROPOSAL_BANKS, type LoanProfile } from './proposal-rates';
import { AED_FX_RATES } from './uae-calculators';

export interface BankRateOverride {
  bankCode: string;
  profile: LoanProfile;
  fixedRatePct: number;
  fixedMonths?: number;
  valuationFeeAed?: number;
  note?: string;
}

export interface LiveRatesSnapshot {
  snapshotId: string;
  version: number;
  effectiveFromIso: string;
  updatedBy: string;
  source: string;
  eibor: {
    asOfDate: string;
    baseRatePct: number;
    overnight: number;
    oneMonth: number;
    threeMonth: number;
    sixMonth: number;
    oneYear: number;
  };
  fxPerAed: Record<'USD' | 'EUR' | 'GBP' | 'SAR' | 'INR', number>;
  bankOverrides: BankRateOverride[];
  note?: string;
}

/** Extra international banks from the "RATES ONLY" sheet of Updated_Bank_Rates_(1)_(1).xlsx. */
export const EXTRA_PANEL_BANK_RATES = [
  {
    code: 'SCB',
    name: 'Standard Chartered UAE',
    islamic: false,
    stlRate: '3.90% (2Y) / 4.10% (3Y) / 4.29% (5Y)',
    nstlRate: '3.90% (2Y) / 4.10% (3Y) / 4.29% (5Y)',
    seRate: '3.90% (2Y) / 4.10% (3Y) / 4.29% (5Y)',
    nrRate: 'Case by case',
    valuationText: 'AED 3,150/- inclusive of VAT',
    lifeInsuranceText: 'Bank policy',
    propertyInsuranceText: 'Bank policy',
    source: 'Updated Bank Rates (RATES ONLY tab)',
  },
  {
    code: 'HSBC',
    name: 'HSBC UAE',
    islamic: false,
    stlRate: '3.90% (2Y) / 4.10% (3Y) / 4.29% (5Y)',
    nstlRate: '3.90% (2Y) / 4.10% (3Y) / 4.29% (5Y)',
    seRate: '3.90% (2Y) / 4.10% (3Y) / 4.29% (5Y)',
    nrRate: 'Premier International',
    valuationText: 'AED 3,150/- inclusive of VAT',
    lifeInsuranceText: 'Bank policy',
    propertyInsuranceText: 'Bank policy',
    source: 'Updated Bank Rates (RATES ONLY tab)',
  },
] as const;

export function getDefaultLiveRatesSnapshot(): LiveRatesSnapshot {
  const fxMap = Object.fromEntries(AED_FX_RATES.map((f) => [f.code, f.perAed])) as Record<
    'USD' | 'EUR' | 'GBP' | 'SAR' | 'INR',
    number
  >;
  return {
    snapshotId: 'SNAP-BASE-2026-12',
    version: 1,
    effectiveFromIso: '2026-12-01T00:00:00.000Z',
    updatedBy: 'Betterway Mortgages LLC',
    source: 'Updated_Bank_Rates Sheet + CBUAE EIBOR Fixing',
    eibor: {
      asOfDate: EIBOR_SNAPSHOT.asOfDate,
      baseRatePct: EIBOR_SNAPSHOT.baseRatePct,
      ...EIBOR_SNAPSHOT.latest,
    },
    fxPerAed: fxMap,
    bankOverrides: [],
    note: 'Baseline institutional snapshot. New syncs append a new version without modifying existing deals or historical records.',
  };
}

/** Merges the 12 core Proposal Banks with any newer immutable owner snapshot overrides (read-only view for new quotes). */
export function resolveLiveBankMatrix(overrides: BankRateOverride[] = []) {
  return PROPOSAL_BANKS.map((bank) => {
    const bankOvs = overrides.filter((o) => o.bankCode === bank.code);
    const profiles = { ...bank.profiles };
    let valuationFeeAed = bank.valuationFeeAed;

    for (const ov of bankOvs) {
      if (typeof ov.valuationFeeAed === 'number' && ov.valuationFeeAed >= 0) {
        valuationFeeAed = ov.valuationFeeAed;
      }
      const existing = profiles[ov.profile];
      if (existing) {
        profiles[ov.profile] = {
          ...existing,
          fixedRatePct: ov.fixedRatePct,
          fixedMonths: ov.fixedMonths ?? existing.fixedMonths,
          rateTermsText: ov.note ? `${ov.fixedRatePct}% (${ov.note})\n${existing.rateTermsText}` : existing.rateTermsText,
        };
      }
    }

    return {
      ...bank,
      valuationFeeAed,
      profiles,
      hasLiveOverride: bankOvs.length > 0,
    };
  });
}
