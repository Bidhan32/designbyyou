"use strict";
const express = require("express");
const multer = require("multer");
const sharp = require("sharp");
const cloud = require("cloudinary").v2;

const { rateLimit } = require("express-rate-limit");
const db = require("../config/db");
const { signedResultUrls } = require("../services/FashnCreatorTryOnService");
const { protect, authorize, requireVerifiedEmail } = require("../middlewares/authMiddleware");
const router = express.Router();
router.use(protect, authorize("creator"), requireVerifiedEmail);
router.use((_req,res,next) => { res.set("Cache-Control","private, no-store"); next(); });
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const { MAX_IMAGE_BYTES: maxBytes, normalizeImage } = require("../middlewares/generationUpload");
const upload = multer({ limits: { fileSize: maxBytes+1, fields:1, files:1, parts:3 } }).single("image");
const mutations = rateLimit({ windowMs:60000, limit:20, keyGenerator:req=>String(req.user.id) });
const asset = (owner,id) => "designbyyou_runway/"+owner+"/"+id;
const photoUrl = (owner,id) => cloud.utils.private_download_url(asset(owner,id),"webp",{
  resource_type:"image",type:"authenticated",expires_at:Math.floor(Date.now()/1000)+900
});
const frameRunwayCutout = require("../services/frameRunwayCutout");

const limitMessage="Remove your current model photo before uploading another.";
const photoFields = "id, slot, thumbnail";
const photos = async owner => (await db.query("SELECT "+photoFields+" FROM creator_runway_photos WHERE creator_id=$1 AND active ORDER BY slot",[owner])).rows;
const present = (owner,p) => ({id:p.id,slot:p.slot,url:p.thumbnail
  ? "data:image/webp;base64,"+p.thumbnail.toString("base64") : photoUrl(owner,p.id)});
router.get("/photos",async(req,res)=>res.json((await photos(req.user.id)).map(p=>present(req.user.id,p))));

async function fittingFile(owner,id) {
  const {rows:[row]} = await db.query("SELECT cutout FROM creator_runway_photos WHERE creator_id=$1 AND id=$2",[owner,id]);
  if (!row) return null;
  if (row.cutout) return row.cutout;
  const response = await fetch(photoUrl(owner,id),{signal:AbortSignal.timeout(20000)});
  if (!response.ok) throw new Error("Stored fitting photo unavailable");
  return Buffer.from(await response.arrayBuffer());
}

router.get("/photos/:id/file",async(req,res)=>{
  if (!uuid.test(req.params.id)) return res.sendStatus(404);
  const file = await fittingFile(req.user.id,req.params.id);
  if (!file) return res.sendStatus(404);
  res.type("image/webp").send(req.query.frame==="1" ? await frameRunwayCutout(file) : file);
});


const fail = (httpStatus,message) => Object.assign(new Error(message),{httpStatus});
function readUpload(req,res,next) {
  upload(req,res,err => err ? res.status(400).json({message:err.code==="LIMIT_FILE_SIZE"
    ? "Choose a photo up to 20 MB." : "Choose one image per upload."}) : next());
}

async function preparePhoto(file) {
  let input;
  try {
    const source = sharp(await normalizeImage(file.buffer));
    input = await source.resize({width:1200,height:1600,fit:"inside",withoutEnlargement:true}).webp({quality:90}).toBuffer();
  } catch(err) { if(err.httpStatus)throw err; throw fail(400,"This image could not be decoded. Try exporting it as JPG or PNG."); }
  return input;
}

