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
    if (url.endsWith("/runway/weekly")) return {data:personalLooks.map(look=>({...look,photo_id:modelPhotos[0]?.id}))};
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
  global.Image = class { async decode() {} };
  const paid=[];
  global.campaignApi.post=async (url,body)=>{
    paid.push({url,body});
    return {data:{data:{id:"fit-1",status:"completed",image_url:images[1]}}};
  };
  const settle=()=>React.act(async()=>new Promise(resolve=>setTimeout(resolve,300)));
  const click=selector=>React.act(async()=>document.querySelector(selector).click());
  await click(".garment-rail button");
  await settle();
  assert.equal(paid.length,0);
  assert.match(document.querySelector(".rw-try").textContent,/10 AI credits/);
  await click(".rw-try");
  await settle();
  assert.deepEqual(paid,[{url:"/creators/runway/weekly/coat",body:{
    photo_id:requests[1],confirm_ten_credits:true,retry:false
  }}]);
  assert.equal(document.querySelector(".rw-output img").src,images[1]);
  await click(".rw-options button");
  assert.equal(document.querySelector('.rw-options input[type="range"]').value,"50");
  assert.ok(document.querySelector('img[alt="Original fitting photo"]'));
  await click(".rw-options button");
  await click(".rw-tabs button");
  assert.equal(document.querySelector(".rw-output img").src,images[1]);
  await click(".rw-history button");
  await settle();
  assert.equal(paid.length,1);
  assert.equal(document.querySelector(".rw-try").disabled,true);
  Object.assign(personalLooks[0],{status:"completed",job_id:"fit-1",image_url:images[1]});
  personalLooks.push({id:"dress",title:"Dress",from_project:true,status:"completed",job_id:"fit-2",image_url:images[0]});
  await click(".mirror-actions button");
  await click(".runway-layout > button");
  assert.equal(document.querySelector(".rw-output img").src,images[1]);
  await click('[aria-label="Select Dress"]');
  assert.equal(document.querySelector(".rw-output img").src,images[0]);
  assert.equal(paid.length,1);
  const studio=document.querySelector(".rw-studios");
  assert.equal(studio.options.length,3);
  await React.act(async()=>{
    studio.value="Fashion Week";
    studio.dispatchEvent(new window.Event("change",{bubbles:true}));
  });
  assert.equal(document.querySelector(".rw-stage").dataset.studio,"Fashion Week");
  await click('[aria-label="Zoom in"]');
  assert.equal(document.querySelector(".rw-viewport").dataset.zoom,"true");
  await click('[aria-label="Reset zoom"]');
  assert.equal(document.querySelector(".rw-viewport").dataset.zoom,"false");
  const hold=document.querySelector(".rw-hold");
  for(const type of ["keydown","keyup"]){
    await React.act(async()=>hold.dispatchEvent(new window.KeyboardEvent(type,{key:" ",bubbles:true})));
    assert.equal(document.querySelector(".rw-output").style.visibility,type==="keydown"?"hidden":"visible");
  }
  const dialog=document.querySelector("dialog");
  dialog.showModal=()=>dialog.setAttribute("open","");
  await click(".rw-show-heading button");
  assert.equal(dialog.querySelector(".rw-studios").value,"Fashion Week");
  await click('[aria-label="Pause runway"]');
  assert.ok(dialog.querySelector('[aria-label="Play runway"]'));
  await click('[aria-label="Next look"]');
  assert.equal(dialog.querySelector(".rw-slide img").src,images[0]);
  await click('[aria-label="Previous look"]');
  assert.equal(dialog.querySelector(".rw-slide img").src,images[1]);
  await React.act(async()=>dialog.dispatchEvent(new window.Event("close")));
  assert.equal(dialog.querySelector(".rw-slide"),null);
  assert.equal(document.querySelector(".rw-output img").src,images[0]);
  assert.equal(paid.length,1);
  await render("designer");
  assert.equal(document.querySelector('.category-tile[href="/designer/designs?category=formal-style"]').textContent,"Formal style");
  assert.ok(document.querySelector('a[href="/designer/designs"]'));
  assert.equal(document.querySelector(".campaign-actions button"), null);
  await React.act(async () => root.unmount());
  dom.window.close();
  console.log("PASS creator runway, gallery navigation, photo upload retry and designer campaign");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
