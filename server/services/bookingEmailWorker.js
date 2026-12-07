"use strict";
const db = require("../config/db");
const sendEmail = require("../utils/sendMail");

async function deliverNext() {
  const {rows:[item]} = await db.query(`WITH next AS (
    SELECT booking_id,event,recipient FROM booking_emails WHERE due_at <= now()
    ORDER BY due_at,booking_id LIMIT 1 FOR UPDATE SKIP LOCKED
  ) UPDATE booking_emails m SET attempts=attempts+1,due_at=now()+interval '10 minutes'
    FROM next WHERE (m.booking_id,m.event,m.recipient)=(next.booking_id,next.event,next.recipient)
    RETURNING m.*`);
  if (!item) return false;
  const key = [item.booking_id,item.event,item.recipient,item.attempts];
  try {
    const {rows:[b]} = await db.query(`SELECT b.status,b.scheduled_at,b.deadline,b.creator_timezone,
      c.email AS creator_email,d.email AS designer_email,h.timezone AS designer_timezone
      FROM bookings b JOIN users c ON c.id=b.creator_id JOIN users d ON d.id=b.designer_id
      LEFT JOIN designer_hours h ON h.designer_id=d.id WHERE b.id=$1`,[item.booking_id]);
    if (b && !["cancelled","cancellation_pending","refund_pending","refund_failed","completed"].includes(b.status)) {
      const designer = item.recipient === "designer";
      const confirmed = item.event === "confirmed";
      const title = confirmed ? "Booking confirmed" : designer ? "New booking request" : "Booking request received";
      const timezone = (designer ? b.designer_timezone : b.creator_timezone) || process.env.BOOKING_TIMEZONE || "Asia/Kathmandu";
      const format = date => new Intl.DateTimeFormat("en-GB",{timeZone:timezone,dateStyle:"medium",timeStyle:"short"}).format(date);
      const link = new URL("/"+item.recipient+"/bookings/"+item.booking_id,
        process.env.FRONTEND_URL || process.env.CLIENT_URL || "https://dby.studio").href;
      await sendEmail({email:designer ? b.designer_email : b.creator_email, subject:"DesignByYou | "+title,
        html:`<h2>${title}</h2><p>${confirmed ? "Your designer has accepted and payment has been received." :
          designer ? "Open the booking to review the creator’s request." : "Your request has been sent to the designer."}</p>
          <p>Appointment: ${b.scheduled_at ? format(b.scheduled_at)+" ("+timezone+"), 30 minutes" : "No meeting requested"}<br>
          Project deadline: ${format(b.deadline)} (${timezone})</p><p>Booking reference: ${item.booking_id}</p>
          <p><a href="${link}">View booking</a></p>`});
    }
    await db.query("UPDATE booking_emails SET due_at=NULL WHERE booking_id=$1 AND event=$2 AND recipient=$3 AND attempts=$4",key);
  } catch(err) {
    await db.query(`UPDATE booking_emails SET due_at=now()+$5*interval '1 minute'
      WHERE booking_id=$1 AND event=$2 AND recipient=$3 AND attempts=$4`,[...key,Math.min(360,2**Math.min(item.attempts,9))]);
    console.warn("[Booking email] Delivery pending",item.booking_id,item.event,item.recipient,err.code || err.name);
  }
  return true;
}
let timer, running;
function startBookingEmails() {
  if (timer) return;
  timer=setInterval(()=>{
    if (!running) running=deliverNext().catch(err=>console.error("[Booking email]",err.code || err.name)).finally(()=>{running=null;});
  },2000);
  timer.unref();
}
async function stopBookingEmails() {clearInterval(timer);timer=null;await running;}
module.exports={startBookingEmails,stopBookingEmails,deliverNext};
