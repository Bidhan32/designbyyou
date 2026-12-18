-- A saved image belongs to the creator independently of tool history.
CREATE TABLE public.creator_saved_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title varchar(120) NOT NULL CHECK (length(btrim(title)) > 0),
  tool varchar(64) NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  generated_at timestamptz,
  digest bytea NOT NULL CHECK (octet_length(digest)=32),
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  image bytea NOT NULL,
  thumbnail bytea NOT NULL,
  UNIQUE (owner_id,digest)
);
CREATE INDEX creator_saved_images_recent ON public.creator_saved_images(owner_id,saved_at DESC,id DESC);
