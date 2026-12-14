"use strict";
const crypto = require("node:crypto");
const db = require("../config/db");

const CODE = /^[A-Za-z0-9_-]{32}$/;

async function attachReferral(client, referredId, code) {
  if (!CODE.test(String(code || ""))) throw Object.assign(new Error("This referral link is invalid."), { status: 400 });
  const { rows } = await client.query(`SELECT c.creator_id FROM creator_referral_codes c
    JOIN users u ON u.id=c.creator_id WHERE c.code=$1 AND u.role='creator'
    AND u.is_email_verified IS TRUE AND lower(coalesce(u.approval_status::text,''))='approved'`, [code]);
  if (!rows.length || rows[0].creator_id === referredId) throw Object.assign(new Error("This referral link is unavailable."), { status: 400 });
  await client.query("INSERT INTO creator_referrals(referrer_id,referred_id) VALUES($1,$2)", [rows[0].creator_id, referredId]);
}

async function ensureCode(creatorId) {
  const code = crypto.randomBytes(24).toString("base64url");
  const { rows } = await db.query(`INSERT INTO creator_referral_codes(creator_id,code) VALUES($1,$2)
    ON CONFLICT (creator_id) DO UPDATE SET creator_id=EXCLUDED.creator_id RETURNING code`, [creatorId, code]);
  return rows[0].code;
}

async function processOne(referredId) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(`SELECT r.id,r.referrer_id,r.referred_id, invited.is_email_verified,
      invited.role AS invited_role, invited.approval_status AS invited_status,
      sender.role AS sender_role, sender.approval_status AS sender_status, review.status AS id_status
      FROM creator_referrals r JOIN users invited ON invited.id=r.referred_id
      JOIN users sender ON sender.id=r.referrer_id
      JOIN registration_identity_reviews review ON review.user_id=r.referred_id
      WHERE r.referred_id=$1 AND r.status='pending' FOR UPDATE OF r`, [referredId]);
    const r = rows[0];
    if (!r || r.invited_role !== "creator" || r.sender_role !== "creator" ||
        !r.is_email_verified || r.id_status !== "verified" ||
        r.invited_status !== "approved" || r.sender_status !== "approved") {
      await client.query("COMMIT"); return false;
    }
    // A deterministic lock order prevents reciprocal referrals from deadlocking.
    const ids = [r.referrer_id, r.referred_id].sort();
    const locked = await client.query("SELECT id,role,approval_status FROM users WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE", [ids]);
    if (locked.rows.length !== 2 || locked.rows.some(user => user.role !== "creator" || user.approval_status !== "approved")) {
      await client.query("COMMIT"); return false;
    }
    for (const [userId, points] of [[r.referrer_id,10],[r.referred_id,5]].sort((a,b)=>a[0].localeCompare(b[0]))) {
      const result = await client.query(`UPDATE creator_profiles SET xp_points=coalesce(xp_points,0)+$2,updated_at=now()
        WHERE user_id=$1 RETURNING user_id`, [userId, points]);
      if (!result.rowCount) throw new Error("Referral creator profile is missing.");
    }
    await client.query("UPDATE creator_referrals SET status='rewarded',rewarded_at=now() WHERE id=$1", [r.id]);
    await client.query("COMMIT"); return true;
  } catch (err) { await client.query("ROLLBACK").catch(()=>{}); throw err; }
  finally { client.release(); }
}

async function reconcile(limit = 100) {
  const { rows } = await db.query(`SELECT r.referred_id FROM creator_referrals r
    JOIN users u ON u.id=r.referred_id JOIN users sender ON sender.id=r.referrer_id
    JOIN registration_identity_reviews i ON i.user_id=r.referred_id
    WHERE r.status='pending' AND u.role='creator' AND u.approval_status='approved'
      AND sender.role='creator' AND sender.approval_status='approved'
      AND u.is_email_verified IS TRUE AND i.status='verified'
    ORDER BY r.created_at LIMIT $1`, [limit]);
  for (const row of rows) {
    try { await processOne(row.referred_id); }
    catch (err) { console.error("Referral award failed:", err.code || err.name); }
  }
}

let timer, running;
function start() {
  if (timer) return;
  const tick = () => { if (!running) { running = reconcile().catch(err => console.error("Referral reconciliation failed:", err.code || err.name)).finally(()=>{running=null;}); } };
  tick(); timer = setInterval(tick, 60000); timer.unref?.();
}
async function stop() { if (timer) clearInterval(timer); timer=null; if (running) await running; }
module.exports = { CODE, attachReferral, ensureCode, processOne, reconcile, start, stop };
