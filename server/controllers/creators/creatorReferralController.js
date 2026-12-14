"use strict";
const db = require("../../config/db");
const referrals = require("../../services/creatorReferrals");

exports.get = async (req, res) => {
  try {
    const creatorId = req.user.id;
    const code = await referrals.ensureCode(creatorId);
    const { rows } = await db.query(`SELECT r.id,r.referrer_id,r.referred_id,r.status,r.created_at,r.rewarded_at,
      i.status AS identity_status
      FROM creator_referrals r LEFT JOIN registration_identity_reviews i ON i.user_id=r.referred_id
      WHERE r.referrer_id=$1 OR r.referred_id=$1 ORDER BY r.created_at DESC LIMIT 200`, [creatorId]);
    return res.set("Cache-Control","private, no-store").json({data:{code, referrals:rows.map(row=>({
      id:row.id, direction:row.referrer_id===creatorId?"sent":"received",
      status:row.status === "pending" && row.identity_status === "rejected" ? "not_eligible" : row.status,
      points:row.referrer_id===creatorId?10:5, created_at:row.created_at,rewarded_at:row.rewarded_at,
    }))}});
  } catch (err) { console.error("Referral load failed:",err.code || err.name); return res.status(503).json({message:"Could not load referrals."}); }
};
