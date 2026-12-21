-- One durable job per milestone, including repeated review cycles.
-- Acceptance is already covered by the existing booking confirmation.
CREATE FUNCTION queue_tracking_notification() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target text;
BEGIN
  IF NEW.kind = 'accepted' OR NEW.kind LIKE 'snapshot_%' THEN RETURN NEW; END IF;
  target := CASE
    WHEN NEW.actor='creator' OR NEW.kind IN ('prototype_approved','prototype_revision','final_revision','completed') THEN 'designer'
    WHEN NEW.actor='designer' OR NEW.kind IN ('prototype_submitted','files_submitted') THEN 'creator'
    ELSE NULL END;
  INSERT INTO booking_emails(booking_id,event,recipient)
  SELECT NEW.booking_id, 'tracking:' || NEW.id || ':' || NEW.kind, who
  FROM (VALUES ('creator'),('designer')) AS recipients(who)
  WHERE target IS NULL OR target=who
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER booking_tracking_mail AFTER INSERT ON booking_tracking_events
FOR EACH ROW EXECUTE FUNCTION queue_tracking_notification();
