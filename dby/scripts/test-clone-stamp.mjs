import test from "node:test";
import assert from "node:assert/strict";
import {createCanvas} from "canvas";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import {cloneSession,cropClone} from "../src/pages/sketches/editor/cloneStampEngine.js";

function fixture(){
  const [source,output,preview]=Array.from({length:3},()=>createCanvas(120,80));
  const ctx=source.getContext("2d");
  ctx.fillStyle="#ff0000";
  ctx.fillRect(0,0,20,30);
  ctx.fillStyle="#0000ff";
  ctx.fillRect(20,0,20,30);
  const tool=cloneSession(source,output,preview);
  const pixel=(x,y,canvas=output)=>[...canvas.getContext("2d").getImageData(x,y,1,1).data];
  return {tool,source,output,preview,pixel};
}
test("source follows brush, aligned strokes are reversible and the reference stays untouched",()=>{
  const {tool,pixel,source,preview}=fixture();
  const start={x:60,y:40};
  assert.throws(()=>tool.start(start,8,1),/Pick/);
  tool.select({x:10,y:10});
  tool.start(start,8,1);
  tool.move({x:80,y:40});
  tool.preview();
  assert.deepEqual(pixel(60,40,preview),[255,0,0,255]);
  assert.deepEqual(pixel(80,40,preview),[0,0,255,255]);
  assert.equal(pixel(60,40)[3],0);
  tool.finish();
  assert.equal(pixel(60,40,preview)[3],0);
  assert.equal(pixel(60,40,source)[3],0);
  assert.deepEqual(tool.sample({x:72,y:50}),{x:22,y:20});
  tool.start({x:72,y:50},8,.5);
  tool.finish();
  assert.deepEqual(pixel(72,50),[0,0,255,128]);
  tool.undo();
  assert.equal(pixel(72,50)[3],0);
  tool.redo();
  assert.deepEqual(pixel(72,50),[0,0,255,128]);
  tool.undo();
  tool.select({x:10,y:10});
  tool.start({x:90,y:60},6,1);
  tool.finish();
  assert.equal(tool.status().redo,0);
  assert.deepEqual(pixel(90,60),[255,0,0,255]);
});
test("cancellation, empty areas and sampling past the source edge never wrap",()=>{
  const {tool,pixel,output}=fixture();
  tool.select({x:2,y:10});
  tool.start({x:80,y:20},12,1);
  tool.cancel();
  assert.equal(tool.status().undo,0);
  assert.throws(()=>cropClone(output,{width:120,height:80}),/No visible/);
  tool.start({x:80,y:20},12,1);
  tool.move({x:60,y:20});
  tool.finish();
  assert.equal(pixel(70,20)[3],0);
  assert.throws(()=>tool.start({x:20,y:20},12,1),/outside/);
});
test("crop and scale only the copied area into the original document",()=>{
  const {tool,output}=fixture();
  tool.select({x:10,y:10});
  tool.start({x:80,y:40},10,1);
  tool.finish();
  globalThis.document={createElement:()=>createCanvas(1,1)};
  try{
    const result=cropClone(output,{width:240,height:160});
    assert.deepEqual(result.bounds,{x:150,y:70,width:20,height:20});
    assert.match(result.src,/^data:image\/png;base64,/);
  }finally{delete globalThis.document;}
});

test("transformed sampling matches the cursor and keeps brush diameter constant",()=>{
  for(const [settings,x,y] of [[{angle:Math.PI/2},70,55],[{flipX:true},55,40],[{scale:2},100,40],
    [{angle:Math.PI/2,flipX:true},70,25]]){
    const {tool,pixel}=fixture();
    tool.select({x:10,y:10});
    tool.start({x:70,y:40},8,1,settings);
    tool.move({x,y});
    const p=tool.sample({x,y});
    assert.ok(Math.abs(p.x-25)<.01 && Math.abs(p.y-10)<.01);
    tool.finish();
    assert.deepEqual(pixel(x,y),[0,0,255,255]);
    assert.equal(pixel(x+6,y+6)[3],0);
  }
});
test("fixed sampling, selected layers and masks stay independent per stroke",()=>{
  const {tool,pixel}=fixture();
  const input=createCanvas(120,80),mask=createCanvas(120,80);
  input.getContext("2d").fillRect(0,0,40,40);
  mask.getContext("2d").fillRect(0,0,85,80);
  tool.select({x:10,y:10});
  tool.start({x:100,y:50},10,1);
  tool.finish();
  tool.start({x:80,y:50},10,1,{fixed:true,input,mask});
  tool.move({x:105,y:50});
  tool.finish();
  assert.deepEqual(pixel(80,50),[0,0,0,255]);
  assert.equal(pixel(90,50)[3],0);
  assert.deepEqual(pixel(100,50),[255,0,0,255]);
  tool.undo();tool.redo();
  assert.deepEqual(pixel(80,50),[0,0,0,255]);
  globalThis.document={createElement:()=>createCanvas(1,1)};
  try{
    const pieces=tool.pieces({width:120,height:80});
    assert.equal(pieces.length,2);
    assert.equal(pieces[1].bounds.x+pieces[1].bounds.width,85);
  }finally{delete globalThis.document;}
});

