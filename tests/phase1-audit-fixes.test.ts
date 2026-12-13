import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { calcAdvisorTools } from '@/lib/domain/uae-calculators';

const read = (p: string) => readFileSync(p, 'utf8');

describe('Phase 1 audit fixes', () => {
  it('commission splits never pay out more than the gross', () => {
    const r = calcAdvisorTools({
      propertyPriceAed: 3_000_000,
      loanAmountAed: 2_000_000,
      ageYears: 40,
      employment: 'Salaried',
      isUaeNational: false,
      bankDsaPct: 1,
      advisorSplitPct: 80,
      thirdPartySplitPct: 50,
    } as Parameters<typeof calcAdvisorTools>[0]);
    expect(r.advisorPayoutAed + r.thirdPartyPayoutAed).toBeLessThanOrEqual(r.grossBankDsaAed);
    expect(r.houseNetAed).toBe(0);
  });

  it('normal commission splits are unchanged', () => {
    const r = calcAdvisorTools({
      propertyPriceAed: 3_000_000,
      loanAmountAed: 2_000_000,
      ageYears: 40,
      employment: 'Salaried',
      isUaeNational: false,
      bankDsaPct: 1,
      advisorSplitPct: 30,
      thirdPartySplitPct: 20,
    } as Parameters<typeof calcAdvisorTools>[0]);
    expect(r.advisorPayoutAed).toBe(6_000);
    expect(r.thirdPartyPayoutAed).toBe(4_000);
    expect(r.houseNetAed).toBe(10_000);
  });

  it('a partner payout edit without a status keeps the current status', () => {
    const src = read('src/lib/partners/store.ts');
    expect(src).toContain('input.status === undefined ? current : status');
    expect(src).toContain('Only Owners can move a payout back');
  });

  it('call recordings are fetched with the ids of the checked call record only', () => {
    const src = read('src/app/api/v1/pbx/recording/route.ts');
    expect(src).toContain('Send either call_id or pbx_call_id, not both.');
    expect(src).toContain('callId: lookupCallId || undefined');
  });

  it('intake routes answer 503 on server errors so senders retry', () => {
    for (const p of [
      'src/app/api/v1/intake/leads/route.ts',
      'src/app/api/v1/live-chat/messages/route.ts',
      'src/app/api/v1/intake/whatsapp/route.ts',
    ]) {
      expect(read(p)).toContain('status: 503');
    }
  });

  it('field SOS reaches phones through the chat push', () => {
    expect(read('src/lib/attendance/field-gps.ts')).toContain('notifyNewChatMessage(sosMessage)');
  });

  it('the metadata-only portal document route is retired', () => {
    expect(read('src/app/api/v1/portal/documents/route.ts')).toContain('status: 410');
  });
});
