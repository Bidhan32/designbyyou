"use strict";

const tiers = [
  { level: "diamond", minimum: 50, percent: 30 },
  { level: "platinum", minimum: 35, percent: 25 },
  { level: "gold", minimum: 20, percent: 20 },
  { level: "silver", minimum: 5, percent: 15 },
  { level: "bronze", minimum: 0, percent: 10 },
];

function tierForCount(count) {
  return tiers.find(t => count >= t.minimum) || tiers.at(-1);
}

// The creator's discount, booking fee and optional access purchase never change this amount.
function lockEarnings(terms, baseCents) {
  const tier = tiers.find(t => t.level === terms.designer_level.toLowerCase());
  if (!tier || !Number.isSafeInteger(baseCents) || baseCents <= 0) throw Error("Invalid payout quote.");
  return { ...terms, payout: { percent: tier.percent, cents: Math.round(baseCents * tier.percent / 100) } };
}

function payoutFor(booking, nextCount) {
  const locked = booking.membership_terms?.payout;
  const base = Math.round(Number(booking.agreed_price) * 100);
  if (!Number.isSafeInteger(base) || base <= 0) throw Error("Invalid booking price.");
  if (locked !== undefined) {
    if (!Number.isInteger(locked?.percent) || locked.percent <= 0 || locked.percent > 100 ||
        locked.cents !== Math.round(base * locked.percent / 100)) throw Error("Invalid locked payout.");
    return locked;
  }
  // Older bookings used the tier reached on completion.
  const { percent } = tierForCount(nextCount);
  return { percent, cents: Math.round(base * percent / 100) };
}

const visibleFields = [
  "id", "creator_id", "designer_id", "design_id", "booking_type", "brief_text", "deadline",
  "status", "escrow_locked", "dispute_hold", "created_at", "updated_at", "scheduled_at",
  "tracking_stage", "creator_timezone", "stage_started_at", "follow_up_at", "alterations_remaining",
  "prototype_file_url", "prototype_message", "prototype_model_url", "prototype_tryon_image_url",
  "delivery_file_url", "delivery_message", "delivery_model_url", "delivery_tryon_image_url",
  "revision_notes", "cancellation_reason", "cancelled_at", "refund_status", "refunded_at",
  "refund_requested_at", "cancellation_requested_by", "sender_name", "sender_avatar",
  "receiver_name", "receiver_avatar", "reference_design_title",
];

function designerBooking(row) {
  const result = Object.fromEntries(visibleFields.filter(k => Object.hasOwn(row,k)).map(k => [k,row[k]]));
  if (row.status === "completed") {
    result.earnings = row.credited == null ? null : { amount: row.credited, final: true };
  }
  return result;
}

module.exports = { tierForCount, lockEarnings, payoutFor, designerBooking };
