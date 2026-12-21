"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { isolatedServer } = require("./support/isolated-app.cjs");
const { sandboxDatabase } = require("./support/sandbox-database.cjs");

test("PayPal drafts share checkout terms, stay private and recover after switching or lost confirmations", async t => {
  require("dotenv").config({quiet:true});
  const sandbox = await sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const db = sandbox.pool, creator = randomUUID(), designer = randomUUID();
  for (const [id,role] of [[creator,"creator"],[designer,"designer"]]) {
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash,approval_status,is_email_verified) VALUES($1,$2,'Fixture',$3,'fixture','approved',true)",[id,role,id+"@example.invalid"]);
  }
  await db.query("INSERT INTO designer_profiles(user_id,portfolio_url,total_completed_bookings) VALUES($1,'fixture',0)",[designer]);
  await db.query("INSERT INTO designer_hours(designer_id,timezone,weekdays,opens,closes,days_off) VALUES($1,'UTC','{1,2,3,4,5,6,7}','09:00','17:00','{}')",[designer]);
  const slot=new Date(Date.now()+3*86400000);
  slot.setUTCHours(10,0,0,0);
  const intents=new Map(), orders=new Map();
  let captures=0, beforeCapture, afterCapture;
  const stripe={paymentIntents:{
    create:async input=>{
      const id="pi_"+randomUUID(), intent={...input,id,status:"requires_payment_method",client_secret:"fixture"};
      intents.set(id,intent);
      return intent;
    },
    retrieve:async id=>intents.get(id),
    cancel:async id=>Object.assign(intents.get(id),{status:"canceled"}),
  }};
  const paypal={
    createOrder:async ({bookingId,amountCents,requestId})=>{
      const order={id:requestId,status:"CREATED",purchase_units:[{reference_id:bookingId,custom_id:bookingId,
        amount:{currency_code:"USD",value:(amountCents/100).toFixed(2)}}]};
      orders.set(order.id,order);
      return order;
    },
    getOrder:async id=>orders.get(id),
    captureOrder:async id=>{
      captures++;
      await beforeCapture?.();
      const order=orders.get(id), unit=order.purchase_units[0];
      order.status="COMPLETED";
      unit.payments={captures:[{id:randomUUID(),amount:unit.amount,status:"COMPLETED"}]};
      await afterCapture?.();
    },
  };
  const env={NODE_ENV:"test",STRIPE_SECRET_KEY:"sk_test_fixture",PAYPAL_SANDBOX_ENABLED:"true",
    PAYPAL_SANDBOX_CLIENT_ID:"fixture",PAYPAL_SANDBOX_CLIENT_SECRET:"fixture",CREATOR_SUBSCRIPTION_PRO_TEST_PRICE_ID:"price_pro_fixture"};
  for (const [key,value] of Object.entries(env)) {
    const old=process.env[key];
    t.after(()=>{if(old===undefined) delete process.env[key];else process.env[key]=old;});
    process.env[key]=value;
  }
  const app=isolatedServer({db,stripe,overrides:{"services/paypalSandbox.js":{
    ...require("../services/paypalSandbox"),createPayPalSandbox:()=>paypal,
  }}});
  const booking=app.load("controllers/P2PBookingController.js"), pp=app.load("controllers/paypalBookingController.js");
  async function call(fn,id,body={},expected=200,user=creator) {
    const res={code:200,status(code){this.code=code;return this;},set(){return this;},json(value){this.body=value;return this;}};
    await fn({body,query:{},params:{id},user:{id:user,role:"creator",isEmailVerified:true}},res);
    assert.equal(res.code,expected,fn.name+" "+res.body?.message);
    return res.body;
  }
  const create=async scheduled_at=>(await call(booking.createP2PBooking,null,{
    receiver_id:designer,client_request_id:randomUUID(),agreed_price:100,booking_type:"commission",
    brief_text:"A custom garment with fitted sleeves.",deadline:new Date(Date.now()+7*86400000).toISOString(),scheduled_at,
  },201)).booking.id;
  const project=await create(null);
  const version = async id => (await call(booking.getBookingPayment,id)).payment.checkoutVersion;
  const quote={expected_total_cents:10000,checkout_version:await version(project)};
  for (const total of [undefined,null,0,-1,1.5,"10000",Number.MAX_SAFE_INTEGER+1]) {
    await call(booking.checkPayment,project,{...quote,expected_total_cents:total},400);
  }
  await call(booking.checkPayment,project,{expected_total_cents:10000},409);
  await call(booking.checkPayment,project,{...quote,expected_total_cents:9999},409);
  await call(booking.checkPayment,project,quote);
  await call(pp.prepare,project,{...quote,expected_total_cents:10500},409);
  await call(pp.prepare,project,quote,409,designer);
  assert.equal(orders.size,0);
  const first=await call(pp.prepare,project,quote);
  assert.equal((await call(booking.getBookingPayment,project)).paypalOrderId,first.orderId);
  assert.equal((await call(pp.prepare,project,{...quote,checkout_version:first.orderId})).orderId,first.orderId);
  await call(pp.card,project,first);
  const restored=await call(booking.getBookingPayment,project);
  assert.ok(restored.clientSecret);
  await call(booking.checkPayment,project,quote,409);
  await call(pp.prepare,project,quote,409);
  const fresh={...quote,checkout_version:restored.payment.checkoutVersion};
  await call(booking.checkPayment,project,fresh);
  const second=await call(pp.prepare,project,fresh);
  assert.notEqual(second.orderId,first.orderId);
  await call(pp.capture,project,{...quote,...first},409);
  await call(booking.cancelCheckout,project);
  await call(booking.cancelCheckout,project);
  assert.equal((await db.query("SELECT * FROM booking_emails")).rowCount,0);
  assert.equal(captures,0);
  const expired=await create(null);
  await db.query("UPDATE bookings SET created_at=now()-interval '30 days' WHERE id=$1",[expired]);
  await call(pp.prepare,expired,{...quote,checkout_version:await version(expired)},409);
  await call(booking.cancelCheckout,expired);

  await db.query("UPDATE users SET subscription_tier='monthly',subscription_status='active',stripe_subscription_price_id='price_pro_fixture' WHERE id=$1",[creator]);
  await db.query("INSERT INTO bookings(creator_id,designer_id,brief_text,agreed_price,deadline,status) VALUES($1,$2,'Earlier completed commission',200,now(),'completed')",[creator,designer]);
  const id=await create(slot.toISOString());
  const discounted={expected_total_cents:10300,checkout_version:await version(id)};
  const approval=await call(pp.prepare,id,discounted);
  const order=orders.get(approval.orderId);
  assert.equal(order.purchase_units[0].amount.value,"103.00");
  order.status="APPROVED";
  const capture={...discounted,...approval};
  await db.query("UPDATE designer_hours SET weekdays='{}' WHERE designer_id=$1",[designer]);
  await call(pp.capture,id,capture,409);
  await db.query("UPDATE designer_hours SET weekdays='{1,2,3,4,5,6,7}' WHERE designer_id=$1",[designer]);
  await db.query("UPDATE users SET subscription_status='free' WHERE id=$1",[creator]);
  await call(pp.capture,id,capture,409);
  await db.query("UPDATE users SET subscription_status='active' WHERE id=$1",[creator]);
  assert.equal(captures,0);
  beforeCapture=async()=>{
    beforeCapture=null;
    const duplicate=await call(pp.capture,id,capture,409);
    assert.match(duplicate.message,/still confirming/);
  };
  afterCapture=async()=>{
    await db.query("UPDATE designer_hours SET weekdays='{}' WHERE designer_id=$1",[designer]);
    throw new Error("Simulated lost response");
  };
  await call(pp.capture,id,capture,409);
  await call(pp.card,id,approval,409);
  await call(booking.cancelCheckout,id,{},409);
  assert.equal((await call(pp.capture,id,capture)).needsAppointment,true);
  assert.equal((await call(pp.capture,id,capture)).idempotent,true);
  assert.equal(captures,1);
  assert.equal((await db.query("SELECT * FROM booking_emails")).rowCount,0);
  assert.equal((await db.query("SELECT * FROM transactions WHERE reference_id=$1 AND transaction_type='escrow_lock'",[id])).rowCount,1);
  await call(booking.chooseAppointment,id,{scheduled_at:null});
  assert.ok((await db.query("SELECT * FROM booking_emails")).rowCount>0);
  const card=await create(null);
  const switchOrder=await call(pp.prepare,card,{expected_total_cents:9800,checkout_version:await version(card)});
  await call(pp.card,card,switchOrder);
  const {booking:cardDraft}=await call(booking.getBookingPayment,card);
  const intent=intents.get(cardDraft.stripe_payment_intent_id);
  assert.equal(intent.amount,9800);
  assert.equal((await booking.processEscrowLockInternal({...intent,status:"succeeded",amount_received:intent.amount},db)).success,true);
  await call(pp.capture,card,{...switchOrder,expected_total_cents:9800},409);
  assert.equal(captures,1);
});
