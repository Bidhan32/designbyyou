"use strict";

const db = require("../config/db");
const { createHash } = require("node:crypto");
const { destroyResult } = require("./FashnCreatorTryOnService");

async function processNext() {
  const { rows: [asset] } = await db.query(`WITH due AS (
    SELECT public_id FROM public.tryon_asset_cleanup WHERE next_attempt_at <= now()
    ORDER BY next_attempt_at LIMIT 1 FOR UPDATE SKIP LOCKED
  ) UPDATE public.tryon_asset_cleanup q SET attempts = attempts + 1,
    next_attempt_at = now() + interval '5 minutes'
    FROM due WHERE q.public_id = due.public_id RETURNING q.public_id, q.attempts`);
  if (!asset) return;
  const params = [asset.public_id, asset.attempts];
  try {
    await destroyResult(asset.public_id);
  } catch (err) {
    console.warn("[CreatorTryOn] Storage cleanup pending", {
      assetRef: createHash("sha256").update(asset.public_id).digest("hex").slice(0, 16),
      attempt: asset.attempts, code: err.code || err.name, ...err.cleanupTrace,
    });
    const minutes = Math.min(360, 2 ** Math.min(asset.attempts, 9));
    await db.query(`UPDATE public.tryon_asset_cleanup SET next_attempt_at = now() + $3 * interval '1 minute'
      WHERE public_id=$1 AND attempts=$2`, [...params, minutes]);
    return;
  }
  await db.query("DELETE FROM public.tryon_asset_cleanup WHERE public_id=$1 AND attempts=$2", params);
}

let timer, running;
function startCleanup() {
  if (timer) return;
  timer = setInterval(() => {
    if (!running) running = processNext()
      .catch(err => console.error("[CreatorTryOn] Cleanup queue", err.code || err.name))
      .finally(() => { running = null; });
  }, 5000);
  timer.unref();
}
async function stopCleanup() {
  clearInterval(timer);
  timer = null;
  await running;
}
module.exports = { startCleanup, stopCleanup };
