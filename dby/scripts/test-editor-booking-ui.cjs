const assert = require("node:assert/strict");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const esbuild = require("esbuild");
const dom = new JSDOM("<div id='root'></div>", { url: "http://localhost/creator/fashion-editor/123" });
for (const key of ["window", "document", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "HTMLSelectElement", "Event", "MouseEvent", "KeyboardEvent"]) globalThis[key] = dom.window[key];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react"), { act } = React, { createRoot } = require("react-dom/client"), { MemoryRouter } = require("react-router-dom");
const h = React.createElement, host = document.getElementById("root");
let root, closes = 0, saves = 0, posts = [], confirmations = 0, verificationAttempts = 0;
globalThis.__booking = { API: {
  get: async url => {
    if (url.endsWith("/access")) return { data: {
      designer_level: "Diamond", access_cents: 30000, unlock_pending: true,
      unlock_is_draft: url.includes("/draft/"), unlock_booking_id: "existing-booking",
    } };
    if (url.endsWith("/design-snapshot")) return {data:{data:{design_title:"Private sketch",snapshot_data:{bookingPreview:"data:image/png;base64,AAAA"}}}};
    if (url.endsWith("/paypal/config")) return { data: { enabled: false } };
    if (url.endsWith("/appointments")) return { data: { slots: [] } };
    assert.equal(url, "/p2p-bookings/designers");
    return { data: { data: [
      { id: "designer-1", full_name: "First designer" },
      { id: "designer-2", full_name: "Second designer" },
    ] } };
  },
  post: async (url, body) => {
    posts.push({ url, body });
    if (url.endsWith("/check-payment") || url.endsWith("/cancel-checkout")) return { data: { status: "success" } };
    if (url.endsWith("/create")) {
      if (posts.filter(p => p.url.endsWith("/create")).length === 1) throw new Error("Temporary network failure");
      return { data: { booking: { id: "booking-1" }, clientSecret: "test_secret", payment: { checkoutVersion:"pi_test", baseAmount: 100, connectionFee: 0, totalCharged: 100 } } };
    }
    if (++verificationAttempts === 1) throw new Error("Temporary verification failure");
    return { data: { status: "success" } };
  },
} };
window.Stripe = () => ({
  elements: () => ({ create: () => {
    let ready;
    return { on: (name, callback) => { if (name === "ready") ready = callback; }, mount: () => ready(), destroy() {} };
  } }),
  confirmPayment: async () => { confirmations++; return { paymentIntent: { status: "succeeded" } }; },
});
async function load(relative) {
  const result = await esbuild.build({ entryPoints: [path.resolve(__dirname, relative)], bundle: true, write: false, outdir: 'test-output', platform: "node", format: "cjs", packages: "external", jsx: "automatic",
    define: { "import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY": '"pk_test_mock"', "import.meta.env.VITE_STRIPE_PUBLIC_KEY": '""', "import.meta.env.DEV": "true" },
    plugins: [{ name: "api-stub", setup(build) {
      build.onResolve({ filter: /api\/axios$/ }, () => ({ path: "api", namespace: "stub" }));
      build.onResolve({ filter: /AuthContext\.helpers\.js$/ }, () => ({ path: "auth", namespace: "auth-stub" }));
      build.onLoad({ filter: /.*/, namespace: "auth-stub" }, () => ({ contents: "export const useAuth = () => ({ user: { id: 'creator', role: 'creator' } });" }));
      build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export default globalThis.__booking.API;" }));
    } }],
  });
  const module = { exports: {} }; new Function("require", "module", "exports", result.outputFiles[0].text)(require, module, module.exports); return module.exports.default;
}
async function input(id, value) {
  const node = document.getElementById(id);
  const prototype = node.tagName === "SELECT" ? HTMLSelectElement.prototype : node.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(prototype, "value").set.call(node, value); node.dispatchEvent(new Event(node.tagName === "SELECT" ? "change" : "input", { bubbles: true })); });
}
async function submit() { await act(async () => host.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))); }
async function click(text) { const node = [...host.querySelectorAll("button")].find(b => b.textContent === text); assert.ok(node, text); await act(async () => node.click()); }
(async () => {
  const Directory = await load("../src/pages/Creator/DesignerDirectory.jsx");
  root = createRoot(host);
  const Access = await load("../src/pages/Creator/DesignerAccess.jsx");
  for (const [id,label] of [["draft","Open existing draft"],["funded","View access booking"]]) {
    await act(async () => root.render(h(MemoryRouter, {}, h(Access, {id}))));
    const link = host.querySelector("a");
    assert.equal(link.textContent.trim(),label);
    assert.equal(link.getAttribute("href"),"/creator/bookings/existing-booking");
  }
  await act(async () => root.render(h(MemoryRouter, {}, h(Directory))));
  const directoryIds = Array.from(host.querySelectorAll('a[href*="bookings/new?designer_id="]'),
    link => new URL(link.href).searchParams.get("designer_id")).sort();
  assert.deepEqual(directoryIds, ["designer-1", "designer-2"]);
  await act(() => root.unmount());
  const Modal = await load("../src/pages/sketches/editor/FashionEditorBookingModal.jsx");
  root=createRoot(host);
  const original={designerId:"designer-2",designerName:"Second designer",designId:"published",
    title:"Coat",images:["https://example.test/front.png","https://example.test/back.png"]};
  await act(async()=>root.render(h(MemoryRouter,{},h(Modal,{open:true,original,
    previewDataUrl:"data:image/png;base64,AAAA",onSaveProject:async()=>({id:"123",version:8})}))));
  assert.equal(host.querySelector('img[alt="Published original"]').src,original.images[0]);
  await click("2");
  assert.equal(host.querySelector('img[alt="Published original"]').src,original.images[1]);
  assert.equal(posts.length,0);
  await click("Book original designer");
  assert.equal(host.querySelector("#booking-designer"),null);
  await input("booking-brief","Please create a customized version of this coat.");
  await input("booking-price","100");
  await input("booking-deadline",new Date(Date.now()+30*86400000).toISOString().slice(0,10));
  await act(async()=>host.querySelector("fieldset input[aria-label='Project Only']").click());
  await submit();
  assert.equal(posts[0].body.receiver_id,"designer-2");
  assert.equal(posts[0].body.original_design_id,"published");
  assert.equal(posts[0].body.editor_project_version,8);
  posts=[];
  await act(()=>root.unmount());
  root=createRoot(host);
  let retried=false;
  await act(async()=>root.render(h(MemoryRouter,{},h(Modal,{open:true,onRetryPreview:()=>{retried=true;}}))));
  assert.ok(host.querySelector('[form="editor-booking-form"]').disabled);
  await click("Retry preview");
  assert.ok(retried);
  await act(()=>root.unmount());
  // Start with the same private project used by the pack picker, reload it
  // through the editor store, then exercise the booking form against the mock API.
  const {packEditorProject}=await import("../src/pages/Creator/packEditor.js");
  const {useFashionEditorStore:store}=await import("../src/pages/sketches/useFashionEditorStore.js");
  const {Image,createCanvas}=require("canvas");
  const previousImage=globalThis.Image;
  globalThis.Image=class extends Image {async decode(){assert.ok(this.width);}};
  const view=createCanvas(40,80).toDataURL();
  const {project_data:copy}=await packEditorProject("Jacket",{Front:view,Back:view},["Front","Back"]);
  globalThis.Image=previousImage;
  store.getState().loadProject(copy);
  const backId=copy.layers[1].objectIds[0];
  store.getState().updateObject(backId,{x:155},"Reposition back");
  store.getState().loadProject(JSON.parse(JSON.stringify(store.getState().getProjectData({compact:true}))));
  root = createRoot(host);
  await act(async () => root.render(h(MemoryRouter, {}, h(Modal, { open: true, onClose: () => closes++, previewDataUrl: view, onSaveProject: async (_, options) => {
    saves++;
    const project=store.getState().getProjectData({compact:true});
    assert.equal(project.objects[backId].x,155);
    assert.equal(project.layers.length,2);
    assert.equal(options.bookingPreview,view);
    return { id: "123", version: 7 };
  } }))));
  const editorIds = Array.from(document.querySelectorAll("#booking-designer option"), option => option.value).filter(Boolean).sort();
  assert.deepEqual(editorIds, directoryIds);
  console.log("PASS The unfiltered creator directory and Fashion Editor display the same two designer IDs");
  await submit(); assert.equal(saves, 0); assert.match(host.textContent, /Select an eligible designer/);
  await input("booking-designer", "designer-1"); await input("booking-brief", "Please make a prototype from my private design."); await input("booking-price", "100");
  await input("booking-deadline", new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  await submit(); assert.equal(saves, 0); assert.match(host.textContent,/Choose an appointment/);
  await act(async ()=>host.querySelector("fieldset input[aria-label='Project Only']").click());
  await submit(); assert.equal(saves, 1); assert.equal(posts.length, 1);
  assert.equal(posts[0].body.editor_project_id,"123");
  assert.equal(posts[0].body.receiver_id,"designer-1");
  assert.equal(posts[0].body.original_design_id,undefined);
  await submit(); assert.equal(saves, 1); assert.deepEqual(posts[0], posts[1]); assert.equal(posts[0].body.editor_project_version, 7);
  console.log("PASS Validation, current design save with preview, and identical booking retry");
  window.confirm = () => false;
  await act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  assert.equal(closes, 0);
  console.log("PASS Escape respects the pending-payment close warning");
  await click("Cancel Booking");
  assert.equal(posts.length, 2);
  await click("Pay $100.00"); assert.equal(confirmations, 1); assert.equal(verificationAttempts, 1);
  assert.doesNotMatch(host.textContent, /Cancel Booking/);
  await click("Retry payment verification"); assert.equal(confirmations, 1); assert.equal(verificationAttempts, 2);
  assert.equal(host.querySelector("a").getAttribute("href"), "/creator/bookings/booking-1");
  console.log("PASS Verification retries do not charge again; success links to booking details");
  await act(() => root.unmount());
  root = createRoot(host);
  await act(async () => root.render(h(MemoryRouter, {}, h(Modal, { open: true, onClose: () => closes++,
    previewDataUrl:"data:image/png;base64,AAAA", onSaveProject: async () => ({ id: "123", version: 7 }) }))));
  await input("booking-designer", "designer-1");
  await input("booking-brief", "Please create a second prototype for this project.");
  await input("booking-price", "100");
  await input("booking-deadline", new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  await act(async () => host.querySelector("fieldset input[aria-label='Project Only']").click());
  await submit();
  assert.ok(host.querySelector('img[alt="Private sketch"]'));
  assert.match(host.textContent, /Pay Later/);
  window.confirm = () => true;
  await click("Cancel Booking");
  assert.equal(posts.at(-1).url, "/p2p-bookings/booking-1/cancel-checkout");
  assert.match(host.textContent, /Booking cancelled/);
  assert.equal(confirmations, 1);
  await act(() => root.unmount());
  let sdk, activeOrder, captured = false, captureAttempts = 0;
  window.paypal = { Buttons(options) { sdk = options; return { render: async () => {}, close() {} }; } };
  const api = globalThis.__booking.API;
  const originalGet = api.get, originalPost = api.post;
  api.get = async url => {
    if (url.endsWith("/paypal/config")) return { data: { enabled: true, clientId: "fixture" } };
    if (url.endsWith("/payment")) return { data: {
      booking: { id: "booking-1", escrow_locked: captured },
      payment: { checkoutVersion:"pi_test", baseAmount: 100, connectionFee: 0, totalCharged: 100 },
      clientSecret: activeOrder ? null : "new_secret",
      paymentProvider: activeOrder ? "paypal" : "stripe", paypalOrderId: activeOrder,
    } };
    return originalGet(url);
  };
  api.post = async (url, body) => {
    if (url.endsWith("/paypal/prepare")) {
      assert.deepEqual(body, { expected_total_cents: 10000, checkout_version: "pi_test" });
      activeOrder = "EDITOR-ORDER";
      return { data: { orderId: activeOrder } };
    }
    if (url.endsWith("/paypal/card")) {
      assert.equal(body.orderId, activeOrder);
      activeOrder = null;
      return { data: { status: "success" } };
    }
    if (url.endsWith("/paypal/capture")) {
      assert.deepEqual(body, { expected_total_cents: 10000, orderId: activeOrder });
      captureAttempts++;
      captured = true;
      throw new Error("Lost capture response");
    }
    return originalPost(url, body);
  };
  root = createRoot(host);
  await act(async () => root.render(h(MemoryRouter, {}, h(Modal, { open: true, onClose: () => closes++,
    previewDataUrl:"data:image/png;base64,AAAA", onSaveProject: async () => ({ id: "123", version: 7 }) }))));
  await input("booking-designer", "designer-1");
  await input("booking-brief", "Make a sample with the uploaded artwork.");
  await input("booking-price", "100");
  await input("booking-deadline", new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  await act(async () => host.querySelector("fieldset input[aria-label='Project Only']").click());
  await submit();
  await click("PayPal");
  assert.ok(host.querySelector('[aria-label="Stripe payment details"]').closest('[hidden]'));
  assert.doesNotMatch(host.textContent, /Pay \$100/);
  await act(async () => { await sdk.createOrder(); sdk.onCancel(); });
  assert.match(host.textContent, /Pay Later/);
  assert.doesNotMatch(host.textContent, /Pay \$100/);
  assert.equal(captureAttempts, 0);
  await click("Switch to card or change appointment");
  assert.match(host.textContent, /Pay \$100/);
  await click("PayPal");
  await act(async () => { await sdk.createOrder(); });
  await act(async () => { await Promise.all([1, 2].map(() => sdk.onApprove({ orderID: activeOrder }))); });
  assert.equal(captureAttempts, 1);
  assert.equal(confirmations, 1);
  assert.match(host.textContent, /Payment secured/);
  assert.equal(host.querySelector("a").getAttribute("href"), "/creator/bookings/booking-1");
  await act(() => root.unmount());
  console.log("PASS Editor PayPal cancellation, card restoration, duplicate approval and lost capture recovery");
  const Attachment = await load("../src/components/BookingDesignAttachment.jsx");
  globalThis.__booking.API.get = async () => ({ data: { data: { design_title: "Saved design", source_project_version: 7, snapshot_data: { bookingPreview: "data:image/png;base64,AAAA" } } } });
  root = createRoot(host);
  await act(async () => root.render(h(Attachment, { bookingId: "booking-1" })));
  assert.ok(host.querySelector("img")); assert.match(host.textContent, /Version 7/); assert.match(host.textContent, /Download design file/);
  globalThis.__booking.API.get=async()=>({data:{data:{snapshot_data:{
    bookingPreview:"data:image/png;base64,AAAA",bookingOriginal:original
  }}}});
  for(const previewOnly of [true,false]){
    await act(async()=>root.render(h(Attachment,{bookingId:"linked",previewOnly})));
    assert.equal(host.querySelector('img[alt="Published original"]').src,original.images[0]);
    assert.equal(host.querySelector('img[alt="Customized design"]').src,"data:image/png;base64,AAAA");
    await click("2");
    assert.equal(host.querySelector('img[alt="Published original"]').src,original.images[1]);
    assert.equal(host.textContent.includes("Download design file"),!previewOnly);
  }
  globalThis.__booking.API.get = async () => { throw { response: { status: 404 } }; };
  await act(async () => root.render(h(Attachment, { bookingId: "legacy-booking" })));
  assert.equal(host.textContent, "");
  console.log("PASS Private attachment preview and clean legacy-booking fallback");
  await act(() => root.unmount()); dom.window.close();
})().catch(error => { console.error(error); process.exitCode = 1; dom.window.close(); });
