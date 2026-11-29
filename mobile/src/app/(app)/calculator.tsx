import { useMemo, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';

import { Button, Card, Divider, Field, Row, Segmented, Txt } from '@/components/ui';
import { COMPANY } from '@/lib/config';
import { aed } from '@/lib/format';
import { dbrPct, dubaiCashToClose, maxLtvPct, monthlyPayment, type Residency } from '@/lib/mortgage';
import { space, useTheme } from '@/lib/theme';

const num = (s: string) => Number(s.replace(/[^\d.]/g, '')) || 0;

export default function Calculator() {
  const t = useTheme();
  const [residency, setResidency] = useState<Residency>('expat');
  const [price, setPrice] = useState('2500000');
  const [rate, setRate] = useState('4.25');
  const [years, setYears] = useState('25');
  const [income, setIncome] = useState('40000');
  const [emis, setEmis] = useState('0');
  const [cards, setCards] = useState('0');

  const r = useMemo(() => {
    const p = num(price);
    const ltv = maxLtvPct(residency, p);
    const loan = (p * ltv) / 100;
    const emi = monthlyPayment(loan, num(rate), num(years));
    const dbr = dbrPct({ income: num(income), loan, years: num(years), existingEmis: num(emis), cardLimits: num(cards) });
    return { ltv, loan, emi, dbr, cash: dubaiCashToClose(p, loan) };
  }, [price, rate, years, income, emis, cards, residency]);

  const share = () => {
    const msg = `Betterway quick quote\nProperty ${aed(num(price), false)}\nLoan ${aed(r.loan, false)} (${r.ltv}% LTV)\nMonthly ≈ ${aed(r.emi, false)} at ${rate}% over ${years} yrs\nCash to close ≈ ${aed(r.cash, false)}\nEstimate only — lenders confirm in writing.`;
    void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(msg)}`);
  };

  const field = (label: string, v: string, set: (s: string) => void) => (
    <View style={{ flex: 1 }}>
      <Field label={label} value={v} onChangeText={set} keyboardType="decimal-pad" />
    </View>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <Segmented<Residency>
        value={residency}
        onChange={setResidency}
        options={[
          { value: 'expat', label: 'Expat' },
          { value: 'national', label: 'UAE National' },
          { value: 'non_resident', label: 'Non-resident' },
        ]}
      />
      <Row style={{ gap: space.md }}>
        {field('Property price', price, setPrice)}
        {field('Rate %', rate, setRate)}
      </Row>
      <Row style={{ gap: space.md }}>
        {field('Years', years, setYears)}
        {field('Monthly income', income, setIncome)}
      </Row>
      <Row style={{ gap: space.md }}>
        {field('Existing EMIs', emis, setEmis)}
        {field('Card limits', cards, setCards)}
      </Row>

      <Card>
        <Txt variant="label" tone="faint">
          Monthly instalment
        </Txt>
        <Txt variant="display" tone="primary">
          {aed(r.emi, false)}
        </Txt>
        <Divider />
        {[
          ['Max loan', `${aed(r.loan, false)} · ${r.ltv}% LTV`],
          ['DBR at 6.5% stress', `${r.dbr.toFixed(1)}% ${r.dbr > 50 ? '· over 50% cap' : '· within cap'}`],
          ['Cash to close (Dubai)', aed(r.cash, false)],
        ].map(([k, v]) => (
          <Row key={k} style={{ justifyContent: 'space-between', paddingVertical: space.sm }}>
            <Txt tone="muted">{k}</Txt>
            <Txt variant="bodyStrong" tone={k.startsWith('DBR') && r.dbr > 50 ? 'danger' : 'text'}>
              {v}
            </Txt>
          </Row>
        ))}
      </Card>
      <Button title="Share on WhatsApp" icon="chat" kind="secondary" onPress={share} />
      <Txt variant="caption" tone="faint">
        Planning estimate using CBUAE caps (LTV, 50% DBR) and DLD fees. Not a bank offer. {COMPANY.name} confirms eligibility with lenders in writing.
      </Txt>
    </ScrollView>
  );
}
