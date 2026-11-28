-- Completed free fittings survive job/history deletion. Start the new policy at rollout.
CREATE TABLE public.runway_free_fittings (
    creator_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    week_start date NOT NULL,
    job_id uuid PRIMARY KEY
);
CREATE INDEX runway_free_fittings_week ON public.runway_free_fittings(creator_id,week_start);

CREATE FUNCTION public.runway_remaining(member uuid) RETURNS integer LANGUAGE sql STABLE AS $$
    SELECT greatest(0,10-count(*)::integer) FROM public.runway_free_fittings
    WHERE creator_id=member AND week_start=date_trunc('week',now() AT TIME ZONE 'UTC')::date
$$;

-- Called in the same creator-locked transaction that inserts the job.
CREATE FUNCTION public.reserve_runway_fitting(member uuid, job uuid, allow_paid boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE funds record;
BEGIN
    IF public.runway_remaining(member)>0 THEN
        INSERT INTO public.runway_free_fittings VALUES(member,date_trunc('week',now() AT TIME ZONE 'UTC')::date,job);
        RETURN;
    END IF;
    IF NOT allow_paid THEN
        RAISE EXCEPTION USING ERRCODE='DB405', MESSAGE='Your 10 free fittings for this week are used.';
    END IF;
    SELECT * INTO funds FROM public.ai_image_balance(member,false);
    IF funds.available<5 THEN
        RAISE EXCEPTION USING ERRCODE='DB402', MESSAGE='This fitting needs 5 AI credits. Your free fittings reset on Monday (UTC).';
    END IF;
    IF funds.paid_period IS NOT NULL THEN
        UPDATE public.membership_ai_credit_periods SET spent=spent+5 WHERE user_id=member AND period_start=funds.paid_period;
    ELSE
        UPDATE public.free_ai_credit_months SET allocated=allocated+5 WHERE user_id=member AND month_start=funds.free_month;
    END IF;
    INSERT INTO public.ai_image_reservations(creator_id,tool,image_id,paid_credit_period,free_credit_month)
        VALUES(member,'runway_overage',job,funds.paid_period,funds.free_month);
END;
$$;

CREATE FUNCTION public.settle_runway_fitting() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status='failed' THEN
        DELETE FROM public.runway_free_fittings WHERE job_id=NEW.id;
    END IF;
    UPDATE public.ai_image_reservations SET status=NEW.status
        WHERE creator_id=NEW.creator_id AND tool='runway_overage' AND image_id=NEW.id AND status='reserved';
    NEW.credits_used := CASE WHEN FOUND AND NEW.status='completed' THEN 5 ELSE 0 END;
    RETURN NEW;
END;
$$;
CREATE TRIGGER runway_fitting_settlement BEFORE UPDATE OF status ON public.creator_virtual_tryon_jobs
    FOR EACH ROW WHEN (NEW.weekly_runway AND OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('completed','failed'))
    EXECUTE FUNCTION public.settle_runway_fitting();

CREATE OR REPLACE FUNCTION public.settle_text_image_credits() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    source public.membership_ai_credit_periods%ROWTYPE;
    free_source public.free_ai_credit_months%ROWTYPE;
    next_allowance integer;
    charge integer := CASE WHEN to_jsonb(OLD)->>'tool' = 'runway_overage' THEN 5 ELSE 10 END;
BEGIN
    IF OLD.paid_credit_period IS NULL AND OLD.free_credit_month IS NULL THEN RETURN NEW; END IF;
    IF OLD.status IN ('failed','completed') AND NEW.status <> OLD.status THEN
        RAISE EXCEPTION 'Cannot reopen a settled generation';
    END IF;
    IF NEW.status = 'completed' THEN NEW.credits_used := charge; END IF;
    IF NEW.status <> 'failed' OR OLD.status = 'failed' THEN RETURN NEW; END IF;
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
