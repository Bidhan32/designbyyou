import test from "node:test";
import assert from "node:assert/strict";
import {createCanvas,Image} from "canvas";
import {editorViews,packEditorProject} from "../src/pages/Creator/packEditor.js";
import {useFashionEditorStore} from "../src/pages/sketches/useFashionEditorStore.js";
import {JSDOM} from "jsdom";
import {build} from "esbuild";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";

globalThis.Image=class extends Image{
  async decode(){if(!this.width)throw Error("bad image");}
};
globalThis.document={createElement:()=>createCanvas(1,1)};
const front=createCanvas(80,140).toDataURL(),back=createCanvas(130,60).toDataURL();
const figures=Object.freeze({Front:front,"Back flat":back,"Brand logo":front,"Swatch 1":back,notes:"private"});

test("a private copy embeds only selected views and survives editor save/reload",async()=>{
  assert.deepEqual(editorViews(figures),["Front","Back flat"]);
  const result=await packEditorProject("Coat",figures,["Back flat","Front"]);
  const {project_data:data}=result;
  assert.equal(result.title,"Coat - Editor copy");
  assert.match(data.thumbnail,/^data:image/);
  assert.ok(!JSON.stringify(data).includes("private"));
  const state=useFashionEditorStore.getState;
  state().loadProject(data);
  const backId=data.layers[0].objectIds[0];
  state().updateObject(backId,{x:44},"Move drawing");
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  assert.deepEqual(state().layers.map(l=>l.name),["Back flat","Front"]);
  const item=state().objects[backId];
  assert.equal(item.x,44);
  assert.equal(item.src,back);
  assert.equal(item.metadata.technicalPackView,"Back flat");
  assert.ok(Math.abs(item.width/item.height-130/60)<.0001);
  assert.equal(state().objects[data.layers[1].objectIds[0]].src,front);
});

test("six views have independent unlocked layers even when they share identical pixels",async()=>{
  const labels=["Front","Back","Front flat","Back flat","Side","Sketch"];
  const source=Object.freeze(Object.fromEntries(labels.map(label=>[label,front])));
  const {project_data:data}=await packEditorProject("Dress",source,labels);
  assert.equal(new Set(data.layers.map(layer=>layer.id)).size,6);
  assert.equal(Object.keys(data.objects).length,6);
  const state=useFashionEditorStore.getState;
  state().loadProject(data);
  for(const layer of state().layers){
    assert.equal(layer.locked,false);
    const [id]=layer.objectIds;
    state().setActiveLayer(layer.id);
    state().selectObjects([id]);
    assert.deepEqual(state().selectedObjectIds,[id]);
    assert.equal(state().objects[id].layerId,layer.id);
    assert.equal(state().objects[id].locked,false);
  }
  state().updateObject(state().selectedObjectIds[0],{src:back},"Change sketch");
  assert.equal(Object.values(state().objects).filter(o=>o.src===front).length,5);
  assert.ok(Object.values(source).every(src=>src===front));
});

test("invalid or unreadable images cannot create a partial copy",async()=>{
  for(const labels of [[],["Front","Front"],["Brand logo"],["Swatch 1"],["Unknown"]])
    await assert.rejects(packEditorProject("",figures,labels),/Choose/);
  await assert.rejects(packEditorProject("",{Front:front,Back:"data:image/png;base64,AAAA"},["Front","Back"]),/prepare Back/);
});

test("cancelling stops the next view before a private project is created",async()=>{
  const controller=new AbortController(),steps=[];
  await assert.rejects(packEditorProject("Coat",figures,["Front","Back flat"],{
    signal:controller.signal,progress(step){steps.push(step);controller.abort();}
  }),{name:"AbortError"});
  assert.deepEqual(steps,[1]);
});

test("toolbar handles blocked tabs and retries with the same save ID",async()=>{
  const {window}=new JSDOM("<main></main>",{url:"https://example.test/creator/projects/technical-packs"});
  Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  window.open=()=>null;
  const React=await import("react");
  const {createRoot}=await import("react-dom/client");
  const bundle=await build({absWorkingDir:fileURLToPath(new URL("..",import.meta.url)),
    entryPoints:["src/pages/Creator/PackEditorButton.jsx"],bundle:true,format:"cjs",platform:"node",
    packages:"external",write:false,jsx:"automatic",plugins:[{name:"offline",setup(b){
      b.onResolve({filter:/api\/axios$/},()=>({path:"api",namespace:"mock"}));
      b.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:"export default globalThis.testPackApi"}));
    }}]});
  const requests=[];
  globalThis.testPackApi={post:async(url,body)=>{
    requests.push({url,body});
    if(requests.length===1)throw Error("Retry me");
    return {data:{data:{id:"876"}}};
  }};
  const mod={};
  new Function("module","require",bundle.outputFiles[0].text)(mod,createRequire(import.meta.url));
  const root=createRoot(document.querySelector("main"));
  const click=selector=>React.act(async()=>document.querySelector(selector).click());
  try{
    await React.act(async()=>root.render(React.createElement(mod.exports.default,{figures,style:"Dress",view:"Back flat"})));
    await click("main button");
    assert.equal(document.querySelectorAll("input").length,2);
    assert.equal(document.querySelectorAll("input")[1].checked,true);
    await click("input");
    await click("dialog .shrink-0 button:last-child");
    assert.match(document.body.textContent,/Retry me/);
    await click("dialog .shrink-0 button:last-child");
    assert.equal(requests.length,2);
    assert.equal(requests[0].url,"/creators/editor-projects");
    assert.equal(requests[0].body.client_save_id,requests[1].body.client_save_id);
    assert.equal(requests[0].body.project_data.layers.length,2);
    assert.equal(document.querySelector("dialog a").getAttribute("href"),"/creator/fashion-editor/876");
    assert.ok(document.querySelector('dialog a[href="/creator/projects/editor"]'));
    await click("dialog button");
    const tab={document:{body:{}},location:{replace(path){this.path=path;}}};
    window.open=()=>tab;
    await click("main button");
    await click("dialog .shrink-0 button:last-child");
    assert.equal(tab.opener,null);
    assert.equal(tab.location.path,"/creator/fashion-editor/876");
    assert.equal(requests[2].body.project_data.layers.length,1);
    assert.notEqual(requests[2].body.client_save_id,requests[1].body.client_save_id);
    await click("dialog button");
    const all={...figures,Side:front,Back:back,"Front flat":front,Sketch:front,Detail:back};
    await React.act(async()=>root.render(React.createElement(mod.exports.default,{figures:all,style:"Dress"})));
    await click("main button");
    await click("dialog button");
    assert.equal(document.querySelectorAll("input:checked").length,6);
    assert.equal(document.querySelector("input:disabled").closest("label").textContent,"Detail");
    await click("dialog button:nth-child(2)");
    assert.equal(document.querySelectorAll("input:checked").length,0);
    assert.equal(document.querySelector("dialog .shrink-0 button:last-child").disabled,true);
  }finally{await React.act(()=>root.unmount());window.close();}
});
