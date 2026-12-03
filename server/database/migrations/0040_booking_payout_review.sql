ALTER TABLE bookings ADD COLUMN dispute_hold boolean NOT NULL DEFAULT false,
  ADD COLUMN designer_share_percent smallint;
CREATE INDEX bookings_designer_hold ON bookings(designer_id) WHERE dispute_hold;
CREATE TABLE booking_disputes (
  dispute_id text PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES bookings(id),
  status text NOT NULL,
  event_time bigint NOT NULL,
  closed boolean NOT NULL
);
CREATE INDEX ON booking_disputes(booking_id);
