-- Preserve paid history even after escrow is released or refunded.
ALTER TABLE bookings ADD COLUMN request_sent_at timestamptz,
  ADD COLUMN needs_appointment boolean NOT NULL DEFAULT false;
UPDATE bookings b SET request_sent_at = coalesce(b.created_at, now())
WHERE b.escrow_locked OR b.status IN ('completed','delivered','refunded')
   OR EXISTS (SELECT 1 FROM transactions t WHERE t.reference_id=b.id AND t.transaction_type='escrow_lock');

-- Drop only unsent legacy draft mail. Retain delivered keys for deduplication.
DELETE FROM booking_emails m USING bookings b
WHERE b.id=m.booking_id AND b.request_sent_at IS NULL AND m.due_at IS NOT NULL;

CREATE FUNCTION publish_paid_booking() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.escrow_locked AND NEW.status IN ('funded','progress')
     AND NEW.request_sent_at IS NULL AND NOT NEW.needs_appointment THEN
    NEW.request_sent_at := now();
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER publish_paid_booking BEFORE INSERT OR UPDATE OF status,escrow_locked,needs_appointment
ON bookings FOR EACH ROW EXECUTE FUNCTION publish_paid_booking();

CREATE OR REPLACE FUNCTION queue_booking_emails() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_name text;
BEGIN
  IF NEW.request_sent_at IS NULL OR NEW.escrow_locked IS NOT TRUE THEN RETURN NEW; END IF;
  IF NEW.status='funded' AND (TG_OP='INSERT' OR OLD.request_sent_at IS NULL) THEN
    event_name := 'requested';
  ELSIF NEW.status='progress' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status
    OR OLD.escrow_locked IS DISTINCT FROM NEW.escrow_locked) THEN
    event_name := 'confirmed';
  ELSE RETURN NEW;
  END IF;
  INSERT INTO booking_emails(booking_id,event,recipient)
    VALUES (NEW.id,event_name,'creator'),(NEW.id,event_name,'designer') ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER booking_mail_events ON bookings;
CREATE TRIGGER booking_mail_events AFTER INSERT OR UPDATE OF status,escrow_locked,needs_appointment
ON bookings FOR EACH ROW EXECUTE FUNCTION queue_booking_emails();
