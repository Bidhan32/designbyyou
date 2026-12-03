ALTER TABLE users ADD COLUMN legacy_discount_subscription_id text;
UPDATE users SET legacy_discount_subscription_id = stripe_subscription_id
WHERE subscription_status IN ('active','trialing','past_due');

-- One outstanding unlock per creator, including bookings awaiting a refund.
CREATE UNIQUE INDEX bookings_pending_designer_unlock ON bookings (creator_id)
WHERE (membership_terms->>'access_cents')::integer > 0
  AND status NOT IN ('completed','cancelled');
