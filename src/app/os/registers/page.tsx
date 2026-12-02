'use client';

import { RegisterGroupPage } from '@/components/registers/RegisterGroupPage';

export default function RegistersPage() {
  return <RegisterGroupPage eyebrow="Settings" title="All registers & forms" subtitle="Every register in the OS. Create your own registers and forms, add or hide columns, change dropdowns and formulas." groups={'all'} />;
}
