const working = ["accepted","progress","review_prototype","final_production","review_final","review"];
const finished = ["completed","delivered"];

function fail(status,message) {
  throw Object.assign(new Error(message),{trackingStatus:status});
}

function actionsFor(booking, events, role) {
  const status=booking.status;
  const complete=finished.includes(status);
  if (booking.dispute_hold || (!complete && (!working.includes(status) || !booking.escrow_locked))) return [];
  if (booking.scheduled_at || booking.needs_appointment) return [];
  if (!complete) {
    if (role==="creator") return [];
    if (["progress","accepted"].includes(status)) return ["note","designing","prototype_work"];
    if (status==="final_production") return ["note","final_design"];
    return ["note"];
  }
  const stage=events.findLast(e=>!["note","shipment_update"].includes(e.kind))?.kind;
  if (role==="creator") {
    if(stage==="shipped")return ["received"];
    if(stage==="manufacturing_requested")return ["withdrawn"];
    if(!stage || ["completed","snapshot_completed","snapshot_delivered","withdrawn","declined"].includes(stage))
      return ["manufacturing_requested"];
    return [];
  }
  switch(stage) {
    case "manufacturing_requested": return ["note","manufacturing_accepted","declined"];
    case "manufacturing_accepted": return ["making","note"];
    case "making": return ["quality_check","note"];
    case "quality_check": return ["packing","making","note"];
    case "packing": return ["shipped","note"];
    case "shipped": return ["shipment_update","note"];
    default: return [];
  }
}

function field(value,limit,required=false) {
  if (value==null && !required) return null;
  if (typeof value!=="string" || value.length>limit || value.includes(String.fromCharCode(0)) || (required && !value.trim()))
    fail(400,"Check the required fields and their lengths.");
  return value.trim() || null;
}

// Both status transitions and participant updates serialize on the booking row.
async function tracking(pool,id,user,role,body) {
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    const {rows:[booking]}=await client.query(
      `SELECT creator_id,designer_id,status,escrow_locked,dispute_hold,scheduled_at,needs_appointment FROM bookings
       WHERE id=$1 AND (creator_id=$2 OR (designer_id=$2 AND request_sent_at IS NOT NULL))
       FOR ${role ? "UPDATE" : "SHARE"}`,[id,user]);
    if (!booking) fail(404,"Booking not found.");
    const participant=booking.creator_id===user?"creator":"designer";
    if (role && role!==participant) fail(403,"Only the assigned participant can post this update.");
    const {rows:events}=await client.query(
      "SELECT id,kind,actor,note,carrier,tracking_number,created_at FROM booking_tracking_events WHERE booking_id=$1 ORDER BY id",[id]);
    if (role) {
      const kind=body?.kind;
      const last=events.at(-1);
      if (body?.version!==(last?.id || "0")) fail(409,"Tracking changed. Review the latest activity and try again.");
      if (!actionsFor(booking,events,role).includes(kind)) fail(409,"This update is unavailable at the current stage.");
      const shipping=["shipped","shipment_update"].includes(kind);
      const note=role==="designer" || kind==="manufacturing_requested" ? field(body.note,500,kind==="note") : null;
      const carrier=shipping ? field(body.carrier,80,true) : null;
      const number=shipping ? field(body.tracking_number,100,true) : null;
      if (last?.kind===kind && last.note===note && last.carrier===carrier && last.tracking_number===number)
        fail(409,"This update was already posted.");
      const {rows:[saved]}=await client.query(
        `INSERT INTO booking_tracking_events(booking_id,kind,actor,note,carrier,tracking_number)
         VALUES($1,$2,$3,$4,$5,$6) RETURNING id,kind,actor,note,carrier,tracking_number,created_at`,
        [id,kind,role,note,carrier,number]);
      events.push(saved);
    }
    await client.query("COMMIT");
    return {events,actions:actionsFor(booking,events,participant),version:events.at(-1)?.id || "0"};
  } catch(error) {
    await client.query("ROLLBACK").catch(()=>{});
    throw error;
  } finally { client.release(); }
}
module.exports={tracking,actionsFor};
