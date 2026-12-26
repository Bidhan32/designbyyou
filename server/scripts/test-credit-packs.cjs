const test=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {sandboxDatabase}=require("./support/sandbox-database.cjs");
const {isolatedServer}=require("./support/isolated-app.cjs");
const {packs,paypalPaid,paypalAdjustment,stripeEvent}=require("../services/creditPacks");

test("approved USD packs, verified grants, mixed usage, concurrent retries and refunds",async t=>{
  require("dotenv").config({quiet:true});
  assert.deepEqual(packs,{100:500,250:1000,600:2000,1500:4500});
  const sandbox=await sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const db=sandbox.pool, owner=randomUUID(), id=randomUUID();
  await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'creator','Test',$2,'test')",[owner,owner+"@example.invalid"]);
  const balance=async()=> (await db.query("SELECT available FROM ai_image_balance($1,false)",[owner])).rows[0].available;
  const purchased=async()=> (await db.query("SELECT pack_balance($1) AS n",[owner])).rows[0].n;
  const {rows:[row]}=await db.query("INSERT INTO ai_credit_purchases(id,creator_id,provider,amount_cents,credits,provider_order) VALUES($1,$2,'paypal',500,100,'order1') RETURNING *",[id,owner]);
  const capture={id:"capture1",status:"COMPLETED",amount:{value:"5.00",currency_code:"USD"}};
  const order={id:"order1",status:"COMPLETED",purchase_units:[{reference_id:"pack-"+id,custom_id:"pack-"+id,payments:{captures:[capture]}}]};
  await assert.rejects(paypalPaid(db,row,{...order,status:"APPROVED"}));
  capture.amount.value="0.50";
  await assert.rejects(paypalPaid(db,row,order));
  assert.equal(await balance(),50);
  capture.amount.value="5.00";
  await Promise.all([paypalPaid(db,row,order),paypalPaid(db,row,order)]);
  assert.equal(await balance(),150);
  await db.query("UPDATE free_ai_credit_months SET allocated=46 WHERE user_id=$1",[owner]);
  const reserve=job=>db.query("SELECT reserve_ai_image($1,'booking_tryon',$2)",[owner,job]);
  const job=randomUUID();
  await reserve(job);
  assert.equal(await purchased(),94);
  assert.equal(await balance(),94);
  await db.query("UPDATE ai_image_reservations SET status='failed' WHERE creator_id=$1",[owner]);
  assert.equal(await purchased(),100);
  assert.equal(await balance(),104);
  const stripeId=randomUUID();
  await db.query("INSERT INTO ai_credit_purchases(id,creator_id,provider,amount_cents,credits,provider_order) VALUES($1,$2,'stripe',1000,250,'cs_test')",[stripeId,owner]);
  const metadata={credit_pack:stripeId};
  const charge={id:"ch_mock",payment_intent:"pi_mock",currency:"usd",paid:true,captured:true,amount_captured:1000,amount_refunded:0};
  const pi={id:"pi_mock",metadata,status:"succeeded",amount:1000,amount_received:1000,currency:"usd",latest_charge:charge};
  const stripe={checkout:{sessions:{retrieve:async()=>({metadata,id:"cs_test",payment_intent:pi.id,payment_status:"paid"})}},paymentIntents:{retrieve:async()=>pi}};
  const deliver=()=>stripeEvent(db,stripe,{type:"payment_intent.succeeded",data:{object:pi}});
  await Promise.all([deliver(),deliver()]);
  assert.equal(await balance(),354);
  charge.amount_refunded=1000;
  await stripeEvent(db,stripe,{type:"refund.updated",data:{object:{payment_intent:pi.id}}});
  await deliver();
  assert.equal(await balance(),104);
  const refund={id:"refund1",amount:{value:"2.50",currency_code:"USD"},status:"COMPLETED"};
  await Promise.all([paypalAdjustment(db,capture.id,refund),paypalAdjustment(db,capture.id,refund)]);
  assert.equal(await balance(),54);
  await db.query("SELECT grant_paid_ai_credit_period($1,'pro',1,now()-interval '1 day',now()+interval '29 days','in_packs')",[owner]);
  assert.equal(await balance(),4550);
  await db.query("UPDATE membership_ai_credit_periods SET spent=4497 WHERE user_id=$1",[owner]);
  const results=await Promise.allSettled(Array.from({length:6},()=>reserve(randomUUID())));
  assert.equal(results.filter(x=>x.status==="fulfilled").length,5);
  assert.equal(results.find(x=>x.status==="rejected").reason.code,"DB402");
  assert.equal(await balance(),3);
  await db.query("UPDATE ai_image_reservations SET status='failed' WHERE creator_id=$1 AND status='reserved'",[owner]);
  assert.equal(await balance(),53);
  const app=isolatedServer({db,overrides:{"services/FalTextToImageService.js":{MODEL:"fal-ai/flux/dev",startTextToImage:async()=>"pack-test"}}});
  process.env.TEXT_TO_IMAGE_ENABLED="true";
  process.env.FAL_KEY="fixture";
  const controller=app.load("controllers/creators/textToImageController.js");
  await controller.start({user:{role:"creator",id:owner},body:{prompt:"A fitted blue dress",request_key:randomUUID()}},{status(){return this;},json(v){return v;}});
  assert.equal(await purchased(),43);
  await db.query("UPDATE creator_text_to_image_jobs SET status='failed' WHERE creator_id=$1",[owner]);
  assert.equal(await balance(),53);
  await paypalAdjustment(db,capture.id);
  assert.equal(await balance(),3);
});

