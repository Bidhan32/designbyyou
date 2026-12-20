-- A separate record preserves the existing Stripe booking history. Application
-- code must lock the booking and this record before changing payment state.
CREATE TABLE public.booking_paypal_payments (
  booking_id uuid PRIMARY KEY REFERENCES public.bookings(id),
  order_id text NOT NULL UNIQUE,
  capture_id text UNIQUE,
  refund_id text UNIQUE,
  currency text NOT NULL CHECK (currency = 'USD'),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  status text NOT NULL DEFAULT 'created' CHECK (status IN (
    'created', 'capture_pending', 'captured', 'refund_pending',
    'refunded', 'refund_failed', 'cancelled', 'review_required'
  )),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
