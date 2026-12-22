-- Retry bookkeeping only. Never change capture eligibility on a lookup failure.
CREATE TABLE public.paypal_expiry_checks (
  booking_id uuid PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  order_id text,
  attempts integer NOT NULL CHECK (attempts > 0),
  reason varchar(80) NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  retry_at timestamptz NOT NULL,
  needs_review boolean NOT NULL
);
