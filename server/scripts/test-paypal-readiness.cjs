"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const {sandboxConfig,readiness} = require("../services/paypalEnvironment");
const {createWebhookHandler} = require("../services/paypalSandboxWebhook");
const {sandboxDatabase} = require("./support/sandbox-database.cjs");
const {payoutHeld} = require("../services/bookingDisputes");
const {settlePayPalBooking} = require("../services/paypalBookingSettlement");
require("dotenv").config({quiet:true});
const env = {NODE_ENV:"test",DB_HOST:"localhost",PAYPAL_SANDBOX_ENABLED:"true",
  PAYPAL_SANDBOX_CLIENT_ID:"fixture",PAYPAL_SANDBOX_CLIENT_SECRET:"secret",
  PAYPAL_SANDBOX_WEBHOOK_ID:"fixture-webhook",STRIPE_SECRET_KEY:"sk_test_fixture"};

test("sandbox cannot run on Railway, with mixed credentials, or in live or disabled mode", async () => {
  assert(sandboxConfig(env));
  for (const change of [{PAYPAL_MODE:"disabled"},{PAYPAL_MODE:"live"},{NODE_ENV:"Production"},
    {RAILWAY_ENVIRONMENT_NAME:"staging"},{RAILWAY_SERVICE_ID:"service"},
    {PAYPAL_LIVE_CLIENT_SECRET:"live-secret"},{PAYPAL_SANDBOX_CLIENT_ID:" "}]) {
    const settings = {...env,...change};
    assert.equal(sandboxConfig(settings),null);
    assert.equal(await createWebhookHandler({env:settings,db:null})({}, {sendStatus:s=>s}),503);
    assert.equal(readiness(settings).liveEnabled,false);
    assert(!JSON.stringify(readiness(settings)).includes("live-secret"));
  }
});

test("verified reversals and external refunds hold only the matching PayPal booking", async t => {
  const sandbox = await sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const db = sandbox.pool;
  const creator = randomUUID(), designer = randomUUID(), booking = randomUUID();
  for (const [id,role] of [[creator,"creator"],[designer,"designer"]]) {
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,$2,'Fixture',$3,'fixture')",[id,role,id+"@example.invalid"]);
  }
  await db.query(`INSERT INTO bookings(id,creator_id,designer_id,brief_text,agreed_price,deadline,status,escrow_locked,membership_terms,payment_provider,provider_payment_id)
    VALUES($1,$2,$3,'Fixture',10,now()+interval '1 day','pending',false,$4,'stripe','ORDER1')`,
    [booking,creator,designer,{fee_cents:0,discount_cents:0}]);
  await db.query("INSERT INTO booking_paypal_payments(booking_id,order_id,amount_cents,currency) VALUES($1,'ORDER1',1000,'USD')",[booking]);
  const amount={currency_code:"USD",value:"10.00"};
  const order={id:"ORDER1",status:"COMPLETED",purchase_units:[{reference_id:booking,custom_id:booking,
    payments:{captures:[{id:"CAPTURE1",status:"COMPLETED",amount}]}}]};
  const client=await db.connect();
  try {
    await client.query("BEGIN");
    await assert.rejects(settlePayPalBooking(client,booking,order),/not eligible/);
    await client.query("UPDATE bookings SET payment_provider='paypal' WHERE id=$1",[booking]);
    await settlePayPalBooking(client,booking,order);
    await client.query("COMMIT");
  } finally {client.release();}
  const handler=createWebhookHandler({env,db,makeClient:()=>({
    verifyWebhook:async({headers})=>headers.valid,
    getRefund:async id=>({id,links:[{rel:"up",href:"https://api-m.sandbox.paypal.com/v2/payments/captures/CAPTURE1"}]}),
  })});
  const send=(type,id,valid=true)=>handler({headers:{valid},body:Buffer.from(JSON.stringify({
    event_type:"PAYMENT.CAPTURE."+type,resource:{id,amount},
  }))},{sendStatus:s=>s});
  assert.equal(await send("REVERSED","CAPTURE1",false),400);
  assert.equal(await send("REVERSED","UNKNOWN"),503);
  assert.equal(await payoutHeld(db,designer),false);
  assert.equal(await send("REVERSED","CAPTURE1"),204);
  assert.equal(await send("REVERSED","CAPTURE1"),204);
  assert.equal(await payoutHeld(db,designer),true);
  assert.equal(await send("REFUNDED","EXTERNAL1"),204);
  assert.equal(await send("REFUNDED","EXTERNAL1"),204);
  assert.equal((await db.query("SELECT * FROM booking_disputes WHERE booking_id=$1",[booking])).rowCount,2);
  assert.equal((await db.query("SELECT status FROM booking_paypal_payments WHERE booking_id=$1",[booking])).rows[0].status,"review_required");
  assert.equal((await db.query("SELECT * FROM transactions WHERE reference_id=$1",[booking])).rowCount,1);
});

