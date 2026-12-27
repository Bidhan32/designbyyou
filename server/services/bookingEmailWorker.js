"use strict";
const db = require("../config/db");
const sendEmail = require("../utils/sendMail");

const updates = new Map(Object.entries({
  pack_share:"New technical pack revision", pack_changes:"Technical pack changes requested",
  pack_ready:"Technical pack ready for approval", pack_approve:"Technical pack approved",
  prototype_submitted:"Prototype ready for review", prototype_revision:"Prototype changes requested",
  prototype_approved:"Prototype approved", final_revision:"Final changes requested",
  files_submitted:"Final files ready for review", completed:"Design approved",
  cancelled:"Booking cancelled", refunded:"Booking refunded", designing:"Design started",
  prototype_work:"Prototype preparation started", final_design:"Final design in progress",
  reply:"New creator response", delay:"A project delay was reported",
  admin_note:"Project follow-up from DesignByYou", resolved:"Project issue marked resolved",
  manufactured:"Manufacturing complete",
  note:"New project update", manufacturing_requested:"New manufacturing request",
  manufacturing_accepted:"Manufacturing request accepted", withdrawn:"Manufacturing request withdrawn",
  declined:"Manufacturing request declined", making:"Manufacturing started",
  quality_check:"Quality check started", packing:"Your garment is being packed",
  shipped:"Your garment has shipped", shipment_update:"Shipment information updated",
  received:"The creator confirmed delivery",
}));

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
    const {rows:[b]} = await db.query(`SELECT b.status,b.escrow_locked,b.request_sent_at,b.scheduled_at,b.deadline,b.creator_timezone,
      c.email AS creator_email,d.email AS designer_email,h.timezone AS designer_timezone
      FROM bookings b JOIN users c ON c.id=b.creator_id JOIN users d ON d.id=b.designer_id
      LEFT JOIN designer_hours h ON h.designer_id=d.id WHERE b.id=$1`,[item.booking_id]);
    const trackingTitle = item.event.startsWith("tracking:") && updates.get(item.event.split(":")[2]);
    if (trackingTitle && b?.request_sent_at && (!b.scheduled_at || item.event.split(":")[2]?.startsWith("pack_"))) {
      // Only fixed labels go into mail. Notes and shipment details stay behind sign-in.
      const url = new URL("/"+item.recipient+"/bookings/"+item.booking_id,
        process.env.FRONTEND_URL || process.env.CLIENT_URL || "https://dby.studio").href;
      const reference = "#"+item.booking_id.slice(0,8).toUpperCase();
      await sendEmail({
        email:item.recipient==="designer" ? b.designer_email : b.creator_email,
        subject:"DesignByYou | "+trackingTitle+" "+reference,
        text:trackingTitle+"\n\nOpen project "+reference+" to see the latest activity.\n"+url,
        html:`<h2>${trackingTitle}</h2><p>Open project ${reference} to see the latest activity.</p><a href="${url}">View project</a>`,
      });
    } else if (b?.escrow_locked && b.request_sent_at &&
        ((item.event === "requested" && b.status === "funded") ||
         (item.event === "confirmed" && b.status === "progress"))) {
      const designer = item.recipient === "designer";
      const confirmed = item.event === "confirmed";
      const title = confirmed ? "Booking confirmed" : designer ? "New booking request" : "Booking request received";
      const timezone = (designer ? b.designer_timezone : b.creator_timezone) || process.env.BOOKING_TIMEZONE || "Asia/Kathmandu";
      const format = date => new Intl.DateTimeFormat("en-GB",{timeZone:timezone,dateStyle:"medium",timeStyle:"short"}).format(date);
      const link = new URL("/"+item.recipient+"/bookings/"+item.booking_id,
        process.env.FRONTEND_URL || process.env.CLIENT_URL || "https://dby.studio").href;
      const description = confirmed
        ? "Payment has been received and the designer has accepted the booking. You can now follow the project in DesignByYou."
        : designer
          ? "A creator has sent you a design brief. Open the request to review the project and its schedule."
          : "Your payment is secured and your brief has been sent. We will let you know when the designer accepts.";
      const details = [
        ["Appointment", b.scheduled_at ? format(b.scheduled_at) + " (" + timezone + ") for 30 minutes" : "Project only"],
        ["Project deadline", format(b.deadline) + " (" + timezone + ")"],
        ["Booking reference", "#" + item.booking_id.slice(0,8).toUpperCase()],
      ];
      const action = designer && !confirmed ? "Review booking request" : "View booking";
      const rows = details.map(([label,value]) => `<tr><td style="padding:12px 0;border-bottom:1px solid #e4e0e7;color:#625869">${label}</td>
        <td align="right" style="padding:12px 0 12px 8px;border-bottom:1px solid #e4e0e7;color:#261d2e">${value}</td></tr>`).join("");
      await sendEmail({
        email: designer ? b.designer_email : b.creator_email,
        subject: "DesignByYou | " + title,
        text: [title, description, ...details.map(([label,value]) => label + ": " + value), link].join("\n\n"),
        html: `<div style="background:#f6f3f7;padding:24px 10px;font-family:Arial,sans-serif;color:#261d2e">
          <table role="presentation" align="center" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background:#fff;border:1px solid #e4e0e7;border-radius:16px">
          <tr><td style="background:#241b2b;color:#fff;border-radius:16px 16px 0 0;padding:20px 24px;font: bold 21px Georgia,serif">DesignByYou</td></tr>
          <tr><td style="padding:24px"><h1 style="margin:0 0 12px;font: bold 30px Georgia,serif;color:#241b2b">${title}</h1>
          <p style="margin:0 0 18px;font-size:16px;line-height:1.55">${description}</p>
          <table width="100%" cellspacing="0" cellpadding="0" style="font-size:14px;line-height:1.5">${rows}</table>
          <p style="margin:24px 0 4px"><a href="${link}" style="display:inline-block;padding:13px 20px;background:#492858;color:#fff;font-weight:bold;text-decoration:none;border-radius:8px">${action}</a></p>
          </td></tr></table></div>`
      });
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
