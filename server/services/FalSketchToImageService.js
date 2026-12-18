"use strict";

const { submitImage, getImageStatus } = require("./ai/falImageQueue");
const LEGACY = "fal-ai/flux-pro/kontext";
const MODEL = "fal-ai/nano-banana-2/edit";
const { describeSketch, frameSketch } = require("./sketchDetails");

async function startSketchEdit({ sketchBuffer, instruction, model = MODEL }) {
  const reference = "data:image/jpeg;base64," + sketchBuffer.toString("base64");
  return submitImage(model, {
    ...(model === LEGACY ? {image_url: reference} : {image_urls:[reference], resolution:"1K", aspect_ratio:"auto", limit_generations:true}),
    prompt: instruction,
    output_format: "png",
    num_images: 1,
  });
}

// Keep legacy single IDs and comma-separated sheets readable.
function sheetOf(token) {
  return token?.startsWith("{") ? JSON.parse(token) : null;
}

async function startSketchSheet(buffers, instruction, hash, previous, modelName = MODEL) {
  const model = previous?.v === 1 || modelName === LEGACY ? LEGACY : MODEL;
  if(model===MODEL) buffers=await Promise.all(buffers.map((buffer,i)=>
    previous?.ids[i] ? buffer : frameSketch(buffer).catch(()=>buffer)));
  const directions = await Promise.all(buffers.map(async (buffer,i)=>{
    if(previous?.ids[i]) return "";
    const detail=await describeSketch(buffer).catch(()=>"");
    return [detail,instruction].filter(Boolean).join(" ");
  }));
  if (buffers.length === 1) return startSketchEdit({ sketchBuffer: buffers[0], instruction: directions[0], model });
  const results = await Promise.allSettled(buffers.map((sketchBuffer, i) =>
    previous?.ids[i] || startSketchEdit({ sketchBuffer, instruction:directions[i], model })));
  // Timeouts may have reached the provider. Never retry them blindly.
  const ids = results.map(result => result.status === "fulfilled" ? result.value :
    ([400, 413, 422, 429].includes(result.reason?.status) ? null : "unknown"));
  return JSON.stringify({ v: model === LEGACY ? 1 : 2, hash, ids, attempt: (previous?.attempt || 0) + 1 });
}

async function getSketchStatus(requestId, modelName) {
  const sheet = sheetOf(requestId);
  const ids = sheet?.ids || requestId.split(",");
  const model = sheet ? (sheet.v === 2 ? MODEL : LEGACY) : (modelName === MODEL ? MODEL : LEGACY);
  if (ids.length === 1) return getImageStatus(model, ids[0]);
  const results = await Promise.all(ids.map(id =>
    !id || id === "unknown" ? {status:"failed"} : getImageStatus(model, id)));
  // Wait for all accepted renders so one retry covers every failed slot.
  if (results.some(r => !["completed","failed"].includes(r.status))) return { status: "processing" };
  const remaining = results.map((result,i) => {
    if (ids[i] === "unknown") return "unknown";
    return result.status === "completed" && result.output?.[0] ? ids[i] : null;
  });
  if (remaining.includes(null) || remaining.includes("unknown")) {
    return { status:"failed", token: sheet ? JSON.stringify({...sheet, ids:remaining}) : requestId,
      error: { message: remaining.includes("unknown")
        ? "A submission could not be confirmed. Check with support before starting another render."
        : "Some sketches could not be rendered." } };
  }
  return { status: "completed", output: results.map(r => r.output[0]), credits: null };
}

module.exports = { MODEL, LEGACY, startSketchEdit, startSketchSheet, getSketchStatus, sheetOf };
