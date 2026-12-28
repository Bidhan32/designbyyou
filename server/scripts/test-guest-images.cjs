// Run against a disposable local PostgreSQL cluster with role guesttest on port 57342.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {Pool} = require("pg");
const express = require("express");
const images = require("../services/guestImages");
const routes = require("../routes/guestImageRoutes");

test("guest images are private, bounded and never double-submitted",async t=>{
  Object.assign(process.env,{NODE_ENV:"test",JWT_SECRET:"guest-test",FAL_KEY:"mock",TEXT_TO_IMAGE_ENABLED:"true",GUEST_IMAGE_DAILY_LIMIT:"2"});
  const db=new Pool({host:"127.0.0.1",port:57342,user:"guesttest",database:"postgres"});
  t.after(()=>db.end());
  await db.query(fs.readFileSync(require.resolve("../database/migrations/0071_guest_image_trials.sql"),"utf8"));
  let submissions=0;
  const provider={
    async startTextToImage(input) {
      assert.equal(input.generationMode,"fast");
      submissions++;
      return "private-job";
    },
    async getTextToImageStatus(id){
      assert.equal(id,"private-job");
      return {status:"completed",output:["mock"]};
    }
  };
  const app=express();
  app.use(routes({db,provider,trustedBrowserOrigin:o=>o==="https://dby.test",render:async()=>Buffer.from("webp")}));
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await new Promise(resolve=>server.once("listening",resolve));
  const call=(path,cookie="",body={},origin="https://dby.test")=>fetch("http://127.0.0.1:"+server.address().port+"/"+path,{
    method:"POST",headers:{origin,cookie,"X-DBY-Request":"web","Content-Type":"application/json"},body:JSON.stringify(body)
  });
  const prompt={prompt:"A grey dress in linen"};
  assert.equal((await call("session","",{},"https://invalid.test")).status,403);
  assert.equal((await call("status")).status,403);
  const session=async()=>(await call("session")).headers.get("set-cookie").split(";")[0];
  const a=await session(),b=await session();
  assert.equal((await call("generate",a,prompt)).status,403);
  await new Promise(resolve=>setTimeout(resolve,1300));
  assert.equal((await call("generate",a,{...prompt,num_images:5})).status,400);
  const results=await Promise.all([call("generate",a,prompt),call("generate",a,prompt)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[202,429]);
  assert.equal(submissions,1);
  assert.equal((await call("status",b)).status,204);
  assert.equal(await (await call("status",a)).text(),"webp");
  assert.equal((await call("generate",a,prompt)).status,429);
  const ids=await Promise.all(["one","two"].map(v=>images.reserve(db,v,"test",2)));
  assert.equal(ids.filter(Boolean).length,1);
  await db.query("UPDATE guest_image_trials SET created_at=now()-interval '25 hours'");
  await images.cleanup(db);
  assert.equal((await call("status",a)).status,410);
  const id=await images.reserve(db,"retry","test",20);
  await assert.rejects(images.start(db,{startTextToImage:async()=>{throw Error("failed")}},id,"test"));
  assert.ok(await images.reserve(db,"retry","test",20));
  assert.ok(await images.reserve(db,"third","test",20));
  assert.equal(await images.reserve(db,"fourth","test",20),null);
  await assert.rejects(images.preview("https://fal.media.example.org/x"),/Invalid provider host/);
});
