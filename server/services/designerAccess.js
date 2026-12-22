const levels = [
  ["Bronze", 0, 200, 0],
  ["Silver", 5, 300, 50],
  ["Gold", 20, 500, 100],
  ["Platinum", 35, 1500, 200],
  ["Diamond", 50, 3000, 300],
];

function priceAccess(plan, base, history) {
  const rank = levels.findLastIndex(([,count]) => count <= Number(history.completed));
  const [level,,threshold,fee] = levels[rank];
  const remaining = Math.max(0, threshold * 100 - Number(history.spent));
  const unlocked = rank <= Number(history.paid_rank) || !remaining;
  const access = unlocked ? 0 : Math.min(remaining, Math.max(0, fee * 100 - Number(history.paid)));
  const multiplier = { basic: 1, pro: 2 }[plan.tier];
  const bronzePending = !!multiplier && !history.legacy && rank === 0 && remaining > 0;
  const percent = !multiplier || history.legacy ? plan.discount_percent
    : bronzePending ? 0 : (rank + 1) * multiplier;
  return {
    ...plan, designer_level: level, access_rank: rank, access_cents: access,
    unlock_pending: access > 0 && Boolean(history.pending),
    ...(access > 0 && history.pending_id ? {
      unlock_booking_id: history.pending_id,
      unlock_is_draft: history.pending_draft,
    } : {}),
    remaining_cents: remaining, bronze_pending: bronzePending,
    discount_percent: percent, discount_cents: Math.round(base * percent / 100),
  };
}

// A payable draft occupies the same unique slot as a funded unlock. Exclude
// only the draft being verified, never a booking ID supplied by the browser.
async function designerTerms(db, creatorId, designerId, plan, base, currentDraftId = null) {
  const { rows:[history] } = await db.query(`
    SELECT coalesce(dp.total_completed_bookings,0) AS completed,
      c.legacy_discount_subscription_id = c.stripe_subscription_id AS legacy,
      totals.*, outstanding.id IS NOT NULL AS pending, outstanding.id AS pending_id,
      (outstanding.status IN ('pending','awaiting_payment') AND NOT outstanding.escrow_locked
        AND NOT COALESCE(outstanding.dispute_hold,false)) AS pending_draft
    FROM users c JOIN users d ON d.id=$2 AND d.role='designer' AND d.approval_status='approved'
    LEFT JOIN designer_profiles dp ON dp.user_id=d.id
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(agreed_price*100 - coalesce((membership_terms->>'discount_cents')::int,0))
               FILTER (WHERE status='completed'),0) AS spent,
        coalesce(sum((membership_terms->>'access_cents')::int) FILTER (WHERE status='completed'),0) AS paid,
        coalesce(max((membership_terms->>'access_rank')::int) FILTER
          (WHERE status='completed' AND (membership_terms->>'access_cents')::int>0),0) AS paid_rank
      FROM bookings WHERE creator_id=c.id
    ) totals
    LEFT JOIN bookings outstanding ON outstanding.creator_id=c.id
      AND (outstanding.membership_terms->>'access_cents')::int>0
      AND outstanding.status NOT IN ('completed','cancelled')
      AND outstanding.id IS DISTINCT FROM $3::uuid
    WHERE c.id=$1`,[creatorId, designerId, currentDraftId]);
  return history && priceAccess(plan,base,history);
}

function publicPlan(plan) {
  plan = { ...plan, booking_fee_usd_cents: require("./bookingMembership").BOOKING_FEE_CENTS };
  const multiplier = {basic:1,pro:2}[plan.tier];
  if (!multiplier) return plan.tier === "enterprise"
    ? {...plan,minimum_discount_booking_cents:1000000} : plan;
  return {...plan,purchase_discount_percent:null,bronze_discount_spend_cents:levels[0][2]*100,
    discounts_by_level:Object.fromEntries(levels.map(([level],i)=>[level,(i+1)*multiplier]))};
}
module.exports = { designerTerms, priceAccess, publicPlan };
