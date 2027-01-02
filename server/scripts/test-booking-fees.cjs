const { test } = require("node:test");
const assert = require("node:assert/strict");
const { bookingTerms } = require("../services/bookingMembership");
const { publicPlan, priceAccess } = require("../services/designerAccess");
const { lockEarnings, payoutFor, designerBooking } = require("../services/bookingEarnings");
const { randomUUID } = require("node:crypto");
const { isolatedServer } = require("./support/isolated-app.cjs");
const { sandboxDatabase } = require("./support/sandbox-database.cjs");

test("Diamond unlock is separate from the flat booking fee and the Pro discount", async () => {
  for (const [tier,spent,expected] of [["free",0,130500],["free",300000,100500],["pro",300000,90500]]) {
    const db={query:async()=>({rows:[{tier,version:1,rewards_per_1000_usd:0,alteration_limit:1,purchase_discount_percent:0}]})};
    const plan=await bookingTerms(db,{id:"fixture"},false,100000);
    const terms=priceAccess(plan,100000,{completed:50,spent,paid:0,paid_rank:0});
    assert.equal(100000-terms.discount_cents+terms.fee_cents+terms.access_cents,expected);
    assert.equal(lockEarnings(terms,100000).payout.cents,30000);
  }
});

test("payouts use the original price without unlocks or discounts and keep projections private", () => {
  for (const [level, amount] of [["Bronze",100],["Silver",150],["Gold",200],["Platinum",250],["Diamond",300]]) {
    const terms = lockEarnings({designer_level:level, discount_cents:10000, access_cents:30000, fee_cents:500},100000);
    assert.equal(payoutFor({membership_terms:terms,agreed_price:"1000.00"},51).cents,amount * 100);
  }
  const row = { agreed_price:"1000.00", designer_completed:4, status:"progress", secret:"hidden" };
  assert.deepEqual(designerBooking(row),{status:"progress"});
  assert.deepEqual(designerBooking({...row,status:"cancelled"}),{status:"cancelled"});
});

