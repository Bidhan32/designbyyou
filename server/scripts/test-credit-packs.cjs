const test=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {sandboxDatabase}=require("./support/sandbox-database.cjs");
const {isolatedServer}=require("./support/isolated-app.cjs");
const {packs,paypalPaid,paypalAdjustment,stripeEvent}=require("../services/creditPacks");

test("deployment upgrades existing credit purchases without changing balances and can restart",async t=>{
  require("dotenv").config({quiet:true});
  const engine=require("../database/migration-engine.cjs");
  const beforeChecks=isolatedServer({overrides:{
    "database/migration-engine.cjs":{
      ...engine,
      loadMigrations:dir=>engine.loadMigrations(dir).filter(m=>m.name.slice(0,4)<="0068"),
    },
  }}).load("scripts/support/sandbox-database.cjs");
  const sandbox=await beforeChecks.sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const client=await sandbox.pool.connect();
  try{
    const owner=randomUUID();
    await client.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'creator','Test',$2,'test')",[owner,owner+"@example.invalid"]);
    await client.query(`INSERT INTO ai_credit_purchases
      (id,creator_id,provider,amount_cents,credits,provider_order,capture_id,paid_at,refunded_cents)
      VALUES (gen_random_uuid(),$1,'stripe',500,100,'session','charge',now(),100),
             (gen_random_uuid(),$1,'paypal',500,100,'order',NULL,NULL,0)`,[owner]);
    const balance=async()=> (await client.query("SELECT pack_balance($1) AS n",[owner])).rows[0].n;
    assert.equal(await balance(),80);
    const {ensureTracking}=require("./ensure-booking-tracking.cjs");
    await ensureTracking(client);
    await ensureTracking(client);
    assert.equal(await balance(),80);
    const {rows}=await client.query(`SELECT provider,check_state,next_check_at IS NOT NULL AS scheduled
      FROM ai_credit_purchases WHERE creator_id=$1 ORDER BY provider`,[owner]);
    assert.deepEqual(rows,[
      {provider:"paypal",check_state:"pending",scheduled:true},
      {provider:"stripe",check_state:"verified",scheduled:false},
    ]);
  }finally{client.release();}
});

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

test("background checks recover captures once, reconcile earlier refunds, and never pay an approved order",async t=>{
  require("dotenv").config({quiet:true});
  const {sweep,checkById}=require("../services/creditChecks");
  const sandbox=await sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const db=sandbox.pool,owner=randomUUID();
  await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'creator','Test',$2,'test')",[owner,owner+"@example.invalid"]);
  const add=async(provider="paypal")=>{
    const id=randomUUID();
    await db.query(`INSERT INTO ai_credit_purchases(id,creator_id,provider,amount_cents,credits,provider_order,next_check_at)
      VALUES($1,$2,$3,500,100,$1::uuid::text,now()-interval '1 minute')`,[id,owner,provider]);
    return id;
  };
  const paidId=await add(),approved=await add(),offline=await add(),expired=await add("stripe");
  const read=async id=>(await db.query("SELECT * FROM ai_credit_purchases WHERE id=$1",[id])).rows[0];
  const balance=async()=> (await db.query("SELECT pack_balance($1) AS n",[owner])).rows[0].n;
  let captures=0,verified=0;
  const amount={currency_code:"USD",value:"5.00"};
  const clients={paypal:{
    captureOrder:()=>{captures++;},
    getOrder:async id=>{
      if(id===approved)return {id,status:"APPROVED"};
      if(id===offline)throw Error("provider timeout");
      verified++;
      return {id,status:"COMPLETED",purchase_units:[{custom_id:"pack-"+id,reference_id:"pack-"+id,
        payments:{captures:[{id:"cap",amount,status:"PARTIALLY_REFUNDED"}],
          refunds:[{id:"early",status:"COMPLETED",amount:{...amount,value:"2.00"}}]}}]};
    }
  },stripe:{checkout:{sessions:{retrieve:async id=>({id,metadata:{credit_pack:id},status:"expired"})}}}};
  await Promise.all([sweep(db,clients),sweep(db,clients)]);
  assert.equal(captures,0);
  assert.equal(verified,1);
  const handler=require("../services/paypalSandboxWebhook").createWebhookHandler({db,
    makeClient:()=>({...clients.paypal,verifyWebhook:async()=>true}),
    env:{PAYPAL_SANDBOX_ENABLED:"true",PAYPAL_SANDBOX_CLIENT_ID:"fixture",PAYPAL_SANDBOX_CLIENT_SECRET:"fixture",
      PAYPAL_SANDBOX_WEBHOOK_ID:"fixture",DB_HOST:"localhost",STRIPE_SECRET_KEY:"sk_test_fixture"}});
  const replay={event_type:"PAYMENT.CAPTURE.COMPLETED",resource:{id:"cap",supplementary_data:{related_ids:{order_id:paidId}}}};
  assert.equal(await handler({headers:{},body:Buffer.from(JSON.stringify(replay))},{sendStatus:code=>code}),204);
  assert.equal(verified,1);
  assert.equal(await balance(),60);
  assert.equal((await read(paidId)).next_check_at,null);
  assert.equal((await read(approved)).check_state,"pending");
  assert.equal((await read(offline)).check_state,"review");
  assert.ok((await read(offline)).next_check_at>new Date());
  assert.equal((await read(expired)).check_state,"expired");
  assert.equal(await checkById(db,paidId,clients),"changed");
  await paypalAdjustment(db,"cap",{id:"early",status:"COMPLETED",amount:{...amount,value:"2.00"}});
  assert.equal(await balance(),60);
  await paypalAdjustment(db,"cap",{id:"later",status:"COMPLETED",amount:{...amount,value:"1.00"}});
  assert.equal(await balance(),40);
  await db.query("UPDATE ai_credit_purchases SET check_state='closed' WHERE id=$1",[approved]);
  assert.equal(await checkById(db,approved,clients),"closed");
  assert.equal(captures,0);
});
