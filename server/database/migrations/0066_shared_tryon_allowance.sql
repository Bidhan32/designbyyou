-- Count charged and in-flight fittings even after their previews are removed.
-- Existing accounts can have more than seven recent fittings at rollout.
CREATE INDEX tryon_shared_usage ON public.ai_image_reservations (creator_id, created_at DESC)
  WHERE tool IN ('creator_virtual_tryon_jobs','runway_overage')
    AND NOT booking_fitting AND status <> 'failed';

CREATE FUNCTION public.shared_tryon_usage(member uuid)
RETURNS TABLE(used integer, next_at timestamptz) LANGUAGE sql STABLE AS $$
  SELECT count(*)::int, (array_agg(created_at ORDER BY created_at DESC))[least(7,count(*)::int)] + interval '24 hours'
  FROM public.ai_image_reservations
  WHERE creator_id=member AND tool IN ('creator_virtual_tryon_jobs','runway_overage')
    AND NOT booking_fitting AND status <> 'failed' AND created_at > now()-interval '24 hours'
$$;

CREATE FUNCTION public.enforce_shared_tryon_limit(member uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('creator_tryon_' || member::text));
  IF (SELECT used FROM public.shared_tryon_usage(member)) > 7 THEN
    RAISE EXCEPTION USING ERRCODE='DB429', MESSAGE='Seven shared try-ons per rolling 24 hours.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_tryon_allowance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.booking_id IS NOT NULL THEN
    UPDATE public.ai_image_reservations SET booking_fitting=true
      WHERE tool='creator_virtual_tryon_jobs' AND image_id=NEW.id AND creator_id=NEW.creator_id;
  ELSE
    PERFORM public.enforce_shared_tryon_limit(NEW.creator_id);
  END IF;
  RETURN NEW;
END;
$$;

-- Runway reserves separately after creating the job. Reject within that same
-- transaction so neither a charge nor a job survives a rejected fitting.
CREATE OR REPLACE FUNCTION public.reserve_runway_fitting(member uuid, job uuid, allow_paid boolean)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF allow_paid IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE='DB405', MESSAGE='Confirm 10 AI credits for this fitting.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('creator_tryon_' || member::text));
  PERFORM public.reserve_ai_image(member,'runway_overage',job);
  PERFORM public.enforce_shared_tryon_limit(member);
END;
$$;