async function savePhoto(req,res) {
  const owner=req.user.id, id=req.body?.photo_id;
  if (!req.file || !uuid.test(id)) return res.status(400).json({message:"Choose a photo and try saving again."});

  try {
    const used=await photos(owner);
    const saved=used.find(p=>p.id===id);
    if (saved) return res.json(present(owner,saved));
    if (used.length) throw fail(409,limitMessage);
    if (req.file.size>maxBytes) throw fail(400,"Choose a photo up to 20 MB.");
    const cutout=await preparePhoto(req.file);
    const thumbnail=await sharp(cutout).resize({width:180,height:240,fit:"inside",withoutEnlargement:true}).webp({quality:75}).toBuffer();
    const client=await db.connect();
    let result, created=false;
    try {
      await client.query("BEGIN");
      await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[owner]);
      const {rows}=await client.query("SELECT "+photoFields+" FROM creator_runway_photos WHERE creator_id=$1 AND active",[owner]);
      result=rows.find(p=>p.id===id);
      if (!result) {
        if (rows.length) throw fail(409,limitMessage);
        const slot=1;
        await client.query("INSERT INTO creator_runway_photos(id,creator_id,slot,cutout,thumbnail) VALUES($1,$2,$3,$4,$5)",[id,owner,slot,cutout,thumbnail]);
        result={id,slot,thumbnail};
        created=true;
      }
      await client.query("COMMIT");
    } catch(err) { await client.query("ROLLBACK"); throw err; }
    finally {client.release();}
    return res.status(created?201:200).json(present(owner,result));
  } catch(err) {
    if (err.httpStatus) return res.status(err.httpStatus).json({message:err.message});
    console.error("[Runway fitting] Save failed",err.code || err.name);
    return res.status(503).json({message:"We could not confirm that this photo was saved. Retry the same selection to check."});
  }
}
router.post(["/photos","/photos/prepare"],mutations,readUpload,savePhoto);

router.delete("/photos/:id",mutations,async(req,res)=>{
  const id=req.params.id,owner=req.user.id;
  if(!uuid.test(id)) return res.sendStatus(404);
  const removed=await db.query(`WITH removed AS (
    DELETE FROM creator_runway_photos WHERE id=$1 AND creator_id=$2 AND active RETURNING thumbnail IS NULL AS legacy
  ), queued AS (
    INSERT INTO public.tryon_asset_cleanup (public_id) SELECT $3 FROM removed WHERE legacy ON CONFLICT DO NOTHING
  ) SELECT 1 FROM removed`,[id,owner,asset(owner,id)]);
  if(!removed.rowCount) return res.sendStatus(404);
  res.sendStatus(204);
});

