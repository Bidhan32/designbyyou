"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const {sandboxDatabase} = require("./support/sandbox-database.cjs");
const {migrate} = require("./protect-designer-gallery.cjs");

test("legacy designer gallery and cover-only migration",async t=>{
  require("dotenv").config({quiet:true});
  const sandbox = await sandboxDatabase();
  t.after(()=>sandbox.dispose());
  const db = sandbox.pool;
  const owner = randomUUID();
  await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'designer','Designer',$2,'test')",
    [owner,owner+"@example.invalid"]);
  const live = process.env.TEST_GALLERY_PROVIDER==="live";
  const remote = new Map();
  const cloud = live ? require("cloudinary").v2 : {
    config:()=>({cloud_name:"example"}),
    api:{async resource(id){
      if (!remote.has(id)) throw {http_code:404};
      return remote.get(id);
    }},
    uploader:{async rename(source,destination,opts){
      assert.equal(opts.overwrite,false);
      assert.equal(opts.invalidate,true);
      const result = {...remote.get(source),public_id:destination,type:opts.to_type};
      remote.delete(source);
      remote.set(destination,result);
      return result;
    }},
    utils:{private_download_url:()=> "https://example.invalid/download"},
  };
  if(live) require("../middlewares/upload");
  else t.mock.method(globalThis,"fetch",async()=>new Response("png",{headers:{"content-type":"image/png"}}));
  const fixtures = [];
  for (const coverOnly of [true,false]) {
    const id = randomUUID();
    const asset = coverOnly ? id : randomUUID();
    const source = "designbyyou_previews/gallery-check-"+randomUUID();
    const dest = "designbyyou_private_gallery/"+owner+"/"+asset;
    let url = "https://res.cloudinary.com/example/image/upload/v123/"+source+".png";
    if (live) {
      const png = await require("sharp")({create:{width:10,height:12,channels:3,background:"#362616"}}).png().toBuffer();
      t.after(async()=>{
        for (const [key,type] of [[source,"upload"],[dest,"authenticated"]]) {
          const result = await cloud.uploader.destroy(key,{type,invalidate:true});
          assert.ok(["ok","not found"].includes(result.result));
        }
      });
      const uploaded = await cloud.uploader.upload("data:image/png;base64,"+png.toString("base64"),
        {public_id:source,overwrite:false,type:"upload"});
      url = uploaded.secure_url;
    } else remote.set(source,{public_id:source,type:"upload",format:"png",version:123,asset_id:asset});
    await db.query(`INSERT INTO designs(id,canvas_state,owner_id,title,sku,slug,source_type,is_public,is_published,watermarked_preview_url)
      VALUES ($1,'{}',$2,'Test',$3,$3,'upload',false,false,$4)`,[id,owner,"check-"+fixtures.length,url]);
    if(!coverOnly) await db.query(`INSERT INTO design_images(id,design_id,image_url,cloudinary_public_id,display_order,image_label)
      VALUES ($1,$2,$3,$4,1,'Sketch')`,[asset,id,url,source]);
    fixtures.push({asset,id,dest,coverOnly,url});
  }
  const empty = {eligible:0,migrated:0,review:0,failed:0};
  assert.deepEqual(await migrate(db,cloud),{...empty,eligible:2});
  const shared = randomUUID();
  await db.query(`INSERT INTO designs(id,canvas_state,owner_id,title,sku,slug,source_type,is_public,is_published,watermarked_preview_url)
    VALUES ($1,'{}',$2,'Test','shared','shared','upload',true,true,$3)`,[shared,owner,fixtures[0].url]);
  assert.deepEqual(await migrate(db,cloud),{...empty,eligible:1,review:1});
  await db.query("DELETE FROM designs WHERE id=$1",[shared]);
  if (!live) {
    const failure = t.mock.method(globalThis,"fetch",async()=>new Response(null,{status:503}));
    assert.equal((await migrate(db,cloud,true)).failed,2);
    failure.mock.restore();
  }
  assert.deepEqual(await migrate(db,cloud,true),{...empty,eligible:2,migrated:2});
  assert.deepEqual(await migrate(db,cloud,true),empty);
  for(const {asset,id,dest,coverOnly} of fixtures) {
    const {rows:[item]}=await db.query(`SELECT i.*,d.watermarked_preview_url AS cover FROM designs d
      JOIN design_images i ON i.design_id=d.id WHERE d.id=$1`,[id]);
    assert.equal(item.image_url,"/api/v1/designer/gallery-images/"+asset+".png");
    assert.equal(item.cover,item.image_url);
    assert.equal(item.cloudinary_public_id,dest);
    assert.equal(item.image_label,coverOnly?null:"Sketch");
  }
});
