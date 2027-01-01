"use strict";
const db = require("../config/db");
const { decrypt } = require("../services/registrationIdentity");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

exports.pending = async (_req, res) => {
  try {
    const name = await require("../services/registrationNameReady")(db)
      ? "COALESCE(r.registration_name,u.full_name)" : "u.full_name";
    const { rows } = await db.query(`SELECT u.id,${name} AS full_name,u.email,u.role,r.date_of_birth::text AS date_of_birth,r.city,r.country,r.phone,r.created_at,
      (r.certificate IS NOT NULL) AS has_certificate FROM registration_identity_reviews r JOIN users u ON u.id=r.user_id
      WHERE r.status='pending' ORDER BY r.created_at ASC LIMIT 200`);
    res.json({ data: rows });
  } catch (err) { console.error("[Identity review] queue", err.code || err.name); res.status(503).json({ message: "Could not load identity reviews." }); }
};

exports.document = async (req, res) => {
  if (!UUID.test(req.params.id) || !["identity", "certificate"].includes(req.params.kind)) return res.sendStatus(400);
  try {
    const column = req.params.kind === "identity" ? "id_document" : "certificate";
    const { rows } = await db.query(`SELECT ${column} AS document FROM registration_identity_reviews WHERE user_id=$1`, [req.params.id]);
    if (!rows[0]?.document) return res.sendStatus(404);
    const doc = decrypt(rows[0].document);
    res.set({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": 'attachment; filename="review-document"' });
    return res.type(doc.mime).send(doc.bytes);
  } catch (err) { console.error("[Identity review] document", err.code || err.name); return res.status(503).json({ message: "Could not open the document." }); }
};

exports.review = async (req, res) => {
  if (!UUID.test(req.params.id) || !["verified", "rejected"].includes(req.body?.status)) return res.sendStatus(400);
  try {
    const result = await db.query(`UPDATE registration_identity_reviews SET status=$2,reviewed_by=$3,reviewed_at=now()
      WHERE user_id=$1 AND status='pending' AND id_document IS NOT NULL RETURNING status,(SELECT email FROM users WHERE id=registration_identity_reviews.user_id AND is_email_verified) AS recipient`, [req.params.id, req.body.status, req.user.id]);
    if (!result.rowCount) return res.status(409).json({ message: "This review is no longer pending." });
    if (req.body.status === "verified") {
      try { await require("../services/creatorReferrals").processOne(req.params.id); }
      catch (err) { console.error("Referral reward will be retried:", err.code || err.name); }
    }
    void require("../services/reviewNotice")(result.rows[0].recipient,req.body.status);
    return res.json({ data: {status:result.rows[0].status} });
  } catch (err) { console.error("[Identity review] decision", err.code || err.name); return res.status(503).json({ message: "Could not save the review." }); }
};
