"use strict";
const db=require("../config/db");
const tryOn=require("../controllers/creators/creatorVirtualTryOnController");

// Use the same submission and result-saving paths as an interactive retry.
async function runStep(handler,request){
  let code=200;
  const response={status(value){code=value;return this;},json(body){return {code,body};}};
  return handler(request,response);
}

async function processNext(){
  const {rows:[look]}=await db.query(`WITH due AS (
    SELECT l.photo_id,l.project_id,l.version,p.creator_id,j.id AS job_id,j.status
    FROM creator_runway_looks l JOIN creator_runway_photos p ON p.id=l.photo_id
    JOIN creator_virtual_tryon_jobs j ON j.creator_id=p.creator_id AND j.request_key=l.request_key
    WHERE l.process_after<=now() AND l.source='weekly'
    ORDER BY (j.status IN ('submitting','processing','saving')) DESC NULLS LAST,l.process_after LIMIT 1 FOR UPDATE OF l SKIP LOCKED
  ) UPDATE creator_runway_looks l SET process_after=date_trunc('milliseconds',now())+interval '5 minutes'
    FROM due WHERE l.photo_id=due.photo_id AND l.project_id=due.project_id AND l.source='weekly' AND l.version=due.version
    RETURNING due.*,l.process_after AS lease,l.request_key`);
  if(!look)return;
  const user={id:look.creator_id,role:"creator"};
  let delay=null,message=null;
  try{
    if(!["completed","failed"].includes(look.status)){
      const result=await runStep(tryOn.status,{user,params:{jobId:look.job_id}});
      if(result.code>=400){
        if(result.code!==409){
          message=result.body.message;
          delay=result.code===429?900:120;
        }
      }else if(!["completed","failed"].includes(result.body.data?.status)){
        delay=4;
      }
    }
  }catch(err){
    console.error("[Runway worker]",err.code || err.name);
    delay=60;message="Fitting is temporarily delayed.";
  }
  await db.query(`UPDATE creator_runway_looks SET process_error=$1,process_after=now()+$2::int*interval '1 second'
    WHERE request_key=$3 AND process_after=$4`,[message,delay,look.request_key,look.lease]);
}
// Resume private jobs after navigation, disconnects and process restarts.
async function processPrivate(){
  const {rows:[job]}=await db.query(`WITH due AS (
    SELECT id FROM creator_virtual_tryon_jobs WHERE NOT weekly_runway
      AND status IN ('processing','submitting','saving') AND poll_after<=now()
      ORDER BY poll_after LIMIT 1 FOR UPDATE SKIP LOCKED
  ) UPDATE creator_virtual_tryon_jobs j SET poll_after=now()+interval '90 seconds'
    FROM due WHERE j.id=due.id RETURNING j.id,j.creator_id`);
  if(!job)return;
  const result=await runStep(tryOn.status,{user:{role:"creator",id:job.creator_id},params:{jobId:job.id}});
  if(result.code<400){
    await db.query(`UPDATE creator_virtual_tryon_jobs SET poll_after=now()+interval '6 seconds'
      WHERE id=$1 AND status IN ('processing','submitting','saving')`,[job.id]);
  }
}
let timer,working,privateWork,sweep,lastSweep=0;
function startRunwayWorker(){
  if(timer)return;
  timer=setInterval(()=>{
    if(!sweep && Date.now()-lastSweep>=60000){
      lastSweep=Date.now();
      sweep=tryOn.expireStale().catch(err=>console.error("[Fitting expiry]",err.code || err.name)).finally(()=>{sweep=null;});
    }
    if(!privateWork)privateWork=processPrivate().catch(err=>console.error("[Private fitting worker]",err.code || err.name)).finally(()=>{privateWork=null;});
    if(!working)working=processNext().catch(err=>console.error("[Runway worker]",err.code || err.name)).finally(()=>{working=null;});
  },1500);
  timer.unref();
}
async function stopRunwayWorker(){clearInterval(timer);timer=null;await Promise.all([working,privateWork,sweep]);}
module.exports={startRunwayWorker,stopRunwayWorker,processNext,processPrivate};
