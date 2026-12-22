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
    getOrder:async id=>{ const value=orders.get(id); if(value instanceof Error) throw value; return value; },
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
    await fn({body,query:{},params:{id},user:typeof user==="object"?user:{id:user,role:"creator",isEmailVerified:true}},res);
    assert.equal(res.code,expected,fn.name+" "+res.body?.message);
    return res.body;
  }
  const request=scheduled_at=>({
    receiver_id:designer,client_request_id:randomUUID(),agreed_price:100,booking_type:"commission",
    brief_text:"A custom garment with fitted sleeves.",deadline:new Date(Date.now()+7*86400000).toISOString(),scheduled_at,
  });
  const create=async scheduled_at=>(await call(booking.createP2PBooking,null,request(scheduled_at),201)).booking.id;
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

  // A deferred access fee reserves one checkout, without starting a project.
  const rank = n => db.query("UPDATE designer_profiles SET total_completed_bookings=$1 WHERE user_id=$2",[n,designer]);
  await rank(50);
  const accessDraft=await create(null);
  const accessTerms=await call(booking.getDesignerAccess,designer);
  assert.equal(accessTerms.unlock_booking_id,accessDraft);
  assert.equal(accessTerms.unlock_is_draft,true);
  const intentCount=intents.size;
  const conflict=await call(booking.createP2PBooking,null,request(null),409);
  assert.equal(conflict.code,"DESIGNER_ACCESS_PENDING");
  assert.equal(intents.size,intentCount);
  const accessQuote={expected_total_cents:40000,checkout_version:await version(accessDraft)};
  await call(booking.checkPayment,accessDraft,accessQuote);
  const accessOrder=await call(pp.prepare,accessDraft,accessQuote);
  assert.equal(orders.get(accessOrder.orderId).purchase_units[0].amount.value,"400.00");
  await rank(0);
  const ordinary=await create(null);
  await call(booking.cancelCheckout,ordinary);
  await rank(50);
  await call(booking.cancelCheckout,accessDraft);
  assert.equal((await call(booking.getDesignerAccess,designer)).unlock_pending,false);
  const previousIntents=new Set(intents.keys());
  const attempt=async body=>{
    const res={code:200,status(code){this.code=code;return this;},json(value){this.body=value;return this;}};
    await booking.createP2PBooking({body,query:{},params:{},user:{id:creator,role:"creator",isEmailVerified:true}},res);
    return res;
  };
  const attempts=await Promise.all([attempt(request(null)),attempt(request(null))]);
  assert.deepEqual(attempts.map(r=>r.code).sort(),[201,409]);
  assert.equal(attempts.find(r=>r.code===409).body.code,"DESIGNER_ACCESS_PENDING");
  const openIntents=[...intents.values()].filter(i=>!previousIntents.has(i.id) && i.status!=="canceled");
  assert.equal(openIntents.length,1);
  const replacement=attempts.find(r=>r.code===201).body.booking.id;
  assert.equal((await call(booking.getDesignerAccess,designer)).unlock_booking_id,replacement);
  await call(booking.cancelCheckout,replacement);
  assert.equal((await db.query("SELECT * FROM booking_emails")).rowCount,0);
  assert.equal(captures,0);
  await rank(0);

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

  const sweep=app.load("services/p2pBookingExpiryService.js").expireUnpaidBookingsOnce;
  async function draft() {
    const id=await create(null);
    const {orderId}=await call(pp.prepare,id,{expected_total_cents:9800,checkout_version:await version(id)});
    await db.query("UPDATE bookings SET created_at=now()-interval '30 days' WHERE id=$1",[id]);
    return {id,order:orders.get(orderId)};
  }
  const missing=await draft(), slow=await draft(), pending=await draft(), activity=await draft(), unpaid=await draft();
  orders.set(missing.order.id,Object.assign(new Error("private"),{response:{status:404,data:"private"}}));
  orders.set(slow.order.id,Object.assign(new Error("private"),{code:"ETIMEDOUT"}));
  await db.query("UPDATE booking_paypal_payments SET status='capture_pending' WHERE booking_id=$1",[pending.id]);
  pending.order.status="APPROVED";
  activity.order.purchase_units[0].payments={captures:[{status:"PENDING"}]};
  const check=async id=>(await db.query("SELECT *,extract(epoch from retry_at-checked_at)/60 AS delay FROM paypal_expiry_checks WHERE booking_id=$1",[id])).rows[0];
  const retry=id=>db.query("UPDATE paypal_expiry_checks SET retry_at=now()-interval '1 second' WHERE booking_id=$1",[id]);
  const firstSweep=await sweep();
  assert.equal(firstSweep.cancelled,1);
  assert.equal(firstSweep.review,3);
  assert.equal(firstSweep.deferred,1);
  assert.equal((await check(missing.id)).reason,"paypal_http_404");
  assert.equal(Number((await check(missing.id)).delay),1440);
  assert.equal((await check(pending.id)).reason,"capture_pending");
  assert.equal((await check(activity.id)).reason,"payment_activity");
  assert.equal((await check(slow.id)).reason,"paypal_ETIMEDOUT");
  assert.equal(Number((await check(slow.id)).delay),5);
  assert.equal((await db.query("SELECT status FROM bookings WHERE id=$1",[unpaid.id])).rows[0].status,"cancelled");
  assert.equal((await sweep()).scanned,0);
  for(const delay of [15,60]) {
    await retry(slow.id);
    await sweep();
    assert.equal(Number((await check(slow.id)).delay),delay);
  }
  assert.equal((await check(slow.id)).needs_review,true);
  const admin=app.load("controllers/superAdminController.js");
  async function checks(){
    let rows;
    await admin.listPayPalExpiryChecks({query:{}},{json:body=>{rows=body.data;}});
    return rows;
  }
  assert.equal((await checks()).length,4);
  afterCapture=null;
  await paypal.captureOrder(pending.order.id);
  // Force a late failure after the payment, booking and wallet updates.
  await db.query("ALTER TABLE transactions ADD CONSTRAINT test_expiry_failure CHECK (false) NOT VALID");
  await retry(pending.id);
  assert.equal((await sweep()).review,1);
  assert.equal((await check(pending.id)).reason,"settlement_failed_sql_23514");
  assert.equal((await db.query("SELECT status FROM booking_paypal_payments WHERE booking_id=$1",[pending.id])).rows[0].status,"capture_pending");
  assert.equal((await db.query("SELECT escrow_locked FROM bookings WHERE id=$1",[pending.id])).rows[0].escrow_locked,false);
  await db.query("ALTER TABLE transactions DROP CONSTRAINT test_expiry_failure");
  await retry(pending.id);
  assert.equal((await sweep()).reconciled,1);
  assert.equal(await check(pending.id),undefined);
  assert.equal((await checks()).length,3);
  assert.equal((await sweep()).scanned,0);
  assert.equal((await db.query("SELECT * FROM transactions WHERE reference_id=$1 AND transaction_type='escrow_lock'",[pending.id])).rowCount,1);
  assert.equal(captures,2);
  const wrong=await draft();
  wrong.order.purchase_units[0].custom_id=randomUUID();
  assert.equal((await sweep()).review,1);
  assert.equal((await check(wrong.id)).reason,"order_details_mismatch");
  assert.equal((await db.query("SELECT status FROM booking_paypal_payments WHERE booking_id=$1",[wrong.id])).rows[0].status,"created");

  const actor={id:randomUUID(),role:"superadmin",fullName:"Reviewer"};
  const rowFor=async sample=>(await checks()).find(row=>row.id===sample.id);
  const review=await rowFor(missing);
  assert.equal(review.can_resolve,true);
  assert.equal((await rowFor(activity)).can_resolve,false);
  const body={order_id:review.order_id,review_version:review.review_version,confirmed:true,reason:"Merchant report checked for all dates"};
  const resolve=(status,overrides={},user=actor)=>call(admin.resolvePayPalExpiry,missing.id,{...body,...overrides},status,user);
  await resolve(400,{confirmed:false});
  await resolve(400,{reason:" "});
  await resolve(409,{review_version:"1-2-3"});
  await resolve(409,{order_id:"other"});
  await resolve(503); // HTTP 404 alone cannot authorize cancellation.
  const unavailable=Object.assign(new Error("private"),{
    config:{method:"get",url:"https://api-m.sandbox.paypal.com/v2/checkout/orders/"+review.order_id},
    response:{status:404,data:{name:"RESOURCE_NOT_FOUND",details:[{issue:"INVALID_RESOURCE_ID"}]}}
  });
  orders.set(review.order_id,{...missing.order,status:"COMPLETED"});
  await resolve(409);
  orders.set(review.order_id,unavailable);
  await resolve(500,{}, {...actor,id:null}); // Force the audit INSERT to fail.
  assert.equal((await rowFor(missing)).can_resolve,true);
  assert.equal((await check(missing.id)).attempts,1);

  const originalLookup=paypal.getOrder;
  paypal.getOrder=async id=>{
    await db.query("UPDATE booking_paypal_payments SET status='capture_pending' WHERE booking_id=$1",[missing.id]);
    return originalLookup(id);
  };
  await resolve(409);
  paypal.getOrder=originalLookup;
  assert.equal((await rowFor(missing)).can_resolve,false);
  await resolve(409);
  await db.query("UPDATE booking_paypal_payments SET status='created' WHERE booking_id=$1",[missing.id]);
  await resolve(409);
  body.review_version=(await rowFor(missing)).review_version;
  await resolve(200);
  await resolve(409);
  assert.equal(await rowFor(missing),undefined);
  assert.equal(await check(missing.id),undefined);
  const audit=await db.query("SELECT * FROM admin_activity WHERE target_id=$1 AND action='paypal_expiry_review'",[missing.id]);
  assert.equal(audit.rowCount,1);
  assert.equal(audit.rows[0].actor_id,actor.id);
  assert.ok(audit.rows[0].new_value.includes(body.reason));
  assert.equal((await db.query("SELECT status FROM bookings WHERE id=$1",[missing.id])).rows[0].status,"cancelled");
  assert.equal((await db.query("SELECT status FROM booking_paypal_payments WHERE booking_id=$1",[missing.id])).rows[0].status,"cancelled");
  assert.equal((await db.query("SELECT * FROM transactions WHERE reference_id=$1",[missing.id])).rowCount,0);
  assert.equal(captures,2);
});
