"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {once}=require("node:events");
const express=require("express");
const sharp=require("sharp");
const {isolatedServer}=require("./support/isolated-app.cjs");
const {sandboxDatabase}=require("./support/sandbox-database.cjs");

test("saved images are independent, private, lossless and deduplicated per creator",async()=>{
  require("dotenv").config({quiet:true});
  const sandbox=await sandboxDatabase(),db=sandbox.pool;
  let server;
  try{
    const a=randomUUID(),b=randomUUID();
    for(const id of [a,b])await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'creator','Image test',$2,'fixture')",[id,id+"@example.invalid"]);
    const loader=isolatedServer({db});
    const app=express();
    app.delete("/history/:jobId",(req,res,next)=>{req.user={id:a,role:"creator"};next();},
      loader.load("controllers/creators/creatorVirtualTryOnController.js").remove);
    app.use(express.json(),(req,res,next)=>{req.user={id:req.get("owner")||a};next();},loader.load("routes/creatorSavedImages.js"));
    server=app.listen(0,"127.0.0.1");await once(server,"listening");
    const root="http://127.0.0.1:"+server.address().port;
    const image=await sharp({create:{width:800,height:640,channels:4,background:"#ff000080"}}).png().toBuffer();
    const save=(owner,bytes=image)=>{
      const form=new FormData();
      form.append("image",new Blob([bytes]),"result");
      form.append("tool","Virtual Try-On");form.append("title","Drape");form.append("generatedAt","2026-12-01");
      return fetch(root,{method:"POST",headers:{owner},body:form});
    };
    const balance=async()=>Number((await db.query("SELECT available FROM ai_image_balance($1,false)",[a])).rows[0].available);
    const before=await balance();
    const job=randomUUID();
    await db.query("INSERT INTO creator_virtual_tryon_jobs(id,creator_id,request_key,status,output_public_id) VALUES ($1,$2,$3,'completed',$4)",[job,a,randomUUID(),"fixture/"+job]);
    const list=async suffix=>(await fetch(root+suffix)).json();
    assert.equal((await list("")).images.length,0);
    assert.equal((await save(a,Buffer.from("<svg/>"))).status,400);
    const pair=await Promise.all([save(a),save(a)]);
    assert.deepEqual(pair.map(r=>r.status).sort(),[200,201]);
    const first=(await pair[0].json()).image;
    const other=(await (await save(b)).json()).image;
    assert.notEqual(other.id,first.id);
    const path=root+"/"+first.id;
    assert.equal((await list("?q=drap&tool=Virtual%20Try-On")).images.length,1);
    assert.equal((await list("?tool=Runway")).images.length,0);
    for(const [method,suffix] of [["GET","/original"],["GET","/thumbnail"],["PATCH",""],["DELETE",""]]){
      const response=await fetch(path+suffix,{method,headers:{owner:b,"Content-Type":"application/json"},body:method==="PATCH"?'{"title":"Other"}':undefined});
      assert.equal(response.status,404);
    }
    assert.equal((await fetch(root+"/history/"+job,{method:"DELETE"})).status,200);
    assert.equal((await db.query("SELECT id FROM creator_virtual_tryon_jobs WHERE id=$1",[job])).rowCount,0);
    const original=await fetch(path+"/original");
    assert.match(original.headers.get("cache-control"),/no-store/);
    assert.deepEqual(Buffer.from(await original.arrayBuffer()),image);
    const thumb=await sharp(Buffer.from(await (await fetch(path+"/thumbnail")).arrayBuffer())).metadata();
    assert.ok(thumb.width<=480&&thumb.hasAlpha);
    assert.equal((await fetch(path,{method:"PATCH",headers:{"Content-Type":"application/json"},body:'{"title":"New name"}'})).status,200);
    assert.equal((await list("?q=new")).images[0].title,"New name");
    assert.equal((await fetch(path,{method:"DELETE"})).status,204);
    assert.equal((await fetch(path+"/original")).status,404);
    assert.equal((await list("")).images.length,0);
    assert.equal((await fetch(root+"/"+other.id+"/original",{headers:{owner:b}})).status,200);
    assert.equal(await balance(),before);
  }finally{
    if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    await sandbox.dispose();
  }
});
