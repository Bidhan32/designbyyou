const {test} = require("node:test");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const {build} = require("esbuild");

test("phone canvas separates drawing, pinching, cancellation and panning",async()=>{
  const {window}=new JSDOM("<div id='root'></div>",{pretendToBeVisual:true,url:"https://dby.test/"});
  global.window=window;
  for(const name of ["document","navigator","HTMLElement","HTMLCanvasElement","Image","requestAnimationFrame","cancelAnimationFrame"])
    Object.defineProperty(global,name,{value:window[name],configurable:true});
  global.IS_REACT_ACT_ENVIRONMENT=true;
  const bounds={left:0,top:0,width:360,height:480};
  window.HTMLElement.prototype.getBoundingClientRect=()=>({...bounds});
  window.matchMedia=query=>({matches:query==="(pointer: coarse)"});
  const React=require("react");
  const {act}=React;
  const {createRoot}=require("react-dom/client");
  const result=await build({stdin:{contents:`
    export {default as EditorCanvas} from "./src/pages/sketches/editor/EditorCanvas";
    export {useFashionEditorStore as store,EDITOR_TOOLS} from "./src/pages/sketches/useFashionEditorStore";
  `,resolveDir:require("node:path").resolve(__dirname,"..")},bundle:true,format:"cjs",platform:"node",
    write:false,packages:"external",jsx:"automatic",define:{"import.meta.env":"{}","import.meta.glob":"Object"}});
  const mod={};
  new Function("module","require",result.outputFiles[0].text)(mod,require);
  const {EditorCanvas,store,EDITOR_TOOLS}=mod.exports;
  const root=createRoot(document.getElementById("root"));
  const state=store.getState;
  const count=()=>Object.keys(state().objects).length;
  try {
    state().newDocument();
    state().setActiveTool(EDITOR_TOOLS.PENCIL);
    await act(async()=>root.render(React.createElement(EditorCanvas,{autoFit:false,minimumHeight:0})));
    const target=document.querySelector(".konvajs-content");
    assert.ok(target);
    const fire=(type,id,x,y)=> {
      const event=new window.MouseEvent(type,{clientX:x,clientY:y,bubbles:true,cancelable:true,buttons:1});
      Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:"touch"},isPrimary:{value:id===1}});
      target.dispatchEvent(event);
    };
    await act(async()=>state().setViewport({x:0,y:0,zoom:1}));
    await act(async()=>{
      fire("pointerdown",1,60,80);
      fire("pointermove",1,80,80);
      fire("pointerdown",2,180,80);
      fire("pointermove",2,280,80);
      fire("pointerup",2,280,80);
      fire("pointermove",1,100,120);
      fire("pointerup",1,100,120);
    });
    assert.equal(state().viewport.zoom,2);
    assert.equal(state().viewport.x,-80);
    assert.equal(state().viewport.y,-80);
    assert.equal(count(),0);
    for(const interruption of ["pointercancel","lostpointercapture"]){
      await act(async()=>{
        fire("pointerdown",1,60,80);
        fire("pointermove",1,90,120);
        fire(interruption,1,90,120);
        fire("pointerup",1,90,120);
      });
      assert.equal(count(),0);
    }
    await act(async()=>state().setActiveTool(EDITOR_TOOLS.PAN));
    await act(async()=>{
      fire("pointerdown",1,80,80);
      fire("pointermove",1,100,120);
      fire("pointerup",1,100,120);
    });
    assert.equal(state().viewport.x,-60);
    assert.equal(state().viewport.y,-40);
    assert.equal(count(),0);
    await act(async()=>state().setActiveTool(EDITOR_TOOLS.PENCIL));
    await act(async()=>{
      fire("pointerdown",1,60,80);
      fire("pointermove",1,120,140);
      fire("pointerup",1,150,150);
    });
    assert.equal(count(),1);

    const waitFit=()=>act(async()=>{await new Promise(resolve=>window.setTimeout(resolve,100));});
    async function resize(width,height) {
      Object.assign(bounds,{width,height});
      await act(async()=>{
        window.dispatchEvent(new window.Event("resize"));
        await new Promise(resolve=>window.requestAnimationFrame(resolve));
      });
      await waitFit();
    }
    await act(async()=>root.render(React.createElement(EditorCanvas,{autoFit:true,minimumHeight:0})));
    await waitFit();
    await act(async()=>state().setViewport({x:-52,y:-66,zoom:2.3}));
    const editedView={...state().viewport};
    await resize(360,290);
    assert.deepEqual(state().viewport,editedView,"opening a phone keyboard preserves zoom");
    await resize(360,480);
    assert.deepEqual(state().viewport,editedView,"closing a phone keyboard preserves zoom");
    await resize(680,320);
    assert.notEqual(state().viewport.zoom,editedView.zoom,"rotating the phone still refits the document");
    assert.equal(count(),1);
  } finally {
    await act(async()=>root.unmount());
    window.close();
  }
});
