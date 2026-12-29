const {test}=require("node:test");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const {buildSync}=require("esbuild");

test("mask zoom anchors the cursor, bounds pan and preserves design coordinates",async()=>{
  const {transformView,fitView}=await import("../src/pages/sketches/editor/maskView.js");
  const rect={width:400,height:250}, point={x:90,y:60};
  const zoom=transformView(fitView,rect,point,point,3);
  assert.deepEqual(zoom,{scale:3,x:-180,y:-120});
  const moved=transformView(zoom,rect,point,{x:110,y:80},1.5);
  assert.equal((110-moved.x)/moved.scale,90);
  assert.equal((80-moved.y)/moved.scale,60);
  assert.deepEqual(transformView(moved,rect,point,{x:-9000,y:9000},9),{scale:8,x:-2800,y:0});
  assert.deepEqual(transformView(moved,rect,point,point,.01),fitView);
});

test("pinch rolls back a mark and blocks further edits until both fingers lift",async()=>{
  const {window}=new JSDOM("<div id='root'></div>");
  global.window=window;
  global.document=window.document;
  global.IS_REACT_ACT_ENVIRONMENT=true;
  global.ResizeObserver=class {observe(){} disconnect(){}};
  window.Element.prototype.setPointerCapture=()=>{};
  window.Element.prototype.getBoundingClientRect=()=>({left:10,top:20,width:300,height:300});
  const {act,createElement:h}=require("react");
  const {createRoot}=require("react-dom/client");
  const result=buildSync({absWorkingDir:require("node:path").resolve(__dirname,".."),
    entryPoints:["src/pages/sketches/editor/MaskViewport.jsx"],bundle:true,format:"cjs",
    platform:"node",write:false,packages:"external",jsx:"automatic"});
  const mod={};
  new Function("module","require",result.outputFiles[0].text)(mod,require);
  const root=createRoot(document.getElementById("root"));
  let marks=0;
  const mark=()=>marks++;
  try{
    await act(()=>root.render(h(mod.exports.default,{onRollback:()=>{marks=0;}},
      h("canvas",{onPointerDown:mark,onPointerMove:mark,onPointerUp:mark}))));
    const canvas=document.querySelector("canvas");
    const fire=(type,id,x)=>act(()=>{
      const event=new window.MouseEvent("pointer"+type,{clientX:x,clientY:120,bubbles:true,cancelable:true});
      Object.assign(event,{pointerId:id,pointerType:"touch"});
      canvas.dispatchEvent(event);
    });
    await fire("down",1,60);
    await fire("move",1,70);
    assert.equal(marks,2);
    await fire("down",2,170);
    await fire("move",2,270);
    assert.match(canvas.parentNode.style.transform,/scale\(2\)/);
    await fire("up",2,270);
    await fire("move",1,90);
    await fire("up",1,90);
    assert.equal(marks,0);
    const click=name=>act(()=>[...document.querySelectorAll("button")].find(b=>b.textContent===name).click());
    await click("Pan");
    await fire("down",3,180);
    await fire("move",3,90);
    await fire("cancel",3,90);
    assert.equal(marks,0);
    await click("Fit");
    assert.match(canvas.parentNode.style.transform,/scale\(1\)/);
    await fire("down",4,110);
    assert.equal(marks,1);
  }finally{await act(()=>root.unmount());window.close();}
});
