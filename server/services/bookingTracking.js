const working = ["accepted","progress","review_prototype","final_production","review_final","review"];
const finished = ["completed","delivered"];

function fail(status,message) {
  throw Object.assign(new Error(message),{trackingStatus:status});
}

function stageActions(booking, events, role) {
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
  const stage=events.findLast(e=>e.is_stage!==false && !["note","shipment_update","reply","delay","admin_note","resolved"].includes(e.kind))?.kind;
  if (role==="creator") {
    if(stage==="manufacturing_requested")return ["withdrawn"];
    if(!stage || ["completed","snapshot_completed","snapshot_delivered","withdrawn","declined"].includes(stage))
      return ["manufacturing_requested"];
    return [];
  }
  switch(stage) {
    case "manufacturing_requested": return ["note","manufacturing_accepted","declined"];
    case "manufacturing_accepted": return ["making","note"];
    case "making": return ["quality_check","note"];
    case "quality_check": return ["note","manufactured","making"];
    default: return [];
  }
}

function actionsFor(booking,events,role) {
  const actions=stageActions(booking,events,role);
  if(booking.scheduled_at || booking.needs_appointment || booking.dispute_hold)return actions;
  const stage=events.findLast(e=>e.is_stage)?.kind;
  const ongoing=(working.includes(booking.status) && booking.escrow_locked) ||
    (finished.includes(booking.status) && ["manufacturing_requested","manufacturing_accepted","making","quality_check"].includes(stage));
  if(ongoing && role==="creator")actions.push("reply","delay");
  if(ongoing && role==="designer")actions.push("delay");
  return actions;
}

function estimate(value) {
  if(!value)return null;
  const date=new Date(value);
  if(typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(+date)
    || date.toISOString().slice(0,10)!==value || value<new Date().toISOString().slice(0,10))
    fail(400,"Choose a valid date today or later.");
  return value;
}

async function cleanPhoto(src) {
  if(!src)return null;
  if(typeof src!=="string" || src.length>1500000 || !src.startsWith("data:image/jpeg;base64,"))
    fail(400,"Choose a smaller progress photo.");
  try {
    const image=require("sharp")(Buffer.from(src.slice(23),"base64"),{limitInputPixels:6000000});
    if((await image.metadata()).format!=="jpeg")throw Error();
    const output=await image.rotate().resize(1280,1280,{fit:"inside",withoutEnlargement:true}).jpeg({quality:82}).toBuffer();
    if(output.length>1048576)throw Error();
    return output;
  } catch {fail(400,"This photo could not be processed. Choose a smaller image.");}
}

const columns=`id,kind,actor,note,created_at,is_stage,
  estimated_completion::text,progress_photo IS NOT NULL AS has_photo`;

async function history(client,id) {
  return (await client.query(`SELECT ${columns} FROM booking_tracking_events WHERE booking_id=$1 ORDER BY id`,[id])).rows;
}

function dates(events) {
  const latest=events.findLast(e=>e.estimated_completion || ["completed","manufacturing_requested","withdrawn","declined","manufactured"].includes(e.kind));
  return {completion:latest?.estimated_completion || null};
}

function field(value,limit,required=false) {
  if (value==null && !required) return null;
  if (typeof value!=="string" || value.length>limit || value.includes(String.fromCharCode(0)) || (required && !value.trim()))
    fail(400,"Check the required fields and their lengths.");
  return value.trim() || null;
}

// Both status transitions and participant updates serialize on the booking row.
async function tracking(pool,id,user,role,body) {
  const photo=role==="designer" ? await cleanPhoto(body?.photo) : null;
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
    const events=await history(client,id);
    const packReview=finished.includes(booking.status)&&!booking.scheduled_at&&!booking.needs_appointment
      ?await require("./packReview").approval(client,id):null;
    if (role) {
      const kind=body?.kind;
      const last=events.at(-1);
      if (body?.version!==(last?.id || "0")) fail(409,"Tracking changed. Review the latest activity and try again.");
      if (!actionsFor(booking,events,role).includes(kind)) fail(409,"This update is unavailable at the current stage.");
      if(kind==="manufacturing_requested" && packReview &&
        (packReview.action!=="approve" || body.packRevision!==packReview.revision))
        fail(409,"Review and approve the current technical pack before requesting manufacturing.");
      const note=role==="designer" || ["manufacturing_requested","reply","delay"].includes(kind)
        ? field(body.note,500,["reply","delay"].includes(kind)) : null;
      const prior=dates(events);
      const updateDates=role==="designer" && !["declined","manufactured"].includes(kind) && body.estimated_completion;
      const completion=updateDates ? estimate(body.estimated_completion) || prior.completion : null;
      if(kind==="note" && !note && !photo && !updateDates)fail(400,"Add a note, date or photo.");
      if (!photo && !updateDates && last?.kind===kind && last.note===note)
        fail(409,"This update was already posted.");
      const {rows:[saved]}=await client.query(
        `INSERT INTO booking_tracking_events(booking_id,kind,actor,note,estimated_completion,progress_photo)
         VALUES($1,$2,$3,$4,$5,$6) RETURNING ${columns}`,
        [id,kind,role,note,completion,photo]);
      events.push(saved);
    }
    await client.query("COMMIT");
    const actions=actionsFor(booking,events,participant);
    const pendingPack=packReview&&packReview.action!=="approve"&&actions.includes("manufacturing_requested");
    return {events,dates:dates(events),packReview,pendingPack:!!pendingPack,
      actions:pendingPack?actions.filter(a=>a!=="manufacturing_requested"):actions,version:events.at(-1)?.id || "0"};
  } catch(error) {
    await client.query("ROLLBACK").catch(()=>{});
    throw error;
  } finally { client.release(); }
}
module.exports={tracking,actionsFor,history,dates};
