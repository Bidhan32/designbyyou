const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const express = require("express");
const sharp = require("sharp");
const { isolatedServer } = require("./support/isolated-app.cjs");
const { sandboxDatabase } = require("./support/sandbox-database.cjs");

test("uploads and saved looks are free; each new fitting reserves 10 credits", async t => {
  require("dotenv").config({quiet:true});
  const sandbox = await sandboxDatabase();
  const db = sandbox.pool, owner = randomUUID();
  let server;
  try {
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'creator','Runway test',$2,'fixture')",[owner,owner+"@example.invalid"]);
    const image = await sharp({create:{width:160,height:280,channels:4,background:"red"}}).png().toBuffer();
    let submissions = 0;
    let lastRunwayInput;
    const pass = (_req,_res,next)=>next();
    const app = express();
    const keys=["CREATOR_TRYON_ENABLED","FAL_KEY"];
    const previous=keys.map(key=>process.env[key]);
    t.after(()=>keys.forEach((key,i)=>{if(previous[i]===undefined)delete process.env[key];else process.env[key]=previous[i];}));
    process.env.CREATOR_TRYON_ENABLED="true";
    process.env.FAL_KEY="test-fixture";
    const loader=isolatedServer({db,overrides:{
      "services/FashnCreatorTryOnService.js":{
        FAL_MODEL:"fal-ai/fashn/tryon/v1.6",prepareImage:async()=>image,startPrediction:async()=>randomUUID(),
        startRunwayPrediction:async input=>{submissions++;lastRunwayInput=input;return {provider:"fal",model:"fal-ai/fashn/tryon/v1.6",id:randomUUID()};},
        getPrediction:async()=>({data:{status:"completed",output:["fixture"]},credits:10}),
        savePrivateResult:async()=>"fixture",signedResultUrls:()=>({image_url:null})
      },
      "middlewares/authMiddleware.js":{protect:(req,res,next)=>{req.user={id:owner,role:"creator"};next();},authorize:()=>pass,requireVerifiedEmail:pass},
    }});
    app.use(express.json());
    // Exercise billing separately from the upload burst limiter in this fixture.
    app.post("/billing/:id",(req,res)=>{
      req.user={id:owner,role:"creator"};
      return loader.load("routes/creatorRunwayRoutes.js").startWeekly(req,res);
    });
    app.use(loader.load("routes/creatorRunwayRoutes.js"));
    app.get("/job/:jobId",(req,res)=>{req.user={id:owner,role:"creator"};return loader.load("controllers/creators/creatorVirtualTryOnController.js").status(req,res);});
    server=app.listen(0,"127.0.0.1"); await once(server,"listening");
    const root="http://127.0.0.1:"+server.address().port;
    const balance=async()=>Number((await db.query("SELECT available FROM ai_image_balance($1,false)",[owner])).rows[0].available);
    async function save(id=randomUUID(),bytes=image) {
      const form=new FormData();
      form.append("photo_id",id); form.append("image",new Blob([bytes],{type:"image/png"}),"photo.png");
      return fetch(root+"/photos/prepare",{method:"POST",body:form});
    }
    await balance();
    await db.query("UPDATE free_ai_credit_months SET allocated=allowance WHERE user_id=$1",[owner]);
    const start=await balance();
    assert.equal(start,0);
    assert.equal((await save(randomUUID(),Buffer.from("broken"))).status,400);
    assert.deepEqual(await (await fetch(root+"/weekly")).json(),[]);
    const other=randomUUID();
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'creator','Other creator',$2,'fixture')",[other,other+"@example.invalid"]);
    const foreign=await db.query("INSERT INTO creator_runway_garments(creator_id,slot,digest,title,image,thumbnail) VALUES($1,1,'fixture','Private shirt',$2,$2) RETURNING id",[other,image]);
    const otherId=foreign.rows[0].id;
    assert.deepEqual(await (await fetch(root+"/weekly")).json(),[]);
    assert.equal((await fetch(root+"/garments/"+otherId)).status,404);
    assert.equal((await fetch(root+"/garments/"+otherId,{method:"DELETE"})).status,404);
    assert.equal((await fetch(root+"/weekly/"+otherId,{method:"POST"})).status,404);
    async function uploadGarments(startIndex,count){
      const form=new FormData();
      for(let i=startIndex;i<startIndex+count;i++){
        const bytes=await sharp({create:{width:160,height:180,channels:3,background:{r:i,g:100,b:130}}}).png().toBuffer();
        form.append("garments",new Blob([bytes],{type:"image/png"}),"shirt-"+i+".png");
      }
      return fetch(root+"/garments",{method:"POST",body:form});
    }
    assert.equal((await uploadGarments(0,1)).status,200);
    assert.equal((await uploadGarments(0,1)).status,200);
    assert.equal((await (await fetch(root+"/weekly")).json()).length,1);
    assert.equal((await uploadGarments(1,9)).status,200);
    assert.equal((await uploadGarments(10,1)).status,409);
    const rack=await (await fetch(root+"/weekly")).json();
    assert.equal(rack.length,10);
    assert.equal((await fetch(root+"/garments/"+rack[0].id)).status,200);
    assert.equal(await balance(),start);
    // A failed photo write must leave the saved list empty.
    await db.query(`CREATE FUNCTION reject_fitting() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'injected settlement failure'; END $$;
      CREATE TRIGGER reject_fitting BEFORE INSERT ON creator_runway_photos FOR EACH ROW
      EXECUTE FUNCTION reject_fitting()`);
    assert.equal((await save()).status,503);
    assert.equal(await balance(),start);
    assert.deepEqual(await (await fetch(root+"/photos")).json(),[]);
    await db.query("DROP TRIGGER reject_fitting ON creator_runway_photos");
    const id=randomUUID();
    const retry=await Promise.all([save(id),save(id)]);
    assert.deepEqual(retry.map(r=>r.status).sort(),[200,201]);
    assert.equal(await balance(),start);
    const insertJob=weekly=>db.query("INSERT INTO creator_virtual_tryon_jobs(creator_id,request_key,weekly_runway) VALUES ($1,$2,$3) RETURNING id",[owner,randomUUID(),weekly]);
    const {rows:[job]}=await insertJob(true);
    for(const status of ["processing","failed","saving","completed"]){
      await db.query("UPDATE creator_virtual_tryon_jobs SET status=$2 WHERE id=$1",[job.id,status]);
    }
    assert.equal((await db.query("SELECT 1 FROM ai_image_reservations WHERE creator_id=$1",[owner])).rowCount,0);
    await assert.rejects(insertJob(false),{code:"DB402"});
    // Browsing and uploading leave the worker idle until a garment is requested.
    const queued=await db.query("SELECT request_key FROM creator_runway_looks WHERE photo_id=$1 AND process_after IS NOT NULL",[id]);
    assert.equal(queued.rowCount,0);
    const worker=loader.load("services/runwayWorker.js");
    await worker.processNext();
    assert.equal(submissions,0);
    assert.equal((await fetch(root+"/weekly/"+rack[0].id,{method:"POST"})).status,409);
    await db.query("UPDATE free_ai_credit_months SET allocated=allowance-10 WHERE user_id=$1",[owner]);
    assert.equal((await fetch(root+"/billing/"+rack[0].id,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({photo_id:id,confirm_ten_credits:true})})).status,202);
    assert.equal(submissions,1);
    assert.equal(lastRunwayInput.mode,"quality");
    const {rows:[generated]}=await db.query("SELECT id,request_key,provider FROM creator_virtual_tryon_jobs WHERE creator_id=$1 AND status='processing'",[owner]);
    assert.ok(generated);
    assert.equal(generated.provider,"fal");
    await db.query("UPDATE creator_runway_looks SET process_after=now() WHERE request_key=$1",[generated.request_key]);
    await worker.processNext();
    const completed=await (await fetch(root+"/job/"+generated.id)).json();
    assert.equal(completed.data.status,"completed");
    assert.equal(Number(completed.data.credits_used),10);
    const lineup=await (await fetch(root+"/weekly")).json();
    assert.equal(lineup.length,10);
    const done=lineup.find(look=>look.job_id===generated.id);
    assert.equal((await (await fetch(root+"/weekly/"+done.id,{method:"POST"})).json()).reused,true);
    assert.equal(submissions,1);
    assert.ok(lineup.every(look=>look.photo_id===id));
    assert.equal((await fetch(root+"/photos/"+id+"/file")).status,200);
    const last=await Promise.all([save(),save()]);
    assert.deepEqual(last.map(r=>r.status).sort(),[409,409]);
    assert.equal((await save()).status,409);
    assert.equal(await balance(),start);
    assert.equal((await (await fetch(root+"/photos")).json()).length,1);
    assert.equal(new Set((await (await fetch(root+"/weekly")).json()).map(l=>l.photo_id)).size,1);
    assert.equal((await fetch(root+"/garments/"+rack[0].id,{method:"DELETE"})).status,204);
    assert.equal((await fetch(root+"/garments/"+rack[0].id)).status,404);
    assert.equal((await uploadGarments(10,1)).status,200);
    const allowance=async()=> (await (await fetch(root+"/allowance")).json());
    assert.equal((await allowance()).remaining,6);
    assert.equal((await allowance()).limit,7);
    assert.ok((await allowance()).next_at);
    const fit=(index,paid)=>fetch(root+"/billing/"+rack[index].id,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({photo_id:id,confirm_ten_credits:paid})});
    assert.equal((await (await fit(1,false)).json()).code,"RUNWAY_CONFIRM_COST");
    assert.equal((await fit(1,true)).status,402);
    assert.equal(submissions,1);
    await db.query("UPDATE free_ai_credit_months SET allocated=allowance-10 WHERE user_id=$1",[owner]);
    const paid=await (await fit(1,true)).json();
    assert.equal(paid.data.status,"processing");
    assert.equal(await balance(),0);
    await db.query("UPDATE creator_virtual_tryon_jobs SET status='failed' WHERE id=$1",[paid.data.id]);
    assert.equal(await balance(),10);
    const next=await (await fit(2,true)).json();
    const saved=await (await fetch(root+"/job/"+next.data.id)).json();
    assert.equal(Number(saved.data.credits_used),10);
    assert.equal(await balance(),0);
    assert.equal((await (await fit(2,false)).json()).reused,true);

    const cover="data:image/png;base64,"+image.toString("base64");
    const addProject=(user,url)=>db.query("INSERT INTO editor_projects(owner_id,title,project_data,preview_url) VALUES($1,'Saved shirt','{}',$2)",[user,url]);
    await addProject(owner,cover);
    await db.query("UPDATE editor_projects SET project_data=$1 WHERE owner_id=$2",[JSON.stringify({objects:{shirt:{metadata:{clothingTemplateId:"tshirt"}}}}),owner]);
    const clean=await sharp({create:{width:222,height:310,channels:3,background:"blue"}}).webp().toBuffer();
    await db.query("INSERT INTO creator_runway_project_fronts(project_id,object_key,appearance,image,thumbnail) SELECT project_id,object_key,appearance,$1,$1 FROM runway_project_garments WHERE owner_id=$2",[clean,owner]);
    await addProject(owner,null);
    await addProject(other,cover);
    const addDesign=(user,title,published)=>db.query("INSERT INTO designs(owner_id,sku,slug,title,canvas_state,watermarked_preview_url,is_public,is_published) VALUES($1,$2,$2,$3,'{}',$4,$5,$5)",[user,randomUUID(),title,cover,published]);
    await addDesign(owner,"Published shirt",true);
    await addDesign(owner,"Private upload",false);
    await addDesign(other,"Other creator",true);
    const library=(await (await fetch(root+"/weekly")).json()).filter(item=>item.from_project);
    assert.deepEqual(library.map(item=>item.title).sort(),["Private upload","Published shirt","Saved shirt"]);
    const project=library.find(item=>item.title==="Saved shirt");
    assert.equal(project.garment_hint,"tshirt");
    assert.equal(project.flat_lay,true);
    assert.deepEqual(Buffer.from(await (await fetch(root+"/garments/"+project.id)).arrayBuffer()),clean);
    for(const look of library){
      const response=await fetch(root+"/garments/"+look.id);
      assert.equal(response.status,200);
      assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).format,"webp");
    }
    assert.equal((await (await fetch(root+"/billing/"+library[0].id,{method:"POST"})).json()).code,"RUNWAY_CONFIRM_COST");
    for(const {id} of library.slice(1)){
      assert.equal((await fetch(root+"/garments/"+id,{method:"DELETE"})).status,204);
    }
    const libraryIds=async()=> (await (await fetch(root+"/weekly")).json()).filter(l=>l.from_project).map(l=>l.id);
    assert.deepEqual(await libraryIds(),[library[0].id]);
    assert.equal((await fetch(root+"/hidden-images",{method:"DELETE"})).status,204);
    assert.deepEqual(await libraryIds(),library.map(l=>l.id));
    // A saved result remains tied to the actual design version even when its URL stays the same.
    await db.query("UPDATE free_ai_credit_months SET allocated=allowance-10 WHERE user_id=$1",[owner]);
    const fitProject=()=>fetch(root+"/billing/"+project.id,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({photo_id:id,revision:project.revision,confirm_ten_credits:true})});
    const firstProject=await (await fitProject()).json();
    assert.equal(firstProject.data.status,"processing");
    assert.equal((await (await fetch(root+"/job/"+firstProject.data.id)).json()).data.status,"completed");
    assert.equal((await (await fitProject()).json()).reused,true);
    await db.query("UPDATE editor_projects SET project_data=jsonb_set(project_data,'{objects,shirt,metadata,clothingColours}', $2::jsonb) WHERE owner_id=$1 AND preview_url IS NOT NULL",[owner,JSON.stringify({body:"#123456"})]);
    const rows=async()=> (await (await fetch(root+"/weekly")).json()).find(row=>row.id===project.id);
    const changed=await rows();
    assert.equal(changed.job_id,null);
    assert.notEqual(changed.revision,project.revision);
    assert.equal((await fitProject()).status,409);
    const pending=async()=> (await fetch(root+"/pending-project-fronts")).json();
    const [front]=await pending();
    const data=await fetch(root+"/project-front-data?"+new URLSearchParams(front));
    assert.equal((await data.json()).colours.body,"#123456");
    const render=async entry=>{
      const form=new FormData();
      for(const name of ["project_id","appearance","object_key"])form.set(name,entry[name]);
      form.set("image",new Blob([image],{type:"image/png"}),"front.png");
      return fetch(root+"/project-fronts",{method:"POST",body:form});
    };
    assert.equal((await render({...front,appearance:"0".repeat(32)})).status,409);
    assert.equal((await render(front)).status,204);
    assert.equal((await pending()).length,0);
    const refreshed=await rows();
    assert.equal(refreshed.flat_lay,true);
    assert.equal(refreshed.job_id,null);
    assert.equal((await render(front)).status,204);
    assert.equal((await rows()).revision,refreshed.revision);
    const pulls=[{version:1,points:1,layout:123,unit:1e-6,data:"AA==",strokes:512},
      ...Array(75).fill([0,0,0,.2,.012,0,0])];
    await db.query("UPDATE editor_projects SET project_data=jsonb_set(project_data,'{objects,shirt,metadata,meshPulls}',$2::jsonb) WHERE owner_id=$1 AND preview_url IS NOT NULL",[owner,JSON.stringify(pulls)]);
    const [reshaped]=await pending();
    assert.notEqual(reshaped.appearance,front.appearance);
    assert.equal((await render(front)).status,409);
    const updated=await (await fetch(root+"/project-front-data?"+new URLSearchParams(reshaped))).json();
    assert.deepEqual(updated.shape,pulls);
    assert.equal((await render(reshaped)).status,204);
    assert.equal((await pending()).length,0);
    assert.notEqual((await rows()).revision,refreshed.revision);
    assert.equal(await balance(),0);
  } finally {
    if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    await sandbox.dispose();
  }
});

