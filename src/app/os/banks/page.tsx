'use client';

import { RegisterGroupPage } from '@/components/registers/RegisterGroupPage';

export default function BanksPage() {
  return <RegisterGroupPage eyebrow="Banks" title="Bank rates & matrix" subtitle="Today’s rates and fees per bank (Dec 2026 rate sheet), bank policy for salaried, self-employed, non-resident and commercial clients side by side, and bank contacts. Pick banks to compare; click a row to edit." groups={['Banks']} />;
}
