"use strict";

/** Shared creator job lifecycle for standalone, booking and runway fittings. */
const crypto = require("crypto");
const db = require("../../config/db");
const tryOn = require("../../services/FashnCreatorTryOnService");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CATEGORIES = new Set(["auto", "tops", "bottoms", "one-pieces"]);
const MODES = new Set(["performance", "balanced", "quality"]);
const PHOTO_TYPES = new Set(["auto", "flat-lay", "model"]);
const FIELDS = `id,weekly_runway,category,mode,garment_photo_type,status,output_public_id,
  credits_used,error_message,created_at,updated_at,completed_at`;

function error(res, status, code, message) {
  return res.status(status).json({ status: "error", code, message });
}
function creatorId(req) {
  const id = String(req.user?.id || "");
  return req.user?.role === "creator" && UUID.test(id) ? id : null;
}
// Terminal status transitions run the existing database credit-release triggers.
// Match the current state and age in the UPDATE so a late poll cannot undo a save.
async function expireStale(client,owner=null){
  return client.query(`UPDATE public.creator_virtual_tryon_jobs SET status='failed',
    error_message=CASE WHEN status='saving' THEN 'Result saving timed out.'
      ELSE 'The fitting timed out. Reserved credits have been released.' END,
    updated_at=now(),poll_after=NULL
    WHERE ($1::uuid IS NULL OR creator_id=$1) AND (
      (status='submitting' AND updated_at<now()-interval '3 minutes') OR
      (status='processing' AND updated_at<now()-interval '30 minutes') OR
      (status='saving' AND updated_at<now()-interval '5 minutes')
    ) RETURNING id`,[owner]);
}
exports.expireStale=()=>expireStale(db);

async function allowance(id){
  const {rows:[usage]}=await db.query(`SELECT count(*)::int AS used,
    min(created_at)+interval '24 hours' AS next_at,now() AS server_time
    FROM public.ai_image_reservations WHERE creator_id=$1
    AND tool='creator_virtual_tryon_jobs' AND NOT booking_fitting AND status<>'failed'
    AND created_at>now()-interval '24 hours'`,[id]);
  return {limit:7,remaining:Math.max(0,7-usage.used),next_at:usage.next_at,server_time:usage.server_time};
}

function limitError(res){
  return error(res,429,"DAILY_LIMIT_REACHED","You have used all 7 standalone try-ons in the last 24 hours. Each slot reopens 24 hours after generation.");
}
const saveFailures = new Set(["Generated image could not be saved.", "Result saving timed out."]);
function canRetrySave(job) {
  return !job.weekly_runway && job.status === "failed" && saveFailures.has(job.error_message);
}
function safeJob(row) {
  return {
    id: row.id,
    category: row.category,
    mode: row.mode,
    garment_photo_type: row.garment_photo_type,
    status: row.status,
    credits_used: row.credits_used,
    can_retry_save: canRetrySave(row),
    error_message: row.status === "failed" ? row.error_message : null,
    ...tryOn.signedResultUrls(row.status === "completed" ? row.output_public_id : null),
    created_at: row.created_at,
    updated_at: row.updated_at,
    completed_at: row.completed_at,
  };
}

