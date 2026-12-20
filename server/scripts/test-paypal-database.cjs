"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { settlePayPalBooking } = require("../services/paypalBookingSettlement");
const { cancelPayPalBooking } = require("../services/paypalBookingCheckout");

test("PayPal settlement and refund use the real schema atomically", async t => {
  require("dotenv").config({ quiet: true });
  const sandbox = await require("./support/sandbox-database.cjs").sandboxDatabase();
  t.after(() => sandbox.dispose());
  const db = sandbox.pool, creator = crypto.randomUUID(), designer = crypto.randomUUID(), booking = crypto.randomUUID();
  for (const [id, role] of [[creator, "creator"], [designer, "designer"]]) {
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,$2,'Fixture',$3,'fixture')", [id, role, `${id}@example.invalid`]);
  }
  await db.query(`INSERT INTO bookings(id, creator_id, designer_id, brief_text, agreed_price, deadline, status, escrow_locked, membership_terms)
    VALUES($1,$2,$3,'Test',10,now()+interval '1 day','pending',false,$4::jsonb)`,
  [booking, creator, designer, JSON.stringify({ discount_cents: 0, fee_cents: 200, access_cents: 0 })]);
  await db.query("INSERT INTO booking_paypal_payments(booking_id,order_id,currency,amount_cents) VALUES($1,'ORDER1','USD',1200)", [booking]);
  await db.query("UPDATE bookings SET payment_provider='paypal',provider_payment_id='ORDER1' WHERE id=$1",[booking]);
  const order = { id: "ORDER1", status: "COMPLETED", purchase_units: [{ reference_id: booking, custom_id: booking,
    payments: { captures: [{ id: "CAPTURE1", status: "COMPLETED", amount: { currency_code: "USD", value: "12.00" } }] } }] };
  const client = await db.connect();
  try {
    await client.query("BEGIN"); await settlePayPalBooking(client, booking, order); await client.query("COMMIT");
    await client.query("BEGIN"); assert.equal((await settlePayPalBooking(client, booking, order)).idempotent, true); await client.query("COMMIT");
    assert.equal(Number((await db.query("SELECT pending_escrow_balance FROM designer_wallets WHERE user_id=$1", [designer])).rows[0].pending_escrow_balance), 10);
    await client.query("BEGIN");
    const row = (await client.query("SELECT * FROM bookings WHERE id=$1 FOR UPDATE", [booking])).rows[0];
    let refundedCapture;
    const paypal = { async refundCapture(id) { refundedCapture = id; return { id: "REFUND1", status: "COMPLETED", amount: { currency_code: "USD", value: "12.00" } }; } };
    await cancelPayPalBooking({ client, booking: row, paypal, reason: "sandbox test", userId: creator });
    await client.query("COMMIT");
    assert.equal(refundedCapture, "CAPTURE1");
    assert.equal(Number((await db.query("SELECT pending_escrow_balance FROM designer_wallets WHERE user_id=$1", [designer])).rows[0].pending_escrow_balance), 0);
    assert.equal((await db.query("SELECT status FROM bookings WHERE id=$1", [booking])).rows[0].status, "cancelled");
    const entries = (await db.query("SELECT transaction_type, payment_provider FROM transactions WHERE reference_id=$1", [booking])).rows;
    assert.equal(entries.length, 2); assert.ok(entries.every(entry => entry.payment_provider === "paypal"));

    // A different PayPal booking can finish the same designer workflow as Stripe.
    const completedBooking = crypto.randomUUID();
    await db.query("INSERT INTO designer_profiles(user_id,portfolio_url,total_completed_bookings) VALUES($1,'https://example.invalid',0)", [designer]);
    await db.query(`INSERT INTO bookings(id,creator_id,designer_id,brief_text,agreed_price,deadline,status,escrow_locked,membership_terms)
      VALUES($1,$2,$3,'Test',10,now()+interval '1 day','pending',false,$4::jsonb)`,
    [completedBooking, creator, designer, JSON.stringify({ discount_cents: 0, fee_cents: 200, access_cents: 0, rewards_per_1000_usd: 0 })]);
    await db.query("INSERT INTO booking_paypal_payments(booking_id,order_id,currency,amount_cents) VALUES($1,'ORDER2','USD',1200)", [completedBooking]);
    await db.query("UPDATE bookings SET payment_provider='paypal',provider_payment_id='ORDER2' WHERE id=$1",[completedBooking]);
    const secondOrder = { ...order, id: "ORDER2", purchase_units: [{ ...order.purchase_units[0], reference_id: completedBooking,
      custom_id: completedBooking, payments: { captures: [{ ...order.purchase_units[0].payments.captures[0], id: "CAPTURE2" }] } }] };
    await client.query("BEGIN"); await settlePayPalBooking(client, completedBooking, secondOrder); await client.query("COMMIT");
    await db.query("UPDATE bookings SET status='review_final' WHERE id=$1", [completedBooking]);
    const { isolatedServer } = require("./support/isolated-app.cjs");
    const controller = isolatedServer({ db, stripe: {} }).load("controllers/P2PBookingController.js");
    const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    await db.query("UPDATE booking_paypal_payments SET status='review_required' WHERE booking_id=$1",[completedBooking]);
    await controller.releaseP2PPayout({user:{id:creator},params:{id:completedBooking}},response);
    assert.equal(response.statusCode,409);
    await db.query("UPDATE booking_paypal_payments SET status='captured' WHERE booking_id=$1",[completedBooking]);
    await controller.releaseP2PPayout({ user: { id: creator }, params: { id: completedBooking } }, response);
    assert.equal(response.statusCode, 200);
    assert.equal((await db.query("SELECT status FROM bookings WHERE id=$1", [completedBooking])).rows[0].status, "completed");
    const ledger = await db.query("SELECT payment_provider,provider_payment_id FROM transactions WHERE reference_id=$1 AND transaction_type='escrow_release'",[completedBooking]);
    assert.deepEqual(ledger.rows,[{payment_provider:"paypal",provider_payment_id:"CAPTURE2"}]);
    const wallet = (await db.query("SELECT pending_escrow_balance,available_balance FROM designer_wallets WHERE user_id=$1", [designer])).rows[0];
    assert.equal(Number(wallet.pending_escrow_balance), 0);
    assert.equal(Number(wallet.available_balance), 1); // Existing Bronze share: 10% of $10.
  } finally { client.release(); }
});
