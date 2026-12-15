"use strict";

/**
 * Standalone Creator Virtual Try-On, separate from booking virtual try-on.
 * Sensitive source photos stay in memory and are sent to the provider as data URIs.
 * Only generated JPEG results are saved, as authenticated Cloudinary assets.
 */
const sharp = require("sharp");
const cloudinary = require("cloudinary").v2;

const falTryOn = require("./ai/falTryOn");
const BASE = "https://api.fashn.ai/v1";
const MAX_SOURCE = 20 * 1024 * 1024;
const MAX_OUTPUT = 16 * 1024 * 1024;
const FORMATS = new Set(["jpeg", "png", "webp"]);
const MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

class TryOnServiceError extends Error {
  constructor(message, status = 502, code = "TRYON_PROVIDER_ERROR") {
    super(message);
    this.name = "TryOnServiceError";
    this.status = status;
    this.code = code;
  }
}

function getApiKey() {
  const key = String(process.env.FASHN_API_KEY || "").trim();
  if (!key) throw new TryOnServiceError("FASHN_API_KEY not configured.", 503, "PROVIDER_NOT_CONFIGURED");
  return key;
}

async function fetchJson(path, options = {}, maxBytes = 30 * 1024 * 1024) {
  let response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method: options.method || "GET",
      redirect: "error",
      signal: AbortSignal.timeout(40000),
      headers: {
        Authorization: `Bearer ${getApiKey()}`,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch (err) {
    if (err instanceof TryOnServiceError) throw err;
    throw new TryOnServiceError("FASHN did not respond in time.", 503, "PROVIDER_UNREACHABLE");
  }
  const advertised = Number(response.headers.get("content-length") || 0);
  if ([401, 402, 403].includes(response.status)) {
    await response.body?.cancel();
    console.warn("[FASHN] Access denied", { status: response.status });
    throw new TryOnServiceError("The fitting provider is temporarily unavailable.", 503, "PROVIDER_ACCESS_DENIED");
  }
  if (advertised > maxBytes) throw new TryOnServiceError("FASHN response is too large.");
  if (!response.body) throw new TryOnServiceError("FASHN returned an empty response.");
  const reader = response.body.getReader();
  const parts = [];
  let count = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      count += value.byteLength;
      if (count > maxBytes) {
        await reader.cancel();
        throw new TryOnServiceError("FASHN response exceeds the permitted size.");
      }
      parts.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  let data;
  try { data = JSON.parse(Buffer.concat(parts).toString("utf8")); }
  catch { throw new TryOnServiceError("FASHN returned invalid JSON."); }
  if (!response.ok) {
    const status = response.status === 429 ? 429 : (response.status === 401 || response.status === 403 ? 503 : 502);
    const providerCode = typeof data?.error === "string" ? data.error : data?.error?.name;
    console.error("[CreatorTryOn] Provider rejected request:", { httpStatus: response.status, providerCode });
    throw new TryOnServiceError("FASHN rejected the generation request.", status, "PROVIDER_REJECTED");
  }
  return { data, credits: Number(response.headers.get("x-fashn-credits-used")) || null };
}

// Inspect a small decoded copy. Do not confuse solid-colour clothes with blank
// images: a visible outline or a contrasting edge is enough to pass.
async function checkContent(image,kind) {
  const pixels=await image.clone().resize({width:160,height:160,fit:"inside",withoutEnlargement:true})
    .toColourspace("srgb").removeAlpha().raw().toBuffer();
  const min=[255,255,255],max=[0,0,0];
  for(let i=0;i<pixels.length;i++){
    const c=i%3;
    min[c]=Math.min(min[c],pixels[i]);max[c]=Math.max(max[c],pixels[i]);
    if(max[c]-min[c]>=12)return;
  }
  throw new TryOnServiceError("The "+kind+" image appears blank or has too little contrast. Choose a clearer photo.",400,"INVALID_IMAGE");
}

async function prepareImage(file, kind, weekly = false) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length < 32 || file.buffer.length > MAX_SOURCE || !MIME.has(file.mimetype)) {
    throw new TryOnServiceError(`Upload a valid JPG, PNG or WebP ${kind} image (20 MB maximum).`, 400, "INVALID_IMAGE");
  }
  try {
    const image = sharp(file.buffer, { limitInputPixels: 32_000_000, failOn: "error" });
    const meta = await image.metadata();
    if (!FORMATS.has(meta.format) || !meta.width || !meta.height || meta.width < 128 || meta.height < 128 || meta.width > 9000 || meta.height > 9000) {
      throw new Error("Invalid image metadata");
    }
    const ratio=Math.max(meta.width/meta.height,meta.height/meta.width);
    if(ratio>5)throw new TryOnServiceError("Choose a less tightly cropped "+kind+" photo.",400,"INVALID_IMAGE");
    await checkContent(image.clone().flatten({background:"#ffffff"}),kind);
    const normalized = image.rotate().flatten({ background: "#ffffff" })
      .resize({ width: 1280, height: 1600, fit: "inside", withoutEnlargement: true });
    let processed = await normalized.clone().jpeg({ quality: 95, chromaSubsampling: "4:4:4", mozjpeg: !weekly }).toBuffer();
    if (processed.length > 5 * 1024 * 1024) {
      processed = await normalized.clone().jpeg({ quality: 83, mozjpeg: true }).toBuffer();
    }
    if (processed.length > 5 * 1024 * 1024) {
      throw new Error("Image too large after optimization");
    }
    return `data:image/jpeg;base64,${processed.toString("base64")}`;
  } catch (error) {
    if(error instanceof TryOnServiceError)throw error;
    throw new TryOnServiceError(`Could not process the ${kind} image.`, 400, "INVALID_IMAGE");
  }
}

