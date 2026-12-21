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

test("private tracking, revisions, digital delivery, shipping and receipt in an isolated database",async t=>{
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
  assert.deepEqual(history.actions,[]);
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
  for(const step of ["making","quality_check","packing"])history=await post(history.version,step);
  await assert.rejects(post(history.version,"shipped"),{trackingStatus:400});
  history=await post(history.version,"shipped",{carrier:"Example",tracking_number:"001"});
  await assert.rejects(tracking(db,id,designer,"creator",{version:history.version}),{trackingStatus:403});
  history=await creatorUpdate(history.version,"received");
  assert.equal(history.events.at(-1).kind,"received");
  assert.deepEqual(history.actions,[]);
  await assert.rejects(post(history.version,"note",{note:"late"}),{trackingStatus:409});
  const queued=await db.query("SELECT * FROM booking_emails WHERE event LIKE 'tracking:%'");
  assert.equal(queued.rows.filter(row=>row.event.endsWith(":prototype_submitted") && row.recipient==="creator").length,2);
  assert.ok(queued.rows.some(row=>row.event.endsWith(":manufacturing_requested") && row.recipient==="designer"));
  assert.ok(queued.rows.some(row=>row.event.endsWith(":received") && row.recipient==="designer"));
  const sent=[];
  const mailPath=require.resolve("../utils/sendMail"), dbPath=require.resolve("../config/db");
  require.cache[mailPath]={exports:async mail=>sent.push(mail)};
  require.cache[dbPath]={exports:db};
  const {deliverNext}=require("../services/bookingEmailWorker");
  for(let i=0;i<queued.rowCount+10 && await deliverNext();i++) {}
  assert.equal(sent.length,queued.rowCount);
  assert.ok(sent.some(msg=>msg.email===creator+"@example.invalid" && msg.subject.includes("has shipped") &&
    msg.text.includes("/creator/bookings/"+id) && !msg.text.includes("Example")));
  assert.ok(sent.some(msg=>msg.email===designer+"@example.invalid" && msg.subject.includes("manufacturing request")));
  assert.deepEqual((await db.query("SELECT status,escrow_locked FROM bookings WHERE id=$1",[id])).rows[0],{status:"completed",escrow_locked:false});
});
