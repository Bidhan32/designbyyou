import test from "node:test";
import assert from "node:assert/strict";
import Konva from "konva";
import "konva/canvas-backend";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import {blendOptions,captureBlend,commitBlend} from "../src/pages/sketches/editor/blendPreview.js";

test("preview renders the real layers and restores the original even on capture failure",()=>{
  const artwork=new Konva.Group();
  const node=new Konva.Group({opacity:0.65,globalCompositeOperation:"darken"});
  artwork.add(new Konva.Rect({width:32,height:32,fill:"#606060"}),node);
  node.add(new Konva.Rect({width:32,height:32,fill:"#cccccc"}));
  const capture=(_,edge)=>artwork.toCanvas({x:0,y:0,width:32,height:32,pixelRatio:edge/32});
  const pixel=canvas=>canvas.getContext("2d").getImageData(4,4,1,1).data[0];
  const sample=(mode,opacity=1)=>pixel(captureBlend(node,capture,mode,opacity,16));
  assert.ok(sample("multiply")<96);
  assert.ok(sample("screen")>204);
  assert.ok(sample("overlay")>96 && sample("overlay")<204);
  assert.equal(sample("screen",0),96);
  assert.throws(()=>captureBlend(node,()=>{throw Error("failed");},"screen",1,16),/failed/);
  assert.equal(node.opacity(),0.65);
  assert.equal(node.globalCompositeOperation(),"darken");
  assert.equal(pixel(capture(null,16)),96);
  artwork.destroy();
});

test("modes match the store and a single edit survives undo, redo and project reopening",async()=>{
  const bundle=await build({stdin:{contents:`
    export {useFashionEditorStore as store,BLEND_MODES} from "./src/pages/sketches/useFashionEditorStore";
  `,resolveDir:fileURLToPath(new URL("../",import.meta.url))},bundle:true,format:"cjs",platform:"node",
    write:false,packages:"external",jsx:"automatic",define:{"import.meta.env":"{}","import.meta.glob":"Object"}});
  const mod={};
  new Function("module","require",bundle.outputFiles[0].text)(mod,createRequire(import.meta.url));
  const {store,BLEND_MODES}=mod.exports;
  assert.deepEqual(blendOptions.map(item=>item.id).sort(),[...BLEND_MODES].sort());
  const state=store.getState;
  state().loadProject({layers:[{id:"art",objectIds:[]}],objects:[]});
  const layer=state().layers[0];
  const values=()=>[state().layers[0].blendMode,state().layers[0].opacity];
  assert.equal(commitBlend(state(),layer,"invalid",1),false);
  assert.equal(commitBlend(state(),layer,"screen",NaN),false);
  assert.equal(commitBlend(state(),layer,"linear-dodge",0.47),true);
  assert.equal(commitBlend(state(),layer,"screen",1),false);
  assert.deepEqual(values(),["linear-dodge",0.47]);
  state().undo();
  assert.deepEqual(values(),[layer.blendMode,layer.opacity]);
  state().redo();
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  assert.deepEqual(values(),["linear-dodge",0.47]);
  assert.equal(commitBlend(state(),state().layers[0],"multiply",.47,.35),true);
  assert.equal(state().layers[0].blendStrength,.35);
  state().undo();
  assert.equal(state().layers[0].blendStrength,1);
  state().redo();
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  assert.equal(state().layers[0].blendStrength,.35);
  assert.equal(state().layers[0].opacity,.47);
  state().updateLayer("art",{locked:true});
  assert.equal(commitBlend(state(),state().layers[0],"screen",1),false);
});

test("gallery renders all samples, compares the original and applies only on request",async t=>{
  const require=createRequire(import.meta.url);
  const {JSDOM}=require("jsdom");
  const dom=new JSDOM('<div id="root"></div>');
  const frames=new Set();
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,
    IS_REACT_ACT_ENVIRONMENT:true,requestAnimationFrame:fn=>{frames.add(fn);return fn;},
    cancelAnimationFrame:fn=>frames.delete(fn)});
  const {act,createElement}=require("react");
  const root=require("react-dom/client").createRoot(document.querySelector("#root"));
  t.after(async()=>{
    await act(()=>root.unmount());
    dom.window.close();
    for(const key of ["window","document","IS_REACT_ACT_ENVIRONMENT","requestAnimationFrame","cancelAnimationFrame"])delete globalThis[key];
  });
  const bundle=await build({entryPoints:[fileURLToPath(new URL("../src/pages/sketches/editor/LayerBlendDialog.jsx",import.meta.url))],
    bundle:true,format:"cjs",platform:"node",write:false,packages:"external",jsx:"automatic"});
  const mod={};
  new Function("module","require",bundle.outputFiles[0].text)(mod,require);
  const node=new Konva.Group();
  const image=document.createElement("canvas");
  const session={node,layer:{name:"Print",blendMode:"source-over",opacity:1},hasBase:true,capture:()=>({image})};
  const edits=[];
  const flush=()=>act(async()=>{for(const frame of frames){frames.delete(frame);frame();}});
  const button=name=>[...document.querySelectorAll("button")].find(b=>b.textContent===name);
  const click=name=>act(async()=>button(name).click());
  await act(()=>root.render(createElement(mod.exports.default,{session,onClose:()=>{},onApply:(...args)=>edits.push(args)})));
  await flush();
  assert.equal(document.querySelectorAll("canvas[data-ready]").length,blendOptions.length);
  // Browser path: after filtering, only samples near the visible area render.
  let notify;
  globalThis.IntersectionObserver=class{
    constructor(fn){notify=fn;}
    observe(){}
    disconnect(){}
  };
  t.after(()=>{delete globalThis.IntersectionObserver;});
  const filter=document.querySelector("select");
  const choose=async value=>act(async()=>{
    filter.value=value;
    filter.dispatchEvent(new window.Event("change",{bubbles:true}));
  });
  await choose("Advanced");
  await choose("Contrast");
  await flush();
  assert.equal(document.querySelectorAll("canvas[data-ready]").length,0);
  const sample=button("Overlay").querySelector("canvas");
  notify([{isIntersecting:true,target:sample}]);
  await flush();
  assert.equal(document.querySelectorAll("canvas[data-ready]").length,1);
  await click("Overlay");
  assert.equal(button("Apply").disabled,true);
  await flush();
  const slider=document.querySelector('[aria-label="Layer blend strength"]');
  await act(async()=>{
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(slider,42);
    slider.dispatchEvent(new window.Event("input",{bubbles:true}));
  });
  assert.equal(button("Apply").disabled,true);
  await flush();
  assert.equal(node.getAttr("blendStrength"),undefined);
  assert.equal(sample.dataset.ready,"true","slider input should not invalidate every tile immediately");
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,190));});
  assert.equal(sample.dataset.ready,undefined);
  notify([{isIntersecting:true,target:sample}]);
  await flush();
  assert.equal(sample.dataset.ready,"true");
  await click("Compare original");
  assert.match(document.querySelector("strong").textContent,/Normal/);
  assert.equal(button("Apply").disabled,true);
  await click("Show preview");
  await flush();
  assert.deepEqual(edits,[]);
  await click("Apply");
  assert.deepEqual(edits,[["overlay",1,.42]]);
});
