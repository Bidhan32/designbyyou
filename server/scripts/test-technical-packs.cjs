"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {once}=require("node:events");
const express=require("express");
const sharp=require("sharp");
const {isolatedServer}=require("./support/isolated-app.cjs");
const {sandboxDatabase}=require("./support/sandbox-database.cjs");
const {sanitizeReference}=require("../services/bookingToolReference");
const ai=require("../services/technicalPackAI");

test("private technical packs, version checks, booking copies and paid drafts",async t=>{
  require("dotenv").config({quiet:true});
  process.env.FAL_KEY="local-test";
  const sandbox=await sandboxDatabase(),db=sandbox.pool;
  t.after(()=>sandbox.dispose());
  const owner=randomUUID(),other=randomUUID();
  for(const id of [owner,other])await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'creator','Test',$2,'test')",[id,id+"@example.invalid"]);
  const balance=async()=>Number((await db.query("SELECT available FROM ai_image_balance($1,false)",[owner])).rows[0].available);
  const before=await balance();
  const pack={style:"Shirt",season:"Spring",code:"A01",version:"01",units:"cm",notes:"Check topstitching",verified:false,
    measurements:[["Chest","50","52","54","1"]],materials:[["Shell","Linen","Blue","2m"]]};
  const sections={fabric:"Cotton",colours:"Blue",hardware:"",labels:"Confirm branding",quality:"Check seams"};
  const suggestion=JSON.stringify({...pack,sections});
  assert.deepEqual(ai.parseSuggestions(suggestion,true).sections,sections);
  for(const invalid of [undefined,{}, {...sections,hardware:3},{...sections,unknown:"a"},{...sections,quality:"x".repeat(501)}])
    assert.throws(()=>ai.parseSuggestions(JSON.stringify({...pack,sections:invalid}),true),{code:"PREVIEW_REJECTED"});
  const calls=[];
  const loader=isolatedServer({db,overrides:{"services/technicalPackAI.js":{...ai,generatePack:async input=>{
    calls.push(input);
    if(input.payload.num_images)return {url:"https://example.invalid/sheet.png"};
    return {suggestions:ai.parseSuggestions(suggestion,true)};
  }}}});
  const app=express();
  app.use(express.json({limit:"2mb"}),(req,res,next)=>{req.user={id:req.get("owner")||owner};next();},loader.load("routes/technicalPacks.js"));
  const server=app.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>{server.closeAllConnections();server.close();});
  const api=(path,opts={})=>fetch("http://127.0.0.1:"+server.address().port+path,opts);
  const png=await sharp({create:{width:500,height:450,channels:3,background:"blue"}}).png().toBuffer();
  const src="data:image/png;base64,"+png.toString("base64");
  const document={tool:"Technical pack",pack,images:["Front","Side","Back","Sketch","Front flat","Back flat","Detail","Campaign reference"].map(label=>({label,src}))};
  const save=(args={},user=owner)=>api("/",{method:"POST",headers:{owner:user,"Content-Type":"application/json"},body:JSON.stringify({document,...args})});
  const row=await (await save()).json();
  assert.ok(row.id);
  const path="/"+row.id;
  const foreign={headers:{owner:other}};
  assert.deepEqual(await (await api("/",foreign)).json(),[]);
  assert.equal((await api(path,foreign)).status,404);
  assert.equal((await api(path,{...foreign,method:"DELETE"})).status,404);
  assert.equal((await save(row,other)).status,409);
  const saved=await (await api(path)).json();
  assert.equal(saved.document.images.length,8);
  const booking=await sanitizeReference(saved.document,{allowUpload:true});
  assert.equal(booking.pack.style,"Shirt");
  assert.equal(await sanitizeReference({...document,pack:{...pack,verified:"yes"}},{allowUpload:true}),false);
  assert.equal(await sanitizeReference(document),false);
  assert.throws(()=>ai.parseSuggestions("{}"));
  pack.style="Jacket";
  const cover={kind:"overview",title:"Garment",note:"",view:""};
  pack.pages=[{kind:"detail",title:"Collar",note:"Check seams",view:"Front"},cover,{...cover,kind:"cover"},{...cover,kind:"drawings"}];
  const pin={x:39,y:80,bx:82,by:51,zoom:3.5,label:"Side seam",note:"Double stitch"};
  const close={kind:"detail",title:"Fastening",view:"Close-up 1",note:"",pins:[pin]};
  pack.pages.push(close);
  assert.equal(await sanitizeReference(document,{allowUpload:true}),false);
  document.images.push({label:close.view,src});
  const {validSpecs}=require("../services/bookingToolReference");
  const fabric={kind:"fabric",title:"Outer fabric",note:"",view:"Swatch 1",
    fabric:{name:"Twill",placement:"Shell",composition:"Cotton",weight:"240",thickness:"",stretch:"",weave:"",code:"",supplier:"",consumption:"",care:""}};
  const hue={placement:"Shell",hex:"#224466",name:"Indigo",code:"A6"};
  const palette={kind:"colourway",title:"Indigo",note:"",view:"",colours:[hue]};
  pack.pages.push(fabric,palette);
  assert.equal(await sanitizeReference(document,{allowUpload:true}),false);
  document.images.push({label:"Swatch 1",src});
  for(const page of [{...fabric,view:"Front"},{...fabric,fabric:{...fabric.fabric,supplier:"a".repeat(121)}},
    {...fabric,fabric:{...fabric.fabric,unknown:1}},{...palette,colours:Array(13).fill(hue)},
    {...palette,colours:[{...hue,hex:"red"}]},{...palette,colours:[{...hue,name:null}]}]){
    assert.equal(validSpecs({...pack,pages:[cover,page]}),false);
  }
  for(const invalid of [{x:-1},{by:99},{y:NaN},{zoom:9},{zoom:3.2},{note:"x".repeat(401)},{label:0},{other:true}]){
    assert.equal(validSpecs({...pack,pages:[cover,{...close,pins:[{...pin,...invalid}]}]}),false);
  }
  assert.equal(validSpecs({...pack,pages:[cover,{...close,pins:Array(5).fill(pin)}]}),false);
  assert.equal(validSpecs({...pack,pages:[{...cover,pins:[pin]}]}),false);
  assert.equal(await sanitizeReference({...document,pack:{...pack,pages:[cover]}},{allowUpload:true}),false);
  for(const pages of [[],[null],[{...cover,kind:"notes"}],[cover,{...cover,extra:1}],
    [cover,{...cover,kind:"detail",view:"untrusted"}],Array(21).fill(cover),[{...cover,note:"a".repeat(1501)}]]){
    assert.equal(await sanitizeReference({...document,pack:{...pack,pages}},{allowUpload:true}),false);
  }
  const arrow={view:"Front",x1:20,y1:30,x2:80,y2:30};
  pack.pages.push({...cover,kind:"measurements",title:"Sizing"});
  pack.measurements=[["Chest","18","19","20","21","\u00b10.5"]];
  pack.sizing={sizes:["XS","S","M","Tall"],base:"M",steps:["1"],arrows:[arrow]};
  pack.verified=true;
  assert.equal(validSpecs(pack),true);
  for(const invalid of [{sizes:["S","s","M","Tall"]},{base:"XL"},{steps:[]},{extra:1},
    {arrows:[{...arrow,y1:-1}]},{arrows:[{...arrow,view:"Swatch 1"}]},{sizes:["S","M"]}]){
    assert.equal(validSpecs({...pack,sizing:{...pack.sizing,...invalid}}),false);
  }
  assert.equal(validSpecs({...pack,measurements:[["Chest","18","19","","21","0"]]}),false);
  for(const bad of ["-4","abc","0","1/0"]){
    assert.equal(validSpecs({...pack,measurements:[["Chest",bad,"19","20","21","1"]]}),false);
  }
  assert.equal(validSpecs({...pack,sizing:{...pack.sizing,steps:["bad"]}}),false);
  assert.equal(validSpecs({...saved.document.pack,verified:true,measurements:[]}),false);
  pack.brand={name:"Studio",contact:"Sample",logo:true};
  assert.equal((await save(row)).status,400);
  document.images.push({label:"Brand logo",src});
  assert.equal((await save(row)).status,200);
  assert.deepEqual((await (await api(path+"/history")).json()).map(h=>h.revision),[1]);
  assert.equal((await api(path+"/history/1",foreign)).status,404);
  assert.deepEqual((await (await api(path+"/history/1")).json()).document,saved.document);
  const restore=path+"/history/1/restore";
  assert.equal((await api(restore,{...foreign,method:"POST"})).status,404);
  assert.equal((await api(path+"/history/1e0/restore",{method:"POST"})).status,404);
  const restored=await api(restore,{method:"POST"});
  assert.equal(restored.status,201);
  const copy=await restored.json();
  assert.notEqual(copy.id,row.id);
  assert.deepEqual((await (await api("/"+copy.id)).json()).document,saved.document);
  assert.equal((await save({id:row.id,revision:2147483648})).status,400);
  assert.equal(validSpecs({...pack,style:"\ud800"}),false);
  assert.equal(validSpecs({...pack,style:"Dress 🧵"}),true);
  const {review}=require("../services/packReview");
  const {tracking}=require("../services/bookingTracking");
  const id=randomUUID(),designer=randomUUID();
  await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'designer','Test',$2,'test')",[designer,designer+"@example.invalid"]);
  await db.query("INSERT INTO bookings(id,creator_id,designer_id,brief_text,agreed_price,deadline,status,escrow_locked,request_sent_at) VALUES($1,$2,$3,'Fixture',200,now()+interval '2 days','completed',false,now())",[id,owner,designer]);
  await db.query("INSERT INTO booking_tool_references(booking_id,kind,reference) VALUES($1,'initial',$2)",[id,saved.document]);
  await assert.rejects(review(db,id,other),{reviewStatus:404});
  const post=async(user,action,args={})=>{
    const {version,revision}=await review(db,id,user);
    return review(db,id,user,user===owner?"creator":"designer",{action,version,revision,...args});
  };
  const track=await tracking(db,id,owner);
  assert.equal(track.pendingPack,true);
  const manufacture=packRevision=>tracking(db,id,owner,"creator",{version:track.version,kind:"manufacturing_requested",packRevision});
  await assert.rejects(manufacture(1),{trackingStatus:409});
  await assert.rejects(post(owner,"approve"),{reviewStatus:409});
  await assert.rejects(post(owner,"share",{packId:row.id,packRevision:1}),{reviewStatus:409});
  await assert.rejects(post(designer,"comment",{note:" "}),{reviewStatus:400});
  await assert.rejects(review(db,id,owner,"designer",{action:"ready"}),{reviewStatus:403});
  const changes=()=>review(db,id,designer,"designer",{action:"changes",note:"Update sizing",version:"0",revision:1});
  const simultaneous=await Promise.allSettled([changes(),changes()]);
  assert.equal(simultaneous.filter(r=>r.status==="fulfilled").length,1);
  assert.equal(simultaneous.find(r=>r.status==="rejected").reason.reviewStatus,409);
  await post(owner,"share",{packId:row.id,packRevision:2});
  assert.equal((await review(db,id,designer)).document.pack.brand.name,"Studio");
  await assert.rejects(post(designer,"ready",{version:"0"}),{reviewStatus:409});
  await post(designer,"ready");
  const cached=await review(db,id,owner,null,undefined,undefined,"2");
  assert.equal(cached.unchanged,true);
  assert.equal(cached.document,null);
  assert.ok(cached.actions.includes("approve"));
  assert.ok((await review(db,id,owner,null,undefined,undefined,"1")).document);
  await assert.rejects(review(db,id,other,null,undefined,undefined,"2"),{reviewStatus:404});
  await assert.rejects(post(owner,"approve"),{reviewStatus:400});
  await post(owner,"approve",{checklistReviewed:true});
  const notices=await db.query("SELECT event,recipient FROM booking_emails WHERE booking_id=$1 AND event LIKE 'tracking:%:pack_%'",[id]);
  assert.equal(notices.rows.length,4);
  assert.ok(notices.rows.some(row=>row.event.endsWith(":pack_share")&&row.recipient==="designer"));
  assert.ok(notices.rows.some(row=>row.event.endsWith(":pack_ready")&&row.recipient==="creator"));
  await assert.rejects(manufacture(1),{trackingStatus:409});
  await manufacture(2);
  await assert.rejects(post(owner,"share",{packId:row.id,packRevision:2}),{reviewStatus:409});
  const reopened=(await (await api(path)).json()).document;
  assert.deepEqual(reopened.pack.pages,pack.pages);
  assert.deepEqual(reopened.pack.sizing,pack.sizing);
  assert.deepEqual((await sanitizeReference(reopened,{allowUpload:true})).pack.sizing,pack.sizing);
  assert.deepEqual((await sanitizeReference(reopened,{allowUpload:true})).pack.pages,pack.pages);
  assert.equal((await save(row)).status,409);
  await db.query("UPDATE creator_technical_packs SET revision=revision+1,document=document WHERE id=$1",[row.id]);
  for(let i=0;i<20;i++)await db.query("UPDATE creator_technical_packs SET revision=revision+1,document=document WHERE id=$1",[row.id]);
  const archive=await (await api(path+"/history")).json();
  assert.equal(archive.length,20);
  assert.equal(archive.at(-1).revision,3);
  assert.equal((await api(restore,{method:"POST"})).status,404);
  assert.equal((await api(path,{method:"DELETE"})).status,204);
  assert.equal((await db.query("SELECT 1 FROM technical_pack_history WHERE pack_id=$1",[row.id])).rowCount,0);
  assert.ok((await review(db,id,designer)).document);
  assert.equal((await api(path)).status,404);
  assert.equal(booking.pack.style,"Shirt");
  assert.equal(await balance(),before);
  const form=new FormData();
  form.append("front",new Blob([png]),"front.png");
  form.append("back",new Blob([png]),"back.png");
  for(const action of ["specs","specs","drawings"]){
    const response=await api("/ai/"+action,{method:"POST",body:form});
    const data=await response.json();
    assert.equal(response.status,200,JSON.stringify(data));
    if(action==="specs")assert.deepEqual(data.suggestions.sections,sections);
  }
  assert.equal(calls.length,2);
  assert.equal(calls[0].payload.image_urls.length,2);
  assert.equal(calls[1].payload.num_images,1);
  assert.equal(await balance(),before-20);
});
