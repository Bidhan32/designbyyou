import { test } from "node:test";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {createCanvas} from "canvas";
import {fabricPreviews} from "../src/pages/sketches/brushes/fabricPreviews.js";
import {textiles} from "../src/pages/sketches/brushes/TextileBrush.js";
import assert from "node:assert/strict";
import { createTexturePool, sameTexture, textureConfig } from "../src/pages/sketches/editor/regionTextures.js";
import { createFrameQueue, createViewportQueue, wheelViewport } from "../src/pages/sketches/editor/touchViewport.js";
import { watchPreviewContext } from "../src/pages/sketches/editor/previewContext.js";
import { sameLayerArtwork } from "../src/pages/sketches/layers/LayerRenderer.helpers.js";
import { useFashionEditorStore } from "../src/pages/sketches/useFashionEditorStore.js";

test("every preset has one lightweight, versioned preview in its own category",async()=>{
  const ids=fabricPreviews.flatMap(([,items])=>items);
  assert.deepEqual(ids.sort(),textiles.map(t=>t.id).sort());
  let bytes=0;
  for(const [file,items] of fabricPreviews){
    assert.ok(items.length>0&&items.length<=16);
    assert.equal(new Set(items.map(id=>textiles.find(t=>t.id===id).family)).size,1);
    const data=await readFile(new URL("../public/fabric-previews/"+file,import.meta.url));
    assert.equal(data.toString("ascii",8,12),"WEBP");
    assert.equal(file,createHash("sha256").update(data).digest("hex").slice(0,16)+".webp");
    bytes+=data.length;
  }
  assert.ok(bytes<600*1024);
});

test("touch devices retain eight full tiles and reuse the most recently painted tile",async t=>{
  const previous=globalThis.window;
  t.after(()=>{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;});
  globalThis.window={matchMedia:()=>({matches:true})};
  const {textileTile}=await import("../src/pages/sketches/brushes/TextileBrush.js?touch");
  const target=createCanvas(1,1);
  const get=i=>textileTile(textiles[i].id,textiles[i].color,target);
  const first=get(0),second=get(1);
  for(let i=2;i<8;i++)get(i);
  assert.equal(get(0),first);
  get(8);
  assert.equal(get(0),first);
  assert.notEqual(get(1),second);
});

test("previews skip unchanged artwork and detect changed, removed and newly available objects",()=>{
  const base={ seam:{}, collar:{} };
  const layer={objectIds:["seam","seam","missing"]};
  assert.ok(sameLayerArtwork(layer,base,base));
  assert.ok(sameLayerArtwork(layer,base,{...base,collar:{}}));
  assert.equal(sameLayerArtwork(layer,base,{...base,seam:{}}),false);
  assert.equal(sameLayerArtwork(layer,base,{}),false);
  assert.equal(sameLayerArtwork(layer,base,{...base,missing:{}}),false);
});

test("80 opacity changes on 30 layers keep one detached artwork map and 110 layer versions",()=>{
  const state=useFashionEditorStore.getState;
  state().newDocument();
  const project=state().getProjectData();
  const template=project.layers[0];
  project.layers=Array.from({length:30},(_,i)=>{
    const id="layer-"+i;
    const objectIds=Array.from({length:100},(_,j)=>{
      const key=id+"-"+j;
      project.objects[key]={id:key,layerId:id,type:"line",points:[10,20,50,70]};
      return key;
    });
    return {...template,id,objectIds};
  });
  project.activeLayerId="layer-0";
  state().loadProject(project);
  state().updateLayer("layer-1",{opacity:.5});
  for(let i=1;i<=80;i++) state().updateLayer("layer-1",{opacity:i/100});
  const entries=state().history.past.map(entry=>entry.snapshot);
  assert.equal(entries.length,81);
  assert.equal(new Set(entries.map(e=>e.objects)).size,1);
  assert.equal(new Set(entries.flatMap(e=>e.layers)).size,110);
  assert.equal(new Set(entries.map(e=>e.layers[1].objectIds)).size,1);
  assert.notEqual(entries[0].objects,state().objects);
  assert.notEqual(entries[0].layers[1].objectIds,state().layers[1].objectIds);
  state().undo();
  assert.equal(state().layers[1].opacity,.79);
  state().redo();
  assert.equal(state().layers[1].opacity,.8);
  assert.equal(Object.keys(state().objects).length,3000);
  state().newDocument();
});

test("stroke moves share samples and fabric data but editing either creates a fresh snapshot",()=>{
  const state=useFashionEditorStore.getState;
  state().newDocument();
  const fabric={id:"fabric-one",name:"Linen",src:"data:image/png;base64,AAAA"};
  state().addFabricBrush(fabric);
  state().addObject({id:"line",type:"line",points:[1,2,3,4]});
  state().updateObject("line",{x:5});
  state().updateObject("line",{points:[4,3,2,1]});
  state().addFabricBrush({...fabric,id:"fabric-two"});
  state().updateObject("line",{y:5});
  const [before,moved,edited,added]=state().history.past.slice(-4).map(e=>e.snapshot);
  assert.equal(before.objects.line.points,moved.objects.line.points);
  assert.notEqual(moved.objects.line.points,edited.objects.line.points);
  assert.deepEqual(before.objects.line.points,[1,2,3,4]);
  assert.equal(before.document.fabricBrushes,edited.document.fabricBrushes);
  assert.equal(edited.document.fabricBrushes.length,1);
  assert.equal(added.document.fabricBrushes.length,2);
  assert.notEqual(added.document.fabricBrushes,state().document.fabricBrushes);
  state().newDocument();
});

