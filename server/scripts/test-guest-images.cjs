const test = require("node:test");
const assert = require("node:assert/strict");
const {sandboxDatabase}=require("./support/sandbox-database.cjs");
const {isolatedServer}=require("./support/isolated-app.cjs");
const express = require("express");
const images = require("../services/guestImages");
const routes = require("../routes/guestImageRoutes");

test("guest images are private, bounded and never double-submitted",async t=>{
  Object.assign(process.env,{NODE_ENV:"test",JWT_SECRET:"guest-test",FAL_KEY:"mock",TEXT_TO_IMAGE_ENABLED:"true",GUEST_IMAGE_DAILY_LIMIT:"2"});
  require("dotenv").config({quiet:true});
  const sandbox=await sandboxDatabase();
  const db=sandbox.pool;
  t.after(()=>sandbox.dispose());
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
  const result=await call("status",a);
  assert.equal(await result.text(),"webp");
  const guest_image_id=result.headers.get("content-disposition").match(/guest-([a-f0-9-]+)\.webp/)[1];
  assert.equal((await call("generate",a,prompt)).status,429);
  process.env.IDENTITY_DOCUMENT_KEY=require("crypto").randomBytes(32).toString("hex");
  process.env.OTP_SECRET=require("crypto").randomBytes(32).toString("hex");
  let code,uploads=0;
  const storage=async ({buffer})=>{
    uploads++;
    assert.equal(buffer.toString(),"webp");
    return {url:"https://example.invalid/result.webp",publicId:"fixture"};
  };
  const appModules=isolatedServer({db,stripe:{},overrides:{
    "utils/sendMail.js":async()=>{},
    "utils/emailTemplate.js":{otpTemplate:(_,otp)=>{code=otp;return "test"}},
    "services/FashnTextToImageService.js":{saveImageBytes:storage}
  }});
  const auth=appModules.load("controllers/authController.js");
  const signup=appModules.load("services/guestImageSignup.js");
  const tool=appModules.load("controllers/creators/textToImageController.js");
  const invoke=(handler,req)=>handler(req,{status(n){this.code=n;return this},json(value){return {code:this.code,...value}}});
  const image=await require("sharp")({create:{width:10,height:10,channels:3,background:"#fff"}}).png().toBuffer();
  const email="guest@example.invalid";
  const register=cookie=>invoke(auth.register,{headers:{cookie},files:{identityDocument:[{buffer:image}]},
    body:{role:"creator",full_name:"Guest User",email,password:"password123",confirm_password:"password123",
      date_of_birth:"1990-02-28",city:"Kathmandu",country:"Nepal",phone:"+9779812345678",guest_image_id}});
  assert.equal((await register(b)).code,400);
  await db.query("UPDATE guest_image_trials SET created_at=now()-interval '25 hours' WHERE id=$1",[guest_image_id]);
  assert.equal((await register(a)).code,400);
  await db.query("UPDATE guest_image_trials SET created_at=now() WHERE id=$1",[guest_image_id]);
  const account=await register(a);
  assert.equal(account.code,201,account.message);
  const user={id:account.userId,role:"creator"};
  assert.equal((await call("status",a)).status,410);
  assert.equal(await signup.finish(db,user.id),false);
  assert.equal(uploads,0);
  const verify=()=>invoke(auth.verifyEmail,{body:{email,otp:String(code)}});
  assert.equal((await verify()).code,200);
  assert.equal((await verify()).code,200);
  const history=await invoke(tool.history,{user});
  assert.equal(history.credits.available,40);
  assert.equal(history.data.length,1);
  assert.equal(history.data[0].guest_preview,true);
  assert.equal(history.data[0].prompt,prompt.prompt);
  assert.equal(Number(history.data[0].credits_used),10);
  assert.equal(uploads,1);
  assert.equal(submissions,1);
  const second=require("crypto").randomUUID();
  await db.query("INSERT INTO users(id,full_name,email,role,password_hash,is_email_verified) VALUES ($1,'Second','second@example.invalid','creator','fixture',true)",[second]);
  const other={user:{id:second,role:"creator"}};
  assert.equal((await invoke(tool.history,other)).credits.available,50);
  await db.query("INSERT INTO guest_image_trials(id,visitor,network,state,claimed_by,claimed_at,preview,created_at) VALUES(gen_random_uuid(),'retry-user','fixture','ready',$1,now(),$2,now()-interval '25 hours')",[second,Buffer.from("webp")]);
  await assert.rejects(signup.finish(db,second,async()=>{throw Error("offline")}));
  assert.equal((await invoke(tool.history,other)).credits.available,50);
  await db.query("UPDATE guest_image_trials SET retry_after=NULL WHERE claimed_by=$1",[second]);
  const retries=await Promise.all([signup.finish(db,second),signup.finish(db,second)]);
  assert.equal(retries.filter(Boolean).length,1);
  assert.equal((await invoke(tool.history,other)).credits.available,40);
  assert.equal(uploads,2);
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
