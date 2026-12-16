"use strict";

const { submitImage, getImageStatus } = require("./ai/falImageQueue");
const MODEL = "fal-ai/flux-pro/kontext";

function startSketchEdit({ sketchBuffer, instruction }) {
  return submitImage(MODEL, {
    image_url: `data:image/jpeg;base64,${sketchBuffer.toString("base64")}`,
    prompt: instruction,
    output_format: "png",
    num_images: 1,
  });
}

// Keep legacy single IDs and comma-separated sheets readable.
function sheetOf(token) {
  return token?.startsWith("{") ? JSON.parse(token) : null;
}

async function startSketchSheet(buffers, instruction, hash, previous) {
  if (buffers.length === 1) return startSketchEdit({ sketchBuffer: buffers[0], instruction });
  const results = await Promise.allSettled(buffers.map((sketchBuffer, i) =>
    previous?.ids[i] || startSketchEdit({ sketchBuffer, instruction })));
  // Timeouts may have reached the provider. Never retry them blindly.
  const ids = results.map(result => result.status === "fulfilled" ? result.value :
    ([400, 413, 422, 429].includes(result.reason?.status) ? null : "unknown"));
  return JSON.stringify({ v: 1, hash, ids, attempt: (previous?.attempt || 0) + 1 });
}

async function getSketchStatus(requestId) {
  const sheet = sheetOf(requestId);
  const ids = sheet?.ids || requestId.split(",");
  if (ids.length === 1) return getImageStatus(MODEL, requestId);
  const results = await Promise.all(ids.map(id =>
    !id || id === "unknown" ? {status:"failed"} : getImageStatus(MODEL, id)));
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

module.exports = { MODEL, startSketchEdit, startSketchSheet, getSketchStatus, sheetOf };
