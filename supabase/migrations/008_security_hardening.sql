-- Migration 008: Security Hardening (Append-Only Audit Trail, Delete Bin Timestamps, Daily Backups Bucket, Attendance Dedup)

-- 1. Enforce append-only immutability on audit_events (prevents tampering or deletion of audit logs)
CREATE OR REPLACE FUNCTION public.bw_prevent_audit_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'AUDIT_IMMUTABLE: audit_events is strictly append-only and cannot be modified or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_events_no_update ON public.audit_events;
CREATE TRIGGER trg_audit_events_no_update
  BEFORE UPDATE ON public.audit_events
  FOR EACH ROW EXECUTE FUNCTION public.bw_prevent_audit_mutation();

DROP TRIGGER IF EXISTS trg_audit_events_no_delete ON public.audit_events;
CREATE TRIGGER trg_audit_events_no_delete
  BEFORE DELETE ON public.audit_events
  FOR EACH ROW EXECUTE FUNCTION public.bw_prevent_audit_mutation();

-- 2. Add purged_at audit timestamp on delete_bin_requests
ALTER TABLE public.delete_bin_requests
  ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ;

-- 3. Prevent duplicate daily CHECK_IN race rows per staff member per Dubai GST date
CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_unique_daily_checkin
  ON public.attendance_events (user_id, attendance_date_dubai)
  WHERE event_kind = 'CHECK_IN';

-- 4. Provision private daily-backups bucket in Supabase Storage (service-role only)
INSERT INTO storage.buckets (id, name, public)
VALUES ('daily-backups', 'daily-backups', FALSE)
ON CONFLICT (id) DO NOTHING;
