-- Only digests of browser tokens and networks are retained. No user credit rows.
CREATE TABLE public.guest_image_trials (
  id uuid PRIMARY KEY,
  visitor text NOT NULL,
  network text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL CHECK (state IN ('running','ready','failed')),
  request_id text,
  poll_after timestamptz NOT NULL DEFAULT now(),
  preview bytea CHECK (octet_length(preview) <= 1048576)
);
CREATE UNIQUE INDEX guest_image_active ON public.guest_image_trials (visitor) WHERE state <> 'failed';
CREATE INDEX guest_image_age ON public.guest_image_trials (created_at);
CREATE INDEX guest_image_network ON public.guest_image_trials (network,created_at);
