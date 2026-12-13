import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-dvh grid place-items-center bg-[var(--bw-bg)] p-6">
      <div className="w-full max-w-md rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-6 text-center shadow-sm">
        <p className="m-0 text-sm font-bold text-[var(--bw-muted)]">Page not found</p>
        <h1 className="mt-2 mb-3 font-display text-xl font-bold text-[var(--bw-ink)]">We couldn&apos;t find that page</h1>
        <p className="m-0 text-[15px] leading-relaxed text-[var(--bw-body)]">
          The link may be old, or the page may have moved. Your work is safe.
        </p>
        <Link
          href="/os"
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--bw-primary)] px-5 text-[15px] font-bold text-white no-underline"
        >
          Go to home
        </Link>
      </div>
    </main>
  );
}
