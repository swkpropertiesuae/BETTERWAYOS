'use client';

import { RegisterGroupPage } from '@/components/registers/RegisterGroupPage';

export default function DealDeskPage() {
  return (
    <RegisterGroupPage
      eyebrow="Deal desk"
      title="Closing work"
      subtitle="Mandate & KFS, valuations, developer NOC, trustee & transfer (DLD fees worked out), manager’s cheques, rate-reset watch, referral partners and refunds."
      groups={['Deal desk']}
    />
  );
}
