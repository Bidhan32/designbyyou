CREATE TABLE public.tryon_asset_cleanup (
  public_id text PRIMARY KEY,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0
);
CREATE INDEX tryon_asset_cleanup_due ON public.tryon_asset_cleanup (next_attempt_at);
