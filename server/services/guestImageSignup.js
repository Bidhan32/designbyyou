"use strict";
const {identify} = require("./guestVisitor");
const credits = require("./textImageCredits");

// Called inside registration. A public trial ID alone is never proof of ownership.
async function bind(client, req, userId) {
  const id = req.body?.guest_image_id;
  if (!id) return;
  const visitor = identify(req)?.visitor;
  if (visitor && typeof id === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) {
    const result = await client.query(`UPDATE public.guest_image_trials
      SET claimed_by=$1, claimed_at=now()
      WHERE id=$2 AND visitor=$3 AND state='ready' AND preview IS NOT NULL
        AND claimed_at IS NULL AND created_at>now()-interval '24 hours'
        AND EXISTS (SELECT 1 FROM public.users WHERE id=$1 AND role='creator' AND NOT is_email_verified)
      RETURNING id`,[userId,id,visitor]);
    if (result.rowCount===1) return;
  }
  throw Object.assign(Error("This guest preview expired or was already linked. Return to the homepage to continue without it."),{status:400});
}

const pending = `claimed_by=$1 AND claimed_at>now()-interval '24 hours'
  AND state='ready' AND preview IS NOT NULL`;

async function hasPending(db,userId) {
  return (await db.query("SELECT 1 FROM public.guest_image_trials WHERE "+pending,[userId])).rowCount>0;
}

// No database transaction is held while uploading. Reuse the same storage key
// if a network interruption occurs between uploading and committing the job.
async function finish(db,userId,save=require("./FashnTextToImageService").saveImageBytes) {
  const {rows:[trial]} = await db.query(`UPDATE public.guest_image_trials
    SET retry_after=now()+interval '1 minute'
    WHERE ${pending} AND (retry_after IS NULL OR retry_after<=now())
      AND EXISTS (SELECT 1 FROM public.users WHERE id=$1 AND role='creator' AND is_email_verified)
    RETURNING id,preview,prompt`,[userId]);
  if (!trial?.preview) return false;
  const asset = await save({buffer:trial.preview,creatorId:userId,jobId:trial.id,timeout:15000});
  if (!asset?.url?.startsWith("https://") || !asset.publicId) throw Error("Preview storage failed");
  const client=await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",["fashn_t2i_"+userId]);
    const claimed = await client.query(`UPDATE public.guest_image_trials
      SET preview=NULL, prompt=NULL, retry_after=NULL
      WHERE ${pending} AND id=$2 RETURNING id`,[userId,trial.id]);
    if (!claimed.rowCount) {
      await client.query("ROLLBACK");
      return false;
    }
    const funds=await credits.balance(client,userId,true);
    if (funds.available<credits.COST || funds.paidPeriod || funds.packUsed) {
      throw Error("Guest transfer requires included credits");
    }
    await client.query(`INSERT INTO public.creator_text_to_image_jobs
      (creator_id,request_key,prompt,aspect_ratio,generation_mode,provider,model_name,
       status,result_urls,cloudinary_public_id,credits_used,free_credit_month,completed_at,guest_preview)
      VALUES ($1,$2,$3,'3:4','fast','fal','fal-ai/flux/dev','completed',$4::jsonb,$5,$6,$7,now(),true)`,
      [userId,trial.id,trial.prompt || "Guest fashion preview",JSON.stringify([asset.url]),asset.publicId,credits.COST,funds.freeMonth]);
    await client.query("COMMIT");
    return true;
  } catch(error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
module.exports={bind,finish,hasPending};
