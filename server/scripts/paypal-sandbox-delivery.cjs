"use strict";
// Temporary callback subscription for a single sandbox smoke test. No production credentials.
require("dotenv").config({quiet:true});
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const express = require("express");
const axios = require("axios");
const { createProxy } = require("./paypal-sandbox-webhook-proxy.cjs");
const { sandboxDatabase } = require("./support/sandbox-database.cjs");
const { createPayPalSandbox } = require("../services/paypalSandbox");
const { createWebhookHandler } = require("../services/paypalSandboxWebhook");
const { sandboxConfig, capturePayPalOrder, cancelPayPalBooking } = require("../services/paypalBookingCheckout");
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const endpoint = "/api/v1/webhooks/paypal";
const events = ["PAYMENT.CAPTURE.COMPLETED", "PAYMENT.CAPTURE.REFUNDED"];
const listen = (server, port) => new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(port, "127.0.0.1", resolve);
});

async function main(http = axios, log = console.log) {
  const config = sandboxConfig();
  assert(config);
  let [origin, bookingId, orderId] = process.argv.slice(2);
  const offlineDelivery = origin === "--payment-only";
  assert(offlineDelivery || /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(origin));
  const paypal = createPayPalSandbox(config);
  if (!bookingId && !orderId) {
    bookingId = randomUUID();
    const created = await paypal.createOrder({ bookingId, amountCents: 100, requestId: bookingId });
    orderId = created.id;
    const approval = new URL(created.links.find(link => ["approve", "payer-action"].includes(link.rel)).href);
    assert(approval.origin === "https://www.sandbox.paypal.com");
    log("Approve this USD 1 sandbox test with a personal sandbox account:",approval.href);
  }
  assert(/^[0-9a-f-]{36}$/.test(bookingId) && /^[A-Z0-9]{8,32}$/.test(orderId));
  const initial = await paypal.getOrder(orderId);
  assert.equal(initial.id, orderId);
  const [unit] = initial.purchase_units;
  assert(initial.purchase_units.length === 1 && unit.custom_id === bookingId && unit.reference_id === bookingId);
  assert(unit.amount.currency_code === "USD" && unit.amount.value === "1.00");
  assert(["CREATED","PAYER_ACTION_REQUIRED","APPROVED"].includes(initial.status));

  const api = http.create({baseURL:"https://api-m.sandbox.paypal.com", maxRedirects:0, timeout:20000});
  const auth = offlineDelivery ? null : await api.post("/v1/oauth2/token", "grant_type=client_credentials",
    {auth:{username:config.clientId,password:config.clientSecret}});
  if (auth) assert(auth.data.access_token);
  const headers = {Authorization:"Bearer " + auth?.data.access_token};
  const path = "/v1/notifications/webhooks";
  const sandbox = await sandboxDatabase();
  const db = sandbox.pool, creatorId = randomUUID(), designer = randomUUID();
  const env = {...process.env, PAYPAL_SANDBOX_WEBHOOK_ID:""};
  const app = express();
  const probe = randomUUID();
  const received = new Set();
  const handle = createWebhookHandler({db, env});
  app.post(endpoint, express.raw({type:"application/json",limit:"1mb"}), (req,res) => {
    if (req.headers["x-dby-probe"] === "ready") return res.type("text").send(probe);
    if (!req.headers["paypal-transmission-sig"]) return res.sendStatus(400);
    res.on("finish", () => {
      if (res.statusCode !== 204) return;
      const event = JSON.parse(req.body.toString());
      if (event.resource?.supplementary_data?.related_ids?.order_id === orderId ||
          (event.event_type === events[1] && event.resource?.id)) {
        received.add(event.event_type + ":" + event.resource.id);
      }
    });
    return handle(req,res);
  });
  const listener = require("node:http").createServer(app);
  let proxy, stopping = false;
  process.once("SIGINT", () => { stopping = true; });
  try {
    if (!offlineDelivery) {
      await listen(listener,0);
      proxy = createProxy(listener.address().port);
      await listen(proxy,8081);
      const url = origin + endpoint;
      const check = await http.post(url, {}, {headers:{"x-dby-probe":"ready"},timeout:15000,maxRedirects:0});
      assert(check.data === probe, "Tunnel does not reach this listener");
      log("Tunnel verified. Only the webhook route is forwarded.");
      const {data:hook} = await api.post(path,{url,event_types:events.map(name=>({name}))},{headers});
      assert(/^[A-Za-z0-9_-]{1,127}$/.test(hook.id) && hook.id);
      env.PAYPAL_SANDBOX_WEBHOOK_ID = hook.id;
      assert.equal(hook.url,url);
      assert(events.every(name => hook.event_types.some(t=>t.name === name)));
      log("Temporary capture and refund subscription configured.");
    }
    for (const [id,role] of [[creatorId,"creator"],[designer,"designer"]]) {
      await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,$2,'Fixture',$3,'fixture')",[id,role,id+"@example.invalid"]);
    }
    await db.query(`INSERT INTO bookings(id,creator_id,designer_id,brief_text,agreed_price,deadline,status,escrow_locked,membership_terms,payment_provider,provider_payment_id)
      VALUES($1,$2,$3,'Sandbox',1,now()+interval '1 day','pending',false,$4::jsonb,'paypal',$5)`,
      [bookingId,creatorId,designer,JSON.stringify({discount_cents:0,fee_cents:0,access_cents:0}),orderId]);
    await db.query("INSERT INTO booking_paypal_payments(booking_id,order_id,currency,amount_cents) VALUES($1,$2,'USD',100)",[bookingId,orderId]);
    log("Waiting for sandbox buyer approval.");
    const until = Date.now()+600000;
    while (!stopping && Date.now()<until) {
      const order = await paypal.getOrder(orderId);
      if (order.status === "APPROVED") break;
      assert(["CREATED","PAYER_ACTION_REQUIRED"].includes(order.status));
      await delay(7000);
    }
    if (stopping || Date.now()>=until) throw new Error("Sandbox approval timed out.");
    const args = {db,creatorId,bookingId,orderId,paypal,expectedTotal:100,
      validateDraft:async (_,row)=>{assert.equal(row.id,bookingId);assert.equal(row.creator_id,creatorId);}};
    try {
      await capturePayPalOrder(args);
    } catch (error) {
      // Only reconcile a verified completed order after an interrupted capture.
      if ((await paypal.getOrder(orderId)).status !== "COMPLETED") throw error;
      await capturePayPalOrder(args);
    }
    const replay = await capturePayPalOrder(args);
    log("Capture verified and replay did not charge again.");
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const booking = (await client.query("SELECT * FROM bookings WHERE id=$1 FOR UPDATE",[bookingId])).rows[0];
      await cancelPayPalBooking({client,booking,paypal,reason:"Sandbox smoke test",userId:creatorId});
      await client.query("COMMIT");
    } catch(error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
    const record = async () => (await db.query("SELECT * FROM booking_paypal_payments WHERE booking_id=$1",[bookingId])).rows[0];
    const payment = await record();
    log("Refund submitted.",payment.status);
    const delivered = () => received.has(events[0]+":"+payment.capture_id) && received.has(events[1]+":"+payment.refund_id);
    for (let i=0;!offlineDelivery && i<60 && !stopping && !delivered();i++) await delay(2000);
    assert.equal(replay.idempotent,true);
    assert.equal((await record()).status,"refunded");
    assert.equal(Number((await db.query("SELECT pending_escrow_balance FROM designer_wallets WHERE user_id=$1",[designer])).rows[0].pending_escrow_balance),0);
    assert.equal((await db.query("SELECT id FROM transactions WHERE reference_id=$1",[bookingId])).rowCount,2);
    log("Refund verified and escrow cleared.");
    if (!offlineDelivery) {
      log("Both signed notifications received:", delivered());
      assert(delivered());
    }
  } finally {
    try {
      if (env.PAYPAL_SANDBOX_WEBHOOK_ID) {
        await api.delete(path+"/"+env.PAYPAL_SANDBOX_WEBHOOK_ID,{headers});
        log("Temporary subscription removed.");
      }
    } finally { proxy?.close(); listener.close(); await sandbox.dispose(); }
  }
}
module.exports = {main};
if (require.main === module) main().catch(error => {
  console.error("Sandbox check stopped", error.code, error.response?.status, error.stack?.split("\n").find(line=>line.includes("paypal-sandbox-delivery.cjs"))?.trim());
  process.exitCode=1;
});
