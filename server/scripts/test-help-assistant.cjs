"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {isolatedServer}=require("./support/isolated-app.cjs");
const {prepare,createAssistant}=require("../services/helpAssistant");
const body={question:"How do I add a zipper?",language:"en",scope:"editor",previous:"hardware"};
const response=()=>({
  statusCode:200,set(k,v){this[k]=v;return this;},
  status(code){this.statusCode=code;return this;},sendStatus(code){this.statusCode=code;},
  json(payload){this.payload=payload;}
});
const req=(role="creator",data=body)=>({user:{role,id:"private-user-id"},body:data});
function enabled(t){
  t.mock.method(global,"fetch",()=>{throw Error("No outbound traffic allowed in tests");});
  const key=process.env.FAL_KEY, flag=process.env.DBY_ASSISTANT_ENABLED;
  process.env.FAL_KEY="fixture";
  process.env.DBY_ASSISTANT_ENABLED="true";
  t.after(()=>{
    if(key===undefined)delete process.env.FAL_KEY;else process.env.FAL_KEY=key;
    if(flag===undefined)delete process.env.DBY_ASSISTANT_ENABLED;else process.env.DBY_ASSISTANT_ENABLED=flag;
  });
}
test("help context is bounded by server role and excludes private data",()=>{
  const designer=prepare({...body,language:"ne"},"designer");
  assert.ok(designer.facts.hardware);
  assert.equal(designer.facts.preview,undefined);
  assert.match(designer.input.system_prompt,/Nepali in Devanagari/);
  const workspace=prepare({question:"Where is inventory?",scope:"workspace",language:"mixed"},"designer");
  assert.ok(workspace.facts.inventory);
  assert.equal(workspace.facts.tools,undefined);
  assert.equal(workspace.facts["bookings/new"],undefined);
  for(const patch of [{page:"/bookings/private-id"},{role:"creator"},{project:{}},{previous:"preview"},
    {question:"1234 5678 9012 3456"},{question:"१२३४५६"},{question:"secret: something"},
    {question:"send to test@example.org"},{question:"x".repeat(501)},{question:" "},{language:"constructor"}]){
    assert.equal(prepare({...body,...patch},"designer"),null);
  }
});
test("reject unauthorized users, disabled assistant and overlapping requests",async t=>{
  enabled(t);
  let done;
  const handler=createAssistant(()=>new Promise(resolve=>{done=resolve;}));
  const first=response();
  const pending=handler(req(),first);
  const second=response();
  await handler(req(),second);
  assert.equal(second.statusCode,429);
  done({answer:"Choose 3D hardware.",guide:"hardware"});
  await pending;
  assert.equal(first.payload.guide,"hardware");
  assert.equal(first["Cache-Control"],"private, no-store");
  for(const role of ["guest","superadmin"]){
    const res=response();
    await handler(req(role),res);
    assert.equal(res.statusCode,403);
  }
  process.env.DBY_ASSISTANT_ENABLED="false";
  const disabled=response();
  await handler(req(),disabled);
  assert.equal(disabled.statusCode,503);
});
test("provider responses cannot supply navigation destinations or leak provider errors",async t=>{
  enabled(t);
  const res=response();
  await createAssistant(async()=>({answer:"Use the tool.",guide:"https://invalid.example"}))(req(),res);
  assert.equal(res.payload.guide,null);
  await createAssistant(async()=>({answer:"<a href='/'>Click</a>"}))(req(),res);
  assert.equal(res.statusCode,502);
  await createAssistant(async()=>{throw Error("secret")})(req(),res);
  assert.equal(res.statusCode,503);
  assert.doesNotMatch(JSON.stringify(res.payload),/secret/);
});
test("fal queue receives only the approved question and help context",async t=>{
  enabled(t);
  const calls=[];
  const {createAssistant:live}=isolatedServer({overrides:{
    "services/ai/falImageQueue.js":{submitImage:async(...args)=>{calls.push(args);return "mock-1234";}},
    "services/ai/falFashionService.js":{getFalClient:async()=>({queue:{
      subscribeToStatus:async()=>{},
      result:async()=>({data:{output:JSON.stringify({answer:"Select 3D hardware.",guide:"hardware"})}})
    }})}
  }}).load("services/helpAssistant.js");
  const res=response();
  await live()(req(),res);
  assert.equal(res.payload.guide,"hardware");
  assert.equal(calls.length,1);
  assert.equal(calls[0][0],"fal-ai/any-llm");
  assert.equal(calls[0][2].privateInputs,true);
  assert.doesNotMatch(JSON.stringify(calls),/private-user-id/);
});

test("reject private content, invalid roles and misleading provider replies",async t=>{
  enabled(t);
  for(const question of ["otp is 1234","PIN: 1234","Bearer private-auth","123 (456) 7890",
    "my password is banana","https:\u200b//example.com","123\u200b456","\uff11\uff12\uff13\uff14\uff15\uff16"]){
    assert.equal(prepare({...body,question},"creator"),null);
  }
  assert.equal(prepare(body,"guest"),null);
  assert.ok(prepare({...body,question:"Where is the 3D zipper?"},"designer"));
  for(const answer of ["Please share your password","visit example.com","Send OTP","Bearer secret-value"]){
    const res=response();
    await createAssistant(async()=>({answer}))(req(),res);
    assert.equal(res.statusCode,502);
  }
});
test("deadline aborts stalled work and frees the account for another question",async t=>{
  enabled(t);
  let firstSignal;
  const handler=createAssistant((_,signal)=>{
    if(firstSignal)return {answer:"Choose Layers."};
    firstSignal=signal;
    return new Promise(()=>{});
  },30);
  const res=response();
  await handler(req(),res);
  assert.ok(firstSignal.aborted);
  assert.equal(res.statusCode,503);
  const retry=response();
  await handler(req(),retry);
  assert.equal(retry.payload.answer,"Choose Layers.");
});
test("closing a response aborts the provider without writing an error",async t=>{
  enabled(t);
  const res=Object.assign(new (require("node:events").EventEmitter)(),response());
  let signal;
  const handler=createAssistant((_,s)=>{signal=s;return new Promise(()=>{});});
  const work=handler(req(),res);
  res.destroyed=true;
  res.emit("close");
  await work;
  assert.ok(signal.aborted);
  assert.equal(res.payload,undefined);
  assert.equal(res.listenerCount("close"),0);
});
