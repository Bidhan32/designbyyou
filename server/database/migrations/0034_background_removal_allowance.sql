-- NULL retains the original settlement amount for pre-rollout reservations.
ALTER TABLE public.ai_image_reservations ADD COLUMN reserved_credits integer CHECK (reserved_credits IN (0,5));
CREATE INDEX background_removal_free_usage ON public.ai_image_reservations(creator_id,created_at)
    WHERE tool='background_remover' AND reserved_credits=0 AND status<>'failed';

CREATE FUNCTION public.background_removals_remaining(member uuid) RETURNS integer LANGUAGE sql STABLE AS $$
    SELECT greatest(0,2-count(*)::integer) FROM public.ai_image_reservations
    WHERE creator_id=member AND tool='background_remover' AND reserved_credits=0
      AND created_at >= (date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
      AND (status='completed' OR (status='reserved' AND created_at>=now()-interval '30 minutes'))
$$;

CREATE FUNCTION public.reserve_background_removal(member uuid, image uuid, allow_paid boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE funds record; charge integer;
BEGIN
    -- ai_image_balance locks the creator and expires abandoned synchronous reservations.
    SELECT * INTO funds FROM public.ai_image_balance(member,false);
    IF EXISTS (SELECT 1 FROM public.ai_image_reservations WHERE creator_id=member AND tool='background_remover' AND image_id=image) THEN
        RAISE unique_violation USING MESSAGE='Duplicate background removal';
    END IF;
    charge := CASE WHEN public.background_removals_remaining(member)>0 THEN 0 ELSE 5 END;
    IF charge>0 THEN
        IF NOT allow_paid THEN
            RAISE EXCEPTION USING ERRCODE='DB405', MESSAGE='Both free removals have been used today. Another removal costs 5 AI credits.';
        END IF;
        IF funds.available<charge THEN
            RAISE EXCEPTION USING ERRCODE='DB402', MESSAGE='This background removal needs 5 AI credits.';
        END IF;
        IF funds.paid_period IS NOT NULL THEN
            UPDATE public.membership_ai_credit_periods SET spent=spent+charge WHERE user_id=member AND period_start=funds.paid_period;
        ELSE
            UPDATE public.free_ai_credit_months SET allocated=allocated+charge WHERE user_id=member AND month_start=funds.free_month;
        END IF;
    END IF;
    INSERT INTO public.ai_image_reservations(creator_id,tool,image_id,paid_credit_period,free_credit_month,reserved_credits)
        VALUES(member,'background_remover',image,funds.paid_period,funds.free_month,charge);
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
