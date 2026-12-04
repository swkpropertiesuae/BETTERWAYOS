'use client';

import React from 'react';
import { ColdCallingDesk } from '@/components/workspace/ColdCallingDesk';

export default function ColdCallingFollowUpsPage() {
  return (
    <div className="mx-auto max-w-[1440px] space-y-6 pb-10">
      <ColdCallingDesk view="followups" />
    </div>
  );
}