exports.start = async (req, res) => {
  const id = creatorId(req);
  if (!id) return error(res, 403, "CREATOR_REQUIRED", "A signed-in Creator account is required.");
  if ((process.env.CREATOR_TRYON_ENABLED ?? process.env.FASHN_CREATOR_TRYON_ENABLED) !== "true") {
    return error(res, 503, "TOOL_NOT_ENABLED", "Creator Virtual Try-On is not enabled on this server yet.");
  }
  const booking = req.bookingFitting;
  const body = req.body || {};
  if (Object.keys(body).some(key => !["category", "mode", "garment_photo_type", "request_key", "consent", "action"].includes(key))) {
    return error(res, 400, "UNKNOWN_INPUT", "Unsupported Virtual Try-On setting.");
  }
  if (body.action !== "try_on" && body.consent !== "true") {
    return error(res, 400, "ACTION_REQUIRED", "Select Generate try-on to submit your images.");
  }
  const category = body.category || "auto";
  const mode = body.mode || "quality";
  const garmentPhotoType = body.garment_photo_type || "auto";
  if (!CATEGORIES.has(category) || !MODES.has(mode) || !PHOTO_TYPES.has(garmentPhotoType)) {
    return error(res, 400, "INVALID_SETTINGS", "Unsupported category, mode, or garment photo type.");
  }
  const requestKey = body.request_key || crypto.randomUUID();
  if (typeof requestKey !== "string" || !UUID.test(requestKey)) {
    return error(res, 400, "INVALID_REQUEST_KEY", "request_key must be a valid UUID.");
  }
  const weekly = req.weeklyRunway === true;
  if (!process.env.FAL_KEY?.trim()) {
    return error(res, 503, "PROVIDER_NOT_CONFIGURED", "Creator Try-On is temporarily unavailable.");
  }
  const personFile = req.files?.person_image?.[0];
  const garmentFile = req.files?.garment_image?.[0];
  if (!personFile || (!booking && !garmentFile)) {
    return error(res, 400, "IMAGES_REQUIRED", "Upload one person photo and one garment photo.");
  }

  let personDataUri, garmentDataUri;
  try {
    [personDataUri, garmentDataUri] = await Promise.all([
      tryOn.prepareImage(personFile, "person", weekly),
      booking ? booking.url : tryOn.prepareImage(garmentFile, "garment", weekly),
    ]);
  } catch (err) {
    return error(res, err.status || 400, err.code || "INVALID_IMAGES", err.message);
  }
  // Uploaded buffers are not persisted or written to Cloudinary.
  let client, job, txOpen = false, reused = false;
  try {
    client = await db.connect();
    await client.query("BEGIN"); txOpen = true;
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`creator_tryon_${id}`]);
    const old = await client.query(`SELECT ${FIELDS},booking_id,booking_phase,booking_source_hash FROM public.creator_virtual_tryon_jobs WHERE creator_id=$1 AND request_key=$2`, [id, requestKey]);
    if (old.rows.length) {
      job = old.rows[0];
      if (Boolean(job.weekly_runway)!==weekly || (job.booking_id || null)!==(booking?.id || null)
          || job.booking_phase!==(booking?.phase ?? null) || job.booking_source_hash!==(booking?.hash ?? null)) {
        await client.query("ROLLBACK"); txOpen=false;
        return error(res,409,"REQUEST_CONFLICT","This request belongs to a different fitting.");
      }
      reused = true;
    } else {
      await expireStale(client,id);
      const active = await client.query(`SELECT id FROM public.creator_virtual_tryon_jobs WHERE creator_id=$1 AND status IN ('submitting','processing','saving') LIMIT 1`, [id]);
      if (active.rowCount) {
        await client.query("ROLLBACK"); txOpen = false;
        if (req.weeklyRunway) return res.status(202).json({active_job_id:active.rows[0].id});
        return error(res, 429, "ACTIVE_JOB_EXISTS", "Wait for your active Virtual Try-On to finish.");
      }
      const inserted = await client.query(`INSERT INTO public.creator_virtual_tryon_jobs (creator_id,request_key,category,mode,garment_photo_type,provider,model_name,weekly_runway,booking_id,booking_phase,booking_source_hash,poll_after)
        VALUES ($1,$2,$3,$4,$5,'fal',$6,$7,$8,$9,$10,now()+interval '10 seconds') RETURNING ${FIELDS}`, [id, requestKey, category, mode, garmentPhotoType, tryOn.FAL_MODEL,weekly,booking?.id,booking?.phase,booking?.hash]);
      job = inserted.rows[0];
      if (weekly) await client.query("SELECT reserve_runway_fitting($1,$2,$3)", [id,job.id,req.runwayPaidConfirmed === true]);
    }
    await client.query("COMMIT"); txOpen = false;
  } catch (err) {
    if (txOpen && client) await client.query("ROLLBACK").catch(() => {});
    console.error("[CreatorTryOn] Database submission:", err.code || err.message);
    if (err.code === "DB405") return error(res, 409, "RUNWAY_CONFIRM_COST", err.message);
    if (err.code === "DB429") return limitError(res);
    if (err.code === "DB402") return error(res, 402, "INSUFFICIENT_AI_CREDITS", err.message);
    return error(res, 500, "DATABASE_ERROR", "Could not prepare the Virtual Try-On request.");
  } finally { client?.release(); }
  if (reused) return res.status(200).json({ status: "success", reused: true, data: safeJob(job) });

  try {
    const input = { personDataUri, garmentDataUri, category, mode, garmentPhotoType };
    const prediction = weekly ? await tryOn.startRunwayPrediction(input)
      : { provider: "fal", model: tryOn.FAL_MODEL, id: await tryOn.startPrediction(input) };
    const result = await db.query(`UPDATE public.creator_virtual_tryon_jobs SET provider_prediction_id=$1,provider=$4,model_name=$5,status='processing',updated_at=NOW()
      WHERE id=$2 AND creator_id=$3 AND status='submitting' RETURNING ${FIELDS}`, [prediction.id, job.id, id, prediction.provider, prediction.model]);
    if(!result.rowCount)return error(res,409,"JOB_CHANGED","Refresh your fitting history.");
    return res.status(202).json({ status: "success", data: safeJob(result.rows[0]) });
  } catch (err) {
    console.error("[CreatorTryOn] Submission failed:", { code: err.code, status: err.status });
    const denied = weekly && err.code === "PROVIDER_ACCESS_DENIED";
    const message = denied ? "Runway fitting is temporarily unavailable. No AI credits are required." : "Submission could not be confirmed. Check provider usage before retrying.";
    await db.query(`UPDATE public.creator_virtual_tryon_jobs SET status='failed',error_message=$3,updated_at=NOW()
      WHERE id=$1 AND creator_id=$2 AND status='submitting'`, [job.id, id, message]).catch(() => {});
    if (denied) return error(res, 503, err.code, message);
    return error(res, err.status === 429 ? 429 : 502, "TRYON_SUBMISSION_FAILED", "Virtual Try-On could not be started. Check server logs.");
  }
};