test("checkout prices are server-owned and only the buyer can confirm",async t=>{
  const express=require("express");
  require("dotenv").config({quiet:true});
  const sandbox=await sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const db=sandbox.pool,owner=randomUUID(),other=randomUUID();
  for(const id of [owner,other])await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'creator','Test',$2,'test')",[id,id+"@example.invalid"]);
  process.env.STRIPE_SECRET_KEY="sk_test_fixture";
  let stripeCalls=0,ppCalls=0,order;
  const stripe={checkout:{sessions:{create:async data=>{
    stripeCalls++;
    assert.equal(data.line_items[0].price_data.unit_amount,4500);
    assert.equal(data.payment_intent_data.metadata.credit_pack,data.metadata.credit_pack);
    return {id:"cs_mock",url:"https://checkout.stripe.com/mock"};
  }}}};
  const paypal={
    createOrder:async({bookingId,amountCents})=>{
      assert.equal(amountCents,2000);
      order={id:"pp_mock",status:"APPROVED",purchase_units:[{reference_id:bookingId,custom_id:bookingId,amount:{currency_code:"USD",value:"20.00"}}]};
      return order;
    },
    getOrder:async()=>order,
    captureOrder:async()=>{
      ppCalls++;
      order.status="COMPLETED";
      order.purchase_units[0].payments={captures:[{id:"pp_capture",status:"COMPLETED",amount:order.purchase_units[0].amount}]};
    },
  };
  const route=isolatedServer({db,stripe,overrides:{"services/paypalBookingCheckout.js":{
    checkoutConfig:async()=>({}),paymentClient:()=>paypal
  }}}).load("routes/creditPacks.js");
  const app=express();
  app.use(express.json(),(req,res,next)=>{req.user={id:req.headers.buyer};next();},route);
  const server=app.listen(0,"127.0.0.1");
  await require("node:events").once(server,"listening");
  t.after(()=>server.close());
  const post=(path,body,buyer=owner)=>fetch("http://127.0.0.1:"+server.address().port+path,{
    method:"POST",headers:{"Content-Type":"application/json",buyer},body:JSON.stringify(body)
  });
  const id=randomUUID();
  assert.equal((await post("/",{id,provider:"stripe",credits:99})).status,400);
  assert.equal((await post("/",{id:randomUUID(),provider:"stripe",credits:1500,amount_cents:1})).status,200);
  assert.equal(stripeCalls,1);
  assert.equal((await post("/",{id,provider:"paypal",credits:600})).status,200);
  assert.equal((await post("/"+id+"/confirm",{orderId:"pp_mock"},other)).status,404);
  assert.equal((await post("/"+id+"/confirm",{orderId:"different"})).status,409);
  assert.equal(ppCalls,0);
  for(let n=0;n<2;n++)assert.equal((await post("/"+id+"/confirm",{orderId:"pp_mock"})).status,200);
  assert.equal(ppCalls,1);
  assert.equal((await db.query("SELECT pack_balance($1) AS n",[owner])).rows[0].n,600);
});