const {createHash}=require("node:crypto");
const garmentStorage=require("../middlewares/imageStorage")(async file=>{
  const image=await preparePhoto(file);
  const thumbnail=await sharp(image).resize(220,280,{fit:"inside",withoutEnlargement:true}).webp().toBuffer();
  return {image,thumbnail,digest:createHash("sha256").update(file.buffer).digest("hex"),
    title:file.originalname.replace(/\.[^.]+$/,"").slice(0,100) || "Garment"};
});
const garmentUpload=multer({storage:garmentStorage,limits:{files:10,fileSize:maxBytes+1,fields:0}}).array("garments",10);
router.post("/garments",mutations,(req,res,next)=>garmentUpload(req,res,err=>{
  if(!err)return next();
  if(err.code==="IMAGE_BUSY")return res.status(503).json({message:err.message});
  if(err.httpStatus===400)return res.status(400).json({message:err.message});
  if(err instanceof multer.MulterError)return res.status(400).json({message:"Choose up to 10 garment images, each up to 20 MB."});
  next(err);
}),async(req,res)=>{
  if(!req.files?.length)return res.status(400).json({message:"Choose at least one garment image."});
  const items=req.files;
  const owner=req.user.id;
  const client=await db.connect();
  try{
    await client.query("BEGIN");
    await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[owner]);
    const {rows}=await client.query("SELECT slot,digest FROM creator_runway_garments WHERE creator_id=$1",[owner]);
    const occupied=new Set(rows.map(row=>row.slot));
    const known=new Set(rows.map(row=>row.digest));
    for(const item of items){
      if(known.has(item.digest))continue;
      if(occupied.size===10)throw fail(409,"Your rack holds 10 garments. Remove a garment or choose fewer files.");
      let slot=1;
      while(occupied.has(slot))slot++;
      await client.query("INSERT INTO creator_runway_garments(creator_id,slot,digest,title,image,thumbnail) VALUES($1,$2,$3,$4,$5,$6)",
        [owner,slot,item.digest,item.title,item.image,item.thumbnail]);
      occupied.add(slot);known.add(item.digest);
    }
    await client.query("COMMIT");
    res.sendStatus(200);
  }catch(err){
    await client.query("ROLLBACK");
    if(err.httpStatus)return res.status(err.httpStatus).json({message:err.message});
    throw err;
  }finally{client.release();}
});
router.delete("/garments/:id",mutations,async(req,res)=>{
  if(!uuid.test(req.params.id))return res.sendStatus(404);
  const result=await db.query("DELETE FROM creator_runway_garments WHERE creator_id=$1 AND id=$2",[req.user.id,req.params.id]);
  if(result.rowCount)return res.sendStatus(204);
  const hidden=await db.query(`INSERT INTO creator_runway_hidden_images(creator_id,image_id)
    SELECT $1::uuid,id FROM (${libraryImages}) images WHERE id=$2
    ON CONFLICT DO NOTHING`,[req.user.id,req.params.id]);
  res.sendStatus(hidden.rowCount?204:404);
});
router.delete("/hidden-images",mutations,async(req,res)=>{
  await db.query("DELETE FROM creator_runway_hidden_images WHERE creator_id=$1",[req.user.id]);
  res.sendStatus(204);
});
// Only a single visible garment can supply the front for a project cover.
// Keep old cache keys for legacy projects. Shape-only edits and new
// mask projections must invalidate the same key at every lookup.
const renderedGarments=`(
  SELECT g.project_id,g.owner_id,g.object_key,g.model,g.colours,g.artwork,m,
    CASE WHEN m->'hardware3D' IS NOT NULL THEN md5(jsonb_build_array(g.appearance,m->'meshPulls',
        m #> '{paintStudio,continuous}',m #> '{paintStudio,projectionVersion}',m->'hardware3D')::text)
      WHEN m->'meshPulls' IS NULL AND m #> '{paintStudio,continuous}' IS NULL
      THEN g.appearance ELSE md5(jsonb_build_array(g.appearance,m->'meshPulls',
        m #> '{paintStudio,continuous}',m #> '{paintStudio,projectionVersion}')::text) END AS appearance
  FROM runway_project_garments g JOIN editor_projects ep ON ep.id=g.project_id AND ep.owner_id=g.owner_id
  CROSS JOIN LATERAL (SELECT ep.project_data->'objects'->g.object_key->'metadata' AS m) meta
  WHERE g.owner_id=$1
)`;
const singleFront=`WITH candidates AS (
  SELECT r.*, count(*) OVER(PARTITION BY r.project_id) AS garments
  FROM ${renderedGarments} r JOIN editor_projects p ON p.id=r.project_id
  WHERE r.owner_id=$1 AND NULLIF(p.preview_url,'') IS NOT NULL
) SELECT * FROM candidates WHERE garments=1`;
const frontInput=multer({limits:{files:1,fields:3,parts:5,fileSize:maxBytes,fieldSize:1024}}).single("image");
const renderLimit=rateLimit({windowMs:60000,limit:60,keyGenerator:req=>String(req.user.id)});
function frontParams(owner,{project_id,object_key,appearance}){
  if(typeof project_id!=="string" || !/^[1-9][0-9]{0,17}$/.test(project_id) ||
     typeof object_key!=="string" || !object_key.length || object_key.length>512 ||
     typeof appearance!=="string" || !/^[0-9a-f]{32}$/.test(appearance))return null;
  return [owner,project_id,object_key,appearance];
}
router.get("/pending-project-fronts",async(req,res)=>{
  const {rows}=await db.query(`SELECT g.project_id::text,g.object_key,g.model,g.appearance
    FROM (${singleFront}) g WHERE NOT EXISTS (
      SELECT 1 FROM creator_runway_project_fronts f WHERE f.project_id=g.project_id
      AND f.object_key=g.object_key AND f.appearance=g.appearance)
    ORDER BY g.project_id DESC`,[req.user.id]);
  res.json(rows);
});
router.get("/project-front-data",async(req,res)=>{
  const params=frontParams(req.user.id,req.query);
  if(!params)return res.sendStatus(400);
  const {rows}=await db.query(`SELECT model,colours,artwork,
        m->'meshPulls' AS shape, m->'hardware3D' AS hardware,
        CASE WHEN m #>> '{paintStudio,projectionVersion}'='2'
          THEN m #> '{paintStudio,continuous}' END AS prints,
        ARRAY(SELECT a.key FROM jsonb_each(CASE WHEN jsonb_typeof(m->'clothingArtwork')='object'
          THEN m->'clothingArtwork' ELSE '{}'::jsonb END) AS a
          WHERE a.value->>'source'=m->'clothingArtworkLayers'->a.key->'studio'->>'source') AS aligned FROM (${singleFront}) g
    WHERE project_id=$2 AND object_key=$3 AND appearance=$4`,params);
  if(!rows.length)return res.sendStatus(404);
  const {aligned,prints,...front}=rows[0];
  for(const id of aligned||[]){
    const source=prints?.[id.startsWith("back")?"back":"front"];
    if(typeof source==="string" && source.startsWith("data:image/png;base64,") && front.artwork?.[id])
      front.artwork[id].continuous=source;
  }
  res.json(front);
});
router.post("/project-fronts",renderLimit,(req,res,next)=>frontInput(req,res,err=>
  err?res.status(400).json({message:"Invalid garment render."}):next()),async(req,res)=>{
  const params=frontParams(req.user.id,req.body);
  if(!params || !req.file)return res.sendStatus(400);
  let image,thumbnail;
  try{
    const source=sharp(req.file.buffer,{limitInputPixels:16000000,failOn:"error"});
    const meta=await source.metadata();
    if(!["png","webp","jpeg"].includes(meta.format) || Math.min(meta.width,meta.height)<128)return res.sendStatus(400);
    image=await source.rotate().resize(1280,1600,{fit:"inside",withoutEnlargement:true}).webp({quality:95}).toBuffer();
    thumbnail=await sharp(image).resize(240,320,{fit:"inside",withoutEnlargement:true}).webp().toBuffer();
  }catch{return res.sendStatus(400);}
  const saved=await db.query(`INSERT INTO creator_runway_project_fronts AS old
    (project_id,object_key,appearance,image,thumbnail)
    SELECT project_id,object_key,appearance,$5,$6 FROM (${singleFront}) g
    WHERE project_id=$2 AND object_key=$3 AND appearance=$4
    ON CONFLICT(project_id,object_key) DO UPDATE SET id=gen_random_uuid(),
      image=excluded.image, thumbnail=excluded.thumbnail,appearance=excluded.appearance
    WHERE old.appearance<>excluded.appearance`,[...params,image,thumbnail]);
  if(!saved.rowCount){
    const existing=await db.query(`SELECT 1 FROM (${singleFront}) g
      WHERE project_id=$2 AND object_key=$3 AND appearance=$4`,params);
    if(!existing.rowCount)return res.status(409).json({message:"Project changed. Refresh its preview."});
  }
  res.sendStatus(204);
});