test("checkout, escrow, designer views and settlement agree across a tier upgrade", async t => {
  require("dotenv").config({quiet:true});
  const sandbox = await sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const db = sandbox.pool, creator = randomUUID(), designer = randomUUID();
  for (const [id,role] of [[creator,"creator"],[designer,"designer"]]) {
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash,approval_status,is_email_verified) VALUES($1,$2,'Fixture',$3,'fixture','approved',true)",[id,role,id+"@example.invalid"]);
  }
  await db.query("INSERT INTO designer_profiles(user_id,portfolio_url,total_completed_bookings) VALUES($1,'fixture',20)",[designer]);
  let intent;
  const stripe = {paymentIntents:{retrieve:async()=>intent,create:async input => {
    intent = {...input,id:"pi_offline",status:"requires_payment_method",client_secret:"fixture"};
    return intent;
  }}};
  const previous = process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_SECRET_KEY="sk_test_fixture";
  t.after(()=>{if(previous===undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY=previous;});
  const app=isolatedServer({db,stripe});
  const controller=app.load("controllers/P2PBookingController.js");
  const wallet=app.load("controllers/designerFinanceController.js");
  async function call(fn,id,params={},body={}) {
    const res={set(){return this},status(code){this.code=code;return this;},json(value){this.body=value;return this;}};
    await fn({user:{id,role:id===designer?"designer":"creator"},params,query:{},body},res);
    assert.ok([200,201].includes(res.code),res.body?.message);
    return res.body;
  }
  const snapshot={unit:"in",cm:{chest:101.6},fit:"regular",size:null,weightKg:null};
  const request={
    measurements:{...snapshot,designerId:designer,share:true},
    receiver_id:designer,client_request_id:randomUUID(),agreed_price:"1000.00",booking_type:"commission",
    brief_text:"Fixture with a sufficiently detailed brief.",deadline:new Date(Date.now()+7*86400000).toISOString(),
  };
  const attempt=async (patch,code)=>{
    const res={status(n){this.code=n;return this},json(data){this.data=data;return this}};
    await controller.createP2PBooking({user:{id:creator,role:"creator"},body:{...request,measurements:patch}},res);
    assert.equal(res.code,code,res.data?.message);
  };
  for(const patch of [{share:false},{designerId:creator},{cm:{chest:-1}},{unknown:1}])
    await attempt({...request.measurements,...patch},400);
  const checkout=await call(controller.createP2PBooking,creator,{},request);
  const id=checkout.booking.id;
  await attempt(null,409);
  await attempt({...request.measurements,size:"XL"},409);
  assert.equal((await call(controller.createP2PBooking,creator,{},request)).booking.id,id);
  assert.deepEqual((await call(controller.getBookingDesignSnapshot,creator,{id})).data.measurements,snapshot);
  const resume={set(){return this},json(data){this.data=data}};
  await controller.getBookingPayment({user:{id:creator,role:"creator",isEmailVerified:true},params:{id}},resume);
  assert.deepEqual(resume.data.booking.measurements,snapshot);
  assert.equal(intent.amount,110000);
  assert.equal(checkout.payment.accessFee,100);
  assert.equal(checkout.payment.connectionFee,0);
  assert.equal((await call(controller.getUnifiedPeerPipeline,designer)).data.length,0);
  assert.equal((await call(controller.getUnifiedPeerPipeline,creator)).data.length,1);
  assert.equal((await db.query("SELECT * FROM booking_emails")).rowCount,0);
  for (const fn of [controller.acceptProject,controller.rejectProject,controller.getBookingDesignSnapshot,controller.getWhatsAppContact]) {
    const res={status(code){this.code=code;return this;},json(value){this.body=value;return this;},set() {return this;}};
    await fn({user:{id:designer,role:"designer"},params:{id},body:{reason:"Draft should be private"}},res);
    assert.ok([403,404,409].includes(res.code),res.body?.message);
  }
  await call(controller.checkPayment,creator,{id},{expected_total_cents:110000,checkout_version:checkout.payment.checkoutVersion});
  const paid=await controller.processEscrowLockInternal({...intent,status:"succeeded",amount_received:intent.amount},db);
  assert.equal(paid.success,true,paid.reason);
  assert.deepEqual((await call(controller.getBookingDesignSnapshot,designer,{id})).data.measurements,snapshot);
  const other={set(){return this},status(code){this.code=code;return this},json(){return this}};
  await controller.getBookingDesignSnapshot({user:{id:randomUUID(),role:"designer"},params:{id}},other);
  assert.equal(other.code,404);
  const checkPrivate = row => {
    assert.equal(Object.hasOwn(row,"measurements"),false);
    for (const key of ["membership_terms","agreed_price","gross_amount","platform_fee_deducted","designer_share_percent","creator_reward_points"]) {
      assert.equal(Object.hasOwn(row,key),false,key);
    }
    assert.equal(row.earnings?.percent,undefined);
  };
  const notices = async user => (await call(controller.getContactNotices,user)).data;
  assert.deepEqual(await notices(creator),[]);
  for (let i=0;i<2;i++) checkPrivate((await call(controller.acceptProject,designer,{id})).booking);
  assert.deepEqual(await notices(creator),[id]);
  assert.deepEqual(await notices(designer),[id]);
  assert.deepEqual(await notices(randomUUID()),[]);
  const contact = async user => (await call(controller.getWhatsAppContact,user,{id})).data;
  assert.equal((await contact(creator)).available,false);
  for (const [user,name,phone] of [[creator,"सुमन & Co","+9779812345678"],[designer,"Priya #1","+971501234567"]]) {
    await db.query("UPDATE users SET full_name=$2, whatsapp_number=$3, whatsapp_contact_enabled=true WHERE id=$1",[user,name,phone]);
  }
  const ref = id.slice(0,8).toUpperCase();
  for (const [user,number,greeting] of [[creator,"971501234567","Hi Priya #1! This is सुमन & Co."],
    [designer,"9779812345678","Hi सुमन & Co! This is Priya #1."]]) {
    const links = await contact(user);
    assert.equal(links.available,true);
    for (const key of ["message_url","video_call_url"]) {
      const url = new URL(links[key]);
      assert.equal(url.origin + url.pathname,"https://wa.me/"+number);
      assert.deepEqual([...url.searchParams.keys()],["text"]);
      const draft = url.searchParams.get("text");
      assert.ok(draft.startsWith(greeting));
      assert.ok(draft.includes("DesignByYou booking #"+ref));
      assert.equal(draft.includes("video call"),key==="video_call_url");
      assert.doesNotMatch(draft,/1000|101\.6|Fixture|undefined|null/);
    }
  }
  await db.query("UPDATE users SET whatsapp_contact_enabled=false WHERE id=$1",[designer]);
  assert.equal((await contact(creator)).message_url,undefined);
  await db.query("UPDATE designer_profiles SET total_completed_bookings=49 WHERE user_id=$1",[designer]);
  const pipeline=async user=>(await call(controller.getUnifiedPeerPipeline,user)).data[0];
  const open=await pipeline(designer);
  checkPrivate(open);
  assert.equal(Object.hasOwn(open, "earnings"), false);
  assert.equal((await pipeline(creator)).agreed_price,"1000.00");
  const activeBalance = (await call(wallet.getWalletBalance,designer)).data;
  assert.equal(Object.hasOwn(activeBalance, "pending_escrow_balance"), false);
  assert.equal(activeBalance.total_wallet_balance, "0.00");
  await db.query("UPDATE bookings SET status='review_final' WHERE id=$1",[id]);
  assert.equal((await call(controller.releaseP2PPayout,creator,{id})).payout.netAmount,200);
  assert.equal((await call(controller.releaseP2PPayout,creator,{id})).idempotent,true);
  const completed=await pipeline(designer);
  checkPrivate(completed);
  assert.deepEqual(completed.earnings,{amount:"200.00",final:true});
  const balance=(await call(wallet.getWalletBalance,designer)).data;
  assert.equal(balance.total_wallet_balance,"200.00");
  assert.equal(balance.available_balance,"200.00");
  const ledger=(await call(wallet.getEarningsLedger,designer)).data;
  assert.equal(ledger.length,1);
  checkPrivate(ledger[0]);
  assert.equal(ledger[0].net_amount,"200.00");
  const profile=(await db.query("SELECT tier, commission_rate FROM designer_profiles WHERE user_id=$1",[designer])).rows[0];
  assert.equal(profile.tier,"diamond");
  assert.equal(Number(profile.commission_rate),30);
});

