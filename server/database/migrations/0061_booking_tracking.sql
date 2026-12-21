CREATE TABLE booking_tracking_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  kind text NOT NULL,
  actor text NOT NULL DEFAULT 'system' CHECK (actor IN ('system','creator','designer')),
  note varchar(500),
  carrier varchar(80),
  tracking_number varchar(100),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX booking_tracking_history ON booking_tracking_events(booking_id,id);

-- Earlier stages are unknown for bookings already in progress.
INSERT INTO booking_tracking_events(booking_id,kind,created_at)
SELECT id, 'snapshot_' || status::text, coalesce(stage_started_at,updated_at,created_at,now())
FROM bookings WHERE scheduled_at IS NULL AND NOT needs_appointment AND status::text IN ('progress','accepted','review_prototype','final_production','review_final','review','completed','delivered');

CREATE FUNCTION record_booking_milestone() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE milestone text;
BEGIN
  IF NEW.scheduled_at IS NOT NULL OR NEW.needs_appointment THEN RETURN NEW; END IF;
  milestone := CASE NEW.status::text
    WHEN 'progress' THEN CASE WHEN OLD.status::text='review_prototype' THEN 'prototype_revision' ELSE 'accepted' END
    WHEN 'review_prototype' THEN 'prototype_submitted'
    WHEN 'final_production' THEN CASE WHEN OLD.status::text='review_final' THEN 'final_revision' ELSE 'prototype_approved' END
    WHEN 'review_final' THEN 'files_submitted'
    WHEN 'completed' THEN 'completed'
    WHEN 'cancelled' THEN 'cancelled'
    WHEN 'refunded' THEN 'refunded'
    ELSE NULL END;
  IF milestone IS NOT NULL AND (milestone NOT IN ('cancelled','refunded') OR EXISTS
    (SELECT 1 FROM booking_tracking_events WHERE booking_id=NEW.id)) THEN
    INSERT INTO booking_tracking_events(booking_id,kind) VALUES(NEW.id,milestone);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER booking_tracking_milestone AFTER UPDATE OF status ON bookings
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION record_booking_milestone();
