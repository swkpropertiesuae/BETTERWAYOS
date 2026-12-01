-- Betterway Mortgages OS v3 — Migration 009:
-- 1. Enable all-format file uploads in client-vault & privacy-fast-track storage buckets
--    (dangerous executable/active script extensions remain strictly blocked at the API layer,
--     and non-image/PDF downloads are served with Content-Disposition: attachment + sandbox CSP).
-- 2. Include daily-backups bucket in bw_service_storage_all RLS policy.

UPDATE storage.buckets
SET
  allowed_mime_types = NULL,
  file_size_limit = 52428800
WHERE id IN ('client-vault', 'privacy-fast-track');

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'bw_service_storage_all'
  ) THEN
    DROP POLICY bw_service_storage_all ON storage.objects;
  END IF;

  CREATE POLICY bw_service_storage_all ON storage.objects
    FOR ALL TO authenticated
    USING (bucket_id IN ('client-vault', 'privacy-fast-track', 'brand-and-team', 'daily-backups') AND public.is_bw_service())
    WITH CHECK (bucket_id IN ('client-vault', 'privacy-fast-track', 'brand-and-team', 'daily-backups') AND public.is_bw_service());
END $$;
