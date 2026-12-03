ALTER TABLE bookings ADD COLUMN stage_started_at timestamptz;
ALTER TABLE bookings ALTER COLUMN stage_started_at SET DEFAULT now();

CREATE FUNCTION track_booking_stage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.stage_started_at := now();
  ELSE
    NEW.stage_started_at := coalesce(OLD.stage_started_at, OLD.updated_at, OLD.created_at);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER booking_stage_clock BEFORE UPDATE ON bookings
FOR EACH ROW EXECUTE FUNCTION track_booking_stage();

-- Advisory only. No payment, cancellation or acceptance is triggered.
CREATE FUNCTION booking_follow_up(b bookings) RETURNS timestamptz LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN b.status='funded' THEN coalesce(b.stage_started_at,b.updated_at,b.created_at) + interval '48 hours'
    WHEN b.status IN ('review_prototype','review_final')
      THEN coalesce(b.stage_started_at,b.updated_at,b.created_at) + interval '72 hours'
    WHEN b.status IN ('progress','final_production') THEN b.deadline
  END
$$;