test("runway cutouts keep the full figure while removing transparent margins", async()=>{
  const frame=require("../services/frameRunwayCutout");
  const subject=await sharp({create:{width:24,height:110,channels:4,background:"red"}}).png().toBuffer();
  const padded=await sharp({create:{width:320,height:400,channels:4,background:{r:0,g:0,b:0,alpha:0.01}}})
    .composite([{input:subject,left:35,top:232}]).png().toBuffer();
  const {width,height,hasAlpha}=await sharp(await frame(padded)).metadata();
  assert.deepEqual([width,height,hasAlpha],[28,114,true]);
});

test("runway uses only fal on try-on access denial", async t => {
  const service = require("../services/FashnCreatorTryOnService");
  const original = { FAL_KEY: process.env.FAL_KEY, FASHN_API_KEY: process.env.FASHN_API_KEY };
  t.after(() => {
    for (const [key,value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.FAL_KEY = process.env.FASHN_API_KEY = "test-fixture";
  const hosts = [];
  t.mock.method(global, "fetch", async url => {
    hosts.push(new URL(url).hostname);
    return new Response(null, { status: 403 });
  });
  await assert.rejects(service.startRunwayPrediction({}), { code: "PROVIDER_ACCESS_DENIED" });
  assert.deepEqual(hosts, ["queue.fal.run"]);
});
