-- Temporary doctor availability for ว.11 / ว.12 (15-minute windows)
CREATE TABLE IF NOT EXISTS public.doctor_availability (
  username TEXT PRIMARY KEY REFERENCES public.users(username) ON DELETE CASCADE,
  mode VARCHAR(8) NOT NULL CHECK (mode IN ('ว.11', 'ว.12')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_doctor_availability_expires_at
  ON public.doctor_availability (expires_at);
