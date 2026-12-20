const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const Stripe = require("stripe");
const { isolatedServer, assertTestKey } = require("./support/isolated-app.cjs");
process.env.STRIPE_SECRET_KEY = "sk_test_offline";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_dby_offline_test";
process.env.STRIPE_CONNECT_WEBHOOK_SECRET = "whsec_dby_offline_test";

const creator = crypto.randomUUID(), designer = crypto.randomUUID(), bookingId = crypto.randomUUID();
const booking = { id: bookingId, creator_id: creator, designer_id: designer, agreed_price: "100.00",
  booking_type: "commission", client_request_id: bookingId, stripe_payment_intent_id: "pi_test_owned",
  status: "pending", escrow_locked: false };
function controllerFor(current = booking) {
  const queries = [];
  const client = { async query(sql) {
    queries.push(sql);
    if (/SELECT \*\s+FROM bookings/i.test(sql)) return { rows: [current] };
    if (/SELECT\s+gross_amount\s+FROM transactions/i.test(sql)) return { rows: [{ gross_amount: "110.00" }] };
    throw new Error("Unexpected financial write or query");
  } };
  return { controller: isolatedServer({ db: client, stripe: {} }).load("controllers/P2PBookingController.js"), client, queries };
}
function payment() {
  return { id: "pi_test_owned", status: "succeeded", amount: 11000, amount_received: 11000, currency: "usd",
    metadata: { booking_id: bookingId, creator_id: creator, designer_id: designer, client_request_id: bookingId,
      booking_type: "commission", base_price_cents: "10000", connection_fee_cents: "1000",
      total_charge_cents: "11000", transaction_purpose: "p2p_escrow_deposit" } };
}

function checkoutFixture(fields = {}, intentFields = {}, cancelStatus = "canceled") {
  const row = { ...booking, ...fields };
  const calls = [];
  const client = {
    release() {},
    async query(sql, args) {
      if (/SELECT \*\s+FROM bookings/i.test(sql)) return { rows: [row] };
      if (/UPDATE bookings/i.test(sql)) {
        calls.push("write");
        assert.deepEqual(args, ["cancelled", "Creator cancelled during checkout", creator, bookingId]);
        row.status = args[0];
        return { rows: [row] };
      }
      assert.match(sql, /^(BEGIN|COMMIT|ROLLBACK)$/);
    },
  };
  const stripe = { paymentIntents: {
    async retrieve() {
      calls.push("retrieve");
      return { ...payment(), amount_received: 0, status: "requires_payment_method", ...intentFields };
    },
    async cancel(id) {
      calls.push("cancel");
      return { id, status: cancelStatus };
    },
  } };
  const controller = isolatedServer({ db: { connect: async () => client }, stripe }).load("controllers/P2PBookingController.js");
  async function run() {
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } };
    await controller.cancelCheckout({ user: { id: creator }, params: { id: bookingId } }, res);
    return res;
  }
  return { calls, run };
}

test("checkout cancels only once and recovers an already cancelled intent", async () => {
  const fixture = checkoutFixture();
  assert.equal((await fixture.run()).body.status, "success");
  assert.equal((await fixture.run()).body.idempotent, true);
  assert.deepEqual(fixture.calls, ["retrieve", "cancel", "write"]);
  const retry = checkoutFixture({ status: "awaiting_payment" }, { status: "canceled" });
  assert.equal((await retry.run()).body.status, "success");
  assert.deepEqual(retry.calls, ["retrieve", "write"]);
});

test("checkout rejects other creators, funded bookings and non-card payments before Stripe", async () => {
  for (const fields of [{ creator_id: designer }, { status: "funded" }, { escrow_locked: true },
    { payment_provider: "other" }, { payment_provider: "paypal" }, { stripe_payment_intent_id: null }, { stripe_refund_id: "re_test" }]) {
    const fixture = checkoutFixture(fields);
    assert.equal((await fixture.run()).statusCode, fields.creator_id ? 404 : 409);
    assert.deepEqual(fixture.calls, []);
  }
});

test("checkout never finalizes if payment changed or ownership is uncertain", async () => {
  for (const intent of [{ status: "processing" }, { status: "succeeded" }, { status: "requires_capture" },
    { metadata: {} }, { amount_received: 100 }]) {
    const fixture = checkoutFixture({}, intent);
    assert.equal((await fixture.run()).statusCode, 409);
    assert.deepEqual(fixture.calls, ["retrieve"]);
  }
  const race = checkoutFixture({}, {}, "succeeded");
  assert.equal((await race.run()).statusCode, 409);
  assert.deepEqual(race.calls, ["retrieve", "cancel"]);
});

