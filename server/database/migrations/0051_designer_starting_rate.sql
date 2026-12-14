-- Preserve existing rates while allowing new starting rates above $200.
ALTER TABLE public.designer_profiles
  DROP CONSTRAINT designer_profiles_starting_rate_check,
  ALTER COLUMN starting_rate TYPE numeric(12,2),
  ADD CONSTRAINT designer_profiles_starting_rate_check CHECK (starting_rate > 0);
