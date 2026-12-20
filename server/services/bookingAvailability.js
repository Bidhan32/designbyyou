"use strict";
const db = require("../config/db");
const timezone = process.env.BOOKING_TIMEZONE || "Asia/Kathmandu";
const defaults = { timezone, weekdays:[1,2,3,4,5], opens:"09:00", closes:"17:00", days_off:[] };

function validZone(value) {
  try { return typeof value === "string" && Boolean(new Intl.DateTimeFormat("en", {timeZone:value}).format()); }
  catch { return false; }
}
function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(value+"T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}
async function hours(client,id) {
  const {rows} = await client.query(`SELECT timezone,weekdays,to_char(opens,'HH24:MI') opens,
    to_char(closes,'HH24:MI') closes,days_off::text[] days_off FROM designer_hours WHERE designer_id=$1`,[id]);
  return rows[0] || defaults;
}
async function slots(client,id,first,days,statuses) {
  const h = await hours(client,id);
  const {rows} = await client.query(`WITH days AS (
    SELECT $2::date + n AS day FROM generate_series(0,$3::int-1) n
  ), times AS (
    SELECT local_time, local_time AT TIME ZONE $4 AS start FROM days
    CROSS JOIN LATERAL generate_series(day+$5::time, day+$6::time-interval '30 minutes', interval '30 minutes') local_time
    WHERE extract(isodow FROM day)::int=ANY($7::int[]) AND NOT(day=ANY($8::date[]))
  ) SELECT start, start>now() AND NOT EXISTS (
    SELECT 1 FROM bookings b WHERE b.designer_id=$1 AND b.escrow_locked AND b.status=ANY($9::varchar[])
    AND b.scheduled_at > start-interval '30 minutes' AND b.scheduled_at < start+interval '30 minutes'
  ) AS available FROM times WHERE (start AT TIME ZONE $4)=local_time ORDER BY start`,
  [id,first,days,h.timezone,h.opens,h.closes,h.weekdays,h.days_off,statuses]);
  return rows;
}
async function isOpen(client,id,date,statuses) {
  const first = new Date(date.getTime()-86400000).toISOString().slice(0,10);
  return (await slots(client,id,first,3,statuses)).some(s=>s.available && s.start.getTime()===date.getTime());
}
const lock = (client,id) => client.query("SELECT pg_advisory_xact_lock(hashtext('designer-hours'),hashtext($1))",[id]);
async function save(req,res) {
  const {timezone,weekdays,opens,closes,days_off} = req.body || {};
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!validZone(timezone) || !Array.isArray(weekdays) || weekdays.length>7 ||
    !weekdays.every(n=>Number.isInteger(n)&&n>=1&&n<=7) || !clock.test(opens) || !clock.test(closes) ||
    Date.parse("2000-01-01T"+closes+"Z")-Date.parse("2000-01-01T"+opens+"Z")<1800000 ||
    !Array.isArray(days_off) || !days_off.every(validDate))
    return res.status(400).json({message:"Check the time zone, working hours and dates off."});
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await lock(client,req.user.id);
    await client.query(`INSERT INTO designer_hours VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (designer_id) DO UPDATE SET timezone=excluded.timezone,weekdays=excluded.weekdays,
      opens=excluded.opens,closes=excluded.closes,days_off=excluded.days_off`,[req.user.id,timezone,weekdays,opens,closes,days_off]);
    await client.query("COMMIT");
    return res.sendStatus(204);
  } catch(err) { await client.query("ROLLBACK"); throw err; } finally { client.release(); }
}
async function checkSettlementSlot(client, booking, statuses) {
  if (!booking.scheduled_at) return false;
  await lock(client, booking.designer_id);
  if (!await isOpen(client, booking.designer_id, new Date(booking.scheduled_at), statuses)) {
    await client.query("UPDATE bookings SET scheduled_at=NULL, needs_appointment=true WHERE id=$1", [booking.id]);
    return true;
  }
  return false;
}
const ACTIVE_SCHEDULE_STATUSES = Object.freeze([
  "funded",
  "progress",
  "review_prototype",
  "final_production",
  "review_final",
  "cancellation_pending",
  "refund_pending",
  "refund_failed",
  "accepted",
  "review",
]);
module.exports = {ACTIVE_SCHEDULE_STATUSES,hours,slots,isOpen,lock,save,validZone,validDate,checkSettlementSlot};
