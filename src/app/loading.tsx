export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="min-h-[50dvh] grid place-items-center p-6">
      <div className="flex items-center gap-3 text-[15px] font-semibold text-[var(--bw-muted)]">
        <span
          aria-hidden
          className="size-5 animate-spin rounded-full border-2 border-[var(--bw-line-strong)] border-t-[var(--bw-primary)]"
        />
        Loading…
      </div>
    </div>
  );
}
