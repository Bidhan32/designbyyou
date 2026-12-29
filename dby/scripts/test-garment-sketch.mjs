import test from "node:test";
import assert from "node:assert/strict";
import {buildSync} from "esbuild";
import {createRequire} from "node:module";
import {useFashionEditorStore as store} from "../src/pages/sketches/useFashionEditorStore.js";
const mod={};
const bundle=buildSync({entryPoints:["src/pages/sketches/editor/traceGarment.js"],bundle:true,format:"cjs",platform:"node",write:false});
new Function("module","require",bundle.outputFiles[0].text)(mod,createRequire(import.meta.url));
const {traceGarment,sketchPaths}=mod.exports;
const region=(fn,w=100,h=100)=>({
  w,h,labels:Uint8Array.from({length:w*h},(_,i)=>fn(i%w,Math.floor(i/w))),alpha:new Uint8Array(w*h).fill(255)
});
const shirt=region((x,y)=>x>=30 && x<70 ? 1 : y<25 && x<30 ? 2 : 0);
test("a thin selected neckline survives simple tracing on a large photo",()=>{
  const image=region((x,y)=>x>310 && x<350 && y>=100 && y<103 ? 2 : 0,768,768);
  const paths=traceGarment(image,2,5);
  assert.equal(paths.length,1);
  assert.equal(paths[0].length,5);
});
test("tracing closes the silhouette and isolates a single sleeve",()=>{
  const paths=traceGarment(shirt);
  assert.equal(paths.length,1);
  assert.deepEqual(paths[0][0],paths[0].at(-1));
  const [sleeve]=traceGarment(shirt,2);
  assert.equal(sleeve.length,5);
  assert.ok(sleeve.every(({x,y})=>x<=.3 && y<=.25));
  assert.deepEqual(traceGarment(shirt,3),[]);
});
test("separate contours include holes, discard dust and preserve diagonal separation",()=>{
  assert.equal(traceGarment(region((x,y)=>x<20 && y<20 || x>=20 && y>=20 && !(x>40 && x<60 && y>40 && y<60) || x===88 && y===4)).length,3);
  assert.deepEqual(traceGarment(region(()=>0)),[]);
});
test("transformed sketch uses a separate editable layer, single undo and compact project round trip",()=>{
  const state=store.getState;
  state().loadProject({layers:[{id:"l",objectIds:["im"]}],objects:[{id:"im",type:"image",layerId:"l",src:"photo",x:250,y:10,width:100,height:80,rotation:90,scaleX:2}]});
  const source=state().objects.im;
  const paths=sketchPaths(source,traceGarment(shirt,2),{colour:"#001122",width:3});
  assert.ok(paths[0].penNodes.some(p=>Math.abs(p.x-230)<.001 && Math.abs(p.y-70)<.001));
  assert.equal(state().addGarmentSketch(source,paths,true),true);
  assert.equal(state().layers[0].visible,false);
  assert.equal(state().layers[1].id,state().activeLayerId);
  state().undo();
  assert.equal(state().layers.length,1);
  assert.equal(state().layers[0].visible,true);
  state().redo();
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  const sketch=state().objects[state().layers[1].objectIds[0]];
  assert.deepEqual(sketch.penNodes,paths[0].penNodes);
  assert.equal(sketch.strokeWidth,3);
  assert.equal(state().objects.im.src,"photo");
  assert.equal(state().addGarmentSketch(state().objects.im,paths,false),false);
});
