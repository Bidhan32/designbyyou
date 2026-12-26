CREATE TABLE public.ai_credit_purchases (
 id uuid PRIMARY KEY, creator_id uuid NOT NULL REFERENCES public.users(id),
 provider text NOT NULL CHECK(provider IN ('stripe','paypal')),
 amount_cents integer NOT NULL CHECK(amount_cents>0), credits integer NOT NULL CHECK(credits>0),
 provider_order text, stripe_intent text UNIQUE, capture_id text, refunded_cents integer NOT NULL DEFAULT 0 CHECK(refunded_cents BETWEEN 0 AND amount_cents),
 disputed boolean NOT NULL DEFAULT false, paid_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(provider,provider_order), UNIQUE(provider,capture_id)
);
CREATE INDEX ai_credit_purchase_owner ON public.ai_credit_purchases(creator_id,created_at DESC);
CREATE TABLE public.ai_credit_refunds (
 provider_refund text PRIMARY KEY, purchase_id uuid NOT NULL REFERENCES public.ai_credit_purchases(id),
 amount_cents integer NOT NULL CHECK(amount_cents>0)
);
-- Usage is independent of monthly rollover. A reversed payment cannot restore already spent credits.
CREATE TABLE public.ai_pack_usage (
 creator_id uuid PRIMARY KEY REFERENCES public.users(id), spent integer NOT NULL DEFAULT 0 CHECK(spent>=0)
);
ALTER TABLE public.ai_image_reservations ADD COLUMN pack_used integer NOT NULL DEFAULT 0 CHECK(pack_used BETWEEN 0 AND reserved_credits);
ALTER TABLE public.creator_text_to_image_jobs ADD COLUMN pack_used integer NOT NULL DEFAULT 0 CHECK(pack_used BETWEEN 0 AND 10);

CREATE FUNCTION public.pack_balance(member uuid) RETURNS integer LANGUAGE sql STABLE AS $$
 SELECT greatest(0,coalesce(sum((credits*(amount_cents-refunded_cents))/amount_cents),0)
  -coalesce((SELECT spent FROM public.ai_pack_usage WHERE creator_id=member),0))::integer
 FROM public.ai_credit_purchases WHERE creator_id=member AND paid_at IS NOT NULL AND NOT disputed;
$$;

CREATE OR REPLACE FUNCTION public.allocate_image_credits(member uuid, charge integer)
RETURNS TABLE(available integer, paid_period timestamptz, free_month date, pack_used integer)
LANGUAGE plpgsql AS $$
DECLARE
    current_month date := date_trunc('month',now() AT TIME ZONE 'UTC')::date;
BEGIN
    PERFORM 1 FROM public.users WHERE id=member FOR UPDATE;
    -- A crashed synchronous worker can never deliver its result.
    UPDATE public.ai_image_reservations SET status='failed'
      WHERE creator_id=member AND tool IN ('booking_tryon','background_remover')
        AND status='reserved' AND created_at < now()-interval '30 minutes';
    SELECT p.granted+p.carried-p.spent,p.period_start INTO available,paid_period
      FROM public.membership_ai_credit_periods p
      WHERE p.user_id=member AND p.period_start<=now() AND p.period_end>now();
    IF NOT FOUND THEN
        free_month := current_month;
        INSERT INTO public.free_ai_credit_months(user_id,month_start,allowance)
          SELECT member,current_month,50+coalesce((
            SELECT CASE WHEN month_start=(current_month-interval '1 month')::date
                        THEN greatest(0,allowance-tester_bonus-allocated)/10 ELSE 5 END
            FROM public.free_ai_credit_months WHERE user_id=member AND month_start<current_month
            ORDER BY month_start DESC LIMIT 1),0)
          ON CONFLICT DO NOTHING;
        SELECT f.allowance-f.allocated INTO available FROM public.free_ai_credit_months f
          WHERE f.user_id=member AND f.month_start=current_month;

    END IF;
    pack_used:=greatest(0,charge-available);
    available:=available+public.pack_balance(member);
    IF available>=charge AND charge>0 THEN
        IF pack_used>0 THEN
            INSERT INTO public.ai_pack_usage(creator_id,spent) VALUES(member,pack_used)
              ON CONFLICT(creator_id) DO UPDATE SET spent=ai_pack_usage.spent+EXCLUDED.spent;
        END IF;
        IF paid_period IS NOT NULL THEN
            UPDATE public.membership_ai_credit_periods SET spent=spent+charge-pack_used
              WHERE user_id=member AND period_start=paid_period;
        ELSE
            UPDATE public.free_ai_credit_months SET allocated=allocated+charge-pack_used
              WHERE user_id=member AND month_start=free_month;
        END IF;
    END IF;
    RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.ai_image_balance(member uuid,reserve_image boolean)
