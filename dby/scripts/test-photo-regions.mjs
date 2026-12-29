import {test} from "node:test";
import assert from "node:assert/strict";
import {createCanvas} from "canvas";
import {detectRegions} from "../src/pages/sketches/editor/photoRegions.js";
import {partMask,photoParts} from "../src/pages/sketches/editor/detectPhotoParts.js";
import {drawFabricLayers,silhouette} from "../src/pages/sketches/editor/imageFabric.js";

globalThis.document={createElement:()=>createCanvas(1,1)};
const w=160,h=180;
function sample(shape){
  const image=createCanvas(w,h),ctx=image.getContext("2d");
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const value=shape(x,y);
    if(value){ctx.fillStyle=value;ctx.fillRect(x,y,1,1);}
  }
  const pixels=ctx.getImageData(0,0,w,h).data;
  const result=detectRegions(pixels,pixels,w,h);
  return {image,result,name:(x,y)=>result.parts.find(p=>p.id===result.labels[y*w+x])?.name};
}
const shirt=(x,y)=>y>=12 && y<155 && (x>=45 && x<115 || y>=20 && y<68 && x>=10 && x<150)
  && !(x>=66 && x<94 && y<28) && "#fff";

test("flat shirt separates visible sleeves and neckline and leaves transparent pixels clear",()=>{
  const {name,result}=sample(shirt);
  assert.equal(name(25,20),"Left sleeve");
  assert.equal(name(25,40),"Left sleeve");
  assert.equal(name(125,40),"Right sleeve");
  assert.equal(name(80,29),"Neckline");
  assert.equal(name(80,60),"Body");
  assert.equal(name(80,20),undefined);
  assert.equal(name(22,90),undefined);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)
    assert.equal(result.alpha[y*w+x],shirt(x,y)?255:0);
});

test("one corner touching the garment cannot turn its colour into background",()=>{
  const image=createCanvas(90,100),ctx=image.getContext("2d");
  ctx.fillStyle="white";ctx.fillRect(0,0,90,100);
  ctx.fillStyle="navy";ctx.fillRect(0,0,40,30);ctx.fillRect(20,10,45,80);
  const mask=silhouette(image).getContext("2d");
  assert.equal(mask.getImageData(35,50,1,1).data[3],255);
  assert.equal(mask.getImageData(70,50,1,1).data[3],0);
});

test("use visible seams or a physical gap without splitting plain material",()=>{
  const block=(x,y)=>x>=43 && x<118 && y>8 && y<165;
  const plain=sample((x,y)=>block(x,y) && "#969696");
  assert.deepEqual(plain.result.parts.map(p=>p.name),["Body"]);
  for(const gap of [true,false]){
    const {name}=sample((x,y)=>block(x,y) && (!gap || y<78 || y>90) && (gap||y<78?"#111":"#eee"));
    assert.equal(name(85,50),"Upper garment");
    assert.equal(name(85,124),"Lower garment");
  }
});
test("a fitted waist and expanding hem identify a skirt area",()=>{
  const {name}=sample((x,y)=>y>5 && y<170 && Math.abs(x-80)<20+Math.abs(y-74)*.4 && "#225599");
  assert.equal(name(80,130),"Skirt area");
  assert.equal(name(80,48),"Body");
});
test("side-by-side garments get independent labels",()=>{
  const {name}=sample((x,y)=>y>20 && y<130 && (x>10 && x<65 || x>90 && x<141) && "#fff");
  assert.notEqual(name(30,40),name(120,40));
  assert.equal(name(80,40),undefined);
});
test("offline fallback and region masks never bake selection highlights into exports",async()=>{
  const {image}=sample(shirt);
  const result=await photoParts(image);
  assert.equal(result.photo,false);
  const layer=result.parts.map(({id,name})=>({marks:[{type:"auto",region:name,mask:partMask(result,id)}],
    settings:{unpainted:true,colour:"#ff0000",opacity:100}}));
  const output=createCanvas(w,h),ctx=output.getContext("2d");
  const pixel=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data);
  const left=layer.findIndex(item=>item.marks[0].region==="Left sleeve");
  assert.ok(left>=0);
  drawFabricLayers(output,image,layer,left);
  assert.notDeepEqual(pixel(25,40),[255,255,255,255]);
  drawFabricLayers(output,image,layer);
  assert.deepEqual(ctx.getImageData(0,0,w,h).data,image.getContext("2d").getImageData(0,0,w,h).data);
  layer[left].settings.unpainted=false;
  layer[left].marks.push({type:"erase",size:.1,points:[[25/w,40/h]]});
  drawFabricLayers(output,image,layer);
  assert.deepEqual(pixel(25,40),[255,255,255,255]);
  assert.deepEqual(pixel(25,55),[255,0,0,255]);
  assert.deepEqual(pixel(130,40),[255,255,255,255]);
});
