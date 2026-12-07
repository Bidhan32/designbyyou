CREATE TABLE designer_hours (
  designer_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  timezone text NOT NULL,
  weekdays integer[] NOT NULL,
  opens time NOT NULL,
  closes time NOT NULL CHECK (closes >= opens + interval '30 minutes' AND closes > opens),
  days_off date[] NOT NULL
);

ALTER TABLE bookings ADD COLUMN creator_timezone text;
CREATE TABLE booking_emails (
  booking_id uuid REFERENCES bookings(id) ON DELETE CASCADE,
  event text NOT NULL,
  recipient text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  due_at timestamptz DEFAULT now(),
  PRIMARY KEY (booking_id,event,recipient)
);
CREATE INDEX booking_emails_due ON booking_emails(due_at) WHERE due_at IS NOT NULL;

CREATE FUNCTION queue_booking_emails() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_name text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    event_name := 'requested';
  ELSIF NEW.status = 'progress' AND NEW.escrow_locked
    AND (OLD.status IS DISTINCT FROM NEW.status OR OLD.escrow_locked IS DISTINCT FROM NEW.escrow_locked) THEN
    event_name := 'confirmed';
  ELSE
    RETURN NEW;
  END IF;
  INSERT INTO booking_emails(booking_id,event,recipient)
    VALUES (NEW.id,event_name,'creator'),(NEW.id,event_name,'designer') ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER booking_mail_events AFTER INSERT OR UPDATE OF status,escrow_locked ON bookings
FOR EACH ROW EXECUTE FUNCTION queue_booking_emails();
