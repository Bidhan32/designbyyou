const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const React = require("react");
const { createRoot } = require("react-dom/client");
const { MemoryRouter } = require("react-router-dom");
const esbuild = require("esbuild");

test("Gallery categories support scrolling, expansion, empty results, fallback photos and reset", async t => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost" });
  global.window = dom.window;
  global.document = window.document;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = () => ({matches: true});
  const root = createRoot(document.getElementById("root"));
  t.after(async () => {
    await React.act(async () => root.unmount());
    window.close();
    delete global.categoryApi;
  });
  const categories = [
    { name: "Dress", slug: "dress", design_count: 0 },
    { name: "Formal style", slug: "formal-style", design_count: 2 },
    { name: "Future category", slug: "future-category", design_count: 0 },
  ];
  const calls = [];
  let requests = 0;
  global.categoryApi = { async get(url, {params}) {
    if (url.endsWith("/discovery")) {
      requests++;
      assert.equal(params.gallery, 1);
      return {data: {data: {categories}}};
    }
    calls.push(params);
    return {data: {data: [], pagination: {hasMore:false}}};
  }};
  const bundle = await esbuild.build({
    entryPoints: [require.resolve("../src/pages/Creator/DesignGallery.jsx")],
    jsx:"automatic", bundle:true, write:false, platform:"node", format:"cjs", packages:"external",
    loader:{".css":"empty"},
    plugins:[{name:"fixtures",setup(build) {
      build.onResolve({filter:/api\/axios$|\.\/Showcase(DesignCard|Thumbnail)$/},args=>({path:args.path,namespace:"fixture"}));
      build.onLoad({filter:/.*/,namespace:"fixture"},args=>({
        contents:args.path.endsWith("axios") ? "export default globalThis.categoryApi" : "export default () => null",
      }));
    }}],
  });
  const m = {exports:{}};
  new Function("require","module","exports",bundle.outputFiles[0].text)(require,m,m.exports);
  const query = selector => document.querySelector(selector);
  const click = selector => React.act(async () => query(selector).click());
  const proto = window.HTMLElement.prototype;
  Object.defineProperty(proto,"clientWidth",{get:()=>320});
  Object.defineProperty(proto,"scrollWidth",{get:()=>1920});
  Object.defineProperty(proto,"offsetWidth",{get:()=>80});
  proto.scrollBy = function({left}) { this.scrollLeft += left; this.dispatchEvent(new window.Event("scroll")); };
  await React.act(async () => root.render(React.createElement(MemoryRouter,null,
    React.createElement(m.exports.default,{audience:"creator"}))));
  assert.equal(calls.at(-1).category,"formal-style");
  await click('[aria-label="Next categories"]');
  assert.equal(query(".category-track").scrollLeft,240);
  await click(".category-toggle");
  assert.equal(query(".category-track").dataset.expanded,"true");
  const photo=query(".category-tile:last-child img");
  await React.act(async () => photo.dispatchEvent(new window.Event("error")));
  assert.equal(photo.getAttribute("src"),"/images/categories/fallback.webp");
  await click(".category-tile:nth-child(2)");
  assert.equal(calls.at(-1).category,"dress");
  assert.equal(query('.category-tile[aria-pressed="true"]').textContent,"Dress");
  assert.match(query(".gallery-feedback").textContent,/this category yet/);
  await click(".gallery-feedback button");
  assert.equal(calls.at(-1).category,"");
  assert.equal(query('.category-tile[aria-pressed="true"]').textContent,"All designs");
  assert.equal(requests,1);
});
