'use client';

import { RegisterGroupPage } from '@/components/registers/RegisterGroupPage';

export default function UaeCompliancePage() {
  return (
    <RegisterGroupPage
      eyebrow="Compliance"
      title="UAE compliance"
      subtitle="Licences and statutory dates, client KYC and due diligence, sanctions screening, suspicious transaction reports (MLRO), data consent, complaints and staff licences. Expiries turn amber before they are due and red once passed."
      groups={['Compliance']}
    />
  );
}
