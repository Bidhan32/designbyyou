import { test } from "node:test";
import assert from "node:assert/strict";
import { createTexturePool, sameTexture, textureConfig } from "../src/pages/sketches/editor/regionTextures.js";
import { createViewportQueue, wheelViewport } from "../src/pages/sketches/editor/touchViewport.js";
import { watchPreviewContext } from "../src/pages/sketches/editor/previewContext.js";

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
