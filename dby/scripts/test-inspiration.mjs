import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "canvas";
import { cropReference,renderPiece,extractPalette,settingsFor } from "../src/pages/sketches/editor/inspiration.js";
import { finishes } from "../src/pages/sketches/brushes/SurfaceFinish.js";
import { makeFabricTile,validFabric } from "../src/pages/sketches/brushes/CustomFabric.js";
import {useFashionEditorStore} from "../src/pages/sketches/useFashionEditorStore.js";

const create=()=>createCanvas(1,1);
function original(){
  const c=createCanvas(120,80),ctx=c.getContext("2d");
  ctx.fillStyle="#e53224";ctx.fillRect(0,0,60,80);
  ctx.fillStyle="#2951e1";ctx.fillRect(60,0,60,80);
  return c;
}
test("freehand clipping removes surrounding pixels and extracts only the cutout colours",()=>{
  const c=original(),before=c.toDataURL();
  const cropped=cropReference(c,[[0,0],[.5,0],[0,1]],1280,create);
  assert.equal(cropped.width,60);
  assert.equal(cropped.getContext("2d").getImageData(50,70,1,1).data[3],0);
  assert.deepEqual(extractPalette(cropped),["#e53224"]);
  assert.equal(c.toDataURL(),before);
  assert.throws(()=>cropReference(c,[[1,1],[0,0]],1280,create));
});
test("seven finishes keep alpha and reset to the original",()=>{
  const src=cropReference(original(),[[0,0],[1,0],[.5,1]],1280,create);
  const before=src.toDataURL();
  const out=new Set();
  for(const finish of Object.keys(finishes)){
    const piece=renderPiece(src,{finish,amount:83,angle:15},1600,create);
    assert.equal(piece.getContext("2d").getImageData(0,79,1,1).data[3],0);
    out.add(piece.toDataURL());
  }
  assert.equal(out.size,8);
  assert.equal(renderPiece(src,{finish:"beetle",amount:0},1600,create).toDataURL(),before);
  assert.equal(src.toDataURL(),before);
});
test("bend, stretch and mirror stay inside the output size limit",()=>{
  const src=original();
  const mirrored=renderPiece(src,{mirror:true},1600,create);
  assert.deepEqual([...mirrored.getContext("2d").getImageData(0,0,1,1).data],[41,81,225,255]);
  const result=renderPiece(src,{bend:60,stretch:200},200,create);
  assert.equal(result.width,200);
  assert.equal(result.getContext("2d").getImageData(0,20,1,1).data[3],0);
  assert.equal(settingsFor({finish:"__proto__",stretch:Infinity}).finish,"plain");
});
test("compact project saves a reusable tile and editable piece without the reference board",()=>{
  const state=useFashionEditorStore.getState;
  const base=cropReference(original(),[[0,0],[.5,0],[.5,1],[0,1]],1280,create);
  const settings=settingsFor({finish:"chrome"});
  const piece=renderPiece(base,settings,1600,create);
  const tile={id:"fabric-inspiration",name:"Chrome",src:makeFabricTile(piece,create())};
  assert.ok(validFabric(tile));
  state().addFabricBrush(tile);
  const id=state().addObject({type:"image",src:piece.toDataURL(),metadata:{inspiration:{base:base.toDataURL(),settings}}});
  const saved=JSON.stringify(state().getProjectData({compact:true}));
  assert.ok(!saved.includes(original().toDataURL()));
  state().loadProject(JSON.parse(saved));
  assert.equal(state().objects[id].metadata.inspiration.settings.finish,"chrome");
  assert.deepEqual(state().document.fabricBrushes[0],tile);
});
