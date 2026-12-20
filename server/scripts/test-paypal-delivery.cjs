"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { isolatedServer } = require("./support/isolated-app.cjs");
const { sandboxDatabase } = require("./support/sandbox-database.cjs");
require("dotenv").config({quiet:true});

test("isolated PayPal delivery harness covers proxy, duplicate capture, refund and delayed notifications", async t => {
  const booking = randomUUID(), orderId = "TESTORDER1", captureId = "TESTCAPTURE1";
  const amount = {value:"1.00",currency_code:"USD"};
  let captured = false, removed = false, deliveries = 0, reads = 0;
  const endpoint = "http://127.0.0.1:8081/api/v1/webhooks/paypal";
  const paypal = {
    async getOrder(id) {
      reads++;
      assert.equal(id,orderId);
      return {id,status:captured?"COMPLETED":"APPROVED",purchase_units:[{
        reference_id:booking,custom_id:booking,amount,
        payments:{captures:captured?[{id:captureId,status:"COMPLETED",amount}]:[]},
      }]};
    },
    async captureOrder() { assert(!captured); captured=true; throw Error("Lost capture response"); },
    async refundCapture(id) {
      assert.equal(id,captureId);
      return {id:"REFUND1",amount,status:"COMPLETED"};
    },
    async getRefund() { return {id:"REFUND1",amount,status:"COMPLETED"}; },
    async verifyWebhook({webhookId}) { return webhookId === "HOOK1"; },
  };
  const api = {
    async post(path,body) {
      if(path.endsWith("/token")) return {data:{access_token:"fixture"}};
      return {data:{...body,id:"HOOK1"}};
    },
    async delete(path) { assert(path.endsWith("/HOOK1")); removed=true; },
  };
  const fakeHttp = {
    create:()=>api,
    async post(_,body,options) {
      const res=await fetch(endpoint,{method:"POST",headers:options.headers,body:JSON.stringify(body)});
      return {data:await res.text()};
    },
  };
  const sandbox = await sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const query = sandbox.pool.query.bind(sandbox.pool);
  const db = {connect:()=>sandbox.pool.connect(),async query(sql,args) {
    const result = await query(sql,args);
    if(sql.startsWith("SELECT * FROM booking_paypal_payments WHERE booking_id=") && !deliveries) {
      const previous=reads;
      for (const [kind,id] of [["REFUNDED","REFUND1"],["COMPLETED",captureId],["COMPLETED",captureId]]) {
        const res = await fetch(endpoint,{method:"POST",headers:{"content-type":"application/json","paypal-transmission-sig":"fixture"},
          body:JSON.stringify({event_type:"PAYMENT.CAPTURE."+kind,resource:{id,supplementary_data:{related_ids:{order_id:orderId}}}})});
        assert.equal(res.status,204);
        deliveries++;
      }
      assert.equal(previous,reads);
    }
    return result;
  }};
  const loader = isolatedServer({db, overrides:{
    "services/paypalSandbox.js":{...require("../services/paypalSandbox"),createPayPalSandbox:()=>paypal},
    "services/paypalBookingCheckout.js":{...require("../services/paypalBookingCheckout"),paymentClient:()=>paypal,processingConfig:env=>({mode:"sandbox",clientId:"fixture",clientSecret:"fixture",webhookId:env.PAYPAL_SANDBOX_WEBHOOK_ID}),sandboxConfig:()=>({clientId:"fixture",clientSecret:"fixture"})},
    "scripts/support/sandbox-database.cjs":{sandboxDatabase:async()=>({pool:db,dispose:async()=>{}})},
  }});
  const argv=process.argv;
  try {
    process.argv=["node","runner","https://fixture.trycloudflare.com",booking,orderId];
    await loader.load("scripts/paypal-sandbox-delivery.cjs").main(fakeHttp, () => {});
  } finally { process.argv=argv; }
  assert.equal(deliveries,3);
  assert(removed);
});
