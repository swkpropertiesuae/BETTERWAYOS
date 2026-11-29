import React, { Suspense } from 'react';
import { OsShell } from '@/components/os/OsShell';

export default function OsLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--bw-bg)] dark:bg-[var(--bw-card)]" />}>
      <OsShell>{children}</OsShell>
    </Suspense>
  );
}
