"use strict";
const router=require("express").Router();
const {rateLimit}=require("express-rate-limit");
const db=require("../config/db");
const {sanitizeReference}=require("../services/bookingToolReference");
const {generationUpload}=require("../middlewares/generationUpload");
const {renderOnce}=require("../services/ai/fashionPreviewQuota");
const {generatePack,packInput}=require("../services/technicalPackAI");
const handle=fn=>(req,res,next)=>fn(req,res).catch(next);
router.use((req,res,next)=>{
  res.set("Cache-Control","private, no-store");
  next();
});
router.use(rateLimit({windowMs:60000,limit:60,keyGenerator:req=>String(req.user.id)}));
router.param("id",(_req,res,next,id)=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)?next():res.sendStatus(404));
const read=generationUpload({files:2,fields:0,parts:3},"fields",[{name:"front",maxCount:1},{name:"back",maxCount:1}]);
router.post("/ai/:action",(req,res,next)=>read(req,res,error=>{
  if(error||!req.files?.front||!["specs","drawings"].includes(req.params.action))
    return res.status(400).json({message:"Supply a front garment image and optionally a back view."});
  next();
}),handle(async(req,res)=>{
  if(!process.env.FAL_KEY)return res.status(503).json({message:"AI generation is unavailable."});
  const images=[req.files.front[0],req.files.back?.[0]].filter(Boolean).map(file=>"data:image/webp;base64,"+file.buffer.toString("base64"));
  try{
    const result=await renderOnce(req.user.id,packInput(req.params.action,images),generatePack);
    if(result.status)return res.status(result.status).json({message:result.message});
    res.json(result.result);
  }catch(error){
    if(error.code==="DB402")return res.status(402).json({message:"You need 10 available AI credits."});
    if(error.code==="PREVIEW_REJECTED")return res.status(502).json({message:"No usable result. No credits charged. Try a clearer garment image."});
    if(error.code==="PREVIEW_UNCONFIRMED")return res.status(502).json({message:"Generation unconfirmed. Credits released. Try another view or retry in 24 hours."});
    throw error;
  }
}));
router.get("/",handle(async(req,res)=>{
  const {rows}=await db.query("SELECT id,revision,updated_at,document->'pack'->>'style' AS style,document->'pack'->>'code' AS code FROM creator_technical_packs WHERE owner_id=$1 ORDER BY updated_at DESC",[req.user.id]);
  res.json(rows);
}));
router.get("/:id/history",handle(async(req,res)=>{
  const {rows}=await db.query(`SELECT h.revision,h.saved_at,h.document->'pack'->>'style' AS style
    FROM technical_pack_history h JOIN creator_technical_packs p ON p.id=h.pack_id
    WHERE p.id=$1 AND p.owner_id=$2 ORDER BY h.revision DESC`,[req.params.id,req.user.id]);
  res.json(rows);
}));
router.param("revision",(_req,res,next,value)=>
  /^[1-9][0-9]{0,9}$/.test(value)&&Number(value)<=2147483647?next():res.sendStatus(404));
// Restore the archived pixels directly. The existing pack and its revision stay unchanged.
router.post("/:id/history/:revision/restore",handle(async(req,res)=>{
  const {rows}=await db.query(`INSERT INTO creator_technical_packs(owner_id,document)
    SELECT p.owner_id,h.document FROM technical_pack_history h
    JOIN creator_technical_packs p ON p.id=h.pack_id
    WHERE p.id=$1 AND p.owner_id=$2 AND h.revision=$3
    RETURNING id,revision`,[req.params.id,req.user.id,req.params.revision]);
  return rows.length?res.status(201).json(rows[0]):res.sendStatus(404);
}));
router.get("/:id/history/:revision",handle(async(req,res)=>{
  const rev=Number(req.params.revision);
  const {rows}=await db.query(`SELECT h.revision,h.document FROM technical_pack_history h
    JOIN creator_technical_packs p ON p.id=h.pack_id WHERE p.id=$1 AND p.owner_id=$2 AND h.revision=$3`,[req.params.id,req.user.id,rev]);
  return rows.length?res.json(rows[0]):res.sendStatus(404);
}));
router.get("/:id",handle(async(req,res)=>{
  const {rows}=await db.query("SELECT id,revision,document FROM creator_technical_packs WHERE id=$1 AND owner_id=$2",[req.params.id,req.user.id]);
  return rows.length?res.json(rows[0]):res.sendStatus(404);
}));
router.post("/",handle(async(req,res)=>{
  const {id,revision,document}=req.body||{};
  if(document?.tool!=="Technical pack" || (id!==undefined && (typeof id!=="string"||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)||!Number.isSafeInteger(revision)||revision<1||revision>2147483647)))
    return res.status(400).json({message:"Invalid technical pack."});
  // Avoid reprocessing images for a stale save. The UPDATE below also protects concurrent edits.
  if(id){
    const current=await db.query("SELECT 1 FROM creator_technical_packs WHERE id=$1 AND owner_id=$2 AND revision=$3",[id,req.user.id,revision]);
    if(!current.rowCount)return res.status(409).json({message:"This pack changed or was deleted. Save as a copy to keep these edits."});
  }
  const clean=await sanitizeReference(document,{allowUpload:true});
  if(!clean || clean.images.some(image=>image.label==="Uploaded reference"))
    return res.status(400).json({message:"Check the technical pack fields and attached images."});
  const {rows}=id?await db.query("UPDATE creator_technical_packs SET document=$3,revision=revision+1,updated_at=now() WHERE id=$1 AND owner_id=$2 AND revision=$4 RETURNING id,revision",[id,req.user.id,clean,revision])
    :await db.query("INSERT INTO creator_technical_packs(owner_id,document) VALUES($1,$2) RETURNING id,revision",[req.user.id,clean]);
  if(!rows.length)return res.status(409).json({message:"This pack changed or was deleted. Save as a copy to keep these edits."});
  res.json(rows[0]);
}));
router.delete("/:id",handle(async(req,res)=>{
  const result=await db.query("DELETE FROM creator_technical_packs WHERE id=$1 AND owner_id=$2",[req.params.id,req.user.id]);
  res.sendStatus(result.rowCount?204:404);
}));
module.exports=router;
