'use client';

import { RegisterGroupPage } from '@/components/registers/RegisterGroupPage';

export default function BanksPage() {
  return <RegisterGroupPage eyebrow="Banks" title="Bank matrix" subtitle="Bank policy for salaried, self-employed, non-resident and commercial clients, side by side, plus bank contacts. Pick banks to compare; click a row to edit." groups={['Banks']} />;
}
