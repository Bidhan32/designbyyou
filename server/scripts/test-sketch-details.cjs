const {test}=require("node:test");
const assert=require("node:assert/strict");
const sharp=require("sharp");
const {sheetPieces}=require("../services/sketchDetails");
const queue=require("../services/ai/falImageQueue");

test("frame a small sketch without trimming edge art or a photographic background",async()=>{
  const {frameSketch}=require("../services/sketchDetails");
  const sample=(left,background)=>sharp({create:{width:600,height:600,channels:3,background}})
    .composite([{input:{create:{width:200,height:300,channels:3,background:"#222222"}},left,top:120}])
    .png().toBuffer();
  const framed=await frameSketch(await sample(150,"white"));
  const meta=await sharp(framed).metadata();
  assert.equal(meta.width,248);assert.equal(meta.height,348);
  for(const input of [await sample(0,"white"),await sample(150,"#eeeeee")]){
    assert.equal(await frameSketch(input),input);
  }
});

test("five centered garment crops preserve order, leave margins out and never invent slots",()=>{
  const url="https://res.cloudinary.com/example/image/upload/v9/garment.jpg";
  const pieces=sheetPieces(url,5);
  assert.equal(pieces.length,5);
  for(const [i,offset] of ["x_20,y_20","x_980,y_20","x_1940,y_20","x_500,y_1220","x_1460,y_1220"].entries()){
    assert.ok(pieces[i].includes(offset+",w_920,h_1160/v9/garment.jpg"));
  }
  assert.deepEqual(sheetPieces(url,1),[]);
  assert.deepEqual(sheetPieces(null,5),[]);
  assert.deepEqual(sheetPieces("invalid",3),[]);
  assert.ok(sheetPieces(url,4)[2].includes("x_20,y_1220"));
});
test("two-tone sketches receive independent orientation instructions and old jobs keep their renderer",async t=>{
  const calls=[];
  t.mock.method(queue,"submitImage",async(model,input)=>{
    calls.push({model,input}); return "request-"+calls.length;
  });
  t.mock.method(queue,"getImageStatus",async(model)=>({status:"completed",output:[model]}));
  const fal=require("../services/FalSketchToImageService");
  const image=await sharp({create:{width:240,height:240,channels:3,background:"#ededed"}})
    .composite([{input:{create:{width:76,height:165,channels:3,background:"#151515"}},left:40,top:50}])
    .jpeg().toBuffer();
  const flipped=await sharp(image).flop().toBuffer();
  const token=await fal.startSketchSheet([image,flipped],"Preserve lacing.");
  assert.match(calls[0].input.prompt,/left torso/);
  assert.match(calls[1].input.prompt,/right torso/);
  assert.equal(calls[0].input.image_urls.length,1);
  assert.equal(calls[0].input.limit_generations,true);
  assert.deepEqual((await fal.getSketchStatus(token)).output,[fal.MODEL,fal.MODEL]);
  assert.deepEqual((await fal.getSketchStatus("previous")).output,[fal.LEGACY]);
  const legacy=await fal.startSketchSheet([image],"Keep shape",null,null,fal.LEGACY);
  assert.equal(calls[2].model,fal.LEGACY);
  assert.ok(calls[2].input.image_url);
  assert.deepEqual((await fal.getSketchStatus(legacy,fal.LEGACY)).output,[fal.LEGACY]);
});
