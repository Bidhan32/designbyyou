const {test}=require("node:test");
const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {editorOriginal,matchesOriginal}=require("../services/editorOriginal");
const design={id:randomUUID(),owner_id:randomUUID(),role:"designer",full_name:"Designer",
  approval_status:"approved",is_public:true,is_published:true,watermarked_preview_url:"https://example.test/cover"};
const images=["front","back"].map(name=>({id:randomUUID(),design_id:design.id,image_url:"https://example.test/"+name}));
const many={source_image_ids:images.map(img=>img.id)};
function fixture(item=design,photos=images,lock=false){
  return {query:async(sql,args)=>{
    assert.equal(sql.includes("FOR SHARE"),lock);
    if(sql.includes("WHERE design_id="))return {rows:photos};
    if(sql.includes("design_images"))return {rows:photos.filter(p=>args[0].includes(p.id))};
    assert.equal(args[0],design.id);
    return {rows:[item]};
  }};
}
test("original comes from published design or selected gallery images, ignoring canvas claims",async()=>{
  const original=await editorOriginal(fixture(),{source_design_id:design.id,project_data:{designerId:"fake"}});
  assert.deepEqual(original.images,[design.watermarked_preview_url,...images.map(p=>p.image_url)]);
  assert.equal(original.designerId,design.owner_id);
  assert.ok(matchesOriginal(original,design.owner_id,design.id));
  assert.ok(!matchesOriginal(original,randomUUID(),design.id));
  assert.ok(!matchesOriginal(original,design.owner_id,randomUUID()));
  assert.deepEqual((await editorOriginal(fixture(),{source_image_id:images[1].id})).images,[images[1].image_url]);
  assert.deepEqual((await editorOriginal(fixture(design,images,true),many,true)).images,images.map(i=>i.image_url));
});
test("private, unavailable and inconsistent references cannot authorize a booking",async()=>{
  for(const db of [fixture({...design,is_published:false}),fixture({...design,is_public:false}),
    fixture({...design,approval_status:"pending"}),fixture(design,images.slice(1)),
    fixture(design,[images[0],{...images[1],design_id:randomUUID()}])]){
    const result=await editorOriginal(db,many);
    assert.deepEqual(result,{unavailable:true});
    assert.equal(matchesOriginal(result,design.owner_id),false);
  }
});
test("plain projects keep designer choice, stale linked requests fail",async()=>{
  assert.equal(await editorOriginal({}, {project_data:{bookingOriginal:design}}),null);
  assert.equal(await editorOriginal(fixture({...design,role:"creator"}),many),null);
  const editorSourceGuard={designerId:design.owner_id,designId:design.id};
  for(const project of [{project_data:{editorSourceGuard}},{source_guard:editorSourceGuard},
    {...many,source_guard:{...editorSourceGuard,designerId:randomUUID()}}]){
    const result=await editorOriginal(fixture(),project);
    assert.deepEqual(result,{unavailable:true});
    assert.equal(matchesOriginal(result,randomUUID()),false);
  }
  assert.equal(matchesOriginal(null,randomUUID()),true);
  assert.equal(matchesOriginal(null,randomUUID(),design.id),false);
});

test("owned project response links the designer and the booking controller rejects a swapped recipient before payment",async()=>{
  const dbPath=require.resolve("../config/db"),user={id:randomUUID(),role:"creator"};
  let unexpected=false;
  const db={query:async(sql,values)=>{
    if(sql.includes("FROM bookings"))return {rows:[]};
    if(sql.includes("FROM public.designs"))return fixture().query(sql,values);
    if(sql.includes("FROM editor_projects") || sql.includes("FROM public.editor_projects")){
      assert.deepEqual(values,["321",user.id]);
      assert.match(sql,/owner_id = \$2/);
      assert.match(sql,/source_image_ids/);
      return {rows:[{id:"321",version:5,...many}]};
    }
    if(sql.includes("FROM public.design_images"))return fixture().query(sql,values);
    unexpected=true;
    throw Error("Unexpected database operation");
  }};
  require.cache[dbPath]={id:dbPath,loaded:true,exports:db};
  const {getEditorProject}=require("../controllers/creators/creatorController");
  const {createP2PBooking}=require("../controllers/P2PBookingController");
  const res={status(code){this.code=code;return this;},json(body){this.body=body;}};
  await getEditorProject({user,params:{projectId:"321"}},res);
  assert.equal(res.code,200);
  assert.equal(res.body.data.original.designerId,design.owner_id);
  await createP2PBooking({user,body:{
    client_request_id:randomUUID(),receiver_id:randomUUID(),booking_type:"commission",
    brief_text:"Test the original designer for this garment.",agreed_price:100,
    deadline:new Date(Date.now()+30*86400000).toISOString(),editor_project_id:"321",
    editor_project_version:5,original_design_id:design.id
  }},res);
  assert.equal(res.code,409,JSON.stringify(res.body));
  assert.match(JSON.stringify(res.body),/EDITOR_SOURCE_CHANGED/);
  assert.equal(unexpected,false);
});
