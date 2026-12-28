import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { beginDesignTrial, claimedEditorTrial, clearTrial, currentTrial, reconcileTrial, signedInDestination } from "../src/guestTrial.js";
import { validateGuestProject } from "../src/pages/sketches/editor/guestProject.js";
import { useFashionEditorStore as store } from "../src/pages/sketches/useFashionEditorStore.js";
import { CLOTHING_TEMPLATES, createClothingTemplatePreview } from "../src/pages/sketches/templates/ClothingTemplates.js";

const { window } = new JSDOM("", { url:"https://dby.test/" });
Object.assign(globalThis, { window, sessionStorage:window.sessionStorage, DOMParser:window.DOMParser });
const key = "dby:trial";
const creator = { role:"creator", id:42 };
function start() {
  window.history.replaceState({}, "", "/login" + beginDesignTrial(store.getState().getProjectData()));
}
test("trial is cleared by the original deadline even during login", t => {
  t.mock.timers.enable({ apis:["Date","setTimeout"], now:10000 });
  start();
  t.mock.timers.tick(3500000);
  reconcileTrial(creator,true);
  assert.equal(currentTrial().owner, "42");
  t.mock.timers.tick(100000);
  assert.equal(sessionStorage.getItem(key),null);
  assert.equal(currentTrial(),null);
});
test("discard revoked, mismatched, stale, future and invalid transfers", () => {
  start();
  reconcileTrial(creator,true);
  reconcileTrial(creator);
  assert.ok(currentTrial());
  reconcileTrial({...creator,id:43});
  assert.equal(currentTrial(), null);
  start();
  reconcileTrial({id:1,role:"superadmin"},true);
  assert.equal(sessionStorage.getItem(key),null);
  start();
  window.history.replaceState({}, "", "/login");
  reconcileTrial(creator,true);
  assert.equal(sessionStorage.getItem(key),null);
  for (const value of ["{", "null", ...[0, Date.now()+60000].map(created =>
    JSON.stringify({id:crypto.randomUUID(), tool:"text-to-image",prompt:"coat",created}))]) {
    sessionStorage.setItem(key,value);
    reconcileTrial(null);
    assert.equal(sessionStorage.getItem(key),null);
  }
  start();
  clearTrial();
  assert.equal(currentTrial(),null);
});
test("guest designs follow the signing-in designer only, even across a reload", () => {
  const designer = {id:42,role:"designer"};
  start();
  assert.equal(claimedEditorTrial(designer),null);
  reconcileTrial(designer,true);
  assert.equal(signedInDestination(designer),"/designer/fashion-editor"+window.location.search);
  reconcileTrial(designer);
  assert.ok(claimedEditorTrial(designer));
  assert.equal(claimedEditorTrial(creator),null);
  assert.equal(claimedEditorTrial({...designer,id:43}),null);
  reconcileTrial(creator,true);
  assert.equal(currentTrial(),null);
  assert.equal(signedInDestination(designer),"/designer/explore");
  start();
  reconcileTrial(designer);
  assert.equal(currentTrial(),null);
});
test("AI prompt transfers remain exclusive to creators", () => {
  const designer = {id:42,role:"designer"};
  for (const tool of ["text-to-image","sketch-to-image"]) {
    const id=crypto.randomUUID();
    window.history.replaceState({},"","/login?trial="+id);
    const value=JSON.stringify({id,tool,prompt:"coat",created:Date.now()});
    sessionStorage.setItem(key,value);
    reconcileTrial(designer,true);
    assert.equal(currentTrial(),null);
    assert.equal(signedInDestination(designer),"/designer/explore");
    sessionStorage.setItem(key,value);
    reconcileTrial(creator,true);
    assert.equal(signedInDestination(creator),"/creator/tools/"+tool+"?trial="+id);
    clearTrial();
  }
});
test("validate every built-in garment and reject broken project and image references", () => {
  const state=store.getState();
  state.newDocument();
  state.addObject({id:"look", type:"image", src:""});
  const project=store.getState().getProjectData({compact:true});
  const image=project.objects.look;
  for (const template of CLOTHING_TEMPLATES) {
    image.src=createClothingTemplatePreview(template);
    assert.doesNotThrow(()=>validateGuestProject(project), template.id);
  }
  image.src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF2cAAAAASUVORK5CYII=";
  assert.doesNotThrow(()=>validateGuestProject(project));
  assert.throws(()=>validateGuestProject({...project,activeLayerId:"missing"}));
  assert.throws(()=>validateGuestProject({...project,large:"x".repeat(25*1024*1024)}),/25 MB/);
  assert.throws(()=>validateGuestProject({...project,document:{...project.document,width:Infinity}}));
  for (const src of ["https://example.invalid/image.png","data:image/png;base64,AAAA",
    "data:image/svg+xml;charset=utf-8,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')]) {
    image.src=src;
    assert.throws(()=>validateGuestProject(project));
  }
});
