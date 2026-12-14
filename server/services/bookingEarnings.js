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
  "creator_timezone", "stage_started_at", "follow_up_at", "alterations_remaining",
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
  } else if (row.status !== "cancelled" && (row.membership_terms?.payout || row.designer_completed != null)) {
    const { cents } = payoutFor(row, Number(row.designer_completed) + 1);
    result.earnings = { amount: (cents / 100).toFixed(2), final: false, locked: !!row.membership_terms?.payout };
  }
  return result;
}

// Only interpolate fixed SQL identifiers. The internal wallet holds the full service escrow.
const legacyPercent = tiers.map(t => `WHEN coalesce(profile.total_completed_bookings,0)+1 >= ${t.minimum} THEN ${t.percent}`).join(" ");
function pendingEarningsSql(owner) {
  return `(SELECT coalesce(sum(coalesce((job.membership_terms #>> '{payout,cents}')::numeric,
            round(job.agreed_price * (CASE ${legacyPercent} END)))),0) / 100
          FROM bookings job LEFT JOIN designer_profiles profile ON profile.user_id=job.designer_id
          WHERE job.designer_id=${owner} AND job.escrow_locked AND job.status NOT IN ('completed','cancelled'))`;
}

module.exports = { tierForCount, lockEarnings, payoutFor, designerBooking, pendingEarningsSql };
