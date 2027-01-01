import test from "node:test";
import assert from "node:assert/strict";
import {createCanvas,DOMMatrix,Image} from "canvas";
import {garmentMark,selectionFrame} from "../src/pages/sketches/editor/fabricFit.js";
import {drawFabricLayers} from "../src/pages/sketches/editor/imageFabric.js";

globalThis.document={createElement:()=>createCanvas(1,1)};
globalThis.DOMMatrix=DOMMatrix;
const pixel=(c,x,y)=>Array.from(c.getContext("2d").getImageData(x,y,1,1).data);
const w=180,h=140;
const labels=new Uint8Array(w*h),alpha=new Uint8Array(w*h);
const source=createCanvas(w,h),ctx=source.getContext("2d");
ctx.fillStyle="#e3d0aa";ctx.fillRect(0,0,w,h);
for(let y=15;y<125;y++)for(let x=35;x<145;x++){
  const i=y*w+x;
  labels[i]=1;alpha[i]=255;
  const n=Math.round(130+30*Math.sin(x*.28));
  ctx.fillStyle="rgb("+n+","+n+","+n+")";ctx.fillRect(x,y,1,1);
}
const result={labels,alpha,w,h,parts:[{name:"Bodice",id:1}]};
const marks=[garmentMark(result,true)];
const tile=createCanvas(40,40);
const ink=tile.getContext("2d");
ink.fillStyle="#ffcc99";ink.fillRect(0,0,40,40);
ink.fillStyle="#334455";ink.fillRect(0,0,20,40);
const settings={opacity:100,lighting:"natural",shade:true,colour:"#808080",scale:20,x:0,y:0,angle:0};
function render(patch,selection=marks){
  const out=createCanvas(w,h);
  drawFabricLayers(out,source,[{marks:selection,settings:{...settings,...patch}}]);
  return out;
}

test("automatic fit rejects ambiguous outfits and empty masks, manual detection can include both",()=>{
  const two={...result,parts:[{name:"1 / Top"},{name:"2 / Skirt"}]};
  assert.equal(garmentMark(null,true),null);
  assert.equal(garmentMark(two,true),null);
  assert.ok(garmentMark(two,false));
  assert.equal(selectionFrame(source,[]),null);
  assert.equal(selectionFrame(source,[{type:"auto",mask:createCanvas(w,h)}]),null);
});

test("single print fits the detected silhouette, respects erasing and leaves the background alone",()=>{
  const selection=[...marks,{type:"erase",size:.12,points:[[.5,.5],[.5,.6]]}];
  const frame=selectionFrame(source,selection);
  assert.equal(frame[0][0],34/w);
  assert.equal(frame[2][1],126/h);
  const out=render({tile,placement:"single",frame,shade:false},selection);
  assert.deepEqual(pixel(out,40,40),[51,68,85,255]);
  assert.deepEqual(pixel(out,135,40),[255,204,153,255]);
  for(const x of [10,90,160])assert.deepEqual(pixel(out,x,70),pixel(source,x,70));
});

test("fold detail increases local contrast and drape moves print without moving the mask",()=>{
  const plain=render({}),detail=render({foldDetail:100});
  const contrast=c=>pixel(c,50,60)[0]-pixel(c,61,60)[0];
  assert.ok(contrast(detail)>contrast(plain));
  const straight=render({tile,placement:"single"}),bent=render({tile,placement:"single",drape:100});
  assert.notDeepEqual(bent.toBuffer(),straight.toBuffer());
  for(const x of [34,145])assert.deepEqual(pixel(bent,x,70),pixel(source,x,70));
  assert.deepEqual(render({foldDetail:0,drape:0}).toBuffer(),plain.toBuffer());
  assert.deepEqual(render({foldDetail:100,drape:100,shade:false}).toBuffer(),render({shade:false}).toBuffer());
});

test("preview and export use original light after edits and restored settings",()=>{
  const img=new Image();img.src=source.toDataURL();
  const out=createCanvas(w,h),preview=createCanvas(w,h);
  for(const strength of [0,85,35]){
    const values={...settings,foldDetail:strength,drape:strength,textureBlend:"soft-light"};
    drawFabricLayers(preview,img,[{marks,settings:{...values,tile}}],0);
    drawFabricLayers(out,img,[{marks,settings:{...JSON.parse(JSON.stringify(values)),tile}}]);
    assert.deepEqual(preview.toBuffer(),out.toBuffer());
  }
});
