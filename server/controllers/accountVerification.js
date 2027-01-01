"use strict";
const db = require("../config/db");
const identity = require("../services/registrationIdentity");
const jwt = require("jsonwebtoken");

const expired = res => res.status(403).json({message:"Sign in again to update your application."});

// This grant has no session ID, user id claim or tokenVersion. Only this route accepts it.
exports.application = (req,res,next) => {
  try {
    const header = req.get("authorization") || "";
    if (!header.startsWith("Application ")) return expired(res);
    const grant = jwt.verify(header.slice(12),String(process.env.JWT_SECRET || "").trim(),
      {algorithms:["HS256"],audience:"designer-application"});
    if (!grant.sub || !Number.isSafeInteger(grant.version)) return expired(res);
    req.applicationGrant = grant;
  } catch { return expired(res); }
  next();
};

exports.account = async (req,res,next) => {
  res.set("Cache-Control","private, no-store");
  const grant = req.applicationGrant;
  const id = grant ? grant.sub : req.user.id;
  const saving = req.method === "POST";
  let document = null;
  const portfolio = String(req.body?.portfolio_url || "").trim();
  if (saving) {
    if (portfolio && (!grant || portfolio.length > 2048 || identity.validateDetails({portfolio_url:portfolio},"designer")))
      return res.status(400).json({message:"Enter a valid http or https portfolio link."});
    try {
      document = identity.encrypt(await identity.validateDocument(req.files?.identityDocument?.[0],false));
    } catch (err) {
      if (err.code === "IDENTITY_NOT_CONFIGURED") return res.status(503).json({message:"ID uploads are temporarily unavailable."});
      return res.status(400).json({message:err.message});
    }
    if (!document && !portfolio) return res.status(400).json({message:"Choose a document or add a portfolio link."});
  }
  let client;
  try {
    client = await db.connect();
    await client.query("BEGIN");
    const {rows:[user]} = await client.query(`SELECT role,approval_status,is_email_verified,token_version,full_name
      FROM users WHERE id=$1 FOR UPDATE`,[id]);
    if (!user?.is_email_verified || !["creator","designer"].includes(user.role) ||
        (grant ? user.role !== "designer" || user.approval_status !== "pending" || Number(user.token_version)!==grant.version
               : user.approval_status!=="approved")) {
      await client.query("ROLLBACK");
      return expired(res);
    }
    if (document) {
      const result = await client.query(`INSERT INTO registration_identity_reviews AS r
        (user_id,id_document,registration_name,status) VALUES ($1,$2,$3,'pending')
        ON CONFLICT (user_id) DO UPDATE SET id_document=EXCLUDED.id_document,status='pending',
          reviewed_at=NULL,reviewed_by=NULL,created_at=now()
        WHERE r.status IN ('not_submitted','rejected')`,[id,document,user.full_name]);
      if (!result.rowCount) {
        await client.query("ROLLBACK");
        return res.status(409).json({message:"Your ID is already pending or verified. Refresh to see its status."});
      }
    }
    if (portfolio) {
      const result = await client.query("UPDATE designer_profiles SET portfolio_url=$2 WHERE user_id=$1",[id,portfolio]);
      if (!result.rowCount) throw Error("Missing profile");
    }
    const {rows:[data]} = await client.query(`SELECT COALESCE(r.status,'not_submitted') AS status,
      NULLIF(d.portfolio_url,'') AS portfolio_url FROM users u
      LEFT JOIN registration_identity_reviews r ON r.user_id=u.id
      LEFT JOIN designer_profiles d ON d.user_id=u.id WHERE u.id=$1`,[id]);
    await client.query("COMMIT");
    return res.json({data});
  } catch (err) {
    if (client) await client.query("ROLLBACK").catch(()=>{});
    next(err);
  } finally { client?.release(); }
};
