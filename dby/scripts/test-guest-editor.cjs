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
      export {draftStorage} from "./src/pages/sketches/editor/localDrafts";
      export {default as Comparison} from "./src/pages/sketches/editor/DesignComparison";
      export {default as GuestDesignReturn} from "./src/pages/auth/GuestDesignReturn";
      export {useFashionEditorStore as store} from "./src/pages/sketches/useFashionEditorStore";
      export {signedInDestination, reconcileTrial} from "./src/guestTrial";
    `,resolveDir:require("node:path").resolve(__dirname,"..")},
    platform:"node", format:"cjs", packages:"external", bundle:true, write:false, jsx:"automatic",
    loader:{".css":"empty"},define:{"import.meta.env":"{}", "import.meta.glob":"Object"},
    plugins:[{name:"isolated-editor",setup(b){
      b.onResolve({filter:/api\/axios|EditorCanvas$|FashionEditorBookingModal$|AuthContext.helpers|ConfirmationProvider$|toolHandoff$|DesignWorkspace$|Garment3DViewer$|TryOnButton$|ToolBookingAction$|CreatorCreditBalance$/},args=>({path:args.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},args=>({contents:args.path.includes("axios")
        ? 'export default new Proxy({},{get(_,key){if(global.allowSave && key==="post") return async (path,body)=>{global.requests.push({path,body});return {data:{data:{id:123,version:1}}}};global.requests.push(key);throw Error("Unexpected request")}})'
        : `export default function Stub(){return null}
           export function useAuth(){return {user:global.editorUser || null}}
           export function useConfirmation(){return async options=>{global.lastConfirmation=options;return !global.cancelEditorAction}}
           export function useToolHandoff(){}
           export function prepareHandoff(){}
           export function prepareModelHandoff(){}
           export function toolPath(){}`}));
    }}]
  });
  const mod={};
  global.requests=[];
  new Function("module","require",result.outputFiles[0].text)(mod,require);
  const { Editor,store,signedInDestination,reconcileTrial }=mod.exports;
  const root=createRoot(document.querySelector("#root"));
  const mount=guest=>act(async()=>root.render(h(BrowserRouter,null,h(Editor,{guest,key:String(guest)}))));
  const click=async label=>{
    const button=[...document.querySelectorAll("button")].find(el=>el.textContent.trim()===label || el.title===label);
    assert.ok(button,label);
    await act(async()=>button.click());
  };
  try {
    const compact = {matches:true,addEventListener(_,listener){this.update=listener;},removeEventListener(){}};
    window.matchMedia = query => query.includes("max-width: 1023px") ? compact : {matches:false,addEventListener(){},removeEventListener(){}};
    await mount(true);
    await click("Garment");
    const builderButton = [...document.querySelectorAll('[aria-label="DesignByYou garment catalog"] button')]
      .find(button=>button.textContent.includes("Garment Builder"));
    assert.ok(builderButton,"Mobile garment catalog includes the builder");
    await act(async()=>builderButton.click());
    assert.equal(document.querySelector("dialog[open] h2").textContent,"Garment Builder");
    await act(async()=>document.querySelector("dialog[open] header button").click());
    assert.equal(document.querySelector("dialog[open]"),null);
    const trigger = document.querySelector('[title="Toggle tool options"]');
    const options = () => document.getElementById("editor-tool-options");
    assert.equal(options(),null);
    await act(async()=>trigger.click());
    assert.equal(document.activeElement,options());
    assert.ok(options().querySelector('[title="Zoom in"]'));
    const pen=options().querySelector('[title^="Stylus only"]');
    await act(async()=>pen.click());
    assert.equal(pen.getAttribute("aria-pressed"),"true");
    await act(async()=>window.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape"})));
    assert.equal(options(),null);
    assert.equal(document.activeElement,trigger);
    await act(async()=>trigger.click());
    await act(async()=>document.body.dispatchEvent(new window.Event("pointerdown",{bubbles:true})));
    assert.equal(trigger.getAttribute("aria-expanded"),"false");
    await act(async()=>trigger.click());
    await act(async()=>{compact.matches=false;compact.update();});
    assert.ok(options());
    assert.equal(trigger.isConnected,false);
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
    const menuClick=async label=>{
      const button=[...menu.querySelectorAll("button")].find(b=>b.textContent.trim()===label);
      assert.ok(button,label);
      await act(async()=>button.click());
    };
    await menuClick("Favourites");
    await menuClick("Eraser");
    await menuClick("Done");
    assert.equal(menu.querySelector('[aria-label="Favourites"] button').textContent,"Eraser");
    await menuClick("Floating undo off");
    assert.ok(document.querySelector('[aria-label="Floating history"]'));
    const grid=[...menu.querySelectorAll("button")].find(button=>button.textContent==="Grid");
    const previousGrid=store.getState().ui.showGrid;
    await act(async()=>grid.click());
    assert.equal(store.getState().ui.showGrid,!previousGrid);
    const pan=[...menu.querySelectorAll("button")].find(button=>button.textContent==="Pan");
    await act(async()=>pan.click());
    const preferences=JSON.parse(sessionStorage.getItem("dby:editor-tools:guest"));
    assert.deepEqual(preferences.favourites,["eraser"]);
    assert.equal(preferences.recent[0],"pan");
    assert.equal(preferences.floating,true);
    assert.equal(preferences.penOnly,true);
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
    global.cancelEditorAction=true;
    await click("Back");
    assert.equal(global.lastConfirmation?.label,"Leave without saving");
    assert.equal(window.location.pathname,"/try/fashion-editor");
    assert.ok(store.getState().objects.seam);
    delete global.cancelEditorAction;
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
    global.editorUser={id:"creator-1",role:"creator"};
    reconcileTrial(global.editorUser,true);
    const destination=signedInDestination(global.editorUser);
    assert.match(destination,/^\/creator\/fashion-editor\?trial=/);
    window.history.replaceState({}, "", destination);
    await act(async()=>store.getState().newDocument());
    global.allowSave=true;
    await mount(false);
    assert.equal(document.querySelector('[aria-label="Floating history"]'),null);
    assert.equal(document.querySelector('[title^="Stylus only"]').getAttribute("aria-pressed"),"false");
    assert.deepEqual(JSON.parse(localStorage.getItem("dby:editor-tools:creator:creator-1")).favourites,[]);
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
    global.requests=[];
    global.editorUser=null;
    window.history.replaceState({}, "", "/try/fashion-editor");
    await mount(true);
    assert.ok(document.querySelector('[aria-label="Floating history"]'));
    assert.equal(document.querySelector('[title^="Stylus only"]').getAttribute("aria-pressed"),"true");
    await act(async()=>{
      store.getState().setDocumentName("Designer draft");
      store.getState().addObject({id:"collar",type:"line",points:[10,20,50,60],stroke:"#333333",strokeWidth:4});
    });
    await click("Save this design to My Projects");
    await click("Create account");
    assert.equal(window.location.pathname,"/register");
    assert.deepEqual(global.requests,[]);
    await act(async()=>root.render(h(BrowserRouter,null,h(mod.exports.GuestDesignReturn))));
    await click("Return to my guest design");
    assert.equal(window.location.pathname,"/try/fashion-editor");
    await mount(true);
    assert.equal(store.getState().document.name,"Designer draft");
    assert.equal(sessionStorage.getItem("dby:trial"),null);
    await click("Save this design to My Projects");
    await click("Create account");
    assert.deepEqual(global.requests,[]);
    window.history.replaceState({}, "", "/verify-otp"+window.location.search);
    global.editorUser={id:"designer-1",role:"designer"};
    reconcileTrial(global.editorUser,true);
    const designerPath=signedInDestination(global.editorUser);
    assert.match(designerPath,/^\/designer\/fashion-editor\?trial=/);
    window.history.replaceState({}, "", designerPath);
    await act(async()=>root.render(h(BrowserRouter,null,h(Editor,{designer:true,key:"designer"}))));
    assert.equal(store.getState().document.name,"Designer draft");
    assert.deepEqual(store.getState().objects.collar.points,[10,20,50,60]);
    assert.equal(sessionStorage.getItem("dby:trial"),null);
    await click("Learn Fashion Editor");
    assert.ok(document.querySelector('nav [data-guide="accessories"]'));
    const topics=document.querySelector(".dby-help").textContent;
    assert.match(topics,/Save and reopen/);
    assert.doesNotMatch(topics,/Preview with AI|Book a Designer|Keep your work/);
    await act(async()=>window.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Escape"})));
    assert.equal(document.querySelector(".dby-help"),null);
    await click("File");
    assert.doesNotMatch(document.body.textContent,/AI Preview|AI tools|Book a Designer|Try On/i);
    assert.match(document.body.textContent,/Export PNG/);
    await click("Save this design to My Projects");
    assert.equal(global.requests.length,1);
    assert.equal(global.requests[0].path,"/designer/editor-projects");
    assert.deepEqual(global.requests[0].body.project_data.objects.collar.points,[10,20,50,60]);
    assert.equal(window.location.pathname,"/designer/fashion-editor/123");
    const sourceCanvas=document.createElement("canvas");
    sourceCanvas.width=60;sourceCanvas.height=90;
    sourceCanvas.getContext("2d").fillRect(0,0,60,90);
    const originalSource=sourceCanvas.toDataURL();
    const browserImage=global.Image;
    global.Image=class extends require("canvas").Image {async decode(){}};
    await act(async()=>store.getState().addObject({type:"image",id:"inspire",src:originalSource,width:60,height:90}));
    await click("File");
    await click("Inspiration Studio");
    await click("Use selected image");
    const studio=()=>document.querySelector('[aria-label="Inspiration Studio"]');
    await act(async()=>{
      const select=studio().querySelector("select");
      select.value="beetle";
      select.dispatchEvent(new window.Event("change",{bubbles:true}));
    });
    await click("Add editable piece");
    const placed=()=>Object.values(store.getState().objects).find(item=>item.metadata?.inspiration);
    assert.equal(placed().metadata.inspiration.settings.finish,"beetle");
    assert.notEqual(placed().src,originalSource);
    assert.equal(store.getState().objects.inspire.src,originalSource);
    const storage=mod.exports.draftStorage;
    const savedMethods={...storage},library=new Map();
    Object.assign(storage,{
      libraryItems:async prefix=>[...library.values()].filter(row=>row.key.startsWith(prefix)),
      put:async row=>library.set(row.key,row),
      get:async key=>library.get(key)
    });
    await click("Design library");
    const inputName=document.querySelector('[aria-label="Library name"]');
    await act(async()=>{
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(inputName,"Collar");
      inputName.dispatchEvent(new window.Event("input",{bubbles:true}));
    });
    await click("Save component");
    assert.equal(library.size,1);
    assert.match([...library.keys()][0],/designer-1/);
    assert.doesNotMatch(document.querySelector('[aria-label="Design library"]').textContent,/Technical Pack/);
    await click("Use copy");
    await click("Add editable piece");
    assert.equal(Object.values(store.getState().objects).filter(o=>o.metadata?.inspiration).length,2);
    Object.assign(storage,savedMethods);
    await act(async()=>{store.getState().undo();store.getState().selectObjects([placed().id]);});
    await click("Edit inspiration piece");
    await click("Reset effects");
    await click("Apply changes");
    assert.equal(placed().metadata.inspiration.settings.finish,"plain");
    await act(async()=>store.getState().undo());
    assert.equal(placed().metadata.inspiration.settings.finish,"beetle");
    await act(async()=>store.getState().undo());
    await act(async()=>store.getState().undo());
    global.Image=browserImage;
    await click("Fashion brushes");
    await click("Fabrics");
    const fabricType=async name=>act(async()=>{
      const select=document.querySelector('[aria-label="Fabric type"]');
      assert.equal(select.options.length,15);
      select.value=name;
      select.dispatchEvent(new window.Event("change",{bubbles:true}));
    });
    await fabricType("Traditional");
    await click("Dhaka diamonds");
    const fabricInput=async (label,value)=>act(async()=>{
      const input=document.querySelector('[aria-label="'+label+'"]');
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(input,value);
      input.dispatchEvent(new window.Event("input",{bubbles:true}));
    });
    await fabricInput("Search fabrics","no such weave");
    assert.ok(document.querySelector('[data-guide="use-brush"]').disabled);
    await fabricInput("Search fabrics","silk crepe");
    await click("Silk crêpe");
    await act(async()=>document.querySelector('[aria-label="Add fabric to favourites"]').click());
    await click("Favourites");
    assert.equal(document.querySelector('[data-guide="presets"]').textContent,"Silk crêpe");
    await click("Browse");
    await fabricType("Lace");
    await click("Vine embroidery");
    const brushes = () => document.querySelector('[role="dialog"][aria-label="Fashion brushes"]');
    assert.ok(brushes().querySelector('input[aria-label="Fabric rotation"]'));
    await fabricInput("Shine","60");
    await fabricInput("Thread density","42");
    await fabricInput("Pattern spacing","20");
    await act(async()=>[...brushes().querySelectorAll("button")].find(b=>b.textContent==="Fill panel").click());
    assert.equal(store.getState().activeTool,"fill");
    assert.equal(store.getState().fill.panelFabric.id,"vine");
    assert.equal(store.getState().fill.panelFabric.finish.density,42);
    assert.equal(store.getState().fill.panelFabric.finish.gap,20);
    await click("Fashion brushes");
    await click("Recent");
    assert.equal(document.querySelector('[data-guide="presets"]').textContent,"Vine embroidery");
    await click("Favourites");
    assert.equal(document.querySelector('[data-guide="presets"]').textContent,"Silk crêpe");
    await click("Browse");
    await fabricType("Jewels");
    await click("Sequins");
    await fabricInput("Shine","25");
    await act(async()=>brushes().querySelector('[data-guide="use-brush"]').click());
    assert.equal(store.getState().brush.fashion.id,"sequin");
    assert.equal(store.getState().brush.fashion.finish.shine,25);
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
    const getContext=window.HTMLCanvasElement.prototype.getContext;
    window.HTMLCanvasElement.prototype.getContext = function(...args){
      return this.width===180 ? getContext.apply(this,args) : new Proxy({}, {get:()=>()=>{}});
    };
    window.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,AA==";
    await click("Illustration");
    await click("Runway");
    await click("Gallery");
    for (const label of ["Mirror drawing","Proportion guides"]) {
      const input=[...document.querySelectorAll("label")].find(el=>el.textContent.trim()===label).querySelector("input");
      await act(async()=>input.click());
    }
    await click("Start drawing");
    const figure = () => Object.values(store.getState().objects).find(obj=>obj.metadata?.croquis);
    assert.equal(figure().metadata.croquis.pose,"Runway");
    assert.equal(figure().metadata.croquis.guides,true);
    assert.equal(store.getState().document.illustrationScene,"gallery");
    assert.equal(store.getState().symmetry.enabled,true);
    assert.equal(store.getState().activeTool,"pencil");
    await click("Illustration");
    await click("Remove figure");
    assert.equal(figure(),undefined);
    assert.ok(store.getState().objects.collar);
    const openLayers=()=>act(async()=>document.querySelector('nav [data-guide="layers"]').click());
    const guestState=store.getState;
    assert.equal(guestState().layers.length,1);
    await act(async()=>guestState().setObjectFlag(["collar"],"locked",true));
    await openLayers();
    await click("Clear");
    assert.equal(global.lastConfirmation.label,"Clear layer");
    assert.deepEqual(Object.keys(guestState().objects),["collar"]);
    assert.equal(guestState().layers.length,1);
    await act(async()=>{guestState().undo();guestState().undo();});
    assert.ok(guestState().objects.testfold&&!guestState().objects.collar.locked);
    await act(async()=>document.querySelector('aside [aria-label="Close panel"]').click());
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
    const tap=async selector=>{
      const el=document.querySelector(selector);
      assert.ok(el,selector);
      await act(async()=>el.click());
    };
    const state=store.getState;
    await act(async()=>{
      state().addObject({id:"alpha",name:"Alpha",type:"line",points:[0,0,20,35]});
      state().addObject({id:"beta",name:"Beta",type:"line",points:[0,20,50,35]});
      state().clearSelection();
    });
    await tap('[data-layer-id="'+active().id+'"] [aria-expanded]');
    await tap('[aria-label="Hide Alpha"]');
    assert.equal(state().objects.alpha.visible,false);
    await tap('[aria-label="Show Alpha"]');
    await tap('[aria-label="Lock Alpha"]');
    assert.equal(state().objects.alpha.locked,true);
    assert.ok(document.querySelector('[aria-label="Delete Alpha"]').disabled);
    assert.equal(state().deleteLayer(active().id),false);
    await tap('[aria-label="Unlock Alpha"]');
    await tap('[aria-label="Add to selection Alpha"]');
    await tap('[aria-label="Add to selection Beta"]');
    global.cancelEditorAction=true;
    await click("Delete selected (2)");
    assert.equal(global.lastConfirmation.label,"Delete 2 items");
    assert.ok(state().objects.alpha&&state().objects.beta);
    delete global.cancelEditorAction;
    await click("Delete selected (2)");
    assert.ok(!state().objects.alpha&&!state().objects.beta);
    await tap('[role="status"] + button.underline');
    assert.ok(state().objects.alpha&&state().objects.beta);
    await tap('[aria-label="Select Alpha"]');
    await tap('[aria-label="Selection actions"] [aria-label="Delete selected"]');
    assert.ok(!state().objects.alpha&&state().objects.beta);
    await tap('[role="status"] + button.underline');
    assert.ok(state().objects.alpha);
    await tap('[aria-label="Back"]');
    assert.equal(window.location.pathname,"/designer/fashion-editor/123");
    assert.ok(state().persistence.dirty);
    assert.match(document.body.textContent,/could not be saved/);
    delete global.lastConfirmation;
    window.HTMLCanvasElement.prototype.getContext=getContext;
    const snapshot=background=>({background,width:40,height:40,image:Object.assign(document.createElement("canvas"),{width:40,height:40})});
    const before=snapshot("#ff0000"),after=snapshot("#0000ff");
    await act(async()=>root.render(h(mod.exports.Comparison,{before,after,onClose:()=>{}})));
    const history=store.getState().history;
    const ctx=document.querySelector('canvas[aria-label="Drag to compare the two versions"]').getContext("2d");
    const pixel=x=>Array.from(ctx.getImageData(x,10,1,1).data);
    assert.deepEqual(pixel(5),[255,0,0,255]);
    assert.deepEqual(pixel(35),[0,0,255,255]);
    await click("Before");
    assert.deepEqual(pixel(35),[255,0,0,255]);
    await click("After");
    assert.deepEqual(pixel(5),[0,0,255,255]);
    assert.equal(store.getState().history,history);
  } finally {
    delete global.Path2D;
    delete global.editorUser;
    await act(async()=>root.unmount());
    window.close();
  }
});