test("all plans advertise the same five dollar appointment fee", async () => {
  const previous = { ...process.env };
  process.env.STRIPE_SECRET_KEY = "sk_test_fixture";
  process.env.CREATOR_SUBSCRIPTION_BASIC_TEST_PRICE_ID = "price_basic_fixture";
  process.env.CREATOR_SUBSCRIPTION_PRO_TEST_PRICE_ID = "price_pro_fixture";
  const db = { query: async (_sql, args) => ({ rows: [{ tier: args[1], version: 1, booking_fee_usd_cents: 0, rewards_per_1000_usd: 0, alteration_limit: 1, purchase_discount_percent: 0 }] }) };
  try {
    for (const id of ["price_basic_fixture", "price_pro_fixture"]) {
      assert.equal((await bookingTerms(db, { id: "user", stripe_subscription_price_id: id }, true, 10000)).fee_cents, 500);
    }
    assert.equal((await bookingTerms(db, { id: "user", stripe_subscription_price_id: "price_unknown" }, true, 10000)).fee_cents, 500);
    for (const cents of [0, 1000, 20000, 100000, 300000]) {
      assert.equal((await bookingTerms(db, { id: "user" }, false, cents)).fee_cents, 500);
    }
    for (const tier of ["free","basic","pro","enterprise"]) {
      assert.equal(publicPlan({tier,booking_fee_usd_cents:0}).booking_fee_usd_cents, 500);
    }
  } finally {
    for (const key of ["STRIPE_SECRET_KEY", "CREATOR_SUBSCRIPTION_BASIC_TEST_PRICE_ID", "CREATOR_SUBSCRIPTION_PRO_TEST_PRICE_ID"]) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
});
