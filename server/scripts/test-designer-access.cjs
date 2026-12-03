const test = require("node:test");
const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const {sandboxDatabase} = require("./support/sandbox-database.cjs");
const {designerTerms,priceAccess} = require("../services/designerAccess");

test("tier thresholds, upgrades, rounding, legacy and free pricing",()=>{
  const quote=(completed,h={},tier="pro")=>priceAccess({tier,discount_percent:tier==="free"?0:16},10005,
    {completed,paid:0,spent:0,paid_rank:0,...h});
  for(const [n,fee,threshold,percent] of [[0,0,200,2],[5,50,300,4],[20,100,500,6],[35,200,1500,8],[50,300,3000,10]]){
    assert.equal(quote(n).access_cents,fee*100);
    const unlocked=quote(n,{spent:threshold*100});
    assert.equal(unlocked.access_cents,0);
    assert.equal(unlocked.discount_percent,percent);
    assert.equal(quote(n,{spent:threshold*100},"basic").discount_percent,percent/2);
  }
  assert.equal(quote(4).discount_percent,0);
  assert.equal(quote(50,{paid:10000}).access_cents,20000);
  assert.equal(quote(50,{spent:295000}).access_cents,5000);
  assert.equal(quote(50).discount_cents,1001);
  assert.equal(quote(50,{legacy:true}).discount_percent,16);
  assert.equal(quote(50,{},"free").discount_percent,0);
});

test("pending unlock is unique, cancellation releases it and completion grants permanent access",async t=>{
  require("dotenv").config({quiet:true});
  const sandbox=await sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const db=sandbox.pool, c=randomUUID(), d=randomUUID();
  for(const [id,role] of [[c,"creator"],[d,"designer"]])
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash,approval_status) VALUES($1,$2,'Fixture',$3,'fixture','approved')",[id,role,id+"@example.invalid"]);
  await db.query("INSERT INTO designer_profiles(user_id,portfolio_url,total_completed_bookings) VALUES($1,'fixture',50)",[d]);
  const quote=()=>designerTerms(db,c,d,{tier:"pro",discount_percent:16},10000);
  const terms=await quote();
  assert.equal(terms.access_cents,30000);
  const insert=()=>db.query("INSERT INTO bookings(creator_id,designer_id,brief_text,agreed_price,deadline,status,membership_terms) VALUES($1,$2,'Fixture',100,now()+interval '1 day','pending',$3)",[c,d,terms]);
  await insert();
  assert.equal((await quote()).unlock_pending,true);
  await assert.rejects(insert(),{code:"23505"});
  await db.query("UPDATE bookings SET status='cancelled' WHERE creator_id=$1",[c]);
  assert.equal((await quote()).access_cents,30000);
  await insert();
  await db.query("UPDATE bookings SET status='completed' WHERE creator_id=$1 AND status='pending'",[c]);
  const next=await quote();
  assert.equal(next.access_cents,0);
  assert.equal(next.remaining_cents,291000);
});
