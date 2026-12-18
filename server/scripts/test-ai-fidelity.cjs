"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const queuePath = require.resolve("../services/ai/falImageQueue");
const calls = [];
require.cache[queuePath] = {
  id: queuePath, filename: queuePath, loaded: true,
  exports: { submitImage: async (model, payload, options) => { calls.push({ model, payload, options }); return "test-request"; }, getImageStatus: async () => ({}) },
};
const multi = require("../services/FashnMultiViewService");
const costume = require("../services/FashnCostumeExtractorService");
const tryOn = require("../services/FashnCreatorTryOnService");
const sharp = require("sharp");

test("packshots insert only two billable views and restrict saved front reads to the creator",async t=>{
  const owner=crypto.randomUUID(),id=crypto.randomUUID();
  const path=require.resolve("../config/db");
  const queries=[],views=[];
  const db={
    connect:async()=>({release(){},query:async sql=>{
      queries.push(sql);
      if(sql.includes("COUNT(*)"))return {rows:[{n:0}]};
      if(sql.includes("RETURNING id"))return {rows:[{id}]};
      return {rows:[]};
    }}),
    query:async(sql,args)=>{
      if(sql.startsWith("SELECT * FROM public.creator_multi_view_jobs")){
        assert.match(sql,/creator_id=\$2/);
        return {rows:args[1]===owner?[{id,source_public_id:"source",subject_type:"garment"}]:[]};
      }
      return {rows:views.map(view=>({view,status:"processing"}))};
    }
  };
  const old=require.cache[path],env={...process.env};
  const controllerPath=require.resolve("../controllers/creators/creatorMultiViewController");
  t.after(()=>{
    delete require.cache[controllerPath];
    if(old)require.cache[path]=old;else delete require.cache[path];
    for(const name of ["MULTI_VIEW_ENABLED","FAL_KEY"]){
      if(env[name]===undefined)delete process.env[name];else process.env[name]=env[name];
    }
  });
  process.env.MULTI_VIEW_ENABLED="true";process.env.FAL_KEY="mock";
  require.cache[path]={id:path,filename:path,loaded:true,exports:db};
  const controller=require(controllerPath);
  t.mock.method(multi,"prepareUpload",async file=>file);
  t.mock.method(multi,"saveImage",async()=> "source");
  t.mock.method(multi,"signedUrls",key=>({image_url:key}));
  t.mock.method(multi,"startView",async options=>{views.push(options.view);return "mock";});
  const read=t.mock.method(multi,"readStoredImage",async()=>Buffer.from("owned"));
  const req={user:{id:owner,role:"creator"},files:{source_image:[Buffer.from("front")]},
    body:{consent:"true",subject_type:"packshot"},params:{jobId:id},query:{asset:"front"}};
  const res={status(code){this.code=code;return this;},json(data){this.body=data;},set(){return this;},type(){return this;},send(data){this.bytes=data;}};
  await controller.start(req,res);
  assert.equal(res.code,202);
  assert.deepEqual(views,["side","back"]);
  assert.doesNotMatch(queries.find(q=>q.includes("INSERT INTO public.creator_multi_view_images")),/front/);
  assert.equal(res.body.data.front_generated,false);
  await controller.status({...req,user:{...req.user,id:crypto.randomUUID()}},res);
  assert.equal(res.code,404);assert.equal(read.mock.callCount(),0);
  await controller.status(req,res);
  assert.deepEqual(read.mock.calls[0].arguments,["source",owner,id,"source"]);
  assert.equal(res.bytes.toString(),"owned");
});