async function startPrediction({ personDataUri, garmentDataUri, category, mode, garmentPhotoType }) {
  return falTryOn.startPrediction({ personImage: personDataUri, garmentImage: garmentDataUri, category, mode, garmentPhotoType });
}

async function startRunwayPrediction(input) {
  try {
    return { provider: "fal", model: falTryOn.FAL_MODEL, id: await startPrediction(input) };
  } catch (error) {
    if ([401, 402, 403].includes(error.status)) {
      console.warn("[Runway] fal denied try-on submission", { status: error.status });
      throw new TryOnServiceError("Runway fitting is temporarily unavailable.", 503, "PROVIDER_ACCESS_DENIED");
    }
    throw error;
  }
}


async function getPrediction(predictionId, provider) {
  if (typeof predictionId !== "string" || !/^[a-zA-Z0-9-]{8,150}$/.test(predictionId)) {
    throw new TryOnServiceError("Invalid prediction ID.", 400);
  }
  if (provider === "fal") {
    const data = await falTryOn.getPredictionStatus(predictionId);
    return { data, credits: null };
  }
  if (provider !== "fashn") throw new TryOnServiceError("Unknown try-on provider.");
  return fetchJson(`/status/${encodeURIComponent(predictionId)}`);
}

function decodeOutput(output) {
  if (typeof output !== "string" || output.length > Math.ceil(MAX_OUTPUT * 4 / 3) + 100) {
    throw new TryOnServiceError("FASHN returned an invalid output image.");
  }
  const match = /^(?:data:image\/(jpeg|jpg|png|webp);base64,)?([A-Za-z0-9+/]+={0,2})$/i.exec(output);
  if (!match) throw new TryOnServiceError("FASHN output is not a supported base64 image.");
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length < 64 || buffer.length > MAX_OUTPUT) throw new TryOnServiceError("FASHN output size is invalid.");
  const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const png = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp = buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  const format = jpeg ? "jpeg" : png ? "png" : webp ? "webp" : null;
  if (!format || (match[1] && match[1].toLowerCase().replace("jpg", "jpeg") !== format)) {
    throw new TryOnServiceError("FASHN output image signature is invalid.");
  }
  return buffer;
}

