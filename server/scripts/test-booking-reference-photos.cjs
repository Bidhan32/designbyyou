const test=require("node:test");
const assert=require("node:assert/strict");
const sharp=require("sharp");
const {sanitizeReference}=require("../services/bookingToolReference");

test("booking accepts a selected design plus three distinct validated photo slots",async()=>{
  const png=await sharp({create:{width:16,height:24,channels:3,background:"white"}}).png().toBuffer();
  const images=["Result","Uploaded reference","Uploaded reference 2","Uploaded reference 3"]
    .map(label=>({label,src:"data:image/png;base64,"+png.toString("base64")}));
  const check=items=>sanitizeReference({tool:"Uploaded design",images:items},{allowUpload:true});
  const saved=await check(images);
  assert.deepEqual(saved.images.map(i=>i.label),images.map(i=>i.label));
  assert.ok(saved.images.every(i=>i.src.startsWith("data:image/webp;base64,")));
  assert.equal(await check([...images,images[1]]),false);
  assert.equal(await check([...images,{...images[1],label:"Uploaded reference 4"}]),false);
  assert.equal(await check([{...images[2],src:"data:image/png;base64,AAAA"}]),false);
  assert.equal(await sanitizeReference({tool:"Uploaded design",images}),false);
});
