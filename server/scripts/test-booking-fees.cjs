const { test } = require("node:test");
const assert = require("node:assert/strict");
const { bookingTerms, freeBookingFeeCents } = require("../services/bookingMembership");

test("free booking fee uses the agreed price and exact bracket boundaries", () => {
  for (const [price, fee] of [[1,200],[2000,200],[2001,500],[4999,500],[5000,800],[9999,800],[10000,1000],[19999,1000],[20000,2000],[49999,2000],[50000,3000],[99999,3000],[100000,4000],[149999,4000],[150000,5000],[199999,5000],[200000,6000],[249999,6000],[250000,7000],[300000,8000]]) {
    assert.equal(freeBookingFeeCents(price), fee, `price ${price} cents`);
  }
  assert.equal(freeBookingFeeCents(0), 0);
  assert.throws(() => freeBookingFeeCents(-1));
});

test("eligible paid plans waive the fee while unrecognized plans use free pricing", async () => {
  const previous = { ...process.env };
  process.env.STRIPE_SECRET_KEY = "sk_test_fixture";
  process.env.CREATOR_SUBSCRIPTION_BASIC_TEST_PRICE_ID = "price_basic_fixture";
  process.env.CREATOR_SUBSCRIPTION_PRO_TEST_PRICE_ID = "price_pro_fixture";
  const db = { query: async (_sql, args) => ({ rows: [{ tier: args[1], version: 1, booking_fee_usd_cents: 500, rewards_per_1000_usd: 0, alteration_limit: 1, purchase_discount_percent: 0 }] }) };
  try {
    for (const id of ["price_basic_fixture", "price_pro_fixture"]) {
      assert.equal((await bookingTerms(db, { id: "user", stripe_subscription_price_id: id }, true, 10000)).fee_cents, 0);
    }
    assert.equal((await bookingTerms(db, { id: "user", stripe_subscription_price_id: "price_unknown" }, true, 10000)).fee_cents, 1000);
    assert.equal((await bookingTerms(db, { id: "user" }, false, 1000)).fee_cents, 200);
  } finally {
    for (const key of ["STRIPE_SECRET_KEY", "CREATOR_SUBSCRIPTION_BASIC_TEST_PRICE_ID", "CREATOR_SUBSCRIPTION_PRO_TEST_PRICE_ID"]) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
});
