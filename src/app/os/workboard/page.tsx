'use client';

import { useEffect, useState } from 'react';
import FernlyDashboard from '@/components/ui/fernly-project-dashboard';
import { useOs } from '@/components/os/OsProvider';

/** Fernly project workspace inside the OS, following the OS dark mode and signed-in user. */
export default function WorkboardPage() {
  const { user, dark } = useOs();
  const [accent, setAccent] = useState('#1d7347');
  useEffect(() => {
    const v = getComputedStyle(document.documentElement).getPropertyValue('--bw-primary').trim();
    if (/^#[0-9a-f]{6}$/i.test(v)) setAccent(v);
  }, []);
  return (
    <div className="bw-fernly-host -mx-2 sm:mx-0 overflow-hidden rounded-[26px]">
      <FernlyDashboard accent={accent} workspaceName="Betterway" userName={user?.name ?? 'Betterway team'} theme={dark ? 'dark' : 'light'} />
    </div>
  );
}
