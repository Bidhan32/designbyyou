"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const {once} = require("node:events");
const express = require("express");
const sharp = require("sharp");
const {isolatedServer} = require("./support/isolated-app.cjs");
const {sandboxDatabase} = require("./support/sandbox-database.cjs");

test("campaign selection, owner isolation, billing and retry identity",async t=>{
  require("dotenv").config({quiet:true});
  process.env.FAL_KEY="local-test";
  const sandbox=await sandboxDatabase(),db=sandbox.pool;
  t.after(()=>sandbox.dispose());
  const a=randomUUID(),b=randomUUID(),inputs=[];
  for(const owner of [a,b])await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'creator','Creator',$2,'test')",[owner,owner+"@example.invalid"]);
  const balance=async()=>Number((await db.query("SELECT available FROM ai_image_balance($1,false)",[a])).rows[0].available);
  const loader=isolatedServer({db,overrides:{
    "middlewares/authMiddleware.js":{protect:(req,res,next)=>next()},
    "services/ai/falFashionService.js":{async generateFashionImage(input){
      inputs.push(input);
      return {image:{url:"https://example.invalid/"+inputs.length}};
    }}
  }});
  const app=express();
  app.use((req,res,next)=>{req.user={id:req.get("owner")||a,role:"creator"};next();});
  app.use("/models",loader.load("routes/creatorCampaignModels.js"));
  app.use(loader.load("routes/aiFashionRoutes.js"));
  const server=app.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>{server.closeAllConnections();server.close();});
  const api=(path,options={})=>fetch("http://127.0.0.1:"+server.address().port+path,options);
  async function image(background){
    return new Blob([await sharp({create:{width:400,height:500,channels:3,background}}).png().toBuffer()]);
  }
  const garment=await image("blue"),one=await image("red"),two=await image("green");
  const render=(file,mode="reference")=>{
    const form=new FormData();
    form.append("image",garment,"front.png");
    if(file)form.append("person",file,"person.png");
    form.append("mode",mode);
    form.append("aspectRatio","3:4");
    form.append("creatorInstructions","Studio");
    return api("/campaign",{method:"POST",body:form});
  };
  const before=await balance();
  assert.equal((await render(null)).status,400);
  assert.equal((await render(one,"product")).status,400);
  assert.equal((await render(new Blob(["bad"]))).status,400);
  const form=new FormData();
  form.append("name","Test");form.append("person",one,"photo.png");
  const model=(await (await api("/models",{method:"POST",body:form})).json());
  assert.ok(model.id);
  assert.equal((await (await api("/models",{method:"POST",body:form})).json()).id,model.id);
  const path="/models/"+model.id;
  for(const [suffix,method] of [["/photo","GET"],["/thumbnail","GET"],["","DELETE"]]){
    assert.equal((await api(path+suffix,{method,headers:{owner:b}})).status,404);
  }
  assert.deepEqual(await (await api("/models",{headers:{owner:b}})).json(),[]);
  assert.equal((await api(path+"/photo")).status,200);
  assert.equal(await balance(),before);
  for(const person of [one,one,two])assert.equal((await render(person)).status,200);
  assert.equal(inputs.length,2);
  assert.equal(inputs[0].imageSource,inputs[1].imageSource);
  assert.notEqual(inputs[0].personSource,inputs[1].personSource);
  assert.match(inputs[0].prompt,/same face/);
  assert.equal(await balance(),before-20);
  assert.equal((await render(null,"auto")).status,400);
  assert.equal(await balance(),before-20);
  assert.equal((await render(null,"product")).status,200);
  assert.equal(inputs[2].personSource,undefined);
  assert.match(inputs[2].prompt,/garment alone/);
  assert.equal((await api(path,{method:"DELETE"})).status,204);
  assert.equal((await api(path+"/photo")).status,404);
});

test("send garment and person to the same provider submission",async t=>{
  process.env.FAL_KEY="local-test";
  const {generateFashionImage}=require("../services/ai/falFashionService");
  let url,request;
  t.mock.method(globalThis,"fetch",async (endpoint,options)=>{
    url=endpoint;request=JSON.parse(options.body);
    return new Response("",{status:422});
  });
  const imageSource="data:image/png;base64,AAAA",personSource="data:image/png;base64,BBBB";
  await assert.rejects(generateFashionImage({imageSource,personSource,prompt:"Studio"}),{code:"PREVIEW_REJECTED"});
  assert.match(url,/nano-banana-2\/edit$/);
  assert.deepEqual(request.image_urls,[imageSource,personSource]);
  assert.equal(request.num_images,1);
});
