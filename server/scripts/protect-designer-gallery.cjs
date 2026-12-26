"use strict";
// Run after the owner-only gallery route and frontend are deployed.
// Default is a read-only inventory. --apply moves only unshared, verified assets.
const { download } = require("../services/designerGallery");
const prefix = "/api/v1/designer/gallery-images/";
const scope = `d.source_type='upload' AND NOT d.is_public AND NOT d.is_published
  AND d.editor_project_id IS NULL AND u.role='designer'`;

function parseAsset(url, name) {
  const match = /^https:\/\/res\.cloudinary\.com\/([^/]+)\/image\/upload\/(?:v(\d+)\/)?(designbyyou_previews\/[a-zA-Z0-9_-]+)\.(jpg|jpeg|png|webp|avif)$/.exec(url);
  if (!match || match[1] !== name) return null;
  return { version:match[2], source:match[3], format:match[4] };
}

async function migrate(db, cloud, apply = false) {
  const stats = {eligible:0, migrated:0, review:0, failed:0};
  const {rows} = await db.query(`SELECT d.id FROM designs d JOIN users u ON u.id=d.owner_id
    WHERE ${scope} AND (d.watermarked_preview_url NOT LIKE $1 OR EXISTS
      (SELECT 1 FROM design_images i WHERE i.design_id=d.id AND i.image_url NOT LIKE $1))
    ORDER BY d.id`, [prefix+"%"]);
  for (const {id} of rows) {
    const client = await db.connect();
    let moved = 0;
    try {
      await client.query("BEGIN");
      const {rows:[design]} = await client.query(`SELECT d.owner_id, d.watermarked_preview_url AS cover
        FROM designs d JOIN users u ON u.id=d.owner_id WHERE d.id=$1 AND ${scope} FOR UPDATE OF d`, [id]);
      if (!design) {
        await client.query("ROLLBACK");
        continue;
      }
      const {rows:images} = await client.query("SELECT * FROM design_images WHERE design_id=$1 ORDER BY display_order FOR UPDATE",[id]);
      if (!images.length && design.cover) images.push({id, image_url:design.cover, coverOnly:true});
      if (design.cover && !images.some(image=>image.image_url===design.cover)) stats.review++;
      for (const image of images) {
        if (image.image_url.startsWith(prefix)) continue;
        const asset = parseAsset(image.image_url,cloud.config().cloud_name);
        if (!asset || (!image.coverOnly && image.cloudinary_public_id!==asset.source)) {
          stats.review++;
          continue;
        }
        const shared = await client.query(`SELECT 1 FROM design_images WHERE id<>$1 AND
            (cloudinary_public_id=$2 OR strpos(image_url,$2||'.')>0)
          UNION ALL SELECT 1 FROM designs WHERE id<>$3 AND
            (strpos(watermarked_preview_url,$2||'.')>0 OR strpos(high_res_file_url,$2||'.')>0) LIMIT 1`,
          [image.id,asset.source,id]);
        if (shared.rows.length) {
          stats.review++;
          continue;
        }
        stats.eligible++;
        if (!apply) continue;
        // Stable destination permits retry after a lost response or database rollback.
        const destination = "designbyyou_private_gallery/"+design.owner_id+"/"+image.id;
        let original;
        try {
          original = await cloud.api.resource(asset.source,{resource_type:"image",type:"upload"});
        } catch (error) {
          if (error.http_code!==404) throw error;
        }
        if (original && (original.public_id!==asset.source || original.format!==asset.format ||
            (asset.version && String(original.version)!==asset.version))) {
          stats.review++;
          continue;
        }
        const result = original
          ? await cloud.uploader.rename(asset.source,destination,{
              resource_type:"image",type:"upload",to_type:"authenticated",overwrite:false,invalidate:true,
            })
          : await cloud.api.resource(destination,{resource_type:"image",type:"authenticated"});
        if (result.public_id!==destination || result.type!=="authenticated" || result.format!==asset.format ||
            (original && original.asset_id!==result.asset_id)) throw new Error("Unexpected asset");
        const response = await download(destination,asset.format,cloud);
        const bytes = await response.arrayBuffer();
        if (!bytes.byteLength || (result.bytes && result.bytes!==bytes.byteLength)) throw new Error("Incomplete preview");
        const path = prefix+image.id+"."+asset.format;
        if (image.coverOnly) {
          await client.query(`INSERT INTO design_images(id,design_id,image_url,cloudinary_public_id,display_order)
            VALUES ($1,$1,$2,$3,1)`,[id,path,destination]);
        } else {
          await client.query("UPDATE design_images SET image_url=$2,cloudinary_public_id=$3 WHERE id=$1",
            [image.id,path,destination]);
        }
        if (design.cover===image.image_url) {
          await client.query("UPDATE designs SET watermarked_preview_url=$2,updated_at=NOW() WHERE id=$1",[id,path]);
        }
        moved++;
      }
      await client.query("COMMIT");
      stats.migrated+=moved;
    } catch (error) {
      await client.query("ROLLBACK");
      stats.failed++;
      console.error("Gallery migration needs retry",id,error.http_code || error.code || error.name);
    } finally {
      client.release();
    }
  }
  return stats;
}

module.exports = { migrate };
if (require.main === module) {
  require("dotenv").config({quiet:true});
  require("../middlewares/upload");
  const db = require("../config/db");
  const apply = process.argv.length===3 && process.argv[2]==="--apply";
  migrate(db,require("cloudinary").v2,apply).then(stats=>{
    console.log(apply?"Apply":"Read-only inventory",stats);
    if (stats.failed || stats.review) process.exitCode=1;
  }).catch(error=>{
    console.error("Gallery inventory failed",error.code || error.name);
    process.exitCode=1;
  }).finally(()=>db.end());
}
