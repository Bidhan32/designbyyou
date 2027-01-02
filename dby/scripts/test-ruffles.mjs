import test from "node:test";
import assert from "node:assert/strict";
import {createCanvas} from "canvas";
import {createHash} from "node:crypto";
import {ruffles,ruffleFamilies,ruffleById} from "../src/pages/sketches/brushes/Ruffles.js";
import {paintFashion,fashionPreset} from "../src/pages/sketches/brushes/StampBrush.js";
import {trimFamily} from "../src/pages/sketches/brushes/TrimStyles.js";

function render(id,points=[20,64,490,64],extra={}){
  const canvas=createCanvas(512,128),ctx=canvas.getContext("2d");
  ctx.globalAlpha=.87;
  paintFashion(ctx,points,{id,size:55,color:"#96758a",spacing:1,...extra});
  assert.ok(Math.abs(ctx.globalAlpha-.87)<.001);
  const pixels=ctx.getImageData(0,0,512,128).data;
  const shades=new Set();
  for(let i=0;i<pixels.length;i+=4)if(pixels[i+3])shades.add(pixels[i]);
  assert.ok(shades.size>8,id);
  return createHash("sha256").update(pixels).digest("hex");
}

test("60 ruffles have unique project IDs and distinct folds at identical size and colour",()=>{
  assert.equal(ruffles.length,60);
  assert.equal(new Set(ruffles.map(r=>r.id)).size,60);
  assert.deepEqual(ruffleFamilies.map(family=>ruffles.filter(r=>r.ruffleFamily===family).length),[8,8,8,8,8,8,8,4]);
  const samples=new Set();
  for(const {id} of ruffles){
    assert.equal(fashionPreset(id),ruffleById(id));
    assert.equal(trimFamily(id),"Ruffles");
    samples.add(render(id));
  }
  assert.equal(samples.size,60);
  for(const id of ["ruffle","tiers","gather","accordion","boxfold"]){
    assert.equal(trimFamily(id),"Folds");
    assert.ok(fashionPreset(id));
  }
});

test("curved strokes, reversed direction, spacing, taps and closed edges render consistently",()=>{
  for(const family of ruffleFamilies){
    const {id}=ruffles.find(r=>r.ruffleFamily===family);
    const points=[40,70,115,50,180,46,260,58,350,77,425,64];
    const result=render(id,points);
    assert.equal(render(id,points),result);
    assert.notEqual(render(id,points,{reverse:true}),result);
    assert.notEqual(render(id,points,{spacing:1.6}),result);
    render(id,[210,64]);
    render(id,[40,30,420,30,420,90,40,90,40,30]);
  }
});

import {ruffleOptions,rufflePath} from "../src/pages/sketches/brushes/Ruffles.js";
import {trimRecipe} from "../src/pages/sketches/editor/trimRecipe.js";

test("ruffle placement, flip, bounded controls and saved trim recipes",()=>{
  const id="ruffle-double", raw=[20,40,50,88,220,40];
  assert.equal(rufflePath(raw,ruffleOptions(id)),raw);
  assert.deepEqual(rufflePath(raw,ruffleOptions(id,null,true)),[20,40,220,40]);
  const recipe=trimRecipe({version:1,id,ruffle:{path:"curve",bend:90,bias:5,tiers:8,start:0}});
  assert.equal(recipe.ruffle.bend,65);
  assert.equal(recipe.ruffle.bias,10);
  assert.equal(recipe.ruffle.tiers,5);
  assert.deepEqual(trimRecipe(JSON.parse(JSON.stringify(recipe))),recipe);
  for(const sign of [-1,1]){
    const path=rufflePath(raw,{...recipe.ruffle,bend:sign*32});
    assert.deepEqual(path.slice(0,2),[20,40]);
    assert.deepEqual(path.slice(-2),[220,40]);
    assert.ok((path[3]-40)*sign>0);
  }
});

test("fold controls change rendered pixels independently",()=>{
  const id="ruffle-double",base=render(id);
  render(id,[240,64,245,64],{ruffle:{start:0,end:0}});
  for(const [key,value] of Object.entries({flow:90,relief:80,variation:70,depth:50,fullness:64,wave:70,tiers:4,start:5,end:5})){
    assert.notEqual(render(id,undefined,{ruffle:{[key]:value}}),base,key);
  }
});

import {ruffleFinishes} from "../src/pages/sketches/brushes/Ruffles.js";
import {makeFabricTile,validFabric} from "../src/pages/sketches/brushes/CustomFabric.js";

test("ruffle prints retain the silhouette and respond to rotation, scale and mix",()=>{
  const tile=createCanvas(40,32),ctx=tile.getContext("2d");
  ctx.fillStyle="#1a7877";ctx.fillRect(0,0,40,32);
  ctx.fillStyle="#fbd098";ctx.fillRect(0,0,8,32);
  const id="ruffle-double",fabricId="fabric-123";
  const sample=(opts={})=>render(id,undefined,{tile,ruffle:{fabricId,...opts}});
  const base=sample();
  assert.notEqual(base,render(id));
  assert.equal(sample({mix:0}),render(id));
  assert.notEqual(base,sample({angle:90}));
  assert.notEqual(base,sample({scale:180}));
  assert.equal(new Set(Object.keys(ruffleFinishes).map(finish=>sample({finish}))).size,8);
  const canvas=createCanvas(512,128),c=canvas.getContext("2d");
  paintFashion(c,[12,60,490,60],{id,size:42,tile,ruffle:{fabricId}});
  assert.equal(c.getImageData(0,0,512,20).data.some(Boolean),false);
  assert.equal(c.getImageData(0,105,512,23).data.some(Boolean),false);
  const src=makeFabricTile(tile,createCanvas(1,1));
  assert.ok(validFabric({id:fabricId,name:"Stripe",src}));
});

test("ruffle recipes only retain project fabric references and bounded effects",()=>{
  const id="ruffle-double";
  const bad=ruffleOptions(id,{finish:"constructor",fabricId:"https://invalid.example",scale:999,angle:-999,mix:NaN});
  assert.equal(bad.finish,"original");
  assert.equal(bad.fabricId,null);
  assert.deepEqual([bad.scale,bad.angle,bad.mix],[300,-180,85]);
  const ruffle={fabricId:"fabric-123",finish:"velvet",mix:68,scale:145,angle:-15};
  const recipe=trimRecipe({version:1,id,ruffle});
  for(const [key,value] of Object.entries(ruffle))assert.equal(recipe.ruffle[key],value);
});

test("edge sections follow distance across uneven segments without mutating the garment",()=>{
  const points=[0,0,10,0,100,0,100,100];
  const shape=points.slice();
  const opts=ruffleOptions("ruffle-double",{path:"edge",from:25,to:75});
  assert.deepEqual(rufflePath(points,opts,40),[50,0,100,0,100,50]);
  assert.deepEqual(rufflePath([0,0,100,0],{...opts,offset:50},40),[25,20,75,20]);
  assert.deepEqual(rufflePath(points,{...opts,from:0,to:100}),shape);
  assert.deepEqual(points,shape);
  const loop=rufflePath([0,0,100,0,100,100,0,100,0,0],{...opts,from:0,to:100,offset:-25},40);
  assert.deepEqual(loop.slice(0,2),loop.slice(-2));
  assert.ok(loop.every(Number.isFinite));
});
