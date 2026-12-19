"use strict";
const router = require("express").Router();
const { createHash } = require("node:crypto");
const { rateLimit } = require("express-rate-limit");
const sharp = require("sharp");
const db = require("../config/db");
const { generationUpload } = require("../middlewares/generationUpload");

const read = generationUpload({files:1,fields:1,parts:3,fieldSize:256},"single","person");
const handle = fn => (req,res,next) => fn(req,res).catch(next);
router.use((req,res,next) => {
  res.set({"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"});
  next();
});
router.param("id",(_req,res,next,id) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? next() : res.sendStatus(404));
router.get("/",handle(async(req,res) => {
  const result = await db.query("SELECT id,name FROM creator_campaign_models WHERE owner_id=$1 ORDER BY saved_at DESC",[req.user.id]);
  res.json(result.rows);
}));
router.post("/",rateLimit({windowMs:60000,limit:12,keyGenerator:req=>String(req.user.id)}),
  (req,res,next)=>read(req,res,error=>error || !req.file ? res.status(400).json({message:"Choose a valid model photo."}) : next()),
  handle(async(req,res) => {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    if (!name || name.length > 60) return res.status(400).json({message:"Enter a model name up to 60 characters."});
    const image = req.file.buffer;
    const digest = createHash("sha256").update(image).digest();
    const thumbnail = await sharp(image).resize(180,240,{fit:"contain",background:"#eee"}).webp().toBuffer();
    const {rows} = await db.query(
      "INSERT INTO creator_campaign_models(owner_id,name,digest,photo,thumbnail) VALUES($1,$2,$3,$4,$5) ON CONFLICT(owner_id,digest) DO UPDATE SET name=creator_campaign_models.name RETURNING id,name",
      [req.user.id,name,digest,image,thumbnail]);
    res.json(rows[0]);
  }));
router.get("/:id/:size",handle(async(req,res) => {
  const size = req.params.size;
  if (!["thumbnail","photo"].includes(size)) return res.sendStatus(404);
  const {rows} = await db.query("SELECT "+size+" AS bytes FROM creator_campaign_models WHERE id=$1 AND owner_id=$2",[req.params.id,req.user.id]);
  if (!rows.length) return res.sendStatus(404);
  res.type("image/webp").send(rows[0].bytes);
}));
router.delete("/:id",handle(async(req,res) => {
  const result = await db.query("DELETE FROM creator_campaign_models WHERE id=$1 AND owner_id=$2",[req.params.id,req.user.id]);
  res.sendStatus(result.rowCount ? 204 : 404);
}));
module.exports = router;