async function savePrivateResult(outputDataUri, creatorId, jobId, weekly = false) {
  const buffer = decodeOutput(outputDataUri);
  const result=sharp(buffer,{limitInputPixels:32_000_000,failOn:"error"}).rotate().flatten({background:"#ffffff"});
  const {width,height}=await result.metadata();
  if(!width || !height || Math.min(width,height)<128)throw new TryOnServiceError("Invalid result dimensions.");
  await checkContent(result,"generated fitting");
  const jpeg = await result.jpeg({ quality: 95, chromaSubsampling: "4:4:4", mozjpeg: !weekly }).toBuffer();
  return new Promise((resolve, reject) => {
    const uploader = cloudinary.uploader.upload_stream({
      // The callback settles our promise. Disable the SDK's second rejection path.
      disable_promises: true,
      resource_type: "image",
      type: "authenticated",
      folder: "designbyyou_ai/creator_virtual_tryon",
      public_id: `${creatorId}_${jobId}${weekly ? "_fitting" : ""}`,
      overwrite: false,
      format: "jpg",
    }, (err, result) => {
      if (err || !result?.public_id) {
        const failure = new TryOnServiceError("Could not save the generated image securely.", 503, "STORAGE_FAILED");
        failure.httpStatus = Number(err?.http_code) || undefined;
        reject(failure);
      } else {
        resolve(result.public_id);
      }
    });
    uploader.on("error", () => reject(new TryOnServiceError("Cloudinary upload stream failed.", 503, "STORAGE_FAILED")));
    uploader.end(jpeg);
  });
}

function signedResultUrls(publicId) {
  if (!publicId) return { image_url: null, download_url: null };
  // Short-lived URLs allow viewing without exposing public Cloudinary assets.
  const options = {
    resource_type: "image",
    type: "authenticated",
    expires_at: Math.floor(Date.now() / 1000) + 900,
  };
  return {
    image_url: cloudinary.utils.private_download_url(publicId, publicId.endsWith("_cutout") ? "webp" : "jpg", options),
    download_url: cloudinary.utils.private_download_url(publicId, publicId.endsWith("_cutout") ? "webp" : "jpg", { ...options, attachment: true }),
  };
}

async function destroyResult(publicId) {
  const folders = ["designbyyou_ai/creator_virtual_tryon/", "designbyyou_ai/creator_multi_view/", "designbyyou_runway/"];
  if (typeof publicId !== "string" || !folders.some(folder => publicId.startsWith(folder))) {
    throw new TryOnServiceError("Invalid stored image identifier.", 400);
  }
  // Results are served through private_download_url. Only the authenticated asset needs deleting.
  const options = { resource_type: "image", type: "authenticated", invalidate: true };
  const httpStatus = err => Number(err?.error?.http_code ?? err?.http_code);
  const trace = {};
  // Record short provider status labels only. SDK errors can contain request credentials.
  const label = value => typeof value === "string" && /^[a-z_ -]{1,32}$/i.test(value)
    ? value : value == null ? "missing" : "unrecognized";
  try {
    const result = await cloudinary.uploader.destroy(publicId, options);
    trace.destroy = label(result?.result);
    if (["ok", "not found"].includes(result?.result)) return;
  } catch (err) {
    trace.destroyHttp = httpStatus(err) || null;
    if (trace.destroyHttp !== 403) {
      throw Object.assign(new TryOnServiceError("Storage deletion failed.", 503, "STORAGE_DESTROY_FAILED"), { cleanupTrace: trace });
    }
  }

  try {
    trace.stage = "admin_delete";
    const response = await cloudinary.api.delete_resources([publicId], options);
    trace.adminDelete = label(response?.deleted?.[publicId]);
    trace.partial = response?.partial === true;
    if (["deleted", "not_found", "not found"].includes(response?.deleted?.[publicId])) return;
    // An ambiguous delete response isn't proof of removal. Check the exact private asset.
    try {
      trace.stage = "lookup";
      const resource = await cloudinary.api.resource(publicId, options);
      trace.lookup = resource?.public_id === publicId ? "matched" : "unconfirmed";
    } catch (lookupError) {
      if (httpStatus(lookupError) === 404) return;
      throw lookupError;
    }
    throw new TryOnServiceError("Storage cleanup is pending.", 503,
      trace.lookup === "matched" ? "STORAGE_ASSET_STILL_PRESENT" : "STORAGE_LOOKUP_UNCONFIRMED");
  } catch (err) {
    trace.httpStatus = httpStatus(err) || null;
    const failure = err instanceof TryOnServiceError ? err : new TryOnServiceError("Storage cleanup is pending.", 503,
      [401, 403].includes(trace.httpStatus) ? "STORAGE_DELETE_FORBIDDEN" : "STORAGE_CLEANUP_FAILED");
    throw Object.assign(failure, { cleanupTrace: trace });
  }
}

module.exports = {
  FAL_MODEL: falTryOn.FAL_MODEL,
  TryOnServiceError,
  prepareImage,
  startPrediction,
  startRunwayPrediction,
  getPrediction,
  savePrivateResult,
  signedResultUrls,
  destroyResult,
};
