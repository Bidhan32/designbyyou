import test from "node:test";
import assert from "node:assert/strict";
import {createCanvas,DOMMatrix,Image} from "canvas";
import {drawFabricLayers} from "../src/pages/sketches/editor/imageFabric.js";

globalThis.document={createElement:()=>createCanvas(1,1)};
globalThis.DOMMatrix=DOMMatrix;
const pixel=(canvas,x)=>[...canvas.getContext("2d").getImageData(x,2,1,1).data];
const make=()=>createCanvas(40,10);
const rect=(canvas,x,w,colour)=>{
  const ctx=canvas.getContext("2d");
  ctx.fillStyle=colour;
  ctx.fillRect(x,0,w,10);
};
const base=make(), mask=make();
rect(base,0,40,"#000838");
rect(base,0,5,"#000000");
rect(base,25,5,"#888899");
rect(base,30,10,"#fceded");
rect(mask,0,30,"white");
const marks=[{type:"auto",mask}];
const settings={lighting:"natural",colour:"#f0b090",opacity:100,shade:true};
test("large renders keep shading continuous across strip boundaries and cache stable mask tones",()=>{
  const source=createCanvas(1024,1050),out=createCanvas(1024,1050);
  const ctx=source.getContext("2d");
  ctx.fillStyle="#333";ctx.fillRect(0,0,1024,1050);
  ctx.fillStyle="#999";ctx.fillRect(0,1030,1024,20);
  const img=new Image();img.src=source.toDataURL();
  const selection=[{type:"all"}];
  for(const colour of ["#f0b090","#00ff00"]){
    drawFabricLayers(out,img,[{marks:selection,settings:{...settings,colour}}],0);
    const at=y=>Array.from(out.getContext("2d").getImageData(3,y,1,1).data);
    assert.deepEqual(at(511),at(512));
    assert.deepEqual(at(0),at(1024));
    assert.ok(at(1049)[2]>at(0)[2]);
  }
  assert.deepEqual(pixel(out,1),[0,255,0,255]);
});
test("navy to peach keeps folds, does not tint the background and supports flat or legacy shading",()=>{
  const out=make();
  const render=patch=>drawFabricLayers(out,base,[{marks,settings:{...settings,...patch}}]);
  render({});
  assert.deepEqual(pixel(out,15),[240,176,144,255]);
  assert.ok(pixel(out,2)[1]<176 && pixel(out,27)[1]>176);
  assert.deepEqual(pixel(out,32),pixel(base,32));
  render({shadows:0,highlights:0});
  assert.deepEqual(pixel(out,2),pixel(out,27));
  render({lighting:undefined});
  assert.equal(pixel(out,15)[0],0);
  render({opacity:50});
  assert.ok(Math.abs(pixel(out,15)[0]-120)<=1);
});
test("repeating fabric keeps transparent gaps, preserves pattern colours and respects erasing",()=>{
  const tile=createCanvas(10,10),out=make();
  rect(tile,0,4,"red");
  rect(tile,4,3,"lime");
  drawFabricLayers(out,base,[{marks:[...marks,{type:"erase",points:[[.55,.2]],size:.5}],
    settings:{...settings,tile,scale:25,angle:0,x:0,y:0}}]);
  assert.deepEqual(pixel(out,12),[255,0,0,255]);
  assert.deepEqual(pixel(out,15),[0,255,0,255]);
  for(const x of [18,22,32])assert.deepEqual(pixel(out,x),pixel(base,x));
});
test("cached lower layers match export after replacing or hiding a layer",()=>{
  const img=new Image(),preview=make(),out=make();
  img.src=base.toDataURL();
  const lower={marks,settings};
  for(const layer of [lower,lower,{...lower,hidden:true},{marks,settings:{...settings,colour:"#00ffee"}}]){
    const layers=[layer,{marks:[{type:"all"}],settings:{...settings,opacity:25}}];
    drawFabricLayers(preview,img,layers,1);
    drawFabricLayers(out,img,layers);
    assert.deepEqual(preview.toBuffer(),out.toBuffer());
  }
});