const libraryImages = `WITH covers AS (
  SELECT 'design:' || d.id AS source,d.title,
    COALESCE(NULLIF(d.watermarked_preview_url,''), gallery.image_url) AS url,
    gallery.image_url AS original, dc.slug AS garment_hint, NULL::uuid AS front_id,
    md5(jsonb_build_array(d.canvas_state,gallery.id,gallery.image_url,dc.slug,d.updated_at)::text) AS revision, d.updated_at AS changed
  FROM designs d LEFT JOIN design_categories dc ON dc.id=d.category_id
  LEFT JOIN LATERAL (SELECT id,image_url FROM design_images WHERE design_id=d.id ORDER BY display_order LIMIT 1) gallery ON true
  WHERE d.owner_id=$1 AND (d.source_type='upload' OR (d.is_public AND d.is_published))
  UNION ALL
  SELECT 'project:' || p.id,p.title,p.preview_url,NULL,g.model,g.front_id,
    md5(jsonb_build_array(g.appearance,g.front_id,CASE WHEN g.appearance IS NULL THEN p.version END)::text),p.updated_at FROM editor_projects p
  LEFT JOIN LATERAL (
    SELECT max(r.model) AS model,max(r.appearance) AS appearance, (array_agg(f.id))[1] AS front_id
    FROM ${renderedGarments} r
    LEFT JOIN creator_runway_project_fronts f ON f.project_id=r.project_id
      AND f.object_key=r.object_key AND f.appearance=r.appearance
    WHERE r.project_id=p.id AND r.owner_id=$1 HAVING count(*)=1
  ) g ON true
  WHERE p.owner_id=$1 AND NULLIF(p.preview_url,'') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM designs d WHERE d.owner_id=p.owner_id AND d.editor_project_id=p.id
    AND d.is_public AND d.is_published AND d.watermarked_preview_url=p.preview_url)
) SELECT md5(source || ':' || url)::uuid AS id,title,url,original,garment_hint,front_id,revision,changed FROM covers WHERE NULLIF(url,'') IS NOT NULL`;

