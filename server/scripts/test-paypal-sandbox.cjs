"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createPayPalSandbox, verifyCapturedOrder } = require("../services/paypalSandbox");
const { settlePayPalBooking } = require("../services/paypalBookingSettlement");
const { createWebhookHandler } = require("../services/paypalSandboxWebhook");
const { reconcilePayPalRefund } = require("../services/paypalBookingRefund");
const { sandboxConfig, preparePayPalOrder, capturePayPalOrder, cancelPayPalBooking } = require("../services/paypalBookingCheckout");

test("sandbox orders use server amounts and stable request IDs", async () => {
  const calls = [];
  const http = async (options) => { calls.push(options); return { data: { id: "order" } }; };
  http.post = async (url, body, options) => {
    calls.push({ url, body, options });
    return { data: { access_token: "sandbox-token" } };
  };
  const paypal = createPayPalSandbox({ clientId: "id", clientSecret: "secret", http });
  await paypal.createOrder({ bookingId: "booking-1", amountCents: 1200, requestId: "request-1" });
  assert.equal(calls[1].data.purchase_units[0].amount.value, "12.00");
  assert.equal(calls[1].headers["PayPal-Request-Id"], "request-1");
  assert.equal(calls[1].headers.Prefer, "return=representation");
  assert.match(calls[1].url, /^https:\/\/api-m\.sandbox\.paypal\.com\//);
  await assert.rejects(paypal.createOrder({ bookingId: "booking-1", amountCents: 1.5, requestId: "request-1" }));
  assert.throws(() => paypal.captureOrder("../bad", "request-1"));
});

test("sandbox payments cannot be enabled on a production server", () => {
  const env = { NODE_ENV: "production", PAYPAL_SANDBOX_ENABLED: "true", PAYPAL_SANDBOX_CLIENT_ID: "id", PAYPAL_SANDBOX_CLIENT_SECRET: "secret", DB_HOST: "localhost", STRIPE_SECRET_KEY: "sk_test_example" };
  assert.equal(sandboxConfig(env), null);
  assert.equal(sandboxConfig({ ...env, NODE_ENV: "development", DB_HOST: "remote.example" }), null);
  assert.equal(sandboxConfig({ ...env, NODE_ENV: "development", STRIPE_SECRET_KEY: "sk_live_example" }), null);
  assert.ok(sandboxConfig({ ...env, NODE_ENV: "development" }));
});

test("only a completed capture matching the stored booking and amount is accepted", () => {
  const order = { id: "order-1", status: "COMPLETED", purchase_units: [{
    reference_id: "booking-1", custom_id: "booking-1", payments: { captures: [{
      id: "capture-1", status: "COMPLETED", amount: { currency_code: "USD", value: "12.00" },
    }] },
  }] };
  const expected = { orderId: "order-1", bookingId: "booking-1", amountCents: 1200 };
  assert.equal(verifyCapturedOrder(order, expected).captureId, "capture-1");
  assert.equal(verifyCapturedOrder(order, { ...expected, amountCents: 1300 }), null);
  assert.equal(verifyCapturedOrder(order, { ...expected, orderId: "another" }), null);
  assert.equal(verifyCapturedOrder(order, { ...expected, bookingId: "another" }), null);
  order.purchase_units[0].payments.captures[0].status = "PENDING";
  assert.equal(verifyCapturedOrder(order, expected), null);
});

test("capture and refund use separate idempotency keys and the sandbox API", async () => {
  const calls = [];
  const http = async (options) => { calls.push(options); return { data: { id: "result" } }; };
  http.post = async () => ({ data: { access_token: "sandbox-token" } });
  const paypal = createPayPalSandbox({ clientId: "id", clientSecret: "secret", http });
  await paypal.captureOrder("ORDER123", "booking-1-capture");
  await paypal.refundCapture("CAPTURE123", "booking-1-refund");
  assert.equal(calls[0].url, "https://api-m.sandbox.paypal.com/v2/checkout/orders/ORDER123/capture");
  assert.equal(calls[1].url, "https://api-m.sandbox.paypal.com/v2/payments/captures/CAPTURE123/refund");
  assert.equal(calls[0].headers["PayPal-Request-Id"], "booking-1-capture");
  assert.equal(calls[1].headers["PayPal-Request-Id"], "booking-1-refund");
});

test("webhook validation fails closed and asks PayPal to verify complete notifications", async () => {
  const calls = [];
  const http = async (options) => { calls.push(options); return { data: { verification_status: "SUCCESS" } }; };
  http.post = async () => ({ data: { access_token: "sandbox-token" } });
  const paypal = createPayPalSandbox({ clientId: "id", clientSecret: "secret", http });
  const event = { id: "event", event_type: "PAYMENT.CAPTURE.COMPLETED" };
  const headers = { "paypal-auth-algo": "SHA256withRSA", "paypal-cert-url": "https://example.test/cert",
    "paypal-transmission-id": "transmission", "paypal-transmission-sig": "signature", "paypal-transmission-time": "time" };
  assert.equal(await paypal.verifyWebhook({ headers: {}, event, webhookId: "webhook-id" }), false);
  assert.equal(calls.length, 0);
  assert.equal(await paypal.verifyWebhook({ headers, event, webhookId: "webhook-id" }), true);
  assert.match(calls[0].url, /\/v1\/notifications\/verify-webhook-signature$/);
  assert.equal(calls[0].data.webhook_id, "webhook-id");
  assert.deepEqual(calls[0].data.webhook_event, event);
});

test("settlement records the quote once and rejects changed or closed bookings", async () => {
  const booking = { payment_provider:"paypal", provider_payment_id:"order-1", id: "booking-1", creator_id: "creator", designer_id: "designer", agreed_price: "10.00",
    membership_terms: { discount_cents: 0, fee_cents: 200, access_cents: 0 },
    status: "pending", escrow_locked: false, stripe_payment_intent_id: null };
  const payment = { order_id: "order-1", amount_cents: 1200, currency: "USD", status: "created" };
  const order = { id: "order-1", status: "COMPLETED", purchase_units: [{
    reference_id: "booking-1", custom_id: "booking-1", payments: { captures: [{ id: "capture-1", status: "COMPLETED",
      amount: { currency_code: "USD", value: "12.00" } }] },
  }] };
  const writes = [];
  const client = { async query(sql, args) {
    if (sql.startsWith("SELECT * FROM bookings")) return { rows: [booking] };
    if (sql.startsWith("SELECT * FROM booking_paypal")) return { rows: [payment] };
    writes.push({ sql, args }); return { rows: [] };
  } };
  assert.equal((await settlePayPalBooking(client, "booking-1", order)).status, "funded");
  assert.equal(writes.length, 4);
  assert.deepEqual(writes[3].args.slice(3, 6), [12, 2, 10]);
  writes.length = 0;
  booking.escrow_locked = true; payment.status = "captured"; payment.capture_id = "capture-1";
  assert.equal((await settlePayPalBooking(client, "booking-1", order)).idempotent, true);
  assert.equal(writes.length, 0);
  booking.escrow_locked = false; booking.status = "cancelled"; payment.status = "created";
  await assert.rejects(settlePayPalBooking(client, "booking-1", order));
  assert.equal(writes.length, 0);
  booking.status = "pending"; booking.stripe_payment_intent_id = "pi_existing";
  await assert.rejects(settlePayPalBooking(client, "booking-1", order), /not eligible/);
  assert.equal(writes.length, 0);
  booking.stripe_payment_intent_id = null; payment.amount_cents = 1300;
  await assert.rejects(settlePayPalBooking(client, "booking-1", order), /differs/);
  assert.equal(writes.length, 0);
});

test("webhook rejects invalid signatures and reconciles only verified completed captures", async () => {
  const booking = { payment_provider:"paypal", provider_payment_id:"ORDER1", creator_id: "creator", designer_id: "designer", agreed_price: "10.00",
    membership_terms: { discount_cents: 0, fee_cents: 200 }, status: "pending", escrow_locked: false };
  const payment = { order_id: "ORDER1", amount_cents: 1200, currency: "USD", status: "created" };
  const order = { id: "ORDER1", status: "COMPLETED", purchase_units: [{ reference_id: "booking-1", custom_id: "booking-1",
    payments: { captures: [{ id: "CAPTURE1", status: "COMPLETED", amount: { value: "12.00", currency_code: "USD" } }] } }] };
  const statements = [];
  const client = { async query(sql) { statements.push(sql);
    if (sql.startsWith("SELECT * FROM bookings")) return { rows: [booking] };
    if (sql.startsWith("SELECT * FROM booking_paypal")) return { rows: [payment] };
    return { rows: [] };
  }, release() {} };
  const db = { async query(sql) {
    if(sql.includes("FROM ai_credit_purchases"))return {rows:[]};
    assert.match(sql,/FROM public.booking_paypal_payments/);
    return {rows:[{booking_id:"booking-1"}]};
  }, async connect() { return client; } };
  let valid = false;
  const paypal = { async verifyWebhook() { return valid; }, async getOrder() { return order; } };
  const handler = createWebhookHandler({ db, makeClient: () => paypal,
    env: { PAYPAL_SANDBOX_ENABLED: "true", PAYPAL_SANDBOX_CLIENT_ID: "id", DB_HOST: "localhost", STRIPE_SECRET_KEY: "sk_test_example",
      PAYPAL_SANDBOX_CLIENT_SECRET: "secret", PAYPAL_SANDBOX_WEBHOOK_ID: "webhook" } });
  const event = { event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { supplementary_data: { related_ids: { order_id: "ORDER1" } } } };
  const request = { headers: {}, body: Buffer.from(JSON.stringify(event)) };
  const res = { sendStatus(code) { return code; } };
  assert.equal(await handler(request, res), 400);
  assert.equal(statements.length, 0);
  valid = true;
  assert.equal(await handler(request, res), 204);
  assert.equal(statements[0], "BEGIN");
  assert.equal(statements.at(-1), "COMMIT");
});

test("refund reconciliation reverses escrow only for a matching full refund", async () => {
  const booking = { payment_provider:"paypal", provider_payment_id:"ORDER1", creator_id: "creator", designer_id: "designer", agreed_price: "10.00",
    membership_terms: { discount_cents: 0, fee_cents: 200 }, status: "funded", escrow_locked: true };
  const payment = { order_id:"ORDER1", currency:"USD", capture_id: "capture-1", amount_cents: 1200, status: "captured" };
  const refund = { id: "refund-1", status: "COMPLETED", amount: { currency_code: "USD", value: "12.00" } };
  const writes = [];
  const client = { async query(sql, args) {
    if (sql.startsWith("SELECT * FROM bookings")) return { rows: [booking] };
    if (sql.startsWith("SELECT * FROM booking_paypal")) return { rows: [payment] };
    writes.push({ sql, args }); return { rows: [{ user_id: "designer" }] };
  } };
  await assert.rejects(reconcilePayPalRefund(client, "booking-1", "other", refund));
  await assert.rejects(reconcilePayPalRefund(client, "booking-1", "capture-1", { ...refund, amount: { currency_code: "USD", value: "10.00" } }));
  assert.equal(writes.length, 0);
  assert.equal((await reconcilePayPalRefund(client, "booking-1", "capture-1", refund)).status, "refunded");
  assert.equal(writes.length, 4);
  assert.deepEqual(writes[3].args.slice(3, 6), [12, 2, 10]);
  writes.length = 0; booking.status = "cancelled"; booking.escrow_locked = false;
  payment.status = "refunded"; payment.refund_id = "refund-1";
  assert.equal((await reconcilePayPalRefund(client, "booking-1", "capture-1", refund)).idempotent, true);
  assert.equal(writes.length, 0);
});

test("switching to PayPal prepares an unpaid order before cancelling Stripe and uses the stored quote", async () => {
  const actions = [];
  const booking = { id: "booking-1", creator_id: "creator", agreed_price: "10.00", status: "pending", escrow_locked: false,
    designer_id:"designer", stripe_payment_intent_id: "pi_1", membership_terms: { discount_cents: 0, fee_cents: 200 } };
  const client = { async query(sql, args) {
    if (sql.startsWith("SELECT * FROM bookings")) return { rows: [booking] };
    if (sql.startsWith("SELECT * FROM booking_paypal")) return { rows: [] };
    if (sql.startsWith("SELECT id FROM users")) return { rows: [{ id: "designer" }] };
    actions.push({ sql, args }); return { rows: [] };
  }, release() {} };
  const db = { async connect() { return client; } };
  const stripe = { paymentIntents: {
    async retrieve() { return { id: "pi_1", status: "requires_payment_method", amount:1200,currency:"usd", metadata: {designer_id:"designer", booking_id: "booking-1", creator_id: "creator" } }; },
    async cancel() { actions.push("stripe cancelled"); return { id:"pi_1", status: "canceled" }; },
  } };
  const paypal = { async createOrder(args) { actions.push({ create: args }); return { id: "ORDER1" }; } };
  assert.equal((await preparePayPalOrder({ checkoutVersion:"pi_1", validateDraft:async()=>null, expectedTotal:1200, db, stripe, paypal, bookingId: "booking-1", creatorId: "creator" })).orderId, "ORDER1");
  assert.ok(actions.indexOf("stripe cancelled") > actions.findIndex(a => a.create));
  assert.equal(actions.find(a => a.create).create.amountCents, 1200);
  assert.ok(actions.some(a => a.sql?.includes("stripe_payment_intent_id = NULL")));
  actions.length = 0;
  stripe.paymentIntents.retrieve = async () => ({ id: "pi_1", status: "succeeded", metadata: { booking_id: "booking-1", creator_id: "creator" } });
  await assert.rejects(preparePayPalOrder({ checkoutVersion:"pi_1", validateDraft:async()=>null, expectedTotal:1200, db, stripe, paypal, bookingId: "booking-1", creatorId: "creator" }));
  assert.ok(!actions.some(a => a.create));
});

test("capture confirms a stored PayPal order before updating escrow", async () => {
  const statements = [];
  const booking = { payment_provider:"paypal",provider_payment_id:"ORDER1", creator_id: "creator", designer_id: "designer", agreed_price: "10.00", status: "pending", escrow_locked: false,
    membership_terms: { discount_cents: 0, fee_cents: 200 } };
  const payment = { order_id: "ORDER1", amount_cents: 1200, currency: "USD", status: "created" };
  const client = { async query(sql) {
    statements.push(sql);
    if (sql.startsWith("SELECT * FROM bookings")) return { rows: [booking] };
    if (sql.startsWith("SELECT * FROM booking_paypal")) return { rows: [payment] };
    return { rows: [] };
  }, release() {} };
  let captured = false;
  const paypal = { async getOrder() { return captured ? {
    id: "ORDER1", status: "COMPLETED", purchase_units: [{ reference_id: "booking-1", custom_id: "booking-1",
      payments: { captures: [{ id: "capture-1", status: "COMPLETED", amount: { currency_code: "USD", value: "12.00" } }] } }],
  } : { id: "ORDER1", status: "APPROVED", purchase_units: [{ reference_id: "booking-1", custom_id: "booking-1", amount: { currency_code: "USD", value: "12.00" } }] }; }, async captureOrder() {
    assert.ok(statements.includes("COMMIT"), "capture state must commit before calling PayPal");
    captured = true;
    return { id: "ORDER1", status: "COMPLETED" }; // PayPal may return a minimal capture response.
  } };
  const result = await capturePayPalOrder({ validateDraft:async()=>null,orderId:"ORDER1",expectedTotal:1200,db: { async connect() { return client; } }, paypal,
    bookingId: "booking-1", creatorId: "creator" });
  assert.equal(result.status, "funded");
  assert.equal(statements.at(-1), "COMMIT");
  payment.amount_cents = 1300;
  let called = false;
  paypal.captureOrder = async () => { called = true; };
  await assert.rejects(capturePayPalOrder({ validateDraft:async()=>null,orderId:"ORDER1",expectedTotal:1200,db: { async connect() { return client; } }, paypal,
    bookingId: "booking-1", creatorId: "creator" }), /quote/);
  assert.equal(called, false);
});

test("cancellation does not cancel an in-flight PayPal capture", async () => {
  const writes = [];
  const booking = { payment_provider:"paypal", provider_payment_id:"ORDER1", id: "booking-1", status: "pending", escrow_locked: false };
  const payment = { order_id: "ORDER1", status: "capture_pending" };
  const client = { async query(sql) {
    if (sql.startsWith("SELECT * FROM booking_paypal")) return { rows: [payment] };
    writes.push(sql); return { rows: [] };
  } };
  const paypal = { async getOrder() { return { id: "ORDER1", status: "APPROVED" }; } };
  await assert.rejects(cancelPayPalBooking({ client, booking, paypal, reason: "cancel", userId: "creator" }));
  assert.equal(writes.length, 0);
  payment.status = "created";
  assert.equal((await cancelPayPalBooking({ client, booking, paypal, reason: "cancel", userId: "creator" })).status, "cancelled");
  assert.equal(writes.length, 2);
});

test("OAuth refreshes are shared, scoped to credentials and origin, and never replay a rejected capture", async () => {
  const { createMerchantClient } = require("../services/paypalSandbox");
  let issued = 0, captures = 0;
  const http = async ({method, headers}) => {
    if (method === "post") {
      captures++;
      throw Object.assign(new Error("revoked"), {response:{status:401}});
    }
    return {data:{authorization:headers.Authorization, purchase_units:[{payee:{merchant_id:"ABCDEFGHJKLMN"}}]}};
  };
  http.post = async () => ({data:{access_token:"token"+(++issued),expires_in:3600}});
  const options = {http,clientId:"id",clientSecret:"one"};
  const sandbox = createPayPalSandbox(options);
  await Promise.all([sandbox.getOrder("one"),createPayPalSandbox(options).getOrder("two")]);
  await sandbox.getOrder("three");
  assert.equal(issued,1);
  await createPayPalSandbox({...options, clientSecret:"two"}).getOrder("one");
  await createMerchantClient({...options,mode:"live",merchantId:"ABCDEFGHJKLMN"}).getOrder("one");
  assert.equal(issued,3);
  await assert.rejects(sandbox.captureOrder("one","request"),/revoked/);
  assert.equal(captures,1);
  assert.equal((await sandbox.getOrder("one")).authorization,"Bearer token4");
});

test("failed and nearly expired PayPal tokens are not reused", async () => {
  let issued = 0;
  const http = async () => ({data:{}});
  http.post = async () => {
    if (++issued === 1) throw new Error("unavailable");
    return {data:{access_token:"short",expires_in:30}};
  };
  const client = createPayPalSandbox({http,clientId:"id",clientSecret:"test"});
  await assert.rejects(client.getOrder("one"),/unavailable/);
  await client.getOrder("one");
  await client.getOrder("one");
  assert.equal(issued,3);
});