test("15 continuous panels share one texture until the last release, without merging different colours",async()=>{
  const pool=createTexturePool();
  let builds=0, disposed=0;
  const build=()=>{builds++;return {dispose(){disposed++;}};};
  const config=textureConfig("#123456",{continuous:true,source:"print"});
  const panels=Array.from({length:15},()=>pool.acquire(config,build));
  const maps=await Promise.all(panels.map(p=>p.ready));
  assert.equal(builds,1);
  assert.equal(new Set(maps).size,1);
  const different=pool.acquire({...config,colour:"#abcdef"},build);
  assert.notEqual(await different.ready,maps[0]);
  for(const panel of panels.slice(1))panel.release();
  assert.equal(disposed,0);
  panels[0].release();
  panels[0].release();
  assert.equal(disposed,1);
  different.release();
  assert.equal(disposed,2);
});

test("local panel textures stay distinct, queued changes cancel and stale decodes dispose",async()=>{
  const pool=createTexturePool();
  const config=textureConfig("#333333",{source:"panel",type:"pattern"});
  let started=0, disposed=0;
  const pending=[];
  const build=()=>new Promise(resolve=>{started++;pending.push(()=>resolve({dispose(){disposed++;}}));});
  const items=Array.from({length:12},()=>pool.acquire(config,build));
  await Promise.resolve();
  assert.equal(started,2);
  items.slice(1).forEach(item=>item.release());
  pending.forEach(finish=>finish());
  const results=await Promise.all(items.map(item=>item.ready));
  assert.equal(results.filter(Boolean).length,1);
  assert.equal(started,2);
  assert.equal(disposed,1);
  items[0].release();
  assert.equal(disposed,2);
});

test("mask edits, repeat spacing, alignment and layout invalidate panel textures",()=>{
  const entry={type:"pattern",source:"print",spacingX:0,spacingY:0,layout:"grid",alignment:"center"};
  const config=textureConfig("#fff",entry);
  assert.ok(sameTexture(config,textureConfig("#fff",{...entry})));
  for(const patch of [{outline:[[1,2]]},{spacingX:1},{spacingY:1},{alignment:"left"},{layout:"brick"}]){
    assert.ok(!sameTexture(config,textureConfig("#fff",{...entry,...patch})));
  }
  assert.ok(!sameTexture(config,textureConfig("#fff",null)));
});

test("live preview renders only the latest placement per frame and flushes before apply",t=>{
  const pending=new Map(),seen=[];
  let frames=0;
  globalThis.requestAnimationFrame=fn=>{pending.set(++frames,fn);return frames;};
  globalThis.cancelAnimationFrame=id=>pending.delete(id);
  t.after(()=>{delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame;});
  const queue=createFrameQueue(draw=>draw());
  for(let i=0;i<200;i++)queue.schedule(()=>seen.push(i));
  assert.equal(frames,1);
  pending.get(1)();
  queue.schedule(()=>seen.push(200));
  queue.flush();
  queue.schedule(()=>seen.push(201));
  queue.cancel();
  assert.deepEqual(seen,[199,200]);
  assert.equal(pending.size,0);
});

test("wheel bursts retain every delta and publish one anchored viewport per frame",t=>{
  const callbacks=new Map(), updates=[];
  globalThis.requestAnimationFrame=fn=>{callbacks.set(1,fn);return 1;};
  globalThis.cancelAnimationFrame=id=>callbacks.delete(id);
  t.after(()=>{delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame;});
  const queue=createViewportQueue(update=>updates.push(update));
  const initial={x:10,y:20,zoom:1};
  for(let i=0;i<50;i++){
    queue.schedule(wheelViewport(queue.pending()||initial,{x:60,y:80},{deltaY:-2},true,0.1,10));
  }
  assert.equal(updates.length,0);
  assert.equal(callbacks.size,1);
  callbacks.get(1)();
  assert.equal(updates.length,1);
  const {zoom,x,y}=updates[0];
  assert.ok(Math.abs(zoom-Math.exp(0.18))<1e-10);
  assert.ok(Math.abs((60-x)/zoom-50)<1e-10);
  assert.ok(Math.abs((80-y)/zoom-60)<1e-10);
  assert.deepEqual(wheelViewport(initial,null,{deltaY:5,shiftKey:true},true,.1,10),{x:5,y:20,zoom:1});
  queue.schedule(initial);
  queue.cancel();
  assert.equal(callbacks.size,0);
});

test("lost 3D context is recoverable and restored frames redraw once",()=>{
  const canvas=new EventTarget();
  canvas.getContext=()=>null;
  const events=[];
  const stop=watchPreviewContext(canvas,()=>events.push("draw"),paused=>events.push(paused));
  const lost=new Event("webglcontextlost",{cancelable:true});
  canvas.dispatchEvent(lost);
  assert.ok(lost.defaultPrevented);
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  stop();
  canvas.dispatchEvent(new Event("webglcontextlost"));
  assert.deepEqual(events,[true,"draw",false]);
});
