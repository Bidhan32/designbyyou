CREATE TABLE public.creator_campaign_models (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name varchar(60) NOT NULL CHECK (length(btrim(name)) > 0),
  saved_at timestamptz NOT NULL DEFAULT now(),
  digest bytea NOT NULL,
  photo bytea NOT NULL,
  thumbnail bytea NOT NULL,
  UNIQUE(owner_id, digest)
);
CREATE INDEX creator_campaign_models_recent ON public.creator_campaign_models(owner_id, saved_at DESC);
