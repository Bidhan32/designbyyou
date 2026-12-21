const db=require("../config/db");
const {history,dates}=require("../services/bookingTracking");
const audit=require("../services/adminActivity");

const filters={
  all:"true",
  active:"status IN ('progress','accepted','review_prototype','final_production','review_final','review')",
  requests:"stage='manufacturing_requested'",
  manufacturing:"stage IN ('manufacturing_accepted','making','quality_check')",

  delayed:"reported OR overdue",
  finished:"stage IN ('manufactured','packing','shipped','received')",
};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function endpoint(handler) {
  return async(req,res)=>{
    res.set("Cache-Control","private, no-store");
    if(req.params.id && !uuid.test(req.params.id))return res.sendStatus(400);
    try {return await handler(req,res);}
    catch(error) {
      console.error("Project tracking error",error.code);
      return res.status(500).json({message:"Could not load project tracking. Please retry."});
    }
  };
}
exports.list=endpoint(async(req,res)=>{
  const {filter="all",q=""}=req.query;
  const offset=Number(req.query.offset || 0);
  if(typeof filter!=="string" || !Object.hasOwn(filters,filter) || typeof q!=="string" || q.length>100 ||
    !Number.isSafeInteger(offset) || offset<0)return res.sendStatus(400);
  const {rows}=await db.query(`SELECT * FROM project_tracking_summary
    WHERE (${filters[filter]}) AND strpos(lower(concat_ws(' ',id::text,creator,designer)),lower($1))>0
    ORDER BY reported DESC, overdue DESC NULLS LAST,last_update DESC,id LIMIT 26 OFFSET $2`,[q.trim(),offset]);
  return res.json({data:rows.slice(0,25),more:rows.length>25});
});

exports.detail=endpoint(async(req,res)=>{
  const {rows:[project]}=await db.query("SELECT * FROM project_tracking_summary WHERE id=$1",[req.params.id]);
  if(!project)return res.sendStatus(404);
  const events=await history(db,project.id);
  return res.json({data:{events,dates:dates(events),version:events.at(-1)?.id,project}});
});

exports.intervene=endpoint(async(req,res)=>{
  const {kind,note,version}=req.body || {};
  const id=req.params.id;
  if(!["admin_note","resolved"].includes(kind) || typeof note!=="string" || !note.trim() || note.length>500)
    return res.status(400).json({message:"Provide a follow-up of up to 500 characters."});
  const client=await db.connect();
  try {
    await client.query("BEGIN");
    const locked=await client.query("SELECT id FROM bookings WHERE id=$1 FOR UPDATE",[id]);
    const {rows:[project]}=await client.query("SELECT stage,reported FROM project_tracking_summary WHERE id=$1",[id]);
    const {rows:[last]}=await client.query("SELECT id FROM booking_tracking_events WHERE booking_id=$1 ORDER BY id DESC LIMIT 1",[id]);
    if(!locked.rowCount || !project || !last || last.id!==version || (kind==="resolved" && !project.reported)){
      await client.query("ROLLBACK");
      return res.status(409).json({message:"Refresh this project and review the latest update."});
    }
    const {rows:[event]}=await client.query(`INSERT INTO booking_tracking_events(booking_id,kind,note)
      VALUES($1,$2,$3) RETURNING id`,[id,kind,note.trim()]);
    await audit.record(client,req.user,"project_tracking",id,project.stage,kind+" #"+event.id);
    await client.query("COMMIT");
    return res.json({status:"success"});
  } catch(e) {await client.query("ROLLBACK");throw e;}
  finally {client.release();}
});

// The admin route is protected by superadmin role and fresh MFA separately.
function photo(admin){
  return endpoint(async(req,res)=>{
    if(!/^[1-9][0-9]{0,17}$/.test(req.params.event))return res.sendStatus(400);
    const {rows:[event]}=await db.query(`SELECT t.progress_photo FROM booking_tracking_events t
      JOIN bookings b ON b.id=t.booking_id WHERE t.booking_id=$1 AND t.id=$2 AND b.request_sent_at IS NOT NULL
      AND ($3::boolean OR b.creator_id=$4 OR b.designer_id=$4)`,[req.params.id,req.params.event,admin,req.user.id]);
    if(!event?.progress_photo)return res.sendStatus(404);
    return res.type("image/jpeg").set("X-Content-Type-Options","nosniff").send(event.progress_photo);
  });
}
exports.photo=photo(false);
exports.adminPhoto=photo(true);
