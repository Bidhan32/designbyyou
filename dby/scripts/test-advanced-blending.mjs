import test from "node:test";
import assert from "node:assert/strict";
import Konva from "konva";
import "konva/canvas-backend";
import {createCanvas} from "canvas";
import {installAdvancedLayer} from "../src/pages/sketches/layers/advancedLayer.js";
import {installLayerClip} from "../src/pages/sketches/layers/clipLayer.js";
import {advancedModes} from "../src/pages/sketches/layers/advancedBlend.js";
import {captureBlend,blendOptions} from "../src/pages/sketches/editor/blendPreview.js";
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

test("overlapping shapes blend once per layer at full and partial opacity",()=>{
  const root=new Konva.Group(),group=new Konva.Group({opacity:.75});
  const rect=(x,fill)=>new Konva.Rect({x,width:20,height:10,fill});
  root.add(new Konva.Rect({width:32,height:10,fill:"#808080"}),group);
  group.add(rect(0,"#808080"),rect(10,"#808080"));
  const cleanup=installAdvancedLayer(group);
  const capture=()=>root.toCanvas({x:0,y:0,width:32,height:10,pixelRatio:1});
  try{
    assert.equal(blendOptions.length,24);
    for(const {id} of blendOptions)for(const opacity of [1,.5,0]){
      const c=captureBlend(group,capture,id,opacity);
      assert.deepEqual(pixel(c,5),pixel(c,15),id+" at "+opacity);
      const expected={multiply:64,screen:192}[id];
      if(expected)assert.ok(Math.abs(pixel(c,15)[0]-(128+(expected-128)*opacity))<=1,id);
      assert.equal(group.children[0].getAbsoluteOpacity(),.75);
    }
    group.children.forEach(node=>node.fill("#ffffff"));
    assert.ok(Math.abs(pixel(captureBlend(group,capture,"source-over",.5),15)[0]-192)<=1);
  }finally{cleanup();root.destroy();}
});

test("all fabric modes match layer colours, respect the selection and preserve cutouts",()=>{
  globalThis.document={createElement:()=>createCanvas(1,1)};
  const root=new Konva.Group(),group=new Konva.Group();
  const width=1024,height=260;
  const base=createCanvas(width,height),mask=createCanvas(width,height),out=createCanvas(width,height);
  const ctx=base.getContext("2d"),colour="#cc5982",background="#5685b3";
  ctx.fillStyle=background;ctx.fillRect(0,0,width,height);
  ctx.clearRect(10,0,10,height);ctx.globalAlpha=.5;ctx.fillRect(15,0,5,height);
  mask.getContext("2d").fillRect(0,0,40,height);
  const marks=[{type:"auto",mask}];
  root.add(new Konva.Rect({width:8,height:8,fill:background}),group);
  group.add(new Konva.Rect({width:8,height:8,fill:colour}));
  const cleanup=installAdvancedLayer(group);
  const capture=()=>root.toCanvas({x:0,y:0,width:8,height:8,pixelRatio:1});
  try{
    for(const {id} of blendOptions){
      const opacity=.65;
      const expected=pixel(captureBlend(group,capture,id,opacity),2);
      const layers=[{marks,settings:{colour,opacity:opacity*100,textureBlend:id}}];
      for(const active of [0,null]){
        drawFabricLayers(out,base,layers,active);
        for(const y of [2,258]){
          const actual=pixel(out,2,y);
          assert.ok(actual.every((n,i)=>Math.abs(n-expected[i])<=2),id+" "+actual+" vs "+expected);
          assert.deepEqual(pixel(out,12,y),[0,0,0,0]);
          assert.equal(pixel(out,17,y)[3],pixel(base,17,y)[3]);
          assert.deepEqual(pixel(out,50,y),pixel(base,50,y));
        }
      }
    }
  }finally{cleanup();root.destroy();delete globalThis.document;}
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

test("blend strength interpolates colours independently of coverage on layers and fabric",()=>{
  const root=new Konva.Group(),group=new Konva.Group();
  const colour="#b58532",background="#5993aa";
  root.add(new Konva.Rect({width:10,height:8,fill:background}),group);
  group.add(new Konva.Rect({width:20,height:8,fill:colour}));
  const cleanup=installAdvancedLayer(group);
  const capture=()=>root.toCanvas({x:0,y:0,width:20,height:8,pixelRatio:1});
  const base=createCanvas(20,8),ctx=base.getContext("2d");
  ctx.fillStyle=background;ctx.fillRect(0,0,10,8);
  globalThis.document={createElement:()=>createCanvas(1,1)};
  try{
    const normal=captureBlend(group,capture,"source-over",.6,20);
    for(const {id} of blendOptions){
      const full=captureBlend(group,capture,id,.6,20);
      for(const strength of [0,.35,1]){
        const partial=captureBlend(group,capture,id,.6,20,strength);
        const fabric=createCanvas(20,8);
        drawFabricLayers(fabric,base,[{marks:[{type:"all"}],settings:{
          colour,opacity:60,textureBlend:id,blendStrength:strength
        }}]);
        const expected=pixel(normal,4).map((v,i)=>v+(pixel(full,4)[i]-v)*strength);
        for(const canvas of [partial,fabric]){
          assert.ok(pixel(canvas,4).every((n,i)=>Math.abs(n-expected[i])<=2),id+" "+strength);
        }
        assert.deepEqual(pixel(partial,15),pixel(normal,15));
        assert.equal(pixel(fabric,15)[3],0);
      }
    }
  }finally{cleanup();root.destroy();delete globalThis.document;}
});
