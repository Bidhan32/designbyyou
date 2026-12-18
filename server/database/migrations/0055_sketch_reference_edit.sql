-- Preserve both providers and pre-upgrade jobs, including in-flight retries.
ALTER TABLE public.creator_sketch_to_image_jobs
  DROP CONSTRAINT creator_sketch_provider_model_check,
  ADD CONSTRAINT creator_sketch_provider_model_check CHECK (
    (provider = 'fashn' AND model_name = 'edit' AND generation_mode IN ('fast', 'balanced', 'quality'))
    OR (provider = 'fal' AND model_name IN ('fal-ai/flux-pro/kontext', 'fal-ai/nano-banana-2/edit') AND generation_mode = 'standard')
  );
