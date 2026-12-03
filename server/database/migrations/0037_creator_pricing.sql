ALTER TABLE public.designer_profiles ADD COLUMN starting_rate numeric(5,2)
    CHECK (starting_rate > 0 AND starting_rate <= 200);

-- Keep historical amounts for settlement of jobs submitted before rollout.
ALTER TABLE public.ai_image_reservations
    DROP CONSTRAINT ai_image_reservations_reserved_credits_check,
    ADD CHECK (reserved_credits IN (0,5,10,30));

CREATE OR REPLACE FUNCTION public.reserve_ai_image(member uuid, tool_name text, image uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    funds record;
    charge integer := CASE WHEN tool_name='creator_model_jobs' THEN 30 ELSE 10 END;
BEGIN
    SELECT * INTO funds FROM public.ai_image_balance(member,false);
    INSERT INTO public.ai_image_reservations(creator_id,tool,image_id,paid_credit_period,free_credit_month,reserved_credits)
        VALUES(member,tool_name,image,funds.paid_period,funds.free_month,charge);
    IF funds.available < charge THEN
        RAISE EXCEPTION USING ERRCODE='DB402', MESSAGE=format('This generation requires %s AI credits.',charge);
    END IF;
    IF funds.paid_period IS NOT NULL THEN
        UPDATE public.membership_ai_credit_periods SET spent=spent+charge WHERE user_id=member AND period_start=funds.paid_period;
    ELSE
        UPDATE public.free_ai_credit_months SET allocated=allocated+charge WHERE user_id=member AND month_start=funds.free_month;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.runway_remaining(member uuid) RETURNS integer LANGUAGE sql STABLE AS 'SELECT 0';
CREATE OR REPLACE FUNCTION public.background_removals_remaining(member uuid) RETURNS integer LANGUAGE sql STABLE AS 'SELECT 0';

CREATE OR REPLACE FUNCTION public.reserve_runway_fitting(member uuid, job uuid, allow_paid boolean)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF allow_paid IS NOT TRUE THEN
        RAISE EXCEPTION USING ERRCODE='DB405', MESSAGE='Confirm 10 AI credits for this fitting.';
    END IF;
    PERFORM public.reserve_ai_image(member,'runway_overage',job);
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_background_removal(member uuid, image uuid, allow_paid boolean)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF allow_paid IS NOT TRUE THEN
        RAISE EXCEPTION USING ERRCODE='DB405', MESSAGE='Refresh to confirm 10 AI credits for background removal.';
    END IF;
    PERFORM public.reserve_ai_image(member,'background_remover',image);
END;
$$;

CREATE OR REPLACE FUNCTION public.settle_runway_fitting() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status='failed' THEN
        DELETE FROM public.runway_free_fittings WHERE job_id=NEW.id;
    END IF;
    UPDATE public.ai_image_reservations SET status=NEW.status
        WHERE creator_id=NEW.creator_id AND tool='runway_overage' AND image_id=NEW.id AND status='reserved'
        RETURNING credits_used INTO NEW.credits_used;
    NEW.credits_used := coalesce(NEW.credits_used,0);
    RETURN NEW;
END;
$$;
