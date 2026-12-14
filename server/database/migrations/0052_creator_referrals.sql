CREATE TABLE public.creator_referral_codes (
  creator_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Za-z0-9_-]{32}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.creator_referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  referred_id uuid NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','rewarded','rejected')),
  referrer_points integer NOT NULL DEFAULT 10 CHECK (referrer_points = 10),
  referred_points integer NOT NULL DEFAULT 5 CHECK (referred_points = 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  rewarded_at timestamptz,
  CHECK (referrer_id <> referred_id),
  CHECK ((status = 'rewarded') = (rewarded_at IS NOT NULL))
);
CREATE INDEX creator_referrals_referrer_created ON public.creator_referrals (referrer_id, created_at DESC);
CREATE INDEX creator_referrals_pending ON public.creator_referrals (created_at) WHERE status = 'pending';
