import test from "node:test";
import assert from "node:assert/strict";
import {createCanvas} from "canvas";
import {useFashionEditorStore} from "../src/pages/sketches/useFashionEditorStore.js";
import {surface,selectArea,clip,trim,refine,transform} from "../src/pages/sketches/editor/selectionArt.js";
import {glitterLayer,presets,initial} from "../src/pages/sketches/editor/glitterArt.js";

globalThis.document={createElement:()=>createCanvas(1,1)};
const src=surface(120,80),ctx=src.getContext("2d");
ctx.fillStyle="red";ctx.fillRect(0,0,120,80);ctx.fillStyle="blue";ctx.fillRect(10,10,80,50);
const box={mode:"Replace",tool:"Rectangle",points:[[10,10],[90,60]]};
const mask=selectArea(src,[box]);
const alpha=(c,x,y)=>c.getContext("2d").getImageData(x,y,1,1).data[3];
test("selection methods, add/subtract, inversion, soft edges and transforms",()=>{
  for(const tool of ["Wand","Smart"]){
    const result=selectArea(src,[{...box,tool,points:[[20,20]],tolerance:10}]);
    assert.equal(trim(result).canvas.width,80);assert.equal(alpha(result,95,12),0);
  }
  for(const tool of ["Lasso","Polygon","Ellipse"]){
    const hole={tool,mode:"Subtract",points:tool==="Ellipse"?[[20,20],[50,50]]:[[20,20],[50,20],[50,50],[20,50]]};
    assert.equal(alpha(selectArea(src,[box,hole]),34,34),0);
    assert.equal(alpha(selectArea(src,[box,hole,{...hole,mode:"Add"}]),34,34),255);
  }
  assert.equal(alpha(selectArea(src,[box,{tool:"Invert"}]),20,20),0);
  assert.equal(trim(refine(mask,2,0)).canvas.width,84);
  assert.equal(trim(refine(mask,-2,0)).canvas.width,76);
  const edge=alpha(refine(mask,0,2),10,20);assert.ok(edge>0&&edge<255);
  assert.equal(alpha(clip(src,mask,true),25,25),0);
  assert.equal(transform(src,{bend:25,perspective:30,flipX:true}).width,150);
});
test("48 presets, deterministic replay and clipping across placement modes",()=>{
  const seen=new Set();
  for(const preset of presets){
    const stroke={method:"Line",style:{...initial,...preset},points:[[12,18],[85,25]],seed:345};
    seen.add(glitterLayer(src,mask,[stroke],true).toDataURL());
  }
  assert.equal(seen.size,48);
  for(const method of ["Fill","Outline","Edge fade","Spray","Gradient","Line","Curve","Freehand"]){
    const strokes=[{method,style:initial,points:[[0,20],[60,25],[110,30]],seed:89}];
    const layer=glitterLayer(src,mask,strokes,true);
    assert.ok(trim(layer).canvas.width<=80);
    assert.equal(layer.toDataURL(),glitterLayer(src,mask,JSON.parse(JSON.stringify(strokes)),true).toDataURL());
  }
});
test("cut commits both parts together, persists settings and rejects stale source",()=>{
  const state=useFashionEditorStore.getState;
  const id=state().addObject({type:"image",src:src.toDataURL()});
  const original=state().objects[id],rest=clip(src,mask,true).toDataURL();
  const recipe={ops:[box],strokes:[],base:src.toDataURL()};
  const item={type:"image",src:clip(src,mask).toDataURL(),metadata:{selectionArt:recipe}};
  const options={newLayerName:"Cutout",cutSource:{id,original,src:rest}};
  const [piece]=state().addObjects([item],options);
  assert.equal(state().objects[id].src,rest);
  assert.deepEqual(state().addObjects([item],options),[]);
  const data=JSON.parse(JSON.stringify(state().getProjectData({compact:true})));
  assert.deepEqual(data.objects[piece].metadata.selectionArt,recipe);
  state().undo();assert.equal(state().objects[id].src,src.toDataURL());assert.ok(!state().objects[piece]);
  state().redo();assert.ok(state().objects[piece]);assert.equal(state().objects[id].src,rest);
});
