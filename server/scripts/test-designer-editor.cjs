"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { isolatedServer } = require("./support/isolated-app.cjs");
const { sandboxDatabase } = require("./support/sandbox-database.cjs");

test("designer editor saves, reopens and publishes only the owner's work", async t => {
  require("dotenv").config({ quiet: true });
  const sandbox = await sandboxDatabase();
  t.after(() => sandbox.dispose());
  const db = sandbox.pool;
  const controller = isolatedServer({ db }).load("controllers/designerController.js");
  const owner = randomUUID(), other = randomUUID();
  for (const id of [owner, other]) {
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'designer','Designer',$2,'test')", [id, id+"@example.invalid"]);
  }
  let projectId;
  const call = (action, id, body = {}, file, query) => controller[action](
    { user: { id, role: "designer" }, params: { projectId }, body, file, query },
    { status(code) { this.code = code; return this; }, json(payload) { return { code: this.code, ...payload }; } }
  );
  const project = { document: { name: "Test jacket" }, layers: [], objects: {}, thumbnail: "data:image/png;base64,AAAA" };
  const save = { project_data: project, client_save_id: randomUUID() };
  const results = await Promise.all([1,2].map(() => call("createEditorProject",owner,save)));
  assert.deepEqual(results.map(r => r.code).sort(), [200,201]);
  projectId = results[0].data.id;
  assert.equal(results[1].data.id,projectId);
  assert.equal((await call("getMyEditorProjects",owner)).data[0].thumbnail,project.thumbnail);
  assert.deepEqual((await call("getMyEditorProjects",other)).data,[]);
  for (const action of ["getEditorProject","updateEditorProject","shareEditorProject"]) {
    assert.equal((await call(action,other,save)).code,404);
  }
  const update = { project_data: project, expected_version: 1, title: "New jacket" };
  assert.equal((await call("updateEditorProject",owner,update)).code,200);
  assert.equal((await call("updateEditorProject",owner,update)).code,409);
  assert.equal((await call("getEditorProject",owner)).data.title,update.title);
  assert.equal((await call("createEditorProject",owner,save)).data.id,projectId);
  const style = (await db.query("SELECT id FROM showcase_discovery_terms WHERE is_active AND group_type='style' LIMIT 1")).rows[0];
  const body = { title: update.title, description: "Denim jacket", showcase_term_ids: JSON.stringify([style.id]), tags: ["jacket","denim"] };
  const result = await call("shareEditorProject",owner,body,{path:"https://example.invalid/test.png",mimetype:"image/png"});
  assert.equal(result.code,201,result.message);
  assert.equal((await db.query("SELECT owner_id FROM designs WHERE editor_project_id=$1",[projectId])).rows[0].owner_id,owner);
  const list = (collection, page = 1, id = owner) =>
    call("getMyInventory", id, {}, null, { collection, page, limit: 1 });
  assert.equal((await list("published")).data[0].editor_project_id,projectId);
  assert.deepEqual((await list("uploads")).data,[]);
  assert.deepEqual((await list("published",1,other)).data,[]);
  assert.equal((await list("invalid")).code,400);
  await db.query(`
    INSERT INTO designs(canvas_state,owner_id,title,sku,slug,source_type,is_public,is_published)
    VALUES ('{}',$1,'Private jacket','PRIVATE-1','private-jacket','upload',false,false),
           ('{}',$1,'Public jacket','PUBLIC-1','public-jacket','upload',true,true),
           ('{}',$1,'Draft jacket','DRAFT-1','draft-jacket','upload',true,false)`,[owner]);
  const first = await list("published"), second = await list("published",2);
  assert.equal(first.pagination.has_more,true);
  assert.equal(second.pagination.has_more,false);
  assert.deepEqual([first.data[0].title,second.data[0].title].sort(),["New jacket","Public jacket"]);
  const uploads = await call("getMyInventory",owner,{},null,{collection:"uploads"});
  assert.deepEqual(uploads.data.map(row=>row.title).sort(),["Draft jacket","Private jacket","Public jacket"]);
  assert.equal((await call("getMyInventory",owner)).data.length,4);
  const choices=require("../services/designClassification");
  const firstChoice=key=>[...choices["SHOWCASE_"+key]][0];
  const files=Array.from({length:4},(_,i)=>({filename:"test"+i,path:"https://example.invalid/test"+i+".png",mimetype:"image/png",size:1500}));
  const submit = (files, visibility = "public") => controller.uploadShowcaseDesign({user:{id:owner,role:"designer"},files,body:{
    ...body,visibility,title:"Jacket comparison",description:"Front and back sketch with matching finished design",
    image_labels:"Sketch|Final design|Front|Back",cover_index:"1",item_type:firstChoice("ITEM_TYPES"),
    fit_type:firstChoice("FIT_TYPES"),size_category:firstChoice("SIZE_CATEGORIES"),audience:firstChoice("AUDIENCES"),
    wear_category:firstChoice("WEAR_CATEGORIES"),season:firstChoice("SEASONS"),materials:[firstChoice("MATERIALS")]
  }},{status(n){this.code=n;return this;},json(value){return {code:this.code,...value};}});
  const uploaded=await submit(files);
  assert.equal(uploaded.code,201,uploaded.message);
  const gallery=(await call("getMyInventory",owner,{},null,{collection:"uploads"})).data.find(x=>x.id===uploaded.data.id);
  assert.equal(gallery.watermarked_preview_url,files[1].path);
  assert.deepEqual(gallery.images.map(x=>x.image_label),["Sketch","Final design","Front","Back"]);
  assert.deepEqual(gallery.images.map(x=>x.image_url),files.map(x=>x.path));
  const cloud = require("cloudinary").v2;
  const deleted = [];
  t.mock.method(cloud.uploader,"destroy",async (id,options)=>{
    deleted.push([id,options.type]);
    return {result:"ok"};
  });
  const privateFiles = files.map(file=>{
    const id = randomUUID();
    return {...file, designerUpload:true, privateGallery:true,
      filename:"designbyyou_private_gallery/"+owner+"/"+id,
      path:"/api/v1/designer/gallery-images/"+id};
  });
  const saved = await submit(privateFiles,"private");
  assert.equal(saved.code,201,saved.message);
  assert.equal(saved.data.is_public,false);
  assert.deepEqual(deleted,[]);
  assert.deepEqual((await call("getMyInventory",other,{},null,{collection:"uploads"})).data,[]);
  const assetId = privateFiles[0].path.split("/").pop();
  const read = id => controller.getPrivateGalleryImage({params:{assetId},user:{id}},
    {set(){},sendStatus(code){return code;}});
  let requested = false;
  t.mock.method(cloud.utils,"private_download_url",()=> "https://example.invalid/image");
  t.mock.method(globalThis,"fetch",async ()=>{requested=true;return {ok:false};});
  assert.equal(await read(other),404);
  assert.equal(requested,false);
  assert.equal(await read(owner),502);
  assert.equal(requested,true);
  const rejected = privateFiles.map(file=>({...file,filename:file.filename+"-rejected"}));
  assert.equal((await submit(rejected,"public")).code,400);
  assert.deepEqual(deleted,rejected.map(file=>[file.filename,"authenticated"]));
});
