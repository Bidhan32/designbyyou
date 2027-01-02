const assert = require("node:assert/strict");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const esbuild = require("esbuild");
const dom = new JSDOM("<div id='root'></div>", { url: "http://localhost/" });
for (const key of ["window", "document", "HTMLElement", "HTMLInputElement", "Event", "MouseEvent"]) globalThis[key] = dom.window[key];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react"), { act } = React, { createRoot } = require("react-dom/client"), { MemoryRouter } = require("react-router-dom");
const h = React.createElement, host = document.getElementById("root");
let root;
async function load(relative) {
  // Export the page's own context instance so nested controls receive the same signed-in user.
  const entry = relative.endsWith(".jsx") ? { stdin: {
    resolveDir: __dirname,
    contents: `export { default } from ${JSON.stringify(relative)};
      export { AuthContext } from "../src/context/AuthContext.helpers.js";`,
  }} : { entryPoints: [path.resolve(__dirname, relative)] };
  const result = await esbuild.build({ ...entry, bundle: true, write: false, platform: "node", format: "cjs", packages: "external", jsx: "automatic",
    plugins: [{ name: "api-stub", setup(build) {
      build.onResolve({ filter: /api\/axios$/ }, () => ({ path: "api", namespace: "stub" }));
      build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export default globalThis.__projectsAPI;" }));
    } }],
  });
  const module = { exports: {} }; new Function("require", "module", "exports", result.outputFiles[0].text)(require, module, module.exports); return module.exports;
}
(async () => {
  const { default: autosave } = await load("../src/pages/sketches/editor/useCloudAutosave.js");
  const timers = new Map(); let timerId = 0, saves = 0;
  window.setTimeout = (callback, delay) => { timers.set(++timerId, { callback, delay }); return timerId; };
  window.clearTimeout = id => timers.delete(id);
  function Probe(props) { autosave(props); return null; }
  root = createRoot(host);
  const defaults = { dirty: false, revision: 0, saving: false, blocked: false, failed: false, onSave: () => saves++ };
  const render = async props => act(() => root.render(h(Probe, { ...defaults, ...props })));
  await render({}); assert.equal(timers.size, 0);
  await render({ dirty: true, revision: 1 }); assert.equal([...timers.values()][0].delay, 1500);
  await render({ dirty: true, revision: 2 }); assert.equal(timers.size, 1);
  const scheduled = [...timers.values()][0]; timers.clear(); await act(() => scheduled.callback()); assert.equal(saves, 1);
  let drawing = true;
  await render({dirty:true, revision:3, isInteracting:()=>drawing});
  const during = [...timers.values()][0]; timers.clear(); await act(() => during.callback());
  assert.equal(saves, 1);
  drawing = false;
  const after = [...timers.values()][0]; timers.clear(); await act(() => after.callback());
  assert.equal(saves, 2);
  await render({ dirty: true, revision: 3, saving: true }); assert.equal(timers.size, 0);
  await render({ dirty: true, revision: 4, blocked: true }); assert.equal(timers.size, 0);
  const now=Date.now;
  let clock=1000;
  Date.now=()=>clock;
  try{
    await render({dirty:true,revision:4,failed:true,documentId:"a"});
    assert.equal([...timers.values()][0].delay,15000);
    clock+=11000;
    await render({dirty:true,revision:5,failed:true,documentId:"a"});
    assert.equal([...timers.values()][0].delay,4000);
    await render({dirty:true,revision:5,failed:true,documentId:"b"});
    assert.equal([...timers.values()][0].delay,15000);
  }finally{Date.now=now;}
  await render({ dirty: false, revision: 4 }); assert.equal(timers.size, 0);
  console.log("PASS Autosave debounce, in-flight exclusion, conflict pause and retry delay");
  await act(() => root.unmount());
  const storeExports = await load("../src/pages/sketches/useFashionEditorStore.js");
  const store = storeExports.default || storeExports.useFashionEditorStore;
  store.getState().newDocument(); store.getState().setDocumentName("First change");
  const savedRevision = store.getState().revision;
  store.getState().setDocumentName("Change while saving"); store.getState().markSaved(savedRevision);
  assert.equal(store.getState().persistence.dirty, true);
  store.getState().markSaved(store.getState().revision); assert.equal(store.getState().persistence.dirty, false);
  console.log("PASS Edits made during a save remain dirty until their own save succeeds");
  const { default: recovery } = await load("../src/pages/sketches/editor/useDraftRecovery.js");
  const savedDrafts = new Map(); let controls;
  const storage = { get: async key => savedDrafts.get(key), put: async row => savedDrafts.set(row.key, structuredClone(row)), remove: async key => savedDrafts.delete(key), list: async owner => [...savedDrafts.values()].filter(row => row.owner === owner).map(({project,...row})=>({...row,name:project.document.name})) };
  function RecoveryProbe({ owner }) { controls = recovery(store, owner, storage); return null; }
  root = createRoot(host);
  await act(async () => root.render(h(RecoveryProbe, {owner:"alice"})));
  await act(async () => { store.getState().setDocumentName("Recover my offline work"); });
  await act(async () => root.unmount());
  assert.equal(savedDrafts.size,1);
  root = createRoot(host);
  await act(async () => root.render(h(RecoveryProbe, {owner:"bob"})));
  assert.equal(controls.drafts.length,0);
  await act(async () => root.render(h(RecoveryProbe, {owner:"alice"})));
  assert.equal(controls.drafts.length,1);
  assert.equal(controls.drafts[0].name,"Recover my offline work");
  assert.equal(controls.drafts[0].project,undefined);
  await act(async () => {
    const row = controls.drafts[0];
    assert.equal(await controls.readDraft({...row,owner:"bob"}),null);
    assert.equal(await controls.readDraft({...row,revision:-1}),null);
    assert.equal((await controls.readDraft(row)).document.name,"Recover my offline work");
  });
  await act(async () => controls.discard(controls.drafts[0]));
  assert.equal(savedDrafts.size,0);
  await act(() => root.unmount());
  console.log("PASS Draft capture survives editor unmount, reappears for its owner only, and can be explicitly removed");
  globalThis.__projectsAPI = { get: async () => ({ data: { data: [{ id: "123", title: "Summer shirt", updated_at: "2026-11-12T12:00:00Z" }] } }) };
  const Projects = await load("../src/pages/Creator/CreatorProjects.jsx");
  root = createRoot(host);
  const renderPage = ({default: Component, AuthContext}, props = {}) => {
    const role = props.role || "creator";
    return act(async () => root.render(h(MemoryRouter, {},
      h(AuthContext.Provider, {value:{user:{id:role+"-fixture",role}}}, h(Component, props)))));
  };
  await renderPage(Projects);
  assert.ok(host.querySelector('a[href="/creator/fashion-editor/123"]'));
  const input = host.querySelector("input");
  await act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "missing"); input.dispatchEvent(new Event("input", { bubbles: true })); });
  assert.match(host.textContent, /No matching projects/);
  console.log("PASS Saved-project list, reopen link and search empty state");
  await renderPage(Projects, {role:"designer", key:"designer"});
  for (const path of ["projects", "fashion-editor", "fashion-editor/123"]) {
    assert.ok(host.querySelector('a[href="/designer/'+path+'"]'),path);
  }
  assert.equal(host.querySelector('a[href^="/creator/"]'),null);
  const Folders = await load("../src/pages/Creator/ProjectFolders.jsx");
  await renderPage(Folders, {role:"designer"});
  const links = () => Array.from(host.querySelectorAll("a"), link => link.getAttribute("href"));
  assert.deepEqual(links(), ["editor", "uploads", "published"].map(path => "/" + path));
  await renderPage(Folders, {role:"creator"});
  assert.deepEqual(links(), ["/editor","/uploads","/images","/technical-packs"]);
  const calls = [];
  globalThis.__projectsAPI = {get: async (path, {params}) => {
    calls.push({path,params});
    if (path === "/creator-showcase/discovery") return {data:{data:{categories:[]}}};
    return {data:{data:[{id:"d1",title:"Jacket",source_type:"fashion_editor",editor_project_id:"123",
      is_public:true,is_published:true,slug:"my-jacket"}],pagination:{has_more:params.page === 1}}};
  }};
  const Designs = await load("../src/pages/Creator/UploadedDesigns.jsx");
  await renderPage(Designs, {role:"designer", published:true});
  assert.deepEqual(calls, [{path:"/designer/my-inventory",params:{collection:"published",page:1,limit:12}}]);
  assert.deepEqual(links(), ["/designer/projects","/designer/showcase/my-jacket","/designer/fashion-editor/123"]);
  await act(async()=>Array.from(host.querySelectorAll("button")).find(button=>button.textContent==="Next").click());
  assert.equal(calls.at(-1).params.page,2);
  await renderPage(Designs, {role:"designer",key:"uploads"});
  assert.equal(calls.at(-1).params.collection,"uploads");
  assert.ok(links().includes("/designer/upload"));
  console.log("PASS Designer project folders, published designs, pagination and role-specific navigation");
  await act(() => root.unmount()); dom.window.close();
})().catch(error => { console.error(error); process.exitCode = 1; dom.window.close(); });
