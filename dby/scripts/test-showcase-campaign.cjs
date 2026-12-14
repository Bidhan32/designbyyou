const assert = require("node:assert/strict");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const React = require("react");
const { MemoryRouter } = require("react-router-dom");
const { createRoot } = require("react-dom/client");
const esbuild = require("esbuild");

async function run() {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost", pretendToBeVisual:true });
  global.window = dom.window;
  global.document = dom.window.document;
  global.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const images = ["https://images.example/silk.jpg", "https://images.example/coat.jpg"];
  const hero = { is_enabled: true, mode: "slideshow", slideshow_images: images,
    campaign_looks: [{ media: images[0], title: "Silk dress", garment: images[1] }] };
  const personalLooks=[{id:"coat",title:"Coat",from_project:true}];
  let modelPhotos=[];
  const reads=[];
  global.campaignApi = { defaults: { baseURL: "/api" }, async get(url) {
    reads.push(url);
    if (url === "/creator-showcase/discovery") return {data:{data:{categories:[
      {slug:"formal-style",name:"Formal style",design_count:2},
      {slug:"dress",name:"Dress",design_count:0},
    ]}}};
    if (url.endsWith("/runway/photos")) return {data: modelPhotos};
    if (url.endsWith("/runway/weekly")) return {data:personalLooks};
    return { data: { data: url === "/showcase-hero" ? hero : [] } };
  }};
  const bundle = await esbuild.build({
    entryPoints: [path.resolve(__dirname, "../src/pages/Creator/CreatorShowcase.jsx")],
    jsx: "automatic", bundle: true, write: false, platform: "node", format: "cjs", packages: "external",
    loader: { ".css": "empty" },
    plugins: [{name: "campaign-fixtures", setup(build) {
      build.onResolve({filter: /api\/axios$|\.\/CreatorVirtualTryOn$|\.\/garmentFile$/}, args => ({path: args.path, namespace: "fixture"}));
      build.onLoad({filter: /.*/, namespace: "fixture"}, args => ({
        contents: args.path.endsWith("axios") ? "export default globalThis.campaignApi" :
          args.path.endsWith("garmentFile") ? "export default async url => ({name: url})" :
          "export default function Fitting({initialGarment}) { return initialGarment.name }"
      }));
    }}],
  });
  const m = {exports: {}};
  new Function("require","module","exports",bundle.outputFiles[0].text)(require,m,m.exports);
  const root = createRoot(document.getElementById("root"));
  const render = audience => React.act(async () => root.render(React.createElement(MemoryRouter,null,
    React.createElement(m.exports.default,{audience}))));
  await render("creator");
  assert.equal(document.querySelector('.category-tile[href="/creator/designs?category=dress"] img').getAttribute("src"),"/images/categories/dress.webp");
  assert.equal(document.querySelectorAll(".category-tile").length,3);
  assert.equal(document.querySelector("h1").textContent,"My Runway");
  assert.ok(document.querySelector('a[href="/creator/designs"]'));
  assert.equal(document.querySelector('nav[aria-label="Showcase actions"] a[href="/creator/tools"]').textContent, "AI tools");
  assert.ok(document.querySelector('a[href="/creator/fashion-editor"]'));
  assert.ok(document.querySelector('a[href="/creator/wallet#subscription"]'));
  assert.equal(document.querySelector(".campaign-cover"),null);
  const rail = document.querySelector(".garment-rail");
  assert.equal(rail.querySelectorAll("button").length, 1);
  assert.match(rail.querySelector("button").getAttribute("aria-label"), /Coat/);
  assert.ok(document.querySelector('img[alt="Sample runway model"]'));
  const requests = [];
  global.campaignApi.post = async (url,form) => {
    assert.equal(url,"/creators/runway/photos/prepare");
    assert.ok(form.get("image").size);
    const id = form.get("photo_id");
    requests.push(id);
    if (requests.length === 1) throw Error("storage unavailable");
    modelPhotos = [{id,slot:1,url:images[0]}];
    return {data:modelPhotos[0]};
  };
  await React.act(async()=>document.querySelector('.mirror-actions button').click());
  const picker = document.querySelector('input[aria-label="Choose one model photo"]');
  assert.equal(picker.multiple,false);
  assert.equal(document.querySelectorAll('.ps-slot').length,1);
  const model = new File(["image"],"model.png",{type:"image/png"});
  Object.defineProperty(picker,"files",{configurable:true,value:[model,model]});
  await React.act(async()=>picker.dispatchEvent(new dom.window.Event("change",{bubbles:true})));
  assert.match(document.querySelector('[role="alert"]').textContent,/just one model/);
  Object.defineProperty(picker,"files",{value:[model]});
  await React.act(async()=>picker.dispatchEvent(new dom.window.Event("change",{bubbles:true})));
  const save = document.querySelector(".ps-save");
  assert.equal(save.textContent,"Save 1 photo");
  await React.act(async()=>save.click());
  assert.equal(save.textContent,"Retry 1 photo");
  await React.act(async()=>save.click());
  assert.equal(requests.length,2);
  assert.equal(requests[0],requests[1]);
  assert.ok(document.querySelector('img[alt="Original fitting photo"]'));
  await render("designer");
  assert.equal(document.querySelector('.category-tile[href="/designer/designs?category=formal-style"]').textContent,"Formal style");
  assert.ok(document.querySelector('a[href="/designer/designs"]'));
  assert.equal(document.querySelector(".campaign-actions button"), null);
  await React.act(async () => root.unmount());
  dom.window.close();
  console.log("PASS creator runway, gallery navigation, photo upload retry and designer campaign");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
