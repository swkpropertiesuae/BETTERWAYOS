'use client';

import { RegisterGroupPage } from '@/components/registers/RegisterGroupPage';

export default function OperationsPage() {
  return <RegisterGroupPage eyebrow="Operations" title="Coordinator & payouts" subtitle="Every file from documents received to title deed, disbursals by month and bank payouts — add or change any column." groups={['Operations']} />;
}