test("registration audit checks the permanent URL and all three events without activating checkout",async()=>{
  const {checkRegistration,webhookEvents}=require("../services/paypalEnvironment");
  const settings={PAYPAL_MODE:"disabled",PAYPAL_LIVE_MERCHANT_ID:"ABCDEFGH23456",PAYPAL_LIVE_CLIENT_ID:"fixture-id",
    PAYPAL_LIVE_CLIENT_SECRET:"fixture-secret",PAYPAL_LIVE_WEBHOOK_ID:"fixture-hook"};
  const hook={id:"fixture-hook",url:"https://api.dby.studio/api/v1/webhooks/paypal",event_types:webhookEvents.map(name=>({name}))};
  const http={create(options){
    assert.equal(options.maxRedirects,0);
    assert.equal(options.baseURL,"https://api-m.paypal.com");
    return {
      async post(path){assert.equal(path,"/v1/oauth2/token");return {data:{access_token:"test"}};},
      async get(path){assert.equal(path,"/v1/notifications/webhooks/fixture-hook");return {data:hook};},
    };
  }};
  assert.equal(await checkRegistration(settings,http),true);
  assert.equal(sandboxConfig(settings),null);
  assert.equal(readiness(settings).liveEnabled,false);
  await assert.rejects(checkRegistration({...settings,PAYPAL_MODE:"live"},http));
  const original=hook.url;
  hook.url="https://example.invalid/api/v1/webhooks/paypal";
  assert.equal(await checkRegistration(settings,http),false);
  hook.url=original;
  hook.event_types.pop();
  assert.equal(await checkRegistration(settings,http),false);
});

test("production checkout needs explicit activation and a matching live webhook; pausing retains reconciliation", async()=>{
  const {checkoutConfig,processingConfig,productionWebhook,webhookEvents}=require("../services/paypalEnvironment");
  const live={NODE_ENV:"production",RAILWAY_ENVIRONMENT_NAME:"production",RAILWAY_SERVICE_NAME:"designbyyou",
    DB_HOST:"postgres.railway.internal",STRIPE_SECRET_KEY:"sk_live_fixture",PAYPAL_MODE:"live",
    PAYPAL_LIVE_CHECKOUT_ENABLED:"true",PAYPAL_LIVE_CLIENT_ID:"fixture",PAYPAL_LIVE_CLIENT_SECRET:"fixture-secret",
    PAYPAL_LIVE_WEBHOOK_ID:"HOOK",PAYPAL_LIVE_MERCHANT_ID:"ABCDEFGH23456"};
  let requests=0;
  const http={create:()=>({
    post:async()=>{requests++;return {data:{access_token:"fixture"}};},
    get:async()=>({data:{id:"HOOK",url:productionWebhook,event_types:webhookEvents.map(name=>({name}))}}),
  })};
  for (const patch of [{PAYPAL_MODE:"disabled"},{PAYPAL_LIVE_CHECKOUT_ENABLED:"false"},{PAYPAL_LIVE_MERCHANT_ID:""},
    {RAILWAY_SERVICE_NAME:"Postgres"},{STRIPE_SECRET_KEY:"sk_test_fixture"},{PAYPAL_SANDBOX_CLIENT_SECRET:"conflict"}]) {
    assert.equal(await checkoutConfig({...live,...patch},http),null);
  }
  assert.equal(requests,0);
  assert.equal(processingConfig({...live,PAYPAL_MODE:"disabled"}).mode,"live");
  assert.equal((await checkoutConfig(live,http)).mode,"live");
  assert.equal(requests,1);
  assert.equal(await checkoutConfig(live,{create(){throw Error("unavailable");}}),null);
});

test("company checkout verifies the PayPal recipient even on a minimal order response",async()=>{
  const {createMerchantClient,createPayPalSandbox}=require("../services/paypalSandbox");
  let recipient="ABCDEFGH23456";
  const calls=[];
  const http=async options=>{
    assert.equal(options.maxRedirects,0);
    assert(options.url.startsWith("https://api-m.paypal.com/v2/checkout/orders"));
    calls.push(options.method);
    return {data:options.method==="post"?{id:"ORDER1"}:
      {id:"ORDER1",purchase_units:[{payee:{merchant_id:recipient}}]}};
  };
  http.post=async url=>{
    assert.equal(url,"https://api-m.paypal.com/v1/oauth2/token");
    return {data:{access_token:"fixture"}};
  };
  const config={mode:"live",clientId:"fixture",clientSecret:"fixture",merchantId:recipient,http};
  assert.throws(()=>createPayPalSandbox(config));
  const client=createMerchantClient(config);
  const input={bookingId:"BOOK1",amountCents:100,requestId:"request1"};
  assert.equal((await client.createOrder(input)).id,"ORDER1");
  recipient="ZYXWVUTS23456";
  await assert.rejects(client.createOrder(input),/merchant mismatch/);
  recipient=null;
  await assert.rejects(client.getOrder("ORDER1"),/merchant mismatch/);
  assert.deepEqual(calls,["post","get","post","get","get"]);
});
