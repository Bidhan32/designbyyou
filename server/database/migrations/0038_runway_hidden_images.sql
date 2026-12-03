CREATE TABLE public.creator_runway_hidden_images (
  creator_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  image_id uuid NOT NULL,
  PRIMARY KEY (creator_id, image_id)
);
