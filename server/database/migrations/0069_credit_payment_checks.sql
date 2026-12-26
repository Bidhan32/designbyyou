ALTER TABLE public.ai_credit_purchases
  ADD COLUMN check_state text NOT NULL DEFAULT 'pending'
    CHECK(check_state IN ('pending','processing','closed','expired','review','verified')),
  ADD COLUMN last_checked_at timestamptz,
  ADD COLUMN next_check_at timestamptz DEFAULT (now()+interval '5 minutes'),
  ADD COLUMN check_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN check_token uuid;
UPDATE public.ai_credit_purchases SET check_state='verified',next_check_at=NULL WHERE paid_at IS NOT NULL;
CREATE INDEX ai_credit_checks_due ON public.ai_credit_purchases(next_check_at)
  WHERE next_check_at IS NOT NULL AND provider_order IS NOT NULL;
