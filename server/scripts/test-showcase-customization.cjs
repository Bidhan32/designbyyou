const {test}=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");

// Exercise the actual controller and project validation without opening a database.
const dbPath=require.resolve("../config/db");
const db={};
require.cache[dbPath]={id:dbPath,loaded:true,exports:db};
const {openShowcaseDesignInEditor:open,updateEditorProject}=require("../controllers/creators/creatorController");
const viewer=randomUUID(), design=randomUUID(), author=randomUUID();
const cover="https://example.test/cover.png";
const layers={document:{name:"Published"},layers:[{id:"a"}],objects:{a:{type:"text",text:"published layer"}}};
const source={id:design,title:"Dress",owner_id:author,owner_role:"designer",source_type:"fashion_editor",
  editor_project_id:"45",is_editable:true,allow_remix:true,canvas_state:layers,watermarked_preview_url:cover};
const photos=[cover,"https://example.test/back.png"].map((image_url,i)=>({id:randomUUID(),image_url,design_id:design,display_order:i+1}));

async function run({item=source,body={},role="creator",existing}={}){
  const result={};
  const rows=(...values)=>({rows:values});
  db.connect=async()=>({release(){},async query(sql,args){
    if(["BEGIN","COMMIT","ROLLBACK"].includes(sql))return rows();
    if(sql.includes("FROM designs d")){
      assert.match(sql,/d.is_public = TRUE/);
      assert.match(sql,/d.is_published = TRUE/);
      assert.match(sql,/u.approval_status = 'approved'/);
      assert.match(sql,/d.allow_remix IS TRUE/);
      assert.deepEqual(args,[design,viewer]);
      return item?rows(item):rows();
    }
    if(sql.includes("FROM public.design_images")){
      if(sql.includes("img.image_url = $2")){
        assert.deepEqual(args,[design,cover]);
        return rows(photos[0]);
      }
      assert.equal(args[1],design);
      return rows(...photos.filter(p=>[args[0]].flat().includes(p.id)));
    }
    if(sql.includes("FROM editor_projects")){
      if(sql.includes("WHERE id = $1")){
        assert.equal(args[1],item.owner_id);
        assert.doesNotMatch(sql,/project_data/);
        return rows({id:"45",owner_id:item.owner_id});
      }
      assert.equal(args[0],viewer);
      result.lookup=args[1];
      return existing?rows(existing):rows();
    }
    if(sql.includes("INSERT INTO editor_projects")){
      assert.equal(args[0],viewer);
      result.project=JSON.parse(args[2]);
      result.sourceProject=args[5];
      return rows({id:"56"});
    }
    throw Error("Unexpected query "+sql.slice(0,100));
  }});
  await open({user:{role,id:viewer},params:{designId:design},body},{
    status(code){result.status=code;return this;},json(response){result.data=response.data;}
  });
  return result;
}

