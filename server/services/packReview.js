"use strict";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const active=["accepted","progress","review_prototype","final_production","review_final","review"];
const completed=["completed","delivered"];
function fail(status,message){
  throw Object.assign(new Error(message),{reviewStatus:status});
}

async function approval(client,id){
  const {rows:[row]}=await client.query(`SELECT COALESCE(r.action,'share') AS action, COALESCE(r.revision,1) AS revision
    FROM booking_tool_references t LEFT JOIN LATERAL (
      SELECT action,revision FROM booking_pack_reviews WHERE booking_id=t.booking_id
      AND action<>'comment' ORDER BY id DESC LIMIT 1
    ) r ON true WHERE t.booking_id=$1 AND t.kind='initial' AND t.reference->>'tool'='Technical pack'`,[id]);
  return row||null;
}

// A shared revision is an immutable copy. Private, removed sections stay in the creator's project.
function bookingCopy(doc){
  const pack={...doc.pack};
  if(pack.pages){
    const shown=new Set(pack.pages.map(p=>p.kind));
    if(!shown.has("measurements")){pack.measurements=[];pack.verified=false;delete pack.sizing;}
    if(!shown.has("materials"))pack.materials=[];
    if(!shown.has("construction"))pack.notes="";
  }
  return {...doc,pack};
}

async function review(pool,id,user,role,body,requested,knownRevision){
  if(!uuid.test(id))fail(404,"Booking not found.");
  const c=await pool.connect();
  try{
    await c.query("BEGIN");
    const {rows:[b]}=await c.query(`SELECT creator_id,designer_id,status,dispute_hold,escrow_locked
      FROM bookings WHERE id=$1 AND request_sent_at IS NOT NULL AND (creator_id=$2 OR designer_id=$2)
      FOR ${body?"UPDATE":"SHARE"}`,[id,user]);
    if(!b)fail(404,"Booking not found.");
    const actor=b.creator_id===user?"creator":"designer";
    if(body && actor!==role)fail(403,"Only the assigned participant can post.");
    const state=await approval(c,id);
    if(!state)fail(404,"No technical pack attached.");
    const {rows:[stage]}=await c.query("SELECT kind FROM booking_tracking_events WHERE booking_id=$1 AND is_stage ORDER BY id DESC LIMIT 1",[id]);
    const locked=["manufacturing_requested","manufacturing_accepted","making","quality_check","manufactured"].includes(stage?.kind);
    const open=!locked&&!b.dispute_hold&&(completed.includes(b.status)||(active.includes(b.status)&&b.escrow_locked));
    const actions=open?["comment","changes"]:[];
    if(open&&actor==="creator"){
      actions.push("share");
      if(state.action==="ready")actions.push("approve");
    }
    if(open&&actor==="designer"&&["changes","share"].includes(state.action))actions.push("ready");
    const {rows:events}=await c.query(body
      ?"SELECT id FROM booking_pack_reviews WHERE booking_id=$1 ORDER BY id DESC LIMIT 1"
      :`SELECT id,revision,actor,action,note,created_at FROM booking_pack_reviews
        WHERE booking_id=$1 ORDER BY id DESC LIMIT 100`,[id]);
    const version=events[0]?.id||"0";
    let data;
    if(body){
      const {action}=body;
      if(body.version!==version||body.revision!==state.revision||!actions.includes(action))
        fail(409,"The review changed or is closed. Refresh the pack before continuing.");
      const note=body.note??"";
      if(typeof note!=="string"||note.length>1000||/[\u0000\ud800-\udfff]/u.test(note)||(!note.trim()&&["comment","changes"].includes(action)))
        fail(400,"Enter a note of up to 1,000 characters.");
      if(action==="approve"){
        if(body.checklistReviewed!==true)fail(400,"Review the production checklist first.");
        const {rows:[row]}=state.revision===1
          ?await c.query("SELECT reference->'pack' AS pack FROM booking_tool_references WHERE booking_id=$1 AND kind='initial'",[id])
          :await c.query("SELECT document->'pack' AS pack FROM booking_pack_reviews WHERE booking_id=$1 AND revision=$2 AND action='share'",[id,state.revision]);
        if(!row?.pack)fail(409,"The shared pack is unavailable.");
        if(row.pack.measurements.length&&!require("./bookingToolReference").checkedMeasurements(row.pack))
          fail(409,"Correct the sample measurements, sizes, steps and tolerances before approval.");
      }
      let document=null;
      if(action==="share"){
        if(typeof body.packId!=="string"||!uuid.test(body.packId)||!Number.isSafeInteger(body.packRevision)||body.packRevision<1||body.packRevision>2147483647)
          fail(400,"Choose a saved pack.");
        const {rows:[saved]}=await c.query("SELECT document FROM creator_technical_packs WHERE id=$1 AND owner_id=$2 AND revision=$3 FOR SHARE",
          [body.packId,user,body.packRevision]);
        if(!saved)fail(409,"This saved pack changed. Select it again.");
        document=bookingCopy(saved.document);
      }
      const {rows:[event]}=await c.query(`INSERT INTO booking_pack_reviews(booking_id,revision,actor,action,note,document)
        VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[id,state.revision+(action==="share"?1:0),actor,action,note.trim(),document]);
      if(action!=="comment"){
        await c.query("INSERT INTO booking_emails(booking_id,event,recipient) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
          [id,"tracking:"+event.id+":pack_"+action,actor==="creator"?"designer":"creator"]);
      }
      data={saved:true};
    }else{
      if(requested!==undefined&&(!["number","string"].includes(typeof requested)||!/^[1-9][0-9]*$/.test(requested)))
        fail(404,"Revision not found.");
      const revision=requested===undefined?state.revision:Number(requested);
      if(!Number.isSafeInteger(revision)||revision<1||revision>state.revision)fail(404,"Revision not found.");
      // Only the immutable snapshot can be reused. Permissions and review state are always fresh.
      const unchanged=revision>1&&knownRevision===String(revision);
      const document=revision===1||unchanged?null:(await c.query("SELECT document FROM booking_pack_reviews WHERE booking_id=$1 AND revision=$2 AND action='share'",[id,revision])).rows[0]?.document;
      if(revision>1&&!unchanged&&!document)fail(404,"Revision not found.");
      data={...state,actor,version,events,actions,document,unchanged,viewing:revision};
    }
    await c.query("COMMIT");
    return data;
  }catch(e){
    await c.query("ROLLBACK").catch(()=>{});
    throw e;
  }finally{c.release();}
}
function handler(role){
  return async(req,res,next)=>{
    try{
      res.set("Cache-Control","private, no-store");
      const result=await review(require("../config/db"),req.params.id,req.user.id,role,role?(req.body||{}):null,req.query.revision,req.query.knownRevision);
      res.json(result);
    }catch(e){
      if(e.reviewStatus)return res.status(e.reviewStatus).json({message:e.message});
      next(e);
    }
  };
}
module.exports={review,handler,approval};
