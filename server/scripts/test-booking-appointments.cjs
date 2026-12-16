const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {randomUUID} = require("node:crypto");
const db = require("../config/db");
const availability = require("../services/bookingAvailability");
const mailPath = require.resolve("../utils/sendMail");
require(mailPath);
const sent = [];
let failOnce = true;
require.cache[mailPath].exports = async mail => {
  if (failOnce) { failOnce=false; throw new Error("Simulated mail failure"); }
  sent.push(mail);
};
const {deliverNext} = require("../services/bookingEmailWorker");

(async()=>{
  const client = await db.connect();
  const query = (sql,params)=>client.query(sql,params);
  const originalQuery = db.query;
  try {
    await query("BEGIN");
    await query("CREATE TEMP TABLE users(id uuid PRIMARY KEY,email text); CREATE TEMP TABLE bookings(id uuid PRIMARY KEY,designer_id uuid,creator_id uuid,status text,created_at timestamptz DEFAULT now(),scheduled_at timestamptz,deadline timestamptz,escrow_locked boolean DEFAULT false)");
    const migration = fs.readFileSync(path.join(__dirname,"../database/migrations/0048_booking_appointments.sql"),"utf8");
    await query(migration.replaceAll("CREATE TABLE ","CREATE TEMP TABLE ").replaceAll("queue_booking_emails()", "pg_temp.queue_booking_emails()"));
    await query("CREATE TEMP TABLE transactions(reference_id uuid, transaction_type text)");
    const drafts = fs.readFileSync(path.join(__dirname,"../database/migrations/0054_private_booking_drafts.sql"),"utf8");
    await query(drafts.replaceAll("queue_booking_emails()", "pg_temp.queue_booking_emails()")
      .replaceAll("publish_paid_booking()", "pg_temp.publish_paid_booking()"));
    db.query = query;
    const creator=randomUUID(), designer=randomUUID(), first=randomUUID(), second=randomUUID();
    await query("INSERT INTO users VALUES ($1,'creator@example.test'),($2,'designer@example.test')",[creator,designer]);
    await query("INSERT INTO designer_hours VALUES ($1,'Asia/Kathmandu','{1,2,3,4,5,6,7}','09:00','11:00','{2099-01-02}')",[designer]);
    const schedule = ()=>availability.slots(client,designer,"2099-01-01",2,["pending","funded","progress","awaiting_payment"]);
    const slots=await schedule();
    assert.equal(slots.length,4);
    assert.equal(slots[0].start.toISOString(),"2099-01-01T03:15:00.000Z");
    const insert = id=>query("INSERT INTO bookings(id,designer_id,creator_id,status,deadline,creator_timezone) VALUES ($1,$2,$3,'pending',$4,'UTC')",[id,designer,creator,slots[0].start]);
    await insert(first);
    for (const slot of [slots[0].start, slots[1].start, null]) {
      await query("UPDATE bookings SET scheduled_at=$1, needs_appointment=false WHERE id=$2",[slot, first]);
      assert.equal((await query("SELECT request_sent_at FROM bookings WHERE id=$1",[first])).rows[0].request_sent_at,null);
      assert.equal((await query("SELECT * FROM booking_emails")).rowCount,0);
      assert((await schedule()).every(s=>s.available));
    }
    assert((await schedule()).every(s=>s.available),"Deadline-only bookings leave appointment times open");
    await query("UPDATE bookings SET scheduled_at=$1 WHERE id=$2",[new Date(+slots[0].start+15*60000),first]);
    assert((await schedule()).every(s=>s.available));
    assert.equal(await deliverNext(),false);
    assert.equal((await query("SELECT * FROM booking_emails")).rowCount,0);
    await query("UPDATE bookings SET status='cancelled' WHERE id=$1",[first]);
    assert((await schedule()).every(s=>s.available));
    await query("UPDATE bookings SET status='funded',escrow_locked=true WHERE id=$1",[first]);
    assert.deepEqual((await schedule()).map(s=>s.available),[false,false,true,true]);
    await insert(second);
    await query("UPDATE bookings SET status='awaiting_payment' WHERE id=$1",[second]);
    assert.equal((await query("SELECT * FROM booking_emails WHERE event='confirmed'")).rowCount,0);
    await availability.checkSettlementSlot(client,{id:second,designer_id:designer,scheduled_at:slots[0].start},["funded"]);
    await query("UPDATE bookings SET status='funded',escrow_locked=true WHERE id=$1",[second]);
    assert.equal((await query("SELECT * FROM bookings WHERE needs_appointment AND request_sent_at IS NULL")).rowCount,1);
    assert.equal((await query("SELECT * FROM booking_emails")).rowCount,2);
    await query("UPDATE bookings SET needs_appointment=false WHERE id=$1",[second]);
    while(await deliverNext()) { /* drain request mail */ }
    await query("UPDATE booking_emails SET due_at=now() WHERE due_at IS NOT NULL");
    assert(await deliverNext());
    assert.equal(sent.filter(m=>m.subject.endsWith("New booking request")).length,2);
    await query("UPDATE bookings SET status='progress',escrow_locked=true");
    await query("UPDATE bookings SET status='progress'");
    assert.equal((await query("SELECT * FROM booking_emails")).rowCount,8);
    while(await deliverNext()) { /* drain currently due messages */ }
    assert.equal(sent.length,8);
    assert.equal(await deliverNext(),false);
    for (const email of ["creator@example.test","designer@example.test"]) {
      assert.equal(sent.filter(m=>m.email===email && m.subject.endsWith("Booking confirmed")).length,2);
    }
    console.log("PASS Working hours, day off, overlap, cancellation, deadline-only booking, both confirmation orders and independent email retry");
  } finally {
    db.query=originalQuery;
    await query("ROLLBACK"); client.release(); await db.end();
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
