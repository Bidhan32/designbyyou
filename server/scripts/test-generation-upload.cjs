const {test} = require("node:test");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const express = require("express");
const { normalizeImage, generationUpload, MAX_IMAGE_BYTES } = require("../middlewares/generationUpload");
const { isolatedServer } = require("./support/isolated-app.cjs");

test("costume view start passes a normalized upload to the generation controller", async t => {
  const nextHandler = (req, res, next) => next();
  const router = isolatedServer({ overrides: {
    "middlewares/authMiddleware.js": { protect: nextHandler, authorize: () => nextHandler, requireVerifiedEmail: nextHandler },
    "controllers/creators/creatorCostumeExtractorController.js": {
      createCostumeExtractionJob: nextHandler, getCostumeExtractionJob: nextHandler, getCostumeViewResult: nextHandler,
      startCostumeViewGeneration: (req, res) => res.type(req.file.mimetype).send(req.file.buffer),
    },
  } }).load("routes/creatorCostumeExtractorRoutes.js");
  const server = express().use(router).listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/jobs/${require("node:crypto").randomUUID()}/views/front/start`;
  const png = await sharp({ create: { width: 160, height: 160, channels: 3, background: "red" } }).png().toBuffer();
  const form = new FormData();
  form.append("image", new Blob([png], { type: "image/png" }), "front.png");
  const response = await fetch(url, { method: "POST", body: form });
  assert.equal(response.status, 200);
  assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).format, "webp");
});

test("generation accepts raster and vector inputs, uses a still frame and preserves transparency", async () => {
  const input = sharp({create:{width:160,height:140,channels:4,background:{r:15,g:30,b:45,alpha:0.5}}});
  for (const format of ["png","jpeg","webp","avif","gif","tiff"]) {
    const bytes = await input.clone().toFormat(format).toBuffer();
    const output = await sharp(await normalizeImage(bytes)).metadata();
    assert.equal(output.format,"webp");
    assert.equal(output.width,160);
    if(format==="png")assert.equal(output.hasAlpha,true);
  }
  const tiny=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="24"><circle cx="8" cy="8" r="8"/></svg>');
  assert.equal((await sharp(await normalizeImage(tiny)).metadata()).width,128);
});

test("private staging serializes raw conversions, preserves order and cleans up failures", async t=>{
  const storage=require("../middlewares/imageStorage");
  const fs=require("node:fs/promises");
  const { PassThrough, Readable }=require("node:stream");
  const os=require("node:os");
  const temp=await fs.mkdtemp(require("node:path").join(os.tmpdir(),"dby-upload-test-"));
  t.after(()=>fs.rm(temp,{recursive:true,force:true}));
  t.mock.method(os,"tmpdir",()=>temp);
  let active=0,peak=0;
  const engine=storage(async ({buffer})=>{
    active++;
    peak=Math.max(peak,active);
    try {
      await new Promise(resolve=>setTimeout(resolve,10));
      if(buffer.toString()==="invalid")throw new Error("invalid input");
      return {size:buffer.length};
    } finally {active--;}
  });
  const store=stream=>new Promise((resolve,reject)=>engine._handleFile({}, {stream}, (e,v)=>e?reject(e):resolve(v)));
  const inputs=["first","invalid","third","last"];
  const results=await Promise.allSettled(inputs.map(s=>store(Readable.from([Buffer.from(s)]))));
  assert.equal(peak,1);
  assert.deepEqual(results.map(r=>r.value?.size),[5,undefined,5,4]);
  const source=new PassThrough();
  const interrupted=store(source);
  source.write("partial");
  await new Promise(resolve=>setTimeout(resolve,30));
  source.destroy(new Error("interrupted"));
  await assert.rejects(interrupted,/interrupted/);
  assert.deepEqual(await fs.readdir(temp),[]);
});

test("five multipart sketches reach the controller in selection order only after validation",async t=>{
  const app=express();
  let submitted=0;
  app.post("/",generationUpload({files:5,fields:0,parts:6},"array","sketch",5),async(req,res)=>{
    submitted++;
    res.json(await Promise.all(req.files.map(async f=>(await sharp(f.buffer).metadata()).width)));
  });
  const server=app.listen(0,"127.0.0.1");
  await require("node:events").once(server,"listening");
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  const send=async widths=>{
    const form=new FormData();
    for(const width of widths){
      const bytes=width ? await sharp({create:{width,height:160,channels:4,background:"transparent"}}).png().toBuffer() : Buffer.from("invalid");
      form.append("sketch",new Blob([bytes],{type:"image/png"}),"sketch.png");
    }
    return fetch("http://127.0.0.1:"+server.address().port,{method:"POST",body:form});
  };
  assert.equal((await send([170,0,182])).status,400);
  const widths=[215,177,180,140,222];
  assert.deepEqual(await (await send(widths)).json(),widths);
  assert.equal(submitted,1);
});

test("multipart accepts exactly 20 MiB, rejects one byte more, and checks the contents", async t=>{
  const app=express();
  app.post("/",generationUpload({files:1,fields:0,parts:2},"single","image"),(req,res)=>res.type(req.file.mimetype).send(req.file.buffer));
  const server=app.listen(0,"127.0.0.1");
  await require("node:events").once(server,"listening");
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  const png=await sharp({create:{width:16,height:16,channels:3,background:"red"}}).png().toBuffer();
  async function upload(bytes){
    const form=new FormData();
    form.append("image",new Blob([bytes],{type:"application/octet-stream"}),"upload");
    return fetch("http://127.0.0.1:"+server.address().port,{method:"POST",body:form});
  }
  const bytes=Buffer.alloc(MAX_IMAGE_BYTES+1);
  png.copy(bytes);
  assert.equal((await upload(bytes.subarray(0,MAX_IMAGE_BYTES))).status,200);
  assert.equal((await upload(bytes)).status,413);
  assert.equal((await upload(Buffer.from("invalid image"))).status,400);
});
