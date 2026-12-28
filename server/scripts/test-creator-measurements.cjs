const {test}=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const express=require("express");
const {isolatedServer}=require("./support/isolated-app.cjs");
const {sandboxDatabase}=require("./support/sandbox-database.cjs");

test("measurements are restricted to their creator and reject stale and malformed writes",async t=>{
  require("dotenv").config({quiet:true});
  const sandbox=await sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const db=sandbox.pool;
  const accounts=[randomUUID(),randomUUID()];
  for (const id of accounts) {
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'creator','Test',$2,'test')",[id,id+"@example.invalid"]);
  }
  const app=express();
  app.use(express.json());
  app.use((req,res,next)=>{
    const k=req.get("test-user");
    if(k!=="guest") req.user={id:accounts[k]||accounts[0],role:k==="designer"?"designer":"creator"};
    next();
  });
  app.use(isolatedServer({db}).load("routes/creatorMeasurements.js"));
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await new Promise(resolve=>server.once("listening",resolve));
  const call=(who,body)=>fetch("http://127.0.0.1:"+server.address().port+"/",{
    headers:{"test-user":String(who),"Content-Type":"application/json"},
    method:body?"PUT":"GET",body:JSON.stringify(body)
  });
  const empty={revision:0,cm:{},unit:"cm",size:null,fit:null,weightKg:null};
  const data={...empty,cm:{waist:76.2,sleeve:54.102},weightKg:57.5,size:"UK 12",fit:"relaxed",unit:"in"};
  for(const who of ["guest","designer"]) {
    assert.equal((await call(who)).status,403);
    assert.equal((await call(who,data)).status,403);
  }
  for (const patch of [{creator_id:accounts[1]},{cm:{waist:-3}},{cm:{waist:"34"}},{cm:{shoe:30}},
    {unit:"ft"},{size:" "},{fit:"other"},{weightKg:0},{revision:-1},{cm:null}]) {
    assert.equal((await call(0,{...data,...patch})).status,400);
  }
  const first=await Promise.all([call(0,data),call(0,data)]);
  assert.deepEqual(first.map(r=>r.status).sort(),[200,409]);
  const res=await call(0);
  assert.match(res.headers.get("cache-control"),/private, no-store/);
  const saved=await res.json();
  assert.ok(saved.updatedAt);
  assert.deepEqual(saved,{...data,revision:1,updatedAt:saved.updatedAt});
  assert.deepEqual(await (await call(1)).json(),{...empty,updatedAt:null});
  const update={...data,revision:1,cm:{chest:90}};
  assert.equal((await call(0,update)).status,200);
  assert.equal((await call(0,update)).status,409);
  assert.deepEqual((await (await call(0)).json()).cm,update.cm);
  const cleared=await (await call(0,{...empty,revision:2})).json();
  assert.deepEqual(cleared,{...empty,revision:3,updatedAt:cleared.updatedAt});
});