test("sandbox runner refuses live and unknown keys before side effects", () => {
  assert.doesNotThrow(() => assertTestKey("sk_test_example"));
  assert.doesNotThrow(() => assertTestKey("rk_test_example"));
  for (const key of ["sk_live_example", "rk_live_example", "", "unknown"]) assert.throws(() => assertTestKey(key), /test key/);
});

for (const [label, mutate] of [
  ["unpaid intent", (pi) => { pi.status = "requires_payment_method"; }],
  ["wrong currency", (pi) => { pi.currency = "npr"; }],
  ["wrong access fee", (pi) => { pi.metadata.access_cents = "30000"; }],
  ["wrong purpose", (pi) => { pi.metadata.transaction_purpose = "other"; }],
  ["wrong creator", (pi) => { pi.metadata.creator_id = crypto.randomUUID(); }],
  ["wrong designer", (pi) => { pi.metadata.designer_id = crypto.randomUUID(); }],
  ["wrong intent", (pi) => { pi.id = "pi_other"; }],
  ["partial receipt", (pi) => { pi.amount_received = 10000; }],
  ["forged total", (pi) => { pi.metadata.total_charge_cents = "1"; }],
]) {
  test(`escrow rejects ${label} before financial writes`, async () => {
    const { controller, client } = controllerFor();
    const pi = payment(); mutate(pi);
    const result = await controller.processEscrowLockInternal(pi, client);
    assert.equal(result.success, false);
  });
}

test("Diamond fee is recorded separately from the discounted service escrow", async () => {
  const current = {...booking, membership_terms:{fee_cents:0,access_cents:30000,discount_cents:1000}};
  const {controller} = controllerFor(current);
  const pi = payment();
  pi.amount = pi.amount_received = 39000;
  Object.assign(pi.metadata,{access_cents:"30000",connection_fee_cents:"0",discount_cents:"1000",total_charge_cents:"39000"});
  let wallet,ledger;
  const result = await controller.processEscrowLockInternal(pi,{async query(sql,args){
    if (/SELECT \*\s+FROM bookings/i.test(sql)) return {rows:[current]};
    if (/INSERT INTO designer_wallets/i.test(sql)) wallet=args;
    if (/INSERT INTO transactions/i.test(sql)) ledger=args;
    return {rows:[],rowCount:1};
  }});
  assert.equal(result.success,true);
  assert.equal(Number(wallet[1]),90);
  assert.deepEqual(ledger.slice(3,6).map(Number),[390,300,90]);
});

test("a repeated succeeded payment cannot credit escrow twice", async () => {
  const { controller, client } = controllerFor({ ...booking, status: "funded", escrow_locked: true });
  const result = await controller.processEscrowLockInternal(payment(), client);
  assert.equal(result.success, true);
  assert.equal(result.idempotent, true);
});

test("a Stripe event cannot fund a booking switched to PayPal", async () => {
  const { controller, client, queries } = controllerFor({ ...booking, payment_provider: "paypal", stripe_payment_intent_id: null });
  const result = await controller.processEscrowLockInternal(payment(), client);
  assert.equal(result.success, false);
  assert.match(result.reason, /cannot fund a PayPal booking/);
  assert.equal(queries.length, 1);
});

test("late payment cannot reopen a cancelled booking", async () => {
  const { controller, client } = controllerFor({ ...booking, status: "cancelled" });
  const result = await controller.processEscrowLockInternal(payment(), client);
  assert.equal(result.ignored, true);
});

test("partial refund cannot release reserved escrow", async () => {
  const { controller, client } = controllerFor({ ...booking, status: "refund_pending", escrow_locked: true });
  const result = await controller.processRefundUpdatedInternal({ id: "re_test", payment_intent: "pi_test_owned",
    amount: 10000, status: "succeeded", metadata: { booking_id: bookingId, expected_refund_cents: "10000" } }, client);
  assert.equal(result.success, false);
  assert.match(result.reason, /full refund/);
});

