const assert = require("node:assert/strict");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");
const { build } = require("esbuild");

test("guest controls require login, then restore the editable design without a guest API request", async () => {
  const { window } = new JSDOM('<div id="root"></div>', {url:"https://dby.test/try/fashion-editor", pretendToBeVisual:true});
  global.window = window;
  Object.defineProperty(global,"navigator",{value:window.navigator,configurable:true});
  for (const name of ["document","sessionStorage","localStorage","HTMLElement","HTMLInputElement","Image","requestAnimationFrame","cancelAnimationFrame"]) global[name] = window[name];
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.HTMLDialogElement.prototype.showModal = function(){this.open=true;};
  window.HTMLDialogElement.prototype.close = function(){this.open=false;};
  const React = require("react");
  const { act, createElement:h } = React;
  const { createRoot } = require("react-dom/client");
  const { BrowserRouter } = require("react-router-dom");
  const result = await build({
    absWorkingDir:require("node:path").resolve(__dirname,".."),
    stdin:{contents:`
      export {default as Editor} from "./src/pages/sketches/editor/FashionEditor";
      export {useFashionEditorStore as store} from "./src/pages/sketches/useFashionEditorStore";
      export {creatorDestination} from "./src/guestTrial";
    `,resolveDir:require("node:path").resolve(__dirname,"..")},
    platform:"node", format:"cjs", packages:"external", bundle:true, write:false, jsx:"automatic",
    loader:{".css":"empty"},define:{"import.meta.env":"{}", "import.meta.glob":"Object"},
    plugins:[{name:"isolated-editor",setup(b){
      b.onResolve({filter:/api\/axios|EditorCanvas$|FashionEditorBookingModal$|AuthContext.helpers|ConfirmationProvider$|toolHandoff$|DesignWorkspace$|Garment3DViewer$|TryOnButton$|ToolBookingAction$|CreatorCreditBalance$/},args=>({path:args.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},args=>({contents:args.path.includes("axios")
        ? 'export default new Proxy({},{get(_,key){if(global.allowSave && key==="post") return async (path,body)=>{global.requests.push({path,body});return {data:{data:{id:123,version:1}}}};global.requests.push(key);throw Error("Unexpected request")}})'
        : `export default function Stub(){return null}
           export function useAuth(){return {user:global.editorUser || null}}
           export function useConfirmation(){return async()=>true}
           export function useToolHandoff(){}
           export function prepareHandoff(){}
           export function prepareModelHandoff(){}
           export function toolPath(){}`}));
    }}]
  });
  const mod={};
  global.requests=[];
  new Function("module","require",result.outputFiles[0].text)(mod,require);
  const { Editor,store,creatorDestination }=mod.exports;
  const root=createRoot(document.querySelector("#root"));
  const mount=guest=>act(async()=>root.render(h(BrowserRouter,null,h(Editor,{guest,key:String(guest)}))));
  const click=async label=>{
    const button=[...document.querySelectorAll("button")].find(el=>el.textContent.trim()===label || el.title===label);
    assert.ok(button,label);
    await act(async()=>button.click());
  };
  try {
    await mount(true);
    // Exercise the real toolbar and the guide portal with a visible mobile layout.
    global.MutationObserver=window.MutationObserver;
    global.ResizeObserver=class {observe(){} disconnect(){}};
    global.getComputedStyle=window.getComputedStyle.bind(window);
    global.innerWidth=390;
    global.innerHeight=844;
    const originalRects=window.Element.prototype.getClientRects;
    const originalBounds=window.Element.prototype.getBoundingClientRect;
    const originalScroll=window.Element.prototype.scrollIntoView;
    let scrolled;
    window.Element.prototype.scrollIntoView=function(options){scrolled=options;};
    window.Element.prototype.getClientRects=function(){return this.closest("aside")?[]:[{}];};
    window.Element.prototype.getBoundingClientRect=()=>({left:10,right:80,top:710,bottom:760});
    async function help(label){
      const btn=[...document.querySelectorAll(".dby-help button")].find(b=>b.textContent.startsWith(label)||b.getAttribute("aria-label")===label);
      assert.ok(btn,label);
      await act(async()=>btn.click());
    }
    await click("Learn Fashion Editor");
    assert.ok(!document.querySelector(".dby-help").textContent.includes("Preview with AI"));
    await help("Ask DBY");
    const question=document.querySelector('[aria-label="Ask DBY"]');
    await act(async()=>{
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,"value").set.call(question,"How do I save?");
      question.dispatchEvent(new window.Event("input",{bubbles:true}));
    });
    await help("Send question");
    assert.match(document.querySelector('[role="log"]').textContent,/Sign in to save/);
    await help("Show me how");
    assert.match(document.querySelector(".dby-help-panel").textContent,/Step 1 of 1/);
    await help("Skip guide");
    await help("Draw and navigate");
    assert.ok(document.querySelector(".dby-help-focus"));
    assert.equal(scrolled.block,"center");
    global.innerWidth=320;
    global.innerHeight=568;
    window.Element.prototype.getBoundingClientRect=()=>({left:4,right:81,top:474,bottom:518});
    await act(async()=>{
      window.dispatchEvent(new window.Event("resize"));
      await new Promise(resolve=>window.requestAnimationFrame(resolve));
    });
    assert.equal(document.querySelector(".dby-help-panel").style.width,"304px");
    assert.equal(document.querySelector(".dby-help-focus").style.top,"474px");
    await act(async()=>[...document.querySelectorAll("nav button")].find(b=>b.textContent==="Draw").click());
    assert.match(document.querySelector(".dby-help").textContent,/Step 2/);
    await help("Back");
    await help("Next");
    await help("Minimize guide");
    await help("Expand guide");
    await help("Skip guide");
    await help("Keep your work");
    await help("Finish");
    assert.ok(document.querySelector('.dby-help [aria-label="Completed"]'));
    await help("Exit guide");
    assert.equal(document.querySelector(".dby-help"),null);
    window.Element.prototype.getClientRects=originalRects;
    window.Element.prototype.getBoundingClientRect=originalBounds;
    window.Element.prototype.scrollIntoView=originalScroll;
    const mobileBar = document.querySelector('nav[aria-label="Canvas tools"]');
    const more=mobileBar.querySelector('[data-guide="more-tools"]');
    const accessories=mobileBar.querySelector('[data-guide="accessories"]');
    assert.equal(accessories.textContent,"Accessories");
    assert.equal(accessories.getAttribute("aria-haspopup"),"dialog");
    await act(async()=>more.click());
    const menu=mobileBar.querySelector('[role="dialog"]');
    const grid=[...menu.querySelectorAll("button")].find(button=>button.textContent==="Grid");
    const previousGrid=store.getState().ui.showGrid;
    await act(async()=>grid.click());
    assert.equal(store.getState().ui.showGrid,!previousGrid);
    const pan=[...menu.querySelectorAll("button")].find(button=>button.textContent==="Pan");
    await act(async()=>pan.click());
    assert.equal(more.getAttribute("aria-expanded"),"false");
    assert.match(more.textContent,/Pan/);
    await act(async()=>[...mobileBar.querySelectorAll("button")].find(b=>b.textContent==="Draw").click());
    assert.doesNotMatch(more.textContent,/Pan/);
    assert.ok(document.querySelector('[aria-label="Canvas view"] [title="Zoom in"]'));
    await click("Focus mode");
    assert.ok(document.querySelector('nav [data-guide="accessories"]'));
    await click("Exit focus mode");
    await act(async()=>{
      store.getState().setDocumentName("Guest jacket");
      store.getState().addObject({id:"seam",type:"line",points:[12,24,64,90],stroke:"#333333",strokeWidth:4});
    });
    await act(async()=>new Promise(resolve=>setTimeout(resolve,1700)));
    const dialog=document.querySelector("#guest-access-title").closest("dialog");
    for (const key of ["ctrlKey","metaKey"]) {
      const event=new window.KeyboardEvent("keydown",{key:"s",[key]:true,cancelable:true});
      window.dispatchEvent(event);
      assert.ok(event.defaultPrevented && dialog.open);
      dialog.close();
    }
    for(const label of ["Save this design to My Projects","AI Preview","Book a Designer","Open the in-editor Share to Showcase panel","Download project file","Export PNG"]){
      if(label.includes("file")||label.includes("PNG")) {
        if(![...document.querySelectorAll("button")].some(b=>b.textContent.trim()===label)) await click("File");
      }
      await click(label);
      assert.ok(dialog.open,label);
      dialog.close();
    }
    assert.deepEqual(global.requests,[]);
    await click("Save this design to My Projects");
    await act(async()=>dialog.querySelector("button").click());
    assert.equal(window.location.pathname,"/login");
    const destination=creatorDestination();
    assert.match(destination,/^\/creator\/fashion-editor\?trial=/);
    window.history.replaceState({}, "", destination);
    await act(async()=>store.getState().newDocument());
    global.allowSave=true;
    global.editorUser={id:"creator-1",role:"creator"};
    await mount(false);
    assert.ok(document.querySelector('nav [data-guide="accessories"]'));
    await click("Learn Fashion Editor");
    assert.match(document.querySelector(".dby-help").textContent,/Preview with AI/);
    await help("Exit guide");
    assert.equal(store.getState().document.name,"Guest jacket");
    assert.equal(sessionStorage.getItem("dby:trial"),null);
    assert.deepEqual(store.getState().objects.seam.points,[12,24,64,90]);
    await click("Save this design to My Projects");
    assert.equal(global.requests.length,1);
    assert.match(global.requests[0].path,/editor-projects$/);
    assert.deepEqual(global.requests[0].body.project_data.objects.seam.points,[12,24,64,90]);
    window.history.replaceState({}, "", "/designer/fashion-editor");
    global.editorUser={id:"designer-1",role:"designer"};
    global.requests=[];
    await act(async()=>root.render(h(BrowserRouter,null,h(Editor,{designer:true,key:"designer"}))));
    await click("Learn Fashion Editor");
    assert.ok(document.querySelector('nav [data-guide="accessories"]'));
    const topics=document.querySelector(".dby-help").textContent;
    assert.match(topics,/Save and reopen/);
    assert.doesNotMatch(topics,/Preview with AI|Book a Designer|Keep your work/);
    await act(async()=>window.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape"})));
    assert.equal(document.querySelector(".dby-help"),null);
    await act(async()=>{
      store.getState().newDocument();
      store.getState().addObject({id:"collar",type:"line",points:[10,20,50,60],stroke:"#333333",strokeWidth:4});
    });
    await click("File");
    assert.doesNotMatch(document.body.textContent,/AI Preview|AI tools|Book a Designer|Try On/i);
    assert.match(document.body.textContent,/Export PNG/);
    await click("Save this design to My Projects");
    assert.equal(global.requests.length,1);
    assert.equal(global.requests[0].path,"/designer/editor-projects");
    assert.deepEqual(global.requests[0].body.project_data.objects.collar.points,[10,20,50,60]);
    assert.equal(window.location.pathname,"/designer/fashion-editor/123");
    await click("Fashion brushes");
    await click("Fabrics");
    await click("Lace");
    await click("Vine embroidery");
    const brushes = () => document.querySelector('[role="dialog"][aria-label="Fashion brushes"]');
    assert.ok(brushes().querySelector('input[aria-label="Fabric rotation"]'));
    await act(async()=>[...brushes().querySelectorAll("button")].find(b=>b.textContent==="Fill panel").click());
    assert.equal(store.getState().activeTool,"fill");
    assert.equal(store.getState().fill.panelFabric.id,"vine");
    await click("Fashion brushes");
    await click("Jewels");
    await click("Sequins");
    await act(async()=>brushes().querySelector('[data-guide="use-brush"]').click());
    assert.equal(store.getState().brush.fashion.id,"sequin");
    assert.equal(store.getState().fill.panelFabric,null);
    await click("Fashion brushes");
    await click("Shading");
    await click("Curved fold");
    await click("Flip light");
    assert.deepEqual([...brushes().querySelectorAll("option")].map(o=>o.textContent),
      ["Normal","Multiply","Screen","Soft light","Overlay"]);
    const changeRange=async(label,value)=>act(async()=>{
      const range=brushes().querySelector('input[aria-label="'+label+'"]');
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(range,String(value));
      range.dispatchEvent(new window.Event("input",{bubbles:true}));
    });
    await changeRange("Light position",1.27);
    await changeRange("End taper",.35);
    await act(async()=>brushes().querySelector('[data-guide="use-brush"]').click());
    assert.equal(store.getState().brush.fashion.flip,true);
    assert.equal(store.getState().brush.fashion.lightPosition,1.27);
    const fold=store.getState().brush.fashion;
    await act(async()=>{
      store.getState().addObject({id:"testfold",type:"brush",fashion:fold,color:"#411122",
        strokeWidth:80,strokeOpacity:.6,flatPoints:[10,15,20,30]});
      store.getState().setActiveTool("select");
      store.getState().selectObjects(["testfold"]);
    });
    await click("Edit stroke");
    await changeRange("End taper",.8);
    await act(async()=>brushes().querySelector('[data-guide="use-brush"]').click());
    assert.equal(store.getState().objects.testfold.fashion.taper,.8);
    await act(async()=>store.getState().undo());
    assert.equal(store.getState().objects.testfold.fashion.taper,.35);
    await act(async()=>store.getState().redo());
    const saved=JSON.parse(JSON.stringify(store.getState().getProjectData({compact:true})));
    await act(async()=>store.getState().loadProject(saved));
    assert.equal(store.getState().objects.testfold.fashion.taper,.8);
    await click("Fashion brushes");
    await click("Shading");
    await click("Smudge");
    assert.ok(brushes().querySelector('input[aria-label="Strength"]'));
    await changeRange("Strength",.84);
    await changeRange("Opacity",.43);
    await act(async()=>brushes().querySelector('[data-guide="use-brush"]').click());
    assert.equal(store.getState().brush.fashion.id,"smudge");
    assert.equal(store.getState().brush.fashion.strength,.84);
    assert.equal(store.getState().brush.opacity,.43);
    global.Path2D = class {};
    window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, {get:()=>()=>{}});
    window.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,AA==";
    await click("Illustration");
    await click("Runway");
    await click("Start drawing");
    const figure = () => Object.values(store.getState().objects).find(obj=>obj.metadata?.croquis);
    assert.equal(figure().metadata.croquis.pose,"Runway");
    assert.equal(store.getState().activeTool,"pencil");
    await click("Illustration");
    await click("Remove figure");
    assert.equal(figure(),undefined);
    assert.ok(store.getState().objects.collar);
    const openLayers=()=>act(async()=>document.querySelector('nav [data-guide="layers"]').click());
    await act(async()=>{
      store.getState().setActiveTool("select");
      store.getState().selectObjects(["testfold"]);
    });
    await openLayers();
    await click("+ Clip to selected object");
    const active=()=>store.getState().layers.find(layer=>layer.id===store.getState().activeLayerId);
    assert.equal(active().clipObjectId,"testfold");
    await openLayers();
    await click("Release clipping mask");
    assert.equal(active().clipTo,null);
  } finally {
    delete global.Path2D;
    delete global.editorUser;
    await act(async()=>root.unmount());
    window.close();
  }
});