RETURNS TABLE(available integer,paid_period timestamptz,free_month date) LANGUAGE sql AS $$
 SELECT available,paid_period,free_month FROM public.allocate_image_credits(member,CASE WHEN reserve_image THEN 10 ELSE 0 END);
$$;

CREATE OR REPLACE FUNCTION public.reserve_ai_image(member uuid,tool_name text,image uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE funds record; charge integer:=10;
BEGIN
 IF tool_name='creator_model_jobs' THEN
   SELECT CASE WHEN to_jsonb(j)->>'kind' IN ('avatar','avatar_head') THEN 40 ELSE 30 END
    INTO STRICT charge FROM public.creator_model_jobs j WHERE j.id=image AND j.creator_id=member;
 END IF;
 SELECT * INTO funds FROM public.allocate_image_credits(member,charge);
 INSERT INTO public.ai_image_reservations(creator_id,tool,image_id,paid_credit_period,free_credit_month,reserved_credits,pack_used)
 VALUES(member,tool_name,image,funds.paid_period,funds.free_month,charge,funds.pack_used);
 IF funds.available<charge THEN
   RAISE EXCEPTION USING ERRCODE='DB402', MESSAGE=format('This generation requires %s AI credits.',charge);
 END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.settle_text_image_credits() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    source public.membership_ai_credit_periods%ROWTYPE;
    free_source public.free_ai_credit_months%ROWTYPE;
    next_allowance integer;
    charge integer := coalesce((to_jsonb(OLD)->>'reserved_credits')::integer,
        CASE WHEN to_jsonb(OLD)->>'tool' = 'runway_overage' THEN 5 ELSE 10 END);
BEGIN
    IF OLD.paid_credit_period IS NULL AND OLD.free_credit_month IS NULL THEN RETURN NEW; END IF;
    IF OLD.status IN ('failed','completed') AND NEW.status <> OLD.status THEN
        RAISE EXCEPTION 'Cannot reopen a settled generation';
    END IF;
    IF NEW.status = 'completed' THEN NEW.credits_used := charge; END IF;
    IF NEW.status <> 'failed' OR OLD.status = 'failed' THEN RETURN NEW; END IF;
    IF charge=0 THEN RETURN NEW; END IF;
    PERFORM 1 FROM public.users WHERE id = OLD.creator_id FOR UPDATE;
    IF OLD.pack_used>0 THEN
        UPDATE public.ai_pack_usage SET spent=spent-OLD.pack_used WHERE creator_id=OLD.creator_id;
        charge:=charge-OLD.pack_used;
    END IF;
    IF OLD.paid_credit_period IS NOT NULL THEN
        UPDATE public.membership_ai_credit_periods SET spent = spent - charge
        WHERE user_id = OLD.creator_id AND period_start = OLD.paid_credit_period RETURNING * INTO STRICT source;
        LOOP
            next_allowance := (source.granted + source.carried - source.spent) / 10;
            UPDATE public.membership_ai_credit_periods SET carried = next_allowance
            WHERE user_id = OLD.creator_id AND period_start = source.period_end AND carried <> next_allowance
            RETURNING * INTO source;
            EXIT WHEN NOT FOUND;
        END LOOP;
    ELSE
        UPDATE public.free_ai_credit_months SET allocated = allocated - charge
        WHERE user_id = OLD.creator_id AND month_start = OLD.free_credit_month RETURNING * INTO STRICT free_source;
        LOOP
            next_allowance := 50 + greatest(0, free_source.allowance - free_source.tester_bonus - free_source.allocated) / 10;
            UPDATE public.free_ai_credit_months SET allowance = next_allowance + tester_bonus
            WHERE user_id = OLD.creator_id AND month_start = (free_source.month_start + interval '1 month')::date
                AND allowance <> next_allowance + tester_bonus RETURNING * INTO free_source;
            EXIT WHEN NOT FOUND;
        END LOOP;
    END IF;
    NEW.credits_used := 0;
    RETURN NEW;
END;
$$;
