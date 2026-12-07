/**
 * Whether records are kept in the shared Supabase database (every server, the web OS and the phone app see the
 * same data) or, for offline development only, in a local file.
 *
 * On the live server a missing database setting is a fault, not a reason to fall back: a local file is not
 * shared between servers and is lost on every restart, so staff would see different data and lose work.
 */
export function usesSharedDatabase(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const hasServerAccess = Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
      (process.env.BW_BACKEND_AUTH_EMAIL?.trim() && process.env.BW_BACKEND_AUTH_PASSWORD?.trim()),
  );
  if (url && hasServerAccess) return true;
  if (process.env.NODE_ENV === 'production' && process.env.VITEST !== 'true') {
    throw new Error(
      'CRITICAL_CONFIG: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set on the live server.',
    );
  }
  return false;
}
