CREATE TABLE public.registration_identity_reviews (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  date_of_birth date NOT NULL,
  city varchar(100) NOT NULL,
  country varchar(100) NOT NULL,
  phone varchar(16) NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
  id_document bytea NOT NULL,
  certificate bytea,
  reviewed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX registration_identity_reviews_pending ON public.registration_identity_reviews (created_at) WHERE status = 'pending';
