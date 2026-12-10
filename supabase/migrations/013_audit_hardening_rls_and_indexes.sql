-- 013: audit hardening (idempotent). Positions-only; no personal data.

-- Notifications: allow 'success' severity used by system jobs.
DO $$
DECLARE c text;
BEGIN
  IF to_regclass('public.notifications') IS NOT NULL THEN
    FOR c IN SELECT conname FROM pg_constraint
      WHERE conrelid = 'public.notifications'::regclass AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%severity%' LOOP
      EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT %I', c);
    END LOOP;
    ALTER TABLE public.notifications
      ADD CONSTRAINT notifications_severity_check
      CHECK (severity IN ('info','success','warning','critical'));
  END IF;
END $$;

-- Service policies for case-login tables (same pattern as 005/006).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['case_logins','case_login_documents','case_login_notes'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL
       AND to_regprocedure('public.is_bw_service()') IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='bw_service_all') THEN
        EXECUTE format('CREATE POLICY bw_service_all ON public.%I FOR ALL TO authenticated USING (public.is_bw_service()) WITH CHECK (public.is_bw_service());', t);
      END IF;
    END IF;
  END LOOP;
END $$;

-- Prefix lookups on app_settings keys.
DO $$
BEGIN
  IF to_regclass('public.app_settings') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_app_settings_key_prefix ON public.app_settings (key text_pattern_ops);
  END IF;
END $$;

-- Brand bucket: drop SVG (script-capable) from allowed types.
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    UPDATE storage.buckets
       SET allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','application/pdf']
     WHERE id = 'brand-and-team';
  END IF;
END $$;
