'use client';

import { RegisterGroupPage } from '@/components/registers/RegisterGroupPage';

export default function HrRecordsPage() {
  return <RegisterGroupPage eyebrow="HR & team" title="Staff records" subtitle="Employees, leave, attendance and salary — every column can be changed by the Owner." groups={['HR & team']} />;
}
