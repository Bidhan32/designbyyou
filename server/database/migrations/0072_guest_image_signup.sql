ALTER TABLE public.guest_image_trials
  ADD COLUMN prompt text CHECK (char_length(prompt) BETWEEN 12 AND 1200),
  ADD COLUMN claimed_by uuid UNIQUE REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN claimed_at timestamptz,
  ADD COLUMN retry_after timestamptz;
ALTER TABLE public.creator_text_to_image_jobs
  ADD COLUMN guest_preview boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX creator_one_guest_preview ON public.creator_text_to_image_jobs(creator_id)
  WHERE guest_preview;
