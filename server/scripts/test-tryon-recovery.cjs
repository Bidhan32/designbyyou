const {test}=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {sandboxDatabase}=require("./support/sandbox-database.cjs");
const {isolatedServer}=require("./support/isolated-app.cjs");

test("rolling allowance, refunds, booking recovery, ownership and idempotency",async t=>{
  require("dotenv").config({quiet:true});
  const sandbox=await sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const db=sandbox.pool,id=randomUUID(),user={id,role:"creator"};
  process.env.CREATOR_TRYON_ENABLED="true";
  process.env.FAL_KEY="fixture";
  await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'creator','Test',$2,'fixture')",[id,id+"@example.invalid"]);
  await db.query("SELECT * FROM ai_image_balance($1,false)",[id]);
  await db.query("UPDATE free_ai_credit_months SET tester_bonus=300-allowance,allowance=300 WHERE user_id=$1",[id]);
  const {rows:[booking]}=await db.query("INSERT INTO bookings(creator_id,brief_text,agreed_price,deadline,prototype_tryon_image_url,delivery_tryon_image_url) VALUES($1,'test',200,now()+interval '7 days','https://example.org/a.png','https://example.org/b.png') RETURNING id",[id]);
  let calls=0;
  const loader=isolatedServer({db,overrides:{
    "services/FashnCreatorTryOnService.js":{
      FAL_MODEL:"fal-ai/fashn/tryon/v1.6",prepareImage:async()=>"person",
      startRunwayPrediction:async()=>{calls++;return {id:randomUUID(),provider:"fal",model:"fal-ai/fashn/tryon/v1.6"};},
      startPrediction:async()=>{calls++;return randomUUID();},
      getPrediction:async()=>({data:{status:"completed",output:["data:image/png;base64,fixture"]},credits:10}),
      savePrivateResult:async data=>{assert.match(data,/^data:image\/png/);return "private";},
      signedResultUrls:key=>({image_url:key?"private-preview":null})
    }
  }});
  const tools=loader.load("controllers/creators/creatorVirtualTryOnController.js");
  const bookings=loader.load("controllers/creators/virtualTryOnController.js");
  const worker=loader.load("services/runwayWorker.js");
  async function call(handler,req){
    let status=200;
    return handler({user,...req},{status(n){status=n;return this;},json(body){return {status,...body,http:status};}});
  }
  const file={buffer:Buffer.alloc(500),size:500,mimetype:"image/png"};
  const start=(weekly=false,request_key=randomUUID())=>call(tools.start,{weeklyRunway:weekly,runwayPaidConfirmed:weekly,body:{action:"try_on",request_key},files:{person_image:[file],garment_image:[file]}});
  const finish=jobId=>call(tools.status,{params:{jobId}});
  const spent=async()=>Number((await db.query("SELECT allocated FROM free_ai_credit_months WHERE user_id=$1",[id])).rows[0].allocated);
  const quota=async()=> (await call(tools.history,{})).allowance;
  assert.equal((await quota()).remaining,7);
  const bad=await start();
  await db.query("UPDATE creator_virtual_tryon_jobs SET status='failed' WHERE id=$1",[bad.data.id]);
  assert.equal(await spent(),0);
  const ids=[];
  for(let i=0;i<7;i++){
    const attempt=randomUUID();
    const job=await start(i%2===1,attempt);
    assert.equal((await start(i%2===1,attempt)).data.id,job.data.id);
    assert.equal(job.http,202);
    assert.equal((await call(tools.history,{})).data.find(row=>row.id===job.data.id).request_key,attempt);
    ids.push(job.data.id);
    assert.equal((await finish(job.data.id)).data.status,"completed");
  }
  await call(tools.remove,{params:{jobId:ids[0]}});
  assert.equal((await start()).code,"DAILY_LIMIT_REACHED");
  assert.equal((await start(true)).code,"DAILY_LIMIT_REACHED");
  assert.equal(await spent(),70);
  assert.equal(calls,8);
  const full=await quota();
  assert.equal(full.remaining,0);
  assert.ok(Date.parse(full.next_at)>Date.parse(full.server_time)+23*3600000);
  const key=randomUUID();
  const submit=()=>call(bookings.generateBookingTryOn,{params:{bookingId:booking.id},file,body:{phase:"prototype",request_key:key}});
  const job=await submit();
  assert.equal(job.http,202,JSON.stringify(job));
  assert.equal((await submit()).reused,true);
  assert.equal(calls,9);
  assert.equal(await spent(),80);
  await db.query("UPDATE creator_virtual_tryon_jobs SET poll_after=now() WHERE id=$1",[job.data.id]);
  await worker.processPrivate();
  const latest=(phase,owner=user)=>call(bookings.latest,{params:{bookingId:booking.id},user:owner,query:{phase}});
  assert.equal((await latest("prototype")).data.image_url,"private-preview");
  assert.equal((await latest("final")).data,null);
  assert.equal((await latest("prototype",{id:randomUUID(),role:"creator"})).http,404);
  await db.query("UPDATE bookings SET prototype_tryon_image_url='https://example.org/new.png' WHERE id=$1",[booking.id]);
  assert.equal((await latest("prototype")).data,null);
  assert.equal((await submit()).http,409);
  await db.query("UPDATE ai_image_reservations SET created_at=now()-interval '24 hours 1 second' WHERE image_id=$1",[ids[0]]);
  assert.equal((await quota()).remaining,1);
  const overdue=await start(true);
  assert.equal(overdue.http,202);
  assert.equal(await spent(),90);
  assert.equal((await tools.expireStale()).rowCount,0);
  await db.query("UPDATE creator_virtual_tryon_jobs SET updated_at=now()-interval '31 minutes',poll_after=NULL WHERE id=$1",[overdue.data.id]);
  assert.equal((await tools.expireStale()).rowCount,1);
  assert.equal((await tools.expireStale()).rowCount,0);
  assert.equal((await finish(overdue.data.id)).data.status,"failed");
  assert.equal(await spent(),80);
  assert.equal((await quota()).remaining,1);
  assert.equal((await start()).http,202);
  assert.equal(await spent(),90);
});
