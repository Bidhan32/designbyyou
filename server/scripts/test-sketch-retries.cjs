const {test} = require("node:test");
const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const {isolatedServer} = require("./support/isolated-app.cjs");
const {sandboxDatabase} = require("./support/sandbox-database.cjs");

test("partial sheets retry only missing slots and settle one reservation", async t => {
  require("dotenv").config({quiet:true});
  const sandbox = await sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const db=sandbox.pool, id=randomUUID();
  await db.query("INSERT INTO users(id,role,full_name,email,password_hash,approval_status,is_email_verified) VALUES($1,'creator','Fixture',$2,'fixture','approved',true)",[id,id+"@example.invalid"]);
  const previous = {...process.env};
  t.after(()=>{for(const key of ["SKETCH_TO_IMAGE_ENABLED","FAL_KEY"]) {
    if(previous[key]===undefined) delete process.env[key]; else process.env[key]=previous[key];
  }});
  process.env.SKETCH_TO_IMAGE_ENABLED="true";
  process.env.FAL_KEY="test-local";
  const calls=[];
  let output;
  const app=isolatedServer({db,overrides:{
    "services/ai/falImageQueue.js":{
      async submitImage(_,input){
        const number = calls.push(input.image_urls?.[0] ?? input.image_url);
        if(number===9) throw new Error("timeout");
        if(number===3) throw Object.assign(new Error("busy"),{status:429});
        return "provider-"+number;
      },
      async getImageStatus(token,key){
        return key==="provider-4" ? {status:"failed"} : {status:"completed",output:[key]};
      }
    },
    "services/FashnSketchToImageService.js":{
      normalizeSketch:async f=>f.buffer, composeSheet:async ()=>Buffer.from("mock"),
      saveSourceSketch:async ()=>({url:"https://example.invalid/source",publicId:"source"}),
      saveSketchOutput:async urls=>{output=urls;return {url:"https://example.invalid/output",publicId:"output"};}
    }
  }});
  const api=app.load("controllers/creators/sketchToImageController.js");
  const files = [1,2,3,4,5].map(i=>({buffer:Buffer.from("sketch"+i)}));
  const body={request_key:randomUUID()};
  const user={id,role:"creator"};
  async function call(fn,params={},inputs=files,expected=200){
    const res={status(code){this.code=code;return this;},json(data){this.body=data;return this;}};
    await fn({user,params,body,files:inputs},res);
    assert.ok(expected===res.code || expected===200 && res.code===202,JSON.stringify(res.body));
    return res.body.data;

  }
  const initial=await call(api.start);
  const params={jobId:initial.id};
  const failed=await call(api.status,params);
  assert.deepEqual(failed.retry.missing,[3,4]);
  assert.equal((await call(api.history))[0].request_key,body.request_key);
  assert.equal((await call(api.start)).status,"failed");
  assert.equal(calls.length,5);
  body.retry_attempt="1";
  await call(api.start,{},files.slice().reverse(),409);
  await Promise.all([call(api.start),call(api.start)]);
  assert.deepEqual(calls.slice(5),[calls[2],calls[3]]);
  const result=await call(api.status,params);
  assert.equal(result.status,"completed");
  assert.deepEqual(output,["provider-1","provider-2","provider-6","provider-7","provider-5"]);
  assert.equal((await call(api.start)).id,initial.id);
  assert.equal(calls.length,7);
  assert.deepEqual((await db.query("SELECT status,credits_used FROM ai_image_reservations WHERE creator_id=$1",[id])).rows,[{status:"completed",credits_used:10}]);

  // One unconfirmed submission must not become a duplicate paid request.
  body.request_key=randomUUID();
  delete body.retry_attempt;
  const uncertain=await call(api.start);
  const stopped=await call(api.status,{jobId:uncertain.id});
  assert.equal(stopped.status,"failed");
  assert.equal(stopped.retry,null);
  assert.match(stopped.error_message,/could not be confirmed/);
  body.retry_attempt="1";
  assert.equal((await call(api.start)).id,uncertain.id);
  assert.equal(calls.length,12);
});
