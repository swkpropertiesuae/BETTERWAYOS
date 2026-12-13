'use client';

import { PageError } from '@/components/ui/PageError';

export default function InsideError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <PageError error={error} reset={reset} where="inside" />;
}
