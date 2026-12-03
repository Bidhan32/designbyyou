ALTER TABLE designer_payout_requests ADD COLUMN sent_before_hold boolean NOT NULL DEFAULT false;
ALTER TABLE booking_disputes ADD COLUMN amount bigint,
  ADD COLUMN currency text,
  ADD COLUMN review_version uuid NOT NULL DEFAULT gen_random_uuid();
CREATE TABLE booking_dispute_reviews (
  review_version uuid PRIMARY KEY,
  dispute_id text NOT NULL REFERENCES booking_disputes(dispute_id),
  reviewer uuid NOT NULL REFERENCES users(id),
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  amount bigint NOT NULL CHECK(amount > 0),
  currency text NOT NULL,
  coverage text NOT NULL CHECK(length(coverage) BETWEEN 12 AND 1000)
);