test("an external refund after earnings release requires manual reconciliation", async () => {
  const { controller, client } = controllerFor({ ...booking, status: "completed", escrow_locked: false });
  const result = await controller.processRefundUpdatedInternal({ id: "re_test", payment_intent: "pi_test_owned",
    amount: 11000, status: "succeeded", metadata: { booking_id: bookingId, expected_refund_cents: "11000" } }, client);
  assert.equal(result.success, true);
  assert.equal(result.ignored, true);
  assert.equal(result.manualReconciliationRequired, true);
});

for (const [completed, expectedTier, expectedCommission] of [[0, "bronze", 10], [4, "silver", 15], [19, "gold", 20], [34, "platinum", 25], [49, "diamond", 30]]) {
  test(`completed booking ${completed + 1} pays ${expectedTier} designer commission`, async () => {
    let walletMovement;
    const db = { async query(sql, values) {
      if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(sql)) return { rows: [] };
      if (/SELECT \*\s+FROM bookings/i.test(sql)) return { rows: [{ ...booking, status: "review_final", escrow_locked: true }] };
      if (/FROM designer_profiles/i.test(sql)) return { rows: [{ tier: "bronze", total_completed_bookings: completed }] };
      if (/UPDATE designer_wallets/i.test(sql)) { walletMovement = values; return { rows: [{ user_id: designer }] }; }
      if (/UPDATE bookings[\s\S]*RETURNING\s+creator_reward_points/i.test(sql)) return { rows: [{ creator_reward_points: 20 }] };
      if (/INSERT INTO creator_profiles/i.test(sql)) return { rows: [{ xp_points: 20 }] };
      if (/UPDATE (bookings|designer_profiles)|INSERT INTO transactions/i.test(sql)) return { rows: [] };
      throw new Error("Unexpected release SQL");
    }, release() {} };
    const controller = isolatedServer({ db: { connect: async () => db }, stripe: {} }).load("controllers/P2PBookingController.js");
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    await controller.releaseP2PPayout({ user: { id: creator, role: "creator" }, params: { id: bookingId } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.payout.tier, expectedTier);
    assert.equal(res.body.payout.designerCommission, expectedCommission);
    assert.equal(res.body.payout.platformRetained, 100 - expectedCommission);
    assert.deepEqual(walletMovement, [100, expectedCommission, designer]);
  });
}

test("signed booking disputes hold payouts and tolerate duplicate and delayed events", async t => {
  require("dotenv").config({quiet:true});
  const sandbox = await require("./support/sandbox-database.cjs").sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const db=sandbox.pool;
  for (const [id,role] of [[creator,"creator"],[designer,"designer"]]) {
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,$2,'Fixture',$3,'fixture')",[id,role,id+"@example.invalid"]);
  }
  await db.query("INSERT INTO bookings(creator_id,designer_id,brief_text,agreed_price,deadline,status,stripe_payment_intent_id,escrow_locked,stage_started_at) VALUES($1,$2,'Fixture',200,now(),'funded','pi_fixture',true,now()-interval '49 hours')",[creator,designer]);
  const stripe=new Stripe("sk_test_offline");
  const router=isolatedServer({db,stripe}).load("routes/webhookController.js");
  const handle=router.stack.find(l=>l.route?.path==="/stripe").route.stack[0].handle;
  async function event(id,type,status,created,hold,dispute="dp_one"){
    const payload=JSON.stringify({id:"evt_"+id,type:"charge.dispute."+type,created,livemode:false,
      data:{object:{id:dispute,object:"dispute",amount:20000,currency:"usd",status,livemode:false,payment_intent:"pi_fixture"}}});
    const signature=stripe.webhooks.generateTestHeaderString({payload,secret:process.env.STRIPE_WEBHOOK_SECRET});
    const res={status(code){this.code=code;return this;},json(body){this.body=body;}};
    await handle({body:Buffer.from(payload),get:()=>signature},res);
    assert.equal(res.code,200,JSON.stringify(res.body));
    assert.equal(await require("../services/bookingDisputes").payoutHeld(db,designer),hold);
  }
  await event("one","created","needs_response",100,true);
  await db.query("INSERT INTO designer_profiles(user_id,portfolio_url,total_completed_bookings) VALUES($1,'fixture',4)",[designer]);
  const controller=isolatedServer({db,stripe}).load("controllers/P2PBookingController.js");
  const pipeline={status(code){this.code=code;return this;},json(body){this.body=body;}};
  await controller.getUnifiedPeerPipeline({user:{id:designer}},pipeline);
  assert.equal(pipeline.code,200);
  assert.equal(pipeline.body.data[0].dispute_hold,true);
  assert.equal(Object.hasOwn(pipeline.body.data[0], "earnings"), false);
  await event("one","created","needs_response",100,true);
  await event("two","closed","won",102,false);
  await event("three","updated","under_review",101,false);
  await event("four","closed","lost",103,true,"dp_two");
  await event("five","created","needs_response",104,true,"dp_three");
  const reviewer=crypto.randomUUID();
  await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'superadmin','Fixture',$2,'fixture')",[reviewer,reviewer+"@example.invalid"]);
  const admin=isolatedServer({db,stripe}).load("controllers/superAdminController.js");
  await admin.listBookingFollowUps({query:{}},pipeline);
  assert.equal(pipeline.body.data[0].status,"funded");
  await db.query("UPDATE bookings SET status='review_final' WHERE stripe_payment_intent_id='pi_fixture'");
  await admin.listBookingFollowUps({query:{}},pipeline);
  assert.equal(pipeline.body.data.length,0);
  await admin.listBookingDisputes({query:{}},pipeline);
  const review=async (id,version=pipeline.body.data.find(d=>d.id===id).review_version)=>{
    const res={status(n){this.code=n;return this;},sendStatus(n){this.code=n;},json(){}};
    await admin.reconcileBookingDispute({params:{id},user:{id:reviewer,role:"superadmin"},
      body:{version,coverage:"Platform reserve ref 123",confirmed:true}},res);
    return res.code;
  };
  assert.equal(await review("dp_three"),409);
  assert.equal(await review("dp_two","stale"),409);
  assert.equal(await review("dp_two"),204);
  assert.equal(await review("dp_two"),409);
  assert.equal(await require("../services/bookingDisputes").payoutHeld(db,designer),true);
  await event("six","closed","won",105,false,"dp_three");
  await event("seven","updated","lost",106,false,"dp_two");
  const publicPlan=require("../services/designerAccess").publicPlan;
  assert.equal(publicPlan({tier:"pro",purchase_discount_percent:16}).purchase_discount_percent,null);
  assert.equal(publicPlan({tier:"pro"}).discounts_by_level.Diamond,10);
});

