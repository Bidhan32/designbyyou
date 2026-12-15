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
