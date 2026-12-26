"use strict";

const cloud = require("cloudinary").v2;
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");

async function discard(files) {
  // Only remove IDs returned by this request's storage adapter.
  const uploads = files.filter(file => file.designerUpload && file.filename);
  const results = await Promise.allSettled(uploads.map(async file => {
    const result = await cloud.uploader.destroy(file.filename, {
      type: file.privateGallery ? "authenticated" : "upload",
      resource_type: "image", invalidate: true,
    });
    if (!["ok", "not found"].includes(result?.result)) throw new Error("Delete failed");
  }));
  const failed = results.filter(result => result.status === "rejected").length;
  if (failed) console.warn("Designer gallery cleanup failed for %d images", failed);
}

const mime = { webp:"image/webp", jpg:"image/jpeg", jpeg:"image/jpeg", png:"image/png", avif:"image/avif" };

async function download(publicId, format, provider = cloud) {
  if (!Object.hasOwn(mime,format)) throw new Error("Unsupported gallery image");
  const url = provider.utils.private_download_url(publicId, format, {
    type: "authenticated", resource_type: "image", expires_at: Math.floor(Date.now()/1000)+60,
  });
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.body || response.headers.get("content-type")?.split(";")[0] !== mime[format]) {
    await response.body?.cancel();
    throw new Error("Private image unavailable");
  }
  return response;
}

async function serve(db, req, res) {
  res.set("Cache-Control", "private, no-store");
  const [id, format="webp"] = req.params.assetId.split(".");
  const owner = req.user?.id;
  if (!owner || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) {
    return res.sendStatus(404);
  }
  const publicId = "designbyyou_private_gallery/" + owner + "/" + id;
  try {
    const result = await db.query(
      `SELECT 1 FROM designs d JOIN design_images i ON i.design_id=d.id
       WHERE d.owner_id=$1 AND i.cloudinary_public_id=$2 AND i.image_url=$3
       AND d.source_type='upload' AND NOT d.is_public LIMIT 1`, [owner, publicId, "/api/v1/designer/gallery-images/"+req.params.assetId]);
    if (!result.rows.length) return res.sendStatus(404);
    const response = await download(publicId, format);
    res.type(mime[format]);
    await pipeline(Readable.fromWeb(response.body), res);
  } catch {
    if (!res.headersSent && !res.destroyed) return res.sendStatus(502);
    res.destroy();
  }
}

module.exports = { discard, serve, download, mime };
