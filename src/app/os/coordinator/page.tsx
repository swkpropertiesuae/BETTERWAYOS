import { redirect } from 'next/navigation';

/**
 * The coordinator sheet now lives in saved, editable registers (Operations → Coordinator, Daily desk → Logins).
 * The old page kept rows only in the browser tab, so nothing typed there was ever stored.
 */
export default async function CoordinatorRedirect({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  if (tab === 'logins') redirect('/os/daily?tab=logins');
  if (tab === 'disbursed') redirect('/os/operations?tab=disbursed');
  redirect('/os/operations');
}
