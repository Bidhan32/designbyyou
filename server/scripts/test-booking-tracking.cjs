const test=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {tracking,actionsFor}=require("../services/bookingTracking");

test("paused and unpaid bookings block updates",()=>{
  for(const status of ["pending","funded","cancelled","refund_pending","progress"]) {
    assert.deepEqual(actionsFor({status,escrow_locked:false},[],"designer"),[]);
  }
  assert.deepEqual(actionsFor({status:"completed",dispute_hold:true},[{kind:"shipped"}],"creator"),[]);
});

test("private tracking, revisions, private photos, delay resolution and included manufacturing in an isolated database",async t=>{
  require("dotenv").config({quiet:true});
  const sandbox=await require("./support/sandbox-database.cjs").sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const db=sandbox.pool, id=randomUUID(),creator=randomUUID(),designer=randomUUID();
  const client=await db.connect();
  try {await require("./ensure-booking-tracking.cjs").ensureTracking(client);}
  finally {client.release();}
  for(const [user,role] of [[creator,"creator"],[designer,"designer"]]) {
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,$2,'Fixture',$3,'fixture')",[user,role,user+"@example.invalid"]);
  }
  await db.query(`INSERT INTO bookings(id,creator_id,designer_id,brief_text,agreed_price,deadline,status,escrow_locked,request_sent_at)
    VALUES($1,$2,$3,'Fixture',200,now()+interval '2 days','funded',true,now())`,[id,creator,designer]);
  const change=status=>db.query("UPDATE bookings SET status=$1 WHERE id=$2",[status,id]);
  const read=()=>tracking(db,id,creator);
  const post=(version,kind,extra={})=>tracking(db,id,designer,"designer",{version,kind,...extra});
  await assert.rejects(tracking(db,id,randomUUID()),{trackingStatus:404});
  await assert.rejects(post("0","note",{note:"early"}),{trackingStatus:409});
  await change("progress");
  let history=await read();
  assert.equal(history.events[0].kind,"accepted");
  await assert.rejects(tracking(db,id,creator,"designer",{}),{trackingStatus:403});
  await assert.rejects(post(history.version,"shipped"),{trackingStatus:409});
  await assert.rejects(post(history.version,"note",{note:"x".repeat(501)}),{trackingStatus:400});
  const concurrent=await Promise.allSettled([post(history.version,"designing"),post(history.version,"designing")]);
  assert.equal(concurrent.filter(x=>x.status==="fulfilled").length,1);
  for(const status of ["review_prototype","progress","review_prototype","final_production","review_final","final_production","review_final"])await change(status);
  history=await read();
  assert.deepEqual(history.events.slice(2).map(e=>e.kind),["prototype_submitted","prototype_revision","prototype_submitted","prototype_approved","files_submitted","final_revision","files_submitted"]);
  assert.deepEqual(history.actions,["reply","delay"]);
  const creatorUpdate=(version,kind)=>tracking(db,id,creator,"creator",{version,kind});
  await assert.rejects(creatorUpdate(history.version,"manufacturing_requested"),{trackingStatus:409});
  assert.deepEqual(actionsFor({status:"completed",scheduled_at:new Date()},[],"creator"),[]);
  await db.query("UPDATE bookings SET status='completed',escrow_locked=false WHERE id=$1",[id]);
  history=await read();
  await assert.rejects(post(history.version,"making"),{trackingStatus:409});
  history=await creatorUpdate(history.version,"manufacturing_requested");
  history=await creatorUpdate(history.version,"withdrawn");
  history=await creatorUpdate(history.version,"manufacturing_requested");
  history=await post(history.version,"declined");
  history=await creatorUpdate(history.version,"manufacturing_requested");
  await assert.rejects(post(history.version,"shipped"),{trackingStatus:409});
  history=await post(history.version,"manufacturing_accepted");
  const dbPath=require.resolve("../config/db");
  require.cache[dbPath]={exports:db};
  const admin=require("../controllers/projectTracking");
  const adminId=randomUUID();
  function endpoint(fn,user,body={},event,query={}) {
    const res={set(){return this},type(){return this},send(data){return data},json(data){return data},
      status(status){this.code=status;return this},sendStatus(code){return code}};
    return fn({user:{id:user,fullName:"Test"},params:{id,event},query,body},res);
  }
  await assert.rejects(post(history.version,"making",{estimated_completion:"2020-02-31"}),{trackingStatus:400});
  await assert.rejects(post(history.version,"making",{photo:"data:image/jpeg;base64,AAA"}),{trackingStatus:400});
  const jpeg=await require("sharp")({create:{width:24,height:24,channels:3,background:"red"}}).jpeg().toBuffer();
  history=await post(history.version,"making",{photo:"data:image/jpeg;base64,"+jpeg.toString("base64"),estimated_completion:"2038-05-05"});
  assert.equal(history.dates.completion,"2038-05-05");
  assert.ok(history.events.at(-1).has_photo);
  assert.equal(history.events.at(-1).progress_photo,undefined);
  assert.equal(await endpoint(admin.photo,randomUUID(),{},history.version),404);
  assert.ok(Buffer.isBuffer(await endpoint(admin.photo,creator,{},history.version)));
  history=await tracking(db,id,creator,"creator",{version:history.version,kind:"reply",note:"Looks good"});
  history=await tracking(db,id,creator,"creator",{version:history.version,kind:"delay",note:"Please check progress"});
  const delayed=await endpoint(admin.list,adminId,{},null,{filter:"delayed"});
  assert.equal(delayed.data[0].stage,"making");
  assert.equal(delayed.data[0].reported,true);
  assert.equal(delayed.data[0].agreed_price,undefined);
  const resolution={version:history.version,kind:"resolved",note:"Revised plan confirmed"};
  assert.equal((await endpoint(admin.intervene,adminId,resolution)).status,"success");
  assert.equal((await endpoint(admin.detail,adminId)).data.project.reported,false);
  assert.equal((await db.query("SELECT * FROM admin_activity WHERE target_id=$1 AND actor_id=$2",[id,adminId])).rowCount,1);
  history=await read();
  await assert.rejects(post(history.version,"manufactured"),{trackingStatus:409});
  history=await post(history.version,"quality_check");
  for(const kind of ["packing","shipped","shipment_update"])await assert.rejects(post(history.version,kind),{trackingStatus:409});
  history=await post(history.version,"manufactured");
  assert.equal(history.events.at(-1).kind,"manufactured");
  assert.deepEqual(history.actions,[]);
  assert.deepEqual((await read()).actions,[]);
  await assert.rejects(creatorUpdate(history.version,"received"),{trackingStatus:409});
  await assert.rejects(post(history.version,"note",{note:"late"}),{trackingStatus:409});
  assert.deepEqual((await db.query("SELECT status,escrow_locked,agreed_price FROM bookings WHERE id=$1",[id])).rows[0],{status:"completed",escrow_locked:false,agreed_price:"200.00"});
  const queued=await db.query("SELECT * FROM booking_emails WHERE event LIKE 'tracking:%'");
  assert.equal(queued.rows.filter(row=>row.event.endsWith(":prototype_submitted") && row.recipient==="creator").length,2);
  assert.ok(queued.rows.some(row=>row.event.endsWith(":manufacturing_requested") && row.recipient==="designer"));
  assert.ok(queued.rows.some(row=>row.event.endsWith(":manufactured") && row.recipient==="creator"));
  const sent=[];
  const mailPath=require.resolve("../utils/sendMail");
  require.cache[mailPath]={exports:async mail=>sent.push(mail)};
  require.cache[dbPath]={exports:db};
  const {deliverNext}=require("../services/bookingEmailWorker");
  for(let i=0;i<queued.rowCount+10 && await deliverNext();i++) {}
  assert.equal(sent.length,queued.rowCount);
  assert.ok(sent.some(msg=>msg.email===creator+"@example.invalid" && msg.subject.includes("Manufacturing complete") &&
    msg.text.includes("/creator/bookings/"+id) && !msg.text.includes("Example")));
  assert.ok(sent.some(msg=>msg.email===designer+"@example.invalid" && msg.subject.includes("manufacturing request")));
  assert.deepEqual((await db.query("SELECT status,escrow_locked FROM bookings WHERE id=$1",[id])).rows[0],{status:"completed",escrow_locked:false});
});
