ALTER TABLE booking_tracking_events
  ADD COLUMN estimated_completion date,
  ADD COLUMN progress_photo bytea CHECK (octet_length(progress_photo)<=1048576),
  ADD COLUMN is_stage boolean GENERATED ALWAYS AS
    (kind NOT IN ('note','shipment_update','reply','delay','admin_note','resolved')) STORED;
ALTER TABLE admin_activity DROP CONSTRAINT admin_activity_action_check,
  ADD CONSTRAINT admin_activity_action_check CHECK (action IN
  ('designer_review','account_status','account_role','bank_verification','manual_payout','showcase_publish','project_tracking'));

-- Operational fields only. No price, bank information or private images in the list.
CREATE VIEW project_tracking_summary AS
SELECT b.id,b.status,b.deadline,b.dispute_hold,b.creator_id,b.designer_id,
  c.full_name AS creator,d.full_name AS designer,t.kind AS stage,
  last_event.created_at AS last_update,
  eta.estimated_completion,
  coalesce(issue.kind='delay',false) AS reported,
  CASE WHEN t.kind IN ('manufacturing_accepted','making','quality_check')
       THEN eta.estimated_completion<current_date
       WHEN b.status IN ('progress','accepted','final_production')
       THEN coalesce(eta.estimated_completion,b.deadline::date)<current_date
       ELSE false END AS overdue
FROM bookings b JOIN users c ON c.id=b.creator_id JOIN users d ON d.id=b.designer_id
JOIN LATERAL (SELECT kind FROM booking_tracking_events WHERE booking_id=b.id AND is_stage ORDER BY id DESC LIMIT 1) t ON true
JOIN LATERAL (SELECT created_at FROM booking_tracking_events WHERE booking_id=b.id ORDER BY id DESC LIMIT 1) last_event ON true
LEFT JOIN LATERAL (SELECT kind FROM booking_tracking_events WHERE booking_id=b.id AND kind IN ('delay','resolved') ORDER BY id DESC LIMIT 1) issue ON true
LEFT JOIN LATERAL (SELECT estimated_completion FROM booking_tracking_events
  WHERE booking_id=b.id AND (estimated_completion IS NOT NULL OR kind IN ('completed','manufacturing_requested','withdrawn','declined','manufactured'))
  ORDER BY id DESC LIMIT 1) eta ON true
WHERE b.request_sent_at IS NOT NULL AND b.scheduled_at IS NULL AND NOT b.needs_appointment;
