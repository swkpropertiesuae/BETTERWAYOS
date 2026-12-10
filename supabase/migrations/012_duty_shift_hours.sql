-- Official Betterway Mortgages LLC Dubai Duty Hours:
-- Reporting: 09:25 AM GST + 5 min grace (09:30 AM cutoff)
-- Evening Shift End: 06:30 PM GST (18:30)

ALTER TABLE public.office_branches
  ALTER COLUMN shift_start_gst SET DEFAULT '09:25',
  ALTER COLUMN shift_end_gst SET DEFAULT '18:30',
  ALTER COLUMN grace_minutes SET DEFAULT 5;

UPDATE public.office_branches
SET
  shift_start_gst = '09:25',
  shift_end_gst = '18:30',
  grace_minutes = 5,
  updated_at = NOW()
WHERE id = 'BR-OUDMETHA'
  AND shift_start_gst = '09:00'
  AND grace_minutes = 15;