exports.history = async (req, res) => {
  const id = creatorId(req);
  if (!id) return error(res, 403, "CREATOR_REQUIRED", "A Creator account is required.");
  try {
    await expireStale(db,id);
    const result = await db.query(`SELECT ${FIELDS} FROM public.creator_virtual_tryon_jobs WHERE creator_id=$1 ORDER BY created_at DESC LIMIT 30`, [id]);
    return res.json({ status: "success", data: result.rows.map(safeJob), allowance: await allowance(id) });
  } catch (err) {
    console.error("[CreatorTryOn] History:", err.code || err.message);
    return error(res, 500, "HISTORY_FAILED", "Could not load your Virtual Try-On history.");
  }
};

async function checkResult(req, res, retrySave) {
  const id = creatorId(req), jobId = req.params.jobId;
  if (!id) return error(res, 403, "CREATOR_REQUIRED", "A Creator account is required.");
  if (!UUID.test(String(jobId || ""))) return error(res, 400, "INVALID_JOB_ID", "Invalid generation ID.");
  try {
    const result = await db.query(`SELECT * FROM public.creator_virtual_tryon_jobs WHERE id=$1 AND creator_id=$2`, [jobId, id]);
    if (!result.rows.length) return error(res, 404, "JOB_NOT_FOUND", "Generation not found.");
    let job = result.rows[0];

    if (["submitting","processing","saving"].includes(job.status) &&
        Date.now()-new Date(job.updated_at).getTime()>=180000) {
      const expired=await expireStale(db,id);
      if(expired.rows.some(row=>row.id===jobId)){
        const latest=await db.query("SELECT * FROM public.creator_virtual_tryon_jobs WHERE id=$1 AND creator_id=$2",[jobId,id]);
        if(!latest.rowCount)return error(res,404,"JOB_NOT_FOUND","Generation not found.");
        return res.json({status:"success",data:safeJob(latest.rows[0])});
      }
    }
    const retrying = retrySave && canRetrySave(job) && Boolean(job.provider_prediction_id);
    if (job.status !== "processing" && !retrying) {
      return res.json({ status: "success", data: safeJob(job) });
    }
    const { data, credits: providerCredits } = await tryOn.getPrediction(job.provider_prediction_id, job.provider);
    const credits = job.weekly_runway ? 0 : providerCredits;
    if (retrying && data.status !== "completed") {
      return error(res, 409, "RESULT_UNAVAILABLE", "The provider no longer has a completed result available to save.");
    }
    if (data.status === "failed") {
      const failed = await db.query(`UPDATE public.creator_virtual_tryon_jobs SET status='failed',error_message='The try-on generation failed.',credits_used=$1,updated_at=NOW()
        WHERE id=$2 AND creator_id=$3 AND status='processing' RETURNING *`, [credits, jobId, id]);
      return res.json({ status: "success", data: safeJob(failed.rows[0] || job) });
    }
    if (data.status !== "completed") {
      if (!["starting", "in_queue", "processing"].includes(data.status)) {
        console.error("[CreatorTryOn] Unexpected provider status:", String(data.status).slice(0, 40));
      }
      return res.json({ status: "success", data: safeJob(job) });
    }

    const claimed = await db.query(`UPDATE public.creator_virtual_tryon_jobs SET status='saving',updated_at=NOW(),poll_after=NOW()+interval '5 minutes'
      WHERE id=$1 AND creator_id=$2 AND status=$3 RETURNING *`, [jobId, id, job.status]);
    if (!claimed.rows.length) {
      const latest = await db.query(`SELECT * FROM public.creator_virtual_tryon_jobs WHERE id=$1 AND creator_id=$2`, [jobId, id]);
      return res.json({ status: "success", data: safeJob(latest.rows[0]) });
    }
    job = claimed.rows[0];
    let stage = "image upload";
    try {
      const base64Output = Array.isArray(data.output) ? data.output[0] : null;
      const publicId = await tryOn.savePrivateResult(base64Output, id, jobId, job.weekly_runway);
      stage = "database update";
      const saved = await db.query(`UPDATE public.creator_virtual_tryon_jobs SET output_public_id=$1,status='completed',credits_used=$2,completed_at=NOW(),updated_at=NOW()
        WHERE id=$3 AND creator_id=$4 AND status='saving' RETURNING *`, [publicId, credits, jobId, id]);
      if (!saved.rows.length) {
        // A concurrent recovery may own the same deterministic asset.
        return error(res, 409, "STATE_CHANGED", "Generation status changed while saving. Refresh history.");
      }
      return res.json({ status: "success", data: safeJob(saved.rows[0]) });
    } catch (err) {
      console.error("[CreatorTryOn] Save result:", { jobId, stage, code: err.code || "UNKNOWN", httpStatus: err.httpStatus });
      const failed = await db.query(`UPDATE public.creator_virtual_tryon_jobs SET status='failed',error_message='Generated image could not be saved.',updated_at=NOW()
        WHERE id=$1 AND creator_id=$2 AND status='saving' RETURNING *`, [jobId, id]);
      return res.json({ status: "success", data: safeJob(failed.rows[0] || job) });
    }
  } catch (err) {
    if (err.code === "DB429") return limitError(res);
    if (err.code === "DB402") return error(res, 402, "INSUFFICIENT_AI_CREDITS", err.message);
    console.error("[CreatorTryOn] Polling:", err.code || err.message);
    return error(res, err.status === 429 ? 429 : 503, "STATUS_UNAVAILABLE", "Could not check Virtual Try-On status; retry shortly.");
  }
}

