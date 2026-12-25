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
    const mobileBar = document.querySelector('nav[aria-label="Canvas tools"]');
    const pan = [...mobileBar.querySelectorAll("button")].find(button => button.textContent === "Pan");
    await act(async()=>pan.click());
    assert.equal(pan.getAttribute("aria-pressed"),"true");
    await act(async()=>[...mobileBar.querySelectorAll("button")].find(b=>b.textContent==="Draw").click());
    assert.equal(pan.getAttribute("aria-pressed"),"false");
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
    await mount(false);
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
  } finally {
    delete global.editorUser;
    await act(async()=>root.unmount());
    window.close();
  }
});
