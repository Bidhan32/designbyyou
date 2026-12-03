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
