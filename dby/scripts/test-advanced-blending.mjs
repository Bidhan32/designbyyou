import test from "node:test";
import assert from "node:assert/strict";
import Konva from "konva";
import "konva/canvas-backend";
import {createCanvas} from "canvas";
import {installAdvancedLayer} from "../src/pages/sketches/layers/advancedLayer.js";
import {installLayerClip} from "../src/pages/sketches/layers/clipLayer.js";
import {advancedModes} from "../src/pages/sketches/layers/advancedBlend.js";
import {captureBlend} from "../src/pages/sketches/editor/blendPreview.js";
import {drawFabricLayers} from "../src/pages/sketches/editor/imageFabric.js";
import {finishes} from "../src/pages/sketches/editor/fabricFinish.js";

const pixel=(c,x,y=1)=>[...c.getContext("2d").getImageData(x,y,1,1).data];

test("gallery, custom group and clipped export agree across tile boundaries",()=>{
  const root=new Konva.Group(),base=new Konva.Group({id:"base"}),group=new Konva.Group({id:"print"});
  base.add(new Konva.Rect({width:2060,height:10,fill:"#606060"}));
  group.add(new Konva.Rect({width:2080,height:10,fill:"#404040"}));
  root.add(base,group);
  const cleanup=installAdvancedLayer(group);
  const capture=()=>root.toCanvas({x:0,y:0,width:2080,height:10,pixelRatio:1});
  const expected=[160,0,32,255,0,96,0,0];
  advancedModes.forEach((mode,i)=>{
    const c=captureBlend(group,capture,mode,1);
    assert.equal(pixel(c,3)[0],expected[i],mode);
    assert.equal(pixel(c,2070)[0],64);
    assert.equal(pixel(c,1536)[0],expected[i]);
  });
  assert.equal(pixel(capture(),3)[0],64);
  group.setAttr("advancedBlendMode","linear-dodge");
  const remove=installLayerClip(group,"base");
  const c=capture();
  for(const x of [1,1535,1536,2047,2048,2059])assert.equal(pixel(c,x)[0],160);
  assert.equal(pixel(c,2070)[3],0);
  assert.equal(pixel(captureBlend(group,capture,"source-over",1),5)[0],64);
  assert.ok(Math.abs(pixel(captureBlend(group,capture,"linear-dodge",.5),5)[0]-128)<=1);
  assert.equal(group.getAttr("advancedBlendMode"),"linear-dodge");
  remove();cleanup();root.destroy();
});

test("fabric finishes are distinct, reversible, clipped and reproducible",()=>{
  globalThis.document={createElement:()=>createCanvas(1,1)};
  try{
    const base=createCanvas(128,96),mask=createCanvas(128,96);
    const ctx=base.getContext("2d");
    ctx.fillStyle="#765432";ctx.fillRect(0,0,128,96);
    ctx.clearRect(5,5,3,3);
    mask.getContext("2d").fillRect(0,0,96,96);
    const marks=[{type:"auto",mask}];
    function render(settings){
      const canvas=createCanvas(128,96);
      drawFabricLayers(canvas,base,[{marks,settings:{originalGrain:true,opacity:100,...settings}}]);
      assert.deepEqual(pixel(canvas,110),pixel(base,110));
      assert.equal(pixel(canvas,6,6)[3],0);
      return canvas.toDataURL();
    }
    const plain=render({});
    const samples=finishes.map(finishEffect=>{
      const settings={finishEffect,seed:82,finishStrength:77,finishAngle:30};
      const result=render(settings);
      assert.equal(render(JSON.parse(JSON.stringify(settings))),result);
      assert.equal(render({...settings,finishStrength:0}),plain);
      assert.notEqual(render({...settings,finishAngle:100}),result);
      return result;
    });
    assert.equal(new Set([plain,...samples]).size,6);
    assert.notEqual(render({textureBlend:"linear-burn"}),plain);
  }finally{delete globalThis.document;}
});