test("Pattern Mask preserves translated outlines and erased regions",async()=>{
  const {cloneMask}=await import("../src/pages/sketches/editor/cloneMask.js");
  const image=createCanvas(120,80);
  image.getContext("2d").fillRect(0,0,120,80);
  globalThis.document={createElement:()=>createCanvas(1,1)};
  try{
    const result=await cloneMask({width:120,height:80,image,selection:image,maskData:{
      layers:[{marks:[{type:"outline",points:[[0,0],[1,0],[1,1],[0,1]]},
        {type:"erase",size:.3,points:[[.5,0],[.5,1]]}]}],
      matrix:[1,0,0,1,30,20],width:40,height:40,naturalWidth:40,naturalHeight:40}});
    const alpha=x=>result.getContext("2d").getImageData(x,40,1,1).data[3];
    assert.deepEqual([alpha(10),alpha(35),alpha(50),alpha(65),alpha(90)],[0,255,0,255,0]);
  }finally{delete globalThis.document;}
});

test("clone layer survives editor undo, redo and compact save/reopen",async()=>{
  const bundle=await build({stdin:{contents:`
    export {createImageObject} from "./src/pages/sketches/tools/ImageTool";
    export {useFashionEditorStore as store} from "./src/pages/sketches/useFashionEditorStore";
  `,resolveDir:fileURLToPath(new URL("../",import.meta.url))},bundle:true,format:"cjs",platform:"node",
    write:false,packages:"external",jsx:"automatic",define:{"import.meta.env":"{}","import.meta.glob":"Object"}});
  const mod={};
  new Function("module","require",bundle.outputFiles[0].text)(mod,createRequire(import.meta.url));
  const {store,createImageObject}=mod.exports;
  const state=store.getState;
  state().loadProject({layers:[{id:"art",objectIds:[]}],objects:[]});
  const {tool,output}=fixture();
  tool.select({x:10,y:10});
  tool.start({x:80,y:40},10,1);
  tool.finish();
  const src=output.toDataURL("image/png");
  const image=createImageObject({id:"clone",layerId:"art",bounds:{x:24,y:42,width:120,height:80},
    asset:{dataUrl:src,naturalWidth:120,naturalHeight:80,mimeType:"image/png",name:"Clone stamp.png"}});
  const second={...image,id:"clone2",x:64};
  const ids=state().addObjects([image,second],{label:"Clone stamp",newLayerName:"Clone Stamp"});
  const layer=state().activeLayerId;
  assert.notEqual(layer,"art");
  assert.deepEqual(state().layers.at(-1).objectIds,ids);
  assert.equal(state().objects.clone.layerId,layer);
  state().undo();
  assert.equal(state().layers.length,1);
  assert.equal(state().objects.clone,undefined);
  state().redo();
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  assert.equal(state().objects.clone.src,src);
  assert.equal(state().objects.clone.x,24);
  assert.equal(state().objects.clone.y,42);
  assert.equal(state().objects.clone2.layerId,layer);
  const settings={tile:src,placement:"single",frame:[[0,0],[1,0],[1,1],[0,1]],
    finishEffect:"Glitter",finishStrength:78,textureBlend:"subtract",noise:12,seed:78};
  const fabricMask={source:src,layers:[{settings,marks:[{type:"all"}]},{settings,marks:[{type:"all"}]}]};
  state().updateObject("clone2",{metadata:{fabricMask}});
  state().updateLayer(layer,{blendMode:"linear-dodge",opacity:0.72});
  const saved=JSON.parse(JSON.stringify(state().getProjectData({compact:true})));
  assert.deepEqual(saved.objects.clone2.metadata.fabricMask.layers[1].settings.tile,{fabricRef:0});
  state().loadProject(saved);
  assert.deepEqual(state().objects.clone2.metadata.fabricMask,fabricMask);
  assert.equal(state().layers.find(l=>l.id===layer).blendMode,"linear-dodge");
  state().updateObject("clone2",{x:99});
  assert.equal(state().objects.clone2.x,99);
  assert.equal(state().objects.clone.x,24);
});
