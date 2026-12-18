"use strict";
const router = require("express").Router();
const multer = require("multer");
const sharp = require("sharp");
const { createHash } = require("node:crypto");
const { rateLimit } = require("express-rate-limit");
const db = require("../config/db");
const { MAX_IMAGE_BYTES } = require("../middlewares/generationUpload");
const tools = new Set(["Sketch to Image","Text to Image","Virtual Try-On","Multi-View Generator",
  "Costume Extractor","Pattern Extractor","Image to 3D","Background Remover","AI Campaign Studio","Runway","Fashion Editor"]);
const upload = multer({limits:{files:1,fields:3,parts:5,fileSize:MAX_IMAGE_BYTES,fieldSize:1024}}).single("image");
const summary = "id,title,tool,saved_at,generated_at";
const name = v => typeof v === "string" ? v.replace(/\s+/g," ").trim() : "";
const route = handler => async (req,res,next) => {
  try { await handler(req,res); } catch(error){ next(error); }
};
const missing = res => res.status(404).json({message:"Image not found."});
// Mounted after creator authentication. No client-provided owner or remote URL.
router.use((req,res,next)=>{
  res.set({"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"});
  next();
});
router.param("id",(_req,res,next,id)=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)?next():missing(res));
router.get("/",route(async(req,res)=>{
  const page=Math.min(100000,Math.max(1,parseInt(req.query.page,10)||1));
  const q=name(req.query.q).slice(0,120),tool=name(req.query.tool);
  const {rows}=await db.query(`SELECT ${summary} FROM creator_saved_images
    WHERE owner_id=$1 AND ($2='' OR tool=$2) AND strpos(lower(title),lower($3))>0
    ORDER BY saved_at DESC,id DESC LIMIT 25 OFFSET $4`,[req.user.id,tool,q,(page-1)*24]);
  res.json({images:rows.slice(0,24),more:rows.length>24});
}));
router.post("/",rateLimit({windowMs:60000,limit:30,keyGenerator:req=>String(req.user.id),
  message:{message:"Please wait a minute before saving more images."}}),
  (req,res,next)=>upload(req,res,err=>err?res.status(400).json({message:"Choose one image up to 20 MB."}):next()),
  route(async(req,res)=>{
    const {tool,generatedAt}=req.body;
    const title=name(req.body.title)||tool;
    const bytes=req.file?.buffer;
    if(!tools.has(tool)||title.length>120||!bytes?.length)return res.status(400).json({message:"Invalid image or tool."});
    const date=Date.parse(generatedAt);
    const generated=Number.isFinite(date)&&date>0&&date<=Date.now()+60000?new Date(date):null;
    const digest=createHash("sha256").update(bytes).digest();
    const owner=req.user.id;
    const existing=async()=> (await db.query(`SELECT ${summary} FROM creator_saved_images WHERE owner_id=$1 AND digest=$2`,[owner,digest])).rows[0];
    const previous=await existing();
    if(previous)return res.json({image:previous,duplicate:true});
    let mime,thumbnail;
    try{
      const image=sharp(bytes,{limitInputPixels:50000000,failOn:"error"});
      const meta=await image.metadata();
      if(!["jpeg","png","webp"].includes(meta.format)||(meta.pages||1)>1)throw new Error();
      mime="image/"+meta.format;
      thumbnail=await image.rotate().resize(480,560,{fit:"inside",withoutEnlargement:true}).webp({quality:84}).toBuffer();
    }catch{return res.status(400).json({message:"This image could not be read. Use a still PNG, JPEG or WebP."});}
    const {rows}=await db.query(`INSERT INTO creator_saved_images
      (owner_id,title,tool,generated_at,digest,mime,image,thumbnail) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT(owner_id,digest) DO NOTHING RETURNING ${summary}`,[owner,title,tool,generated,digest,mime,bytes,thumbnail]);
    const image=rows[0]||await existing();
    if(!image)return res.status(409).json({message:"Image changed. Please save again."});
    res.status(rows.length?201:200).json({image,duplicate:!rows.length});
  }));
router.get("/:id/:size",route(async(req,res)=>{
  const {size,id}=req.params;
  if(!["thumbnail","original"].includes(size))return missing(res);
  const thumb=size==="thumbnail";
  const {rows:[row]}=await db.query(`SELECT mime,${thumb?"thumbnail":"image"} AS bytes
    FROM creator_saved_images WHERE id=$1 AND owner_id=$2`,[id,req.user.id]);
  if(!row)return missing(res);
  res.type(thumb?"image/webp":row.mime).send(row.bytes);
}));
router.patch("/:id",route(async(req,res)=>{
  const title=name(req.body?.title);
  if(!title||title.length>120)return res.status(400).json({message:"Enter a name up to 120 characters."});
  const {rows}=await db.query(`UPDATE creator_saved_images SET title=$3 WHERE id=$1 AND owner_id=$2 RETURNING ${summary}`,
    [req.params.id,req.user.id,title]);
  return rows.length?res.json({image:rows[0]}):missing(res);
}));
router.delete("/:id",route(async(req,res)=>{
  const {rowCount}=await db.query("DELETE FROM creator_saved_images WHERE id=$1 AND owner_id=$2",[req.params.id,req.user.id]);
  return rowCount?res.sendStatus(204):missing(res);
}));
module.exports=router;
