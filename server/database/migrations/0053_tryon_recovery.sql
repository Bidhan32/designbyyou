-- Booking jobs share the private creator job lifecycle, with separate quota accounting.
ALTER TABLE public.creator_virtual_tryon_jobs
  ADD COLUMN booking_id uuid REFERENCES public.bookings(id),
  ADD COLUMN booking_phase text,
  ADD COLUMN booking_source_hash text,
  ADD COLUMN poll_after timestamptz,
  ADD CONSTRAINT tryon_booking_source CHECK (
    (booking_id IS NULL AND booking_phase IS NULL AND booking_source_hash IS NULL)
    OR (NOT weekly_runway AND booking_id IS NOT NULL AND booking_phase IS NOT NULL
        AND booking_phase IN ('prototype','final') AND booking_source_hash IS NOT NULL)
  );
CREATE INDEX tryon_booking_history ON public.creator_virtual_tryon_jobs
  (creator_id,booking_id,booking_phase,created_at DESC) WHERE booking_id IS NOT NULL;
CREATE INDEX tryon_poll_due ON public.creator_virtual_tryon_jobs (poll_after)
  WHERE NOT weekly_runway AND status IN ('submitting','processing','saving');

-- Credit rows survive history deletion. Mark bookings separately so clearing
-- history cannot reset the standalone allowance or consume a booking slot.
ALTER TABLE public.ai_image_reservations ADD COLUMN booking_fitting boolean NOT NULL DEFAULT false;
CREATE INDEX tryon_daily_usage ON public.ai_image_reservations (creator_id,created_at)
  WHERE tool='creator_virtual_tryon_jobs' AND status<>'failed' AND NOT booking_fitting;

CREATE FUNCTION public.check_tryon_allowance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.booking_id IS NOT NULL THEN
    UPDATE public.ai_image_reservations SET booking_fitting=true
      WHERE tool='creator_virtual_tryon_jobs' AND image_id=NEW.id AND creator_id=NEW.creator_id;
  ELSE
    PERFORM pg_advisory_xact_lock(hashtext('creator_tryon_' || NEW.creator_id::text));
    IF (SELECT count(*) FROM public.ai_image_reservations
        WHERE creator_id=NEW.creator_id AND tool='creator_virtual_tryon_jobs'
          AND NOT booking_fitting AND status<>'failed'
          AND created_at>now()-interval '24 hours')>7 THEN
      RAISE EXCEPTION USING ERRCODE='DB429', MESSAGE='Seven virtual try-ons per rolling 24 hours.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
-- Alphabetical trigger order puts these after tryon_image_credit, including
-- when a previously refunded storage retry creates a new reservation.
CREATE TRIGGER tryon_quota_insert AFTER INSERT ON public.creator_virtual_tryon_jobs
  FOR EACH ROW WHEN (NOT NEW.weekly_runway) EXECUTE FUNCTION public.check_tryon_allowance();
CREATE TRIGGER tryon_quota_retry AFTER UPDATE OF status ON public.creator_virtual_tryon_jobs
  FOR EACH ROW WHEN (NOT NEW.weekly_runway AND OLD.status='failed' AND NEW.status='saving')
  EXECUTE FUNCTION public.check_tryon_allowance();