test("approved front and optional rear guide keep the same order in both requested angles",async()=>{
  calls.length=0;
  for(const view of ["side","back"]){
    await multi.startView({renderModel:multi.FAL_MODEL,sourceBuffer:Buffer.from("approved"),
      contextBuffer:Buffer.from("rear"),view,subjectType:"garment",generationMode:"quality",seed:42});
    const {payload}=calls.at(-1);
    assert.deepEqual(payload.image_urls.map(url=>Buffer.from(url.split(",")[1],"base64").toString()),["approved","rear"]);
    assert.match(payload.prompt,/Image 2 is the back reference/);
    assert.match(payload.prompt,/Do not copy front-only/);
    assert.equal(payload.seed,42);
  }
});

test("try-on sends repeatable high-fidelity settings with private inputs", async () => {
  calls.length = 0;
  await tryOn.startPrediction({personDataUri:"person",garmentDataUri:"garment",category:"tops",mode:"quality",garmentPhotoType:"flat-lay"});
  assert.equal(calls.length, 1);
  const { model, payload, options } = calls[0];
  assert.equal(model, "fal-ai/fashn/tryon/v1.6");
  assert.equal(payload.model_image, "person");
  assert.equal(payload.garment_image, "garment");
  assert.equal(payload.mode, "quality");
  assert.equal(payload.category, "tops");
  assert.equal(payload.garment_photo_type, "flat-lay");
  assert.equal(payload.seed, 42);
  assert.equal(payload.output_format, "png");
  assert.equal(payload.num_samples, 1);
  assert.equal(payload.enable_safety_checker, true);
  assert.equal(options.privateInputs, true);
});

test("multi-view requests support trousers and preserve the original print", async () => {
  calls.length = 0;
  for (const view of ["front", "side", "back"]) {
    await multi.startView({ renderModel: multi.FAL_MODEL, sourceBuffer: Buffer.from("example"), view,
      subjectType: "garment", keepBackground: false, instruction: "black trousers", generationMode: "balanced", seed: 42 });
  }
  assert.equal(calls.length, 3);
  for (const { payload } of calls) {
    assert.match(payload.prompt, /existing pattern or solid color/i);
    assert.doesNotMatch(payload.prompt, /color, check pattern|no[^.]*trousers|both sleeves, full hem, collar/i);
    assert.match(payload.prompt, /black trousers/i);
    assert.equal(payload.image_urls.length, 1);
  }
});

test("costume prompts preserve source details across requested views", () => {
  for (const view of ["front", "back", "left", "right"]) {
    const prompt = costume.buildCostumePrompt(view);
    assert.match(prompt, /existing pattern or solid color/i);
    assert.match(prompt, /infer hidden areas conservatively/i);
    assert.match(prompt, new RegExp(view, "i"));
  }
});

test("try-on image preparation preserves the aspect ratio and rejects tiny images", async () => {
  const source = await sharp({ create: { width: 640, height: 800, channels: 3, background: "#264477" } }).composite([{input:{create:{width:260,height:470,channels:3,background:"white"}}}]).png().toBuffer();
  const output = await tryOn.prepareImage({ buffer: source, mimetype: "image/png" }, "garment");
  assert.match(output, /^data:image\/jpeg;base64,/);
  const metadata = await sharp(Buffer.from(output.split(",")[1], "base64")).metadata();
  assert.equal(metadata.width, 640);
  assert.equal(metadata.height, 800);
  const small = await sharp({ create: { width: 64, height: 64, channels: 3, background: "red" } }).png().toBuffer();
  await assert.rejects(tryOn.prepareImage({ buffer: small, mimetype: "image/png" }, "garment"));
});

test("blank, transparent and extremely cropped inputs are rejected before generation",async()=>{
  for(const [width,height,background] of [[480,600,"white"],[500,800,"transparent"],[150,1400,"red"]]){
    const buffer=await sharp({create:{width,height,channels:4,background}}).png().toBuffer();
    await assert.rejects(tryOn.prepareImage({buffer,mimetype:"image/png"},"person"),{code:"INVALID_IMAGE"});
    if(height===600)await assert.rejects(tryOn.savePrivateResult("data:image/png;base64,"+buffer.toString("base64"),"creator","job"),/contrast/);
  }
});