exports.status = (req, res) => checkResult(req, res, false);
exports.retrySave = (req, res) => checkResult(req, res, true);

exports.remove = async (req, res) => {
  const id = creatorId(req), jobId = req.params.jobId;
  if (!id) return error(res, 403, "CREATOR_REQUIRED", "A Creator account is required.");
  if (!UUID.test(String(jobId || ""))) return error(res, 400, "INVALID_JOB_ID", "Invalid generation ID.");
  try {
    const result = await db.query(`SELECT * FROM public.creator_virtual_tryon_jobs WHERE id=$1 AND creator_id=$2`, [jobId, id]);
    if (!result.rows.length) return error(res, 404, "JOB_NOT_FOUND", "Generation not found.");
    const job = result.rows[0];
    if (["submitting", "processing", "saving"].includes(job.status)) {
      return error(res, 409, "JOB_ACTIVE", "Wait until generation finishes before deleting it.");
    }
    // Commit the history removal and its durable storage cleanup request together.
    const removed = await db.query(`WITH removed AS (
      DELETE FROM public.creator_virtual_tryon_jobs WHERE id=$1 AND creator_id=$2
        AND status IN ('completed','failed') RETURNING output_public_id
    ), queued AS (
      INSERT INTO public.tryon_asset_cleanup (public_id)
      SELECT output_public_id FROM removed WHERE output_public_id IS NOT NULL
      ON CONFLICT (public_id) DO NOTHING
    ) SELECT 1 FROM removed`, [jobId, id]);
    if (!removed.rowCount) return error(res, 409, "JOB_CHANGED", "Refresh your history to see the current generation status.");
    return res.json({ status: "success", message: "Saved Virtual Try-On deleted." });
  } catch (err) {
    console.error("[CreatorTryOn] Delete:", err.code || err.message);
    return error(res, 503, "DELETE_FAILED", "Could not delete the generation yet. Please try again.");
  }
};
