"use strict";
// Uses a synthetic image only. Never reads designer records.
require("dotenv").config({quiet:true});
const { randomUUID } = require("node:crypto");
const { Readable } = require("node:stream");
const cloud = require("cloudinary").v2;
const { uploadDesignerGallery } = require("../middlewares/upload");
const { download } = require("../services/designerGallery");
const sharp = require("sharp");

async function check() {
  const png = await sharp({create:{width:24,height:16,channels:3,background:"#654321"}}).png().toBuffer();
  const owner = randomUUID();
  const file = await new Promise((resolve,reject) => uploadDesignerGallery.storage._handleFile(
    {user:{id:owner},body:{visibility:"private"}},
    {stream:Readable.from([png])}, (err,info)=>err?reject(err):resolve(info)));
  if (!file.filename.startsWith("designbyyou_private_gallery/"+owner+"/")) throw new Error("Unexpected asset");
  try {
    const response = await download(file.filename,"webp");
    const meta = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
    if (meta.format!=="webp" || meta.width!==24 || meta.height!==16) throw new Error("Invalid preview");
    const unsigned = cloud.url(file.filename,{secure:true,type:"authenticated",format:"webp",sign_url:false});
    const denied = await fetch(unsigned,{redirect:"error",signal:AbortSignal.timeout(12000)});
    await denied.body?.cancel();
    if (![401,403,404].includes(denied.status)) throw new Error("Unexpected unsigned response");
  } finally {
    const result = await cloud.uploader.destroy(file.filename,{type:"authenticated",invalidate:true});
    if (result.result!=="ok") throw new Error("Cleanup failed");
  }
  console.log("PASS private upload, signed read, unsigned denial and cleanup");
}
check().catch(err=>{
  console.error("Private gallery check failed",err.http_code || err.code || err.cause?.code || err.name);
  process.exitCode=1;
});