test("remix imports published layers into the creator's private project",async()=>{
  const result=await run();
  assert.equal(result.status,201);
  assert.equal(result.data.mode,"project_copy");
  assert.equal(result.sourceProject,"45");
  assert.deepEqual(result.project.objects,layers.objects);
  assert.deepEqual(result.project.editorSourceGuard,{designId:design,designerId:author});
  assert.equal(layers.document.name,"Published");
});
test("disabled remix or non-editable publication imports only the public image",async()=>{
  for(const flags of [{allow_remix:false},{is_editable:false}]){
    const result=await run({item:{...source,...flags},body:{allow_remix:true}});
    assert.equal(result.status,201);
    assert.equal(result.sourceProject,null);
    assert.equal(result.data.mode,"image_import");
    assert.deepEqual(Object.values(result.project.objects).map(o=>o.src),[cover]);
    assert.equal(result.project.layers[0].locked,false);
  }
});
test("gallery card and selected cover reuse the creator's existing image copy",async()=>{
  const item={...source,source_type:"upload",allow_remix:false};
  for(const body of [{},{image_id:photos[0].id}]){
    const result=await run({item,body,existing:{id:"77"}});
    assert.equal(result.lookup,photos[0].id);
    assert.equal(result.data.project_id,"77");
    assert.equal(result.data.reused,true);
    assert.equal(result.project,undefined);
  }
});
test("explicit selections import only the requested photos in gallery order",async()=>{
  const single=await run({body:{image_id:photos[1].id}});
  assert.deepEqual(Object.values(single.project.objects).map(o=>o.src),[photos[1].image_url]);
  const multi=await run({body:{image_ids:photos.map(p=>p.id).reverse()}});
  assert.equal(multi.project.layers.length,2);
  assert.deepEqual(Object.values(multi.project.objects).map(o=>o.src),photos.map(p=>p.image_url));
});
test("no blank project or unrelated photo is imported",async()=>{
  assert.equal((await run({item:null})).status,404);
  assert.equal((await run({role:"designer"})).status,403);
  assert.equal((await run({body:{image_id:randomUUID()}})).status,404);
  const missing=await run({item:{...source,allow_remix:false,watermarked_preview_url:null}});
  assert.equal(missing.status,409);
  assert.equal(missing.project,undefined);
});

test("both legacy remix actions copy published layers without reading private drafts",async()=>{
  const {remixEditorProject}=require("../controllers/designerController");
  const {remixCreatorShowcaseDesign}=require("../controllers/creators/creatorController");
  for(const action of [remixEditorProject,remixCreatorShowcaseDesign]){
    let status,copy;
    db.connect=async()=>({release(){},async query(sql,args){
      if(["BEGIN","COMMIT","ROLLBACK"].includes(sql))return {rows:[]};
      if(sql.includes("INSERT INTO editor_projects")){
        copy=JSON.parse(args[2]);
        return {rows:[{id:"89"}]};
      }
      assert.match(sql,/d\.canvas_state AS project_data/);
      assert.doesNotMatch(sql,/ep\.(project_data|preview_url|title)/);
      assert.match(sql,/d\.allow_remix/);
      return {rows:[{...source,project_data:layers}]};
    }});
    await action({user:{id:viewer,role:action===remixEditorProject?"designer":"creator"},
      params:{designId:design,projectId:"45"},body:{}},{status(code){status=code;return this;},json(){}});
    assert.equal(status,201);
    assert.deepEqual(copy.objects,layers.objects);
  }
});

test("saving preserves server linkage, backfills older designer imports and ignores submitted ownership",async()=>{
  const guard={designId:design,designerId:author};
  const claimed={designId:randomUUID(),designerId:randomUUID()};
  for(const existing of [{project_data:{editorSourceGuard:guard}}, {source_design_id:design}, {}]){
    let saved,status;
    db.connect=async()=>({release(){},async query(sql,args){
      if(["BEGIN","COMMIT","ROLLBACK"].includes(sql))return {rows:[]};
      if(sql.includes("FROM editor_projects")){
        assert.deepEqual(args,["56",viewer]);
        return {rows:[{id:"56",version:1,project_data:{},...existing}]};
      }
      if(sql.includes("FROM public.designs"))return {rows:[{id:design,owner_id:author,role:"designer",
        approval_status:"approved",is_public:true,is_published:true,watermarked_preview_url:cover}]};
      if(sql.includes("FROM public.design_images"))return {rows:photos};
      assert.match(sql,/UPDATE editor_projects/);
      saved=JSON.parse(args[1]);
      return {rows:[{id:"56",version:2}]};
    }});
    await updateEditorProject({user:{id:viewer,role:"creator"},params:{projectId:"56"},
      body:{expected_version:1,project_data:{...layers,editorSourceGuard:claimed,bookingOriginal:claimed}}},{
      status(value){status=value;return this;},json(){}
    });
    assert.equal(status,200);
    assert.equal(saved.bookingOriginal,undefined);
    assert.deepEqual(saved.editorSourceGuard,existing.project_data || existing.source_design_id ? guard : undefined);
  }
});
