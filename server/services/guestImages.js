"use strict";
const { randomUUID } = require("node:crypto");
const sharp = require("sharp");

async function preview(url) {
  const target = new URL(url);
  if (target.protocol !== "https:" || target.port || target.username || target.password ||
      !/(^|\.)fal\.media$/.test(target.hostname)) throw Error("Invalid provider host");
  const response = await fetch(target, {redirect:"error", signal:AbortSignal.timeout(12000)});
  if (!response.ok || !response.body) throw Error("Unavailable preview");
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 8 * 1024 * 1024) throw Error("Oversize preview");
    chunks.push(chunk);
  }
  return sharp(Buffer.concat(chunks), {limitInputPixels:4194304}).resize({width:768,withoutEnlargement:true})
    .webp({quality:86}).toBuffer();
}

async function cleanup(db) {
  await db.query(`UPDATE guest_image_trials SET state='failed', request_id=NULL, prompt=NULL
    WHERE state='running' AND created_at < now()-interval '15 minutes'`);
  await db.query(`UPDATE guest_image_trials SET preview=NULL, prompt=NULL, network=''
    WHERE coalesce(claimed_at,created_at) < now()-interval '24 hours' AND (preview IS NOT NULL OR network <> '' OR prompt IS NOT NULL)`);
  await db.query("DELETE FROM guest_image_trials WHERE created_at < now()-interval '30 days'");
}

// Serialize reservations across API replicas. Every submission counts toward the
// provider budget, even if the provider times out after accepting the request.
async function reserve(db, visitor, network, limit) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(71142001)");
    await cleanup(client);
    const {rows:[used]} = await client.query(`SELECT count(*) AS total,
      count(*) FILTER (WHERE network=$1) AS local_count
      FROM guest_image_trials WHERE created_at >= now()-interval '24 hours'`, [network]);
    let id = null;
    if (Number(used.total) < limit && Number(used.local_count) < 3) {
      const {rows} = await client.query(`INSERT INTO guest_image_trials (id,visitor,network,state)
        VALUES ($1,$2,$3,'running') ON CONFLICT DO NOTHING RETURNING id`, [randomUUID(), visitor, network]);
      id = rows[0]?.id;
    }
    await client.query("COMMIT");
    return id;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

async function failed(db,id) {
  await db.query("UPDATE guest_image_trials SET state='failed', request_id=NULL, prompt=NULL WHERE id=$1 AND state='running'",[id]);
}

async function start(db, provider, id, prompt) {
  try {
    const request = await provider.startTextToImage({prompt,aspectRatio:"3:4",generationMode:"fast"});
    await db.query("UPDATE guest_image_trials SET request_id=$2, prompt=$3 WHERE id=$1 AND state='running'",[id, request, prompt]);
  } catch (err) {
    await failed(db,id);
    throw err;
  }
}

async function status(db, provider, visitor, render=preview) {
  // Lease one provider lookup per job, including across tabs and API replicas.
  const {rows:[job]} = await db.query(`UPDATE guest_image_trials SET poll_after=now()+interval '80 seconds'
    WHERE visitor=$1 AND state='running' AND request_id IS NOT NULL AND poll_after<=now()
    AND created_at > now()-interval '15 minutes' RETURNING id,request_id`,[visitor]);
  if (job) {
    try {
      const result = await provider.getTextToImageStatus(job.request_id);
      if (result.status === "failed") await failed(db,job.id);
      if (result.status === "completed") {
        const bytes = await render(result.output[0]);
        await db.query(`UPDATE guest_image_trials SET state='ready', preview=$2, request_id=NULL
          WHERE id=$1 AND state='running'`,[job.id,bytes]);
      }
    } finally {
      await db.query("UPDATE guest_image_trials SET poll_after=now()+interval '2 seconds' WHERE id=$1 AND state='running'",[job.id]);
    }
  }
  const {rows:[row]} = await db.query(`SELECT id, state,
    CASE WHEN claimed_at IS NULL AND created_at > now()-interval '24 hours' THEN preview END AS preview
    FROM guest_image_trials WHERE visitor=$1 AND state <> 'failed'
    AND (state='ready' OR created_at > now()-interval '15 minutes')`, [visitor]);
  return row;
}

module.exports = {reserve,start,status,cleanup,preview};
