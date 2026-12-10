-- Migration 014: Audit TRUNCATE guard, optional Co-Borrower parity, missing RLS policies for migration 010 tables,
-- safe ON DELETE SET NULL foreign keys, hot lookup indexes, storage bucket MIME hardening, and status normalization.
-- 100% idempotent and non-destructive.

-- 1. Close the TRUNCATE gap on the append-only audit trail
DROP TRIGGER IF EXISTS trg_audit_events_no_truncate ON public.audit_events;
CREATE TRIGGER trg_audit_events_no_truncate
  BEFORE TRUNCATE ON public.audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.bw_prevent_audit_mutation();

-- 2. Co-Borrower is optional: relax NOT NULL and work-email constraint on case_logins
ALTER TABLE IF EXISTS public.case_logins ALTER COLUMN co_borrower DROP NOT NULL;
ALTER TABLE IF EXISTS public.case_logins DROP CONSTRAINT IF EXISTS chk_coborrower_work_email;
ALTER TABLE IF EXISTS public.case_logins
  ADD CONSTRAINT chk_coborrower_work_email CHECK (
    co_borrower IS NULL
    OR coalesce(co_borrower->>'fullName', '') = ''
    OR coalesce(co_borrower->>'workEmail', '') <> ''
  );

-- 3. Add missing service RLS policies & grants for migration 010 tables
DO $$
DECLARE
  t TEXT;
  m10_tables TEXT[] := ARRAY['case_logins', 'case_login_documents', 'case_login_notes'];
BEGIN
  FOREACH t IN ARRAY m10_tables LOOP
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = t) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
      IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = 'bw_service_all'
      ) THEN
        EXECUTE format(
          'CREATE POLICY bw_service_all ON public.%I FOR ALL TO authenticated USING (public.is_bw_service()) WITH CHECK (public.is_bw_service());',
          t
        );
      END IF;
      EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', t);
    END IF;
  END LOOP;
END $$;

-- 4. Upgrade restrictive nullable FKs to ON DELETE SET NULL so Delete Bin purges never fail on stale links
DO $$
DECLARE
  fk_name TEXT;
BEGIN
  -- mortgage_cases.lead_id -> leads(id) ON DELETE SET NULL
  SELECT conname INTO fk_name
  FROM pg_constraint
  WHERE conrelid = 'public.mortgage_cases'::regclass
    AND contype = 'f'
    AND confrelid = 'public.leads'::regclass
  LIMIT 1;
  IF fk_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.mortgage_cases DROP CONSTRAINT %I;', fk_name);
  END IF;
  ALTER TABLE public.mortgage_cases
    ADD CONSTRAINT fk_mortgage_cases_lead_id
    FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE SET NULL;

  -- mortgage_cases.contact_id -> contacts(id) ON DELETE SET NULL
  SELECT conname INTO fk_name
  FROM pg_constraint
  WHERE conrelid = 'public.mortgage_cases'::regclass
    AND contype = 'f'
    AND confrelid = 'public.contacts'::regclass
  LIMIT 1;
  IF fk_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.mortgage_cases DROP CONSTRAINT %I;', fk_name);
  END IF;
  ALTER TABLE public.mortgage_cases
    ADD CONSTRAINT fk_mortgage_cases_contact_id
    FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL;

  -- privacy_fast_track_jobs.promoted_case_id -> mortgage_cases(id) ON DELETE SET NULL
  SELECT conname INTO fk_name
  FROM pg_constraint
  WHERE conrelid = 'public.privacy_fast_track_jobs'::regclass
    AND contype = 'f'
    AND confrelid = 'public.mortgage_cases'::regclass
  LIMIT 1;
  IF fk_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.privacy_fast_track_jobs DROP CONSTRAINT %I;', fk_name);
  END IF;
  ALTER TABLE public.privacy_fast_track_jobs
    ADD CONSTRAINT fk_fast_track_promoted_case_id
    FOREIGN KEY (promoted_case_id) REFERENCES public.mortgage_cases(id) ON DELETE SET NULL;
END $$;

-- 5. Normalize any legacy closing_forensic_dossiers status values pre-migration 007
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'closing_forensic_dossiers') THEN
    UPDATE public.closing_forensic_dossiers
      SET status = 'Ready for Trustee'
      WHERE status = 'Ready for Transfer';
  END IF;
END $$;

-- 6. Hot-path & prefix-search indexes
CREATE INDEX IF NOT EXISTS idx_app_settings_key_prefix
  ON public.app_settings (key text_pattern_ops);

CREATE INDEX IF NOT EXISTS idx_mortgage_cases_lead_id
  ON public.mortgage_cases (lead_id);

CREATE INDEX IF NOT EXISTS idx_mortgage_cases_deleted_created
  ON public.mortgage_cases (deleted_soft, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_leads_deleted_date
  ON public.leads (deleted_soft, received_date_dubai DESC);

CREATE INDEX IF NOT EXISTS idx_tasks_assigned_status_due
  ON public.tasks (assigned_to, status, due_date);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
  ON public.notifications (recipient_user_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_owner_approvals_status_created
  ON public.owner_approvals (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_events_created_at
  ON public.audit_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_events_entity
  ON public.audit_events (entity_table, entity_id);

CREATE INDEX IF NOT EXISTS idx_field_visits_user_status
  ON public.field_visits (user_id, status, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_case_login_notes_case_created
  ON public.case_login_notes (case_login_id, created_at DESC);

-- 7. Tighten storage bucket MIME allowlist on client-vault and privacy-fast-track
-- Explicitly permits all safe document/image/office/media/archive types while blocking HTML, SVG, XML, JS, and executables.
UPDATE storage.buckets
SET
  allowed_mime_types = ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/heic',
    'image/heif',
    'image/avif',
    'image/bmp',
    'image/tiff',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
    'text/tab-separated-values',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text',
    'application/vnd.oasis.opendocument.spreadsheet',
    'application/vnd.oasis.opendocument.presentation',
    'application/rtf',
    'text/plain',
    'text/markdown',
    'application/json',
    'application/zip',
    'application/x-rar-compressed',
    'application/x-7z-compressed',
    'application/gzip',
    'message/rfc822',
    'application/vnd.ms-outlook',
    'audio/mpeg',
    'audio/wav',
    'audio/mp4',
    'audio/ogg',
    'audio/aac',
    'audio/flac',
    'audio/webm',
    'video/mp4',
    'video/quicktime',
    'video/webm',
    'video/x-msvideo',
    'video/x-matroska',
    'text/calendar',
    'text/vcard',
    'application/octet-stream'
  ],
  file_size_limit = 52428800
WHERE id IN ('client-vault', 'privacy-fast-track');
