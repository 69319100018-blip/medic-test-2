-- Manual attendance audit trail
-- Safe to apply repeatedly on existing Neon databases.
ALTER TABLE public.shift_logs
  ADD COLUMN IF NOT EXISTS recorded_by TEXT NULL
  REFERENCES public.users(username) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_shift_logs_recorded_by
  ON public.shift_logs (recorded_by);