async function readCover(url) {
  const inline = /^data:image\/[a-z0-9.+-]+;base64,([a-zA-Z0-9+/=]+)$/.exec(url);
  if (inline && inline[1].length <= maxBytes*4/3+4) return Buffer.from(inline[1],"base64");
  if (/^\/uploads\/(?:[\w-]+\/)*[\w.-]+\.(?:png|jpe?g|webp|avif|gif|tiff?|bmp|heic|heif|svg)$/i.test(url)) {
    const file=require("node:path").join(process.cwd(),url.slice(1));
    const fs=require("node:fs/promises");
    if((await fs.stat(file)).size<=maxBytes)return fs.readFile(file);
    return null;
  }
  const source=new URL(url);
  if(source.origin!=="https://res.cloudinary.com")return null;
  const response=await fetch(source,{redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!response.ok)return null;
  const chunks=[];
  let length=0;
  for await (const chunk of response.body){
    length+=chunk.length;
    if(length>maxBytes)return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks,length);
}
async function garmentFile(owner,id,thumbnail=false,revision=null){
  const field=thumbnail?"thumbnail":"image";
  const {rows:[upload]}=await db.query(`SELECT ${field} AS bytes FROM creator_runway_garments WHERE creator_id=$1 AND id=$2`,[owner,id]);
  if(upload)return upload.bytes;
  const {rows:[cover]}=await db.query(`SELECT url,original,front_id,revision FROM (${libraryImages}) images WHERE id=$2`,[owner,id]);
  if(!cover || (revision && revision!==cover.revision))return null;
  if(cover.front_id){
    const {rows:[front]}=await db.query(`SELECT f.${field} AS bytes FROM creator_runway_project_fronts f
      JOIN editor_projects p ON p.id=f.project_id WHERE f.id=$1 AND p.owner_id=$2`,[cover.front_id,owner]);
    if(front)return front.bytes;
  }
  // Keep the existing cover id for saved looks. Prefer the owner's clean image.
  for(const url of new Set([cover.original,cover.url].filter(Boolean))){
    try{
      const bytes=await readCover(url);
      if(!bytes)continue;
      const image=await preparePhoto({buffer:bytes});
      return thumbnail ? await sharp(image).resize(240,320,{fit:"inside",withoutEnlargement:true}).webp().toBuffer() : image;
    }catch{ /* Try the original cover if the gallery image has expired. */ }
  }
  return null;
}
const weeklyPairs = `WITH collection AS (
  SELECT id, title, slot, false AS from_project,NULL::text AS garment_hint,false AS flat_lay,'1'::text AS revision,NULL::timestamptz AS changed FROM creator_runway_garments WHERE creator_id=$1
  UNION ALL SELECT id,title,0,true,garment_hint,front_id IS NOT NULL,revision,changed FROM (${libraryImages}) images
    WHERE NOT EXISTS (SELECT 1 FROM creator_runway_hidden_images h WHERE h.creator_id=$1 AND h.image_id=images.id)
), poses AS (
  SELECT id
  FROM creator_runway_photos WHERE creator_id=$1 AND active AND ($2::uuid IS NULL OR id=$2) ORDER BY slot LIMIT 1
) SELECT d.id,d.title,d.from_project,d.garment_hint,d.flat_lay,d.revision,p.id AS photo_id,j.id AS job_id,j.status,j.completed_at,j.output_public_id,
    CASE WHEN j.status='failed' AND j.error_message='Runway fitting is temporarily unavailable. No AI credits are required.'
      THEN j.error_message ELSE l.process_error END AS process_error
  FROM collection d LEFT JOIN poses p ON true
  LEFT JOIN LATERAL (
    SELECT look.* FROM creator_runway_looks look
    WHERE look.photo_id=p.id AND look.source='weekly' AND look.project_id=d.id::text
      AND (look.version=d.revision OR (look.version='1' AND EXISTS (
        SELECT 1 FROM creator_virtual_tryon_jobs legacy WHERE legacy.creator_id=$1
          AND legacy.request_key=look.request_key AND legacy.created_at>=d.changed
          AND legacy.status<>'failed')))
    ORDER BY (look.version=d.revision) DESC LIMIT 1
  ) l ON true
  LEFT JOIN creator_virtual_tryon_jobs j ON j.creator_id=$1 AND j.request_key=l.request_key`;
router.get("/allowance",async(req,res)=>{
  const {allowance}=require("../controllers/creators/creatorVirtualTryOnController");
  res.json(await allowance(req.user.id));
});
router.get("/weekly",async(req,res)=>{
  const photo=req.query.photo_id || null;
  if(photo && !uuid.test(photo))return res.sendStatus(400);
  const {rows}=await db.query(weeklyPairs+" ORDER BY d.slot,d.title,d.id",[req.user.id,photo]);
  res.json(rows.map(({output_public_id,...row})=>({...row,needs_framing:Boolean(output_public_id && !output_public_id.endsWith("_framed_cutout") && !output_public_id.endsWith("_fitting")),image_url:signedResultUrls(output_public_id).image_url})));
});
router.get("/garments/:id",async(req,res)=>{
  const id=req.params.id;
  if(!uuid.test(id))return res.sendStatus(404);
  const image=await garmentFile(req.user.id,id,true,req.query.revision);
  if(!image)return res.sendStatus(404);
  res.vary("Authorization").set("Cache-Control","private, max-age=86400").type("image/webp").send(image);
});
// Existing outfits can be reframed without sending another generation to the AI provider.
router.get("/weekly/:id/preview",async(req,res)=>{
  if(!uuid.test(req.params.id)) return res.sendStatus(404);
  const {rows:[job]}=await db.query("SELECT output_public_id FROM creator_virtual_tryon_jobs WHERE id=$1 AND creator_id=$2 AND weekly_runway AND status='completed'",[req.params.id,req.user.id]);
  if(!job?.output_public_id) return res.sendStatus(404);
  const response=await fetch(signedResultUrls(job.output_public_id).image_url,{signal:AbortSignal.timeout(20000)});
  if(!response.ok) return res.sendStatus(502);
  const image=await frameRunwayCutout(Buffer.from(await response.arrayBuffer()));
  res.vary("Authorization").set("Cache-Control","private, max-age=86400").type("webp").send(image);
});
async function startWeekly(req,res){
  if(!uuid.test(req.params.id)) return res.sendStatus(404);
  if(req.body?.photo_id && !uuid.test(req.body.photo_id))return res.sendStatus(400);
  const owner=req.user.id;
  const {rows}=await db.query(weeklyPairs+" WHERE d.id=$3",[owner,req.body?.photo_id || null,req.params.id]);
  const pair=rows[0];
  if(!pair)return res.sendStatus(404);
  if(!pair?.photo_id) return res.status(409).json({message:"The lineup changed. Refresh your runway."});
  if(req.body?.revision && req.body.revision!==pair.revision)
    return res.status(409).json({message:"The garment changed. Refresh the wardrobe before fitting."});
  if(pair.job_id && pair.status!=="failed"){
    req.params.jobId=pair.job_id;
    return require("../controllers/creators/creatorVirtualTryOnController").status(req,{
      status(code){res.status(code);return this;},
      json(body){return res.json({...body,reused:true});}
    });
  }
  const {rows:keys}=await db.query(`INSERT INTO creator_runway_looks AS l(photo_id,source,project_id,version,process_after)
    VALUES ($1,'weekly',$2,$5,now()) ON CONFLICT(photo_id,source,project_id,version) DO UPDATE
    SET process_after=coalesce(l.process_after,now()),request_key=CASE WHEN $3::boolean AND EXISTS(SELECT 1 FROM creator_virtual_tryon_jobs WHERE creator_id=$4 AND request_key=l.request_key AND status='failed')
      THEN gen_random_uuid() ELSE l.request_key END RETURNING request_key`,[pair.photo_id,pair.id,req.body?.retry===true,owner,pair.revision]);
  const [garment,picture]=await Promise.all([
    garmentFile(owner,pair.id,false,pair.revision),
    fittingFile(owner,pair.photo_id)
  ]);
  if(!garment) return res.status(409).json({message:"The weekly collection changed."});
  if(!picture) return res.status(502).json({message:"Could not open the fitting photo."});
  req.files={person_image:[{buffer:picture,mimetype:"image/webp"}],
    garment_image:[{buffer:garment,mimetype:"image/webp"}]};
  req.weeklyRunway=true;
  req.runwayPaidConfirmed=req.body?.confirm_ten_credits===true;
  req.body={mode:"quality",action:"try_on",request_key:keys[0].request_key,
    category:req.body?.category || "auto",garment_photo_type:pair.flat_lay?"flat-lay":"auto"};
  return require("../controllers/creators/creatorVirtualTryOnController").start(req,res);
}
router.post("/weekly/:id",mutations,startWeekly);
module.exports=router;
module.exports.startWeekly=startWeekly;
