import test from "node:test";
import assert from "node:assert/strict";
import {createCanvas,DOMMatrix} from "canvas";
import {drawFabricLayers} from "../src/pages/sketches/editor/imageFabric.js";
import {weaves,wovenTile} from "../src/pages/sketches/editor/textureGrain.js";
import {inverseFrame,validFrame,fullFrame} from "../src/pages/sketches/editor/textureProjection.js";
import {mapFabricSources} from "../src/pages/sketches/editor/fabricStorage.js";

globalThis.document={createElement:()=>createCanvas(1,1)};
globalThis.DOMMatrix=DOMMatrix;
const frame=[[.25,.1],[.75,.1],[1,1],[0,1]];
const make=(colour,size=100)=>{
  const c=createCanvas(size,size),ctx=c.getContext("2d");
  ctx.fillStyle=colour;ctx.fillRect(0,0,size,size);
  return c;
};
const pixel=(c,x,y)=>[...c.getContext("2d").getImageData(x,y,1,1).data];
const base=make("#808080");
const render=(settings,marks=[{type:"all"}],image=base)=>{
  const out=make("white");
  drawFabricLayers(out,image,[{marks,settings:{opacity:100,colour:"#6699aa",scale:50,x:0,y:0,angle:0,...settings}}]);
  return out;
};

test("perspective maps all four corners and rejects crossing or invalid handles",()=>{
  assert.equal(validFrame(frame),true);
  for(const invalid of [null,[],[...frame.slice(0,3),[NaN,0]], [frame[1],frame[0],frame[2],frame[3]]])
    assert.equal(validFrame(invalid),false);
  const [a,b,c,d,e,f,g,k,l]=inverseFrame(frame);
  frame.forEach(([x,y],i)=>{
    const z=g*x+k*y+l;
    assert.ok(Math.abs((a*x+b*y+c)/z-fullFrame[i][0])<1e-7);
    assert.ok(Math.abs((d*x+e*y+f)/z-fullFrame[i][1])<1e-7);
  });
});

test("a single print stays inside perspective, garment mask and alpha",()=>{
  const tile=make("red",16),mask=make("white"),source=make("#808080");
  mask.getContext("2d").clearRect(80,0,20,100);
  tile.getContext("2d").clearRect(8,0,8,16);
  source.getContext("2d").clearRect(30,30,10,10);
  const out=render({tile,frame,placement:"single"},[{type:"auto",mask}],source);
  assert.deepEqual(pixel(out,30,50),[255,0,0,255]);
  assert.equal(pixel(out,35,35)[3],0);
  for(const x of [1,70])assert.deepEqual(pixel(out,x,50),pixel(base,x,50));
  const repeated=render({tile,frame,scale:20},[{type:"auto",mask}]);
  assert.deepEqual(pixel(repeated,85,95),pixel(base,85,95));
  assert.notDeepEqual(repeated.toBuffer(),out.toBuffer());
});

test("all six weaves are distinct and seeded textures reopen identically",()=>{
  const variants=weaves.map(weave=>wovenTile({weave,colour:"#6699aa"}).toDataURL());
  assert.equal(new Set(variants).size,6);
  const settings={weave:"Denim",seed:17,noise:40,grainSize:12,frame};
  const saved=mapFabricSources({fabricMask:{layers:[{settings}]}});
  const restored=mapFabricSources(JSON.parse(JSON.stringify(saved)),true);
  const out=render(settings).toBuffer();
  assert.deepEqual(render(restored.fabricMask.layers[0].settings).toBuffer(),out);
  assert.notDeepEqual(render({...settings,seed:24}).toBuffer(),out);
});

test("noise alone preserves the underlying design outside the selection",()=>{
  const mask=make("white");
  mask.getContext("2d").clearRect(50,0,50,100);
  const marks=[{type:"auto",mask}],settings={originalGrain:true,shade:true,lighting:"natural"};
  assert.deepEqual(render(settings,marks).toBuffer(),base.toBuffer());
  const out=render({...settings,noise:70},marks);
  assert.notDeepEqual(out.toBuffer(),base.toBuffer());
  assert.deepEqual(pixel(out,70,50),pixel(base,70,50));
  const [r,g,b]=pixel(out,25,25);
  assert.equal(r,g);assert.equal(g,b);
  assert.notDeepEqual(render({...settings,noise:70,colourNoise:true},marks).toBuffer(),out.toBuffer());
});

test("texture controls select a weave, position a single print and enable grain",async t=>{
  const {createRequire}=await import("node:module");
  const require=createRequire(import.meta.url);
  const {fileURLToPath}=await import("node:url");
  const {JSDOM}=require("jsdom");
  const dom=new JSDOM('<div id="root"></div>');
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,IS_REACT_ACT_ENVIRONMENT:true});
  const {act,createElement:h}=require("react");
  const root=require("react-dom/client").createRoot(document.querySelector("#root"));
  t.after(async()=>{await act(()=>root.unmount());dom.window.close();});
  const bundle=await require("esbuild").build({entryPoints:[fileURLToPath(new URL("../src/pages/sketches/editor/TextureControls.jsx",import.meta.url))],
    bundle:true,format:"cjs",platform:"node",write:false,packages:"external",jsx:"automatic"});
  const mod={};
  new Function("module","require",bundle.outputFiles[0].text)(mod,require);
  const {default:Controls,TextureCorners}=mod.exports;
  let settings={colour:"#aaaaaa"},editing=false;
  const change=patch=>{settings={...settings,...patch};};
  const renderControls=()=>act(()=>root.render(h(Controls,{settings,change,edit:()=>{editing=true;},canEdit:true})));
  const click=async name=>{
    await act(()=>[...document.querySelectorAll("button")].find(button=>button.textContent===name).click());
    await renderControls();
  };
  await renderControls();
  await click("Denim");
  assert.equal(settings.weave,"Denim");
  await click("Single print");
  assert.equal(settings.placement,"single");
  await click("Adjust perspective");
  assert.equal(editing,true);
  await act(()=>root.render(h(TextureCorners,{settings,change})));
  const corner=document.querySelector("button");
  await act(()=>{corner.dispatchEvent(new window.KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true}));});
  assert.deepEqual(settings.frame[0],[.01,0]);
  await renderControls();
  await click("Reset corners");
  assert.equal(settings.frame,null);
  await click("Noise on existing artwork");
  assert.ok(settings.originalGrain && settings.noise>0);
});