function webhookHandler() {
  const stripe = new Stripe("sk_test_offline");
  const db = { connect() { throw new Error("Invalid or unsupported webhooks must not access the database"); } };
  const router = isolatedServer({ db, stripe }).load("routes/webhookController.js");
  return { stripe, handle: router.stack.find((layer) => layer.route?.path === "/stripe").route.stack[0].handle };
}
test("subscription webhooks require the platform account and matching event and object modes", async () => {
  const { stripe, handle } = webhookHandler();
  for (const [live, objectLive, account] of [[true,true,null], [false,true,null], [false,false,"acct_fixture"]]) {
    const payload = JSON.stringify({ id: "evt_fixture", type: "customer.subscription.created", account, livemode: live,
      data: { object: { id: "sub_fixture", object: "subscription", livemode: objectLive, metadata: { transaction_purpose: "creator_subscription" } } } });
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
    const res = { status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; } };
    await handle({ body: Buffer.from(payload), get: () => signature }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /account or mode/);
  }
});

for (const scenario of ["valid unsupported", "missing signature", "bad signature", "tampered bytes", "stale signature", "parsed JSON"]) {
  test(`webhook signature boundary: ${scenario}`, async (t) => {
    t.mock.method(console, "error", () => {});
    const { stripe, handle } = webhookHandler();
    const payload = JSON.stringify({ id: "evt_offline", type: "unhandled.event", livemode: false, data: { object: {} } });
    const signature = stripe.webhooks.generateTestHeaderString({ payload,
      secret: scenario === "bad signature" ? "incorrect" : process.env.STRIPE_WEBHOOK_SECRET,
      timestamp: scenario === "stale signature" ? Math.floor(Date.now() / 1000) - 3600 : undefined });
    const body = scenario === "parsed JSON" ? JSON.parse(payload) : Buffer.from(scenario === "tampered bytes" ? payload + " " : payload);
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
    await handle({ body, get: () => scenario === "missing signature" ? undefined : signature }, res);
    assert.equal(res.statusCode, scenario === "valid unsupported" ? 200 : scenario === "parsed JSON" ? 500 : 400);
    if (scenario === "valid unsupported") assert.equal(res.body.ignored, true);
  });
}
