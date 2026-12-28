const { membershipTier, stripeMode } = require("./membershipInvoiceCredits");
const BOOKING_FEE_CENTS = 500;
const enterpriseDiscount = Object.freeze({minimum_cents:1000000,percent:35});
const appointmentFee = scheduledAt => scheduledAt ? BOOKING_FEE_CENTS : 0;

async function bookingTerms(db, creator, hasSubscription, baseCents) {
  if (!Number.isSafeInteger(baseCents) || baseCents < 0) throw Error("Invalid booking price.");
  const standardTier = hasSubscription && membershipTier(creator.stripe_subscription_price_id, stripeMode());
  const { rows: [plan] } = await db.query(
    `SELECT p.* FROM membership_plan_versions p
      LEFT JOIN creator_enterprise_terms e ON e.user_id=$1 AND e.tier=p.tier
        AND e.plan_version=p.version AND now()>=e.starts_at AND now()<e.ends_at
      WHERE e.user_id IS NOT NULL OR p.tier=$2
      ORDER BY (e.user_id IS NOT NULL) DESC, p.version DESC LIMIT 1`,
    [creator.id, standardTier || "free"]);
  if (!plan || [plan.rewards_per_1000_usd, plan.alteration_limit, plan.purchase_discount_percent].some(v => !Number.isInteger(v))) {
    throw new Error("Booking membership terms are incomplete.");
  }
  const discount = plan.tier === "enterprise"
    ? (baseCents >= enterpriseDiscount.minimum_cents ? enterpriseDiscount.percent : 0)
    : plan.purchase_discount_percent;
  return {
    tier: plan.tier, version: plan.version,
    fee_cents: BOOKING_FEE_CENTS,
    discount_percent: discount,
    discount_cents: Math.round(baseCents * discount / 100),
    rewards_per_1000_usd: plan.rewards_per_1000_usd,
    alterations: plan.alteration_limit,
  };
}

module.exports = { enterpriseDiscount, bookingTerms, BOOKING_FEE_CENTS, appointmentFee };
