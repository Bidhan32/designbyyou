const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const esbuild = require('esbuild');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://dby.test/' });
for (const name of ['window', 'document', 'HTMLElement', 'Event', 'MouseEvent']) globalThis[name] = dom.window[name];
window.scrollTo = () => {};
window.requestAnimationFrame = callback => setTimeout(callback, 0);
window.cancelAnimationFrame = clearTimeout;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { MemoryRouter, Routes, Route, useLocation } = require('react-router-dom');
const fixture = {
  design_id: '00000000-0000-4000-8000-000000000001', slug: 'linen-shirt', title: 'Linen shirt',
  owner_role: 'designer', designer_id: '00000000-0000-4000-8000-000000000002', owner_name: 'Test designer',
  watermarked_preview_url: 'https://example.test/shirt.png', preview_3d: { model: 'tshirt', colours: {}, artwork: {} },
};
let record, failLoad, failOpen, calls = [], location, root;
globalThis.__detail = {
  get: async url => { calls.push(['get', url]);
    if(url.endsWith('/virtual-try-on/history'))return {data:{data:[],allowance:{limit:7,remaining:0,
      next_at:"2030-01-01T00:00:00Z",server_time:"2029-12-31T23:00:00Z"}}};
 if (failLoad) throw new Error('Connection failed'); return { data: { data: record } }; },
  post: async (...args) => { calls.push(['post', ...args]); if (failOpen) throw new Error('Try opening again'); return { data: { data: { project_id: '123', source_image_id:args[1].image_id, source_image_ids:args[1].image_ids } } }; },
};
const h = React.createElement;
function Probe() { location = useLocation(); return null; }
(async () => {
  const built = await esbuild.build({ stdin:{resolveDir:path.resolve(__dirname,"../src/pages/Creator"),contents:
    'export {default} from "./CreatorShowcaseDetail"; export {default as Card} from "./ShowcaseDesignCard"; export {buildBookingUrl} from "./showcaseDesign";'},
    bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic', loader: { '.css': 'empty' },
    define: { 'import.meta.env.DEV': 'false' }, plugins: [{ name: 'detail-services', setup(build) {
      build.onResolve({ filter: /api\/axios$/ }, () => ({ path: 'api', namespace: 'mock' }));
      build.onResolve({ filter: /AuthContext\.helpers\.js$/ }, () => ({ path: 'auth', namespace: 'auth-fixture' }));
      build.onLoad({ filter: /.*/, namespace: 'auth-fixture' }, () => ({
        contents: 'export const useAuth = () => ({ user: globalThis.__detail.user });',
      }));
      build.onResolve({ filter: /ShowcaseGarment3D$/ }, () => ({ path: 'preview', namespace: 'mock' }));
      build.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path: name }) => ({ contents: name === 'api'
        ? 'export default globalThis.__detail' : 'export default function Preview(){return "Interactive garment preview"}' }));
    } }] });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(require, module, module.exports);
  const Detail = module.exports.default;
  async function mount(audience, overrides = {}) {
    globalThis.__detail.user = { id: 'viewer', role: audience };
    if (root) await act(() => root.unmount());
    calls = []; record = { ...fixture, ...overrides };
    root = createRoot(document.getElementById('root'));
    await act(async () => root.render(h(MemoryRouter, { initialEntries: [`/${audience}/showcase/linen-shirt`] },
      h(Routes, null, h(Route, { path: '/:audience/showcase/:slug', element: h(Detail, { audience }) }), h(Route, { path: '*', element: h('div') })), h(Probe))));
  }
  const button = text => [...document.querySelectorAll('button')].find(node => node.textContent.includes(text));
  const click = node => act(async () => node.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await mount('creator');
  if (process.env.DETAIL_PREVIEW_FILE) {
    const fs = require('node:fs');
    const assetDir = path.resolve(__dirname, '../dist/assets');
    const css = fs.readdirSync(assetDir).filter(file => file.endsWith('.css')).map(file => fs.readFileSync(path.join(assetDir, file), 'utf8')).join('\n');
    fs.writeFileSync(process.env.DETAIL_PREVIEW_FILE, `<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body>${document.getElementById('root').innerHTML}</body></html>`);
  }
  assert.match(document.body.textContent, /Interactive garment preview/);
  globalThis.sessionStorage = window.sessionStorage;
  let decoded;
  globalThis.Image = class {
    naturalWidth = 400;
    naturalHeight = 500;
    async decode(){ decoded = this.src; }
  };
  window.HTMLCanvasElement.prototype.getContext = () => ({ drawImage(){} });
  window.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,AAAA";
  await click(button("Book this designer"));
  const params=new URLSearchParams(location.search);
  assert.equal(decoded,fixture.watermarked_preview_url);
  assert.ok(params.get("tool_draft"));
  decoded=null;
  await act(()=>root.render(h(MemoryRouter,{},h(module.exports.Card,{item:fixture,canCustomize:true}),h(Probe))));
  await click(button("Customize in Fashion Editor"));
  assert.equal(location.pathname,"/creator/fashion-editor/123");
  assert.deepEqual(calls.find(c=>c[0]==="post").slice(1,3),["/creators/showcase/"+fixture.design_id+"/open-in-editor",{}]);
  await act(()=>root.render(h(MemoryRouter,{},h(module.exports.Card,{item:fixture,ownerName:fixture.owner_name,
    bookingUrl:module.exports.buildBookingUrl(fixture)}),h(Probe))));
  assert.ok(!button("Customize in Fashion Editor"));
  await click(document.querySelector(".book-cover"));
  assert.equal(decoded,fixture.watermarked_preview_url);
  const direct=new URLSearchParams(location.search);
  assert.equal(direct.get("design_id"),fixture.design_id);
  assert.ok(sessionStorage.getItem("booking-tool:viewer:"+direct.get("tool_draft")));
  await mount("creator");
  assert.equal(params.get('design_id'), fixture.design_id);
  assert.equal(params.get('designer_id'), fixture.designer_id);
  assert.equal(params.get('design_title'), fixture.title);
  const picker = [...document.querySelectorAll('details')].find(el => el.querySelector('summary')?.textContent === 'Open in AI Tools');
  assert.ok(picker);
  const tools = [...picker.querySelectorAll('option')].map(option => option.value);
  assert.ok(tools.includes('image-to-3d') && tools.includes('virtual-try-on'));
  assert.ok(!tools.includes('fashion-editor') && !tools.includes('upload'));
  await click(button('Customize in Fashion Editor'));
  assert.equal(location.pathname, '/creator/fashion-editor/123');
  assert.equal(calls.find(call => call[0] === 'post')[1], `/creators/showcase/${fixture.design_id}/open-in-editor`);
  const images=["Sketch","Final design","Front","Back"].map((image_label,i)=>({id:String(i+1),display_order:i+1,image_label,image_url:"https://example.test/image"+i+".png"}));
  await mount("creator",{images,preview_3d:null,watermarked_preview_url:images[1].image_url});
  const selectable=images.map((image,i)=>({...image,id:"00000000-0000-4000-8000-00000000000"+(i+1)}));
  await mount("creator",{images:selectable,source_type:"upload",preview_3d:null,watermarked_preview_url:selectable[1].image_url});
  await click(button("Customize image 2"));
  assert.deepEqual(calls.find(c=>c[0]==="post")[2],{image_id:selectable[1].id});
  assert.equal(location.pathname,"/creator/fashion-editor/123");
  await mount("creator",{images:selectable,source_type:"upload",preview_3d:null});
  await click(button("Select All"));
  await click(button("Customize 4 selected images"));
  assert.deepEqual(calls.find(c=>c[0]==="post")[2],{image_ids:selectable.map(i=>i.id)});
  assert.equal(location.pathname,"/creator/fashion-editor/123");
  await mount("creator",{images,preview_3d:null,watermarked_preview_url:images[1].image_url});
  const grid=document.querySelector('[aria-label="Compare design images"]');
  assert.equal(grid.querySelectorAll("img").length,4);
  assert.match(grid.querySelector('[aria-pressed="true"]').textContent,/Final design/);
  await click(grid.querySelectorAll("button")[2]);
  assert.ok(button("Compare images"));
  await click(button("Compare images"));
  assert.match(document.querySelector('[aria-label="Compare design images"] [aria-pressed="true"]').textContent,/Front/);
  await mount("creator",{images,watermarked_preview_url:images[1].image_url});
  await click(button("Images"));
  await click(document.querySelectorAll('[aria-label="Compare design images"] button')[2]);
  const surface = document.querySelector('img[src="https://example.test/image2.png"]').parentElement;
  async function touch(type, x, y) {
    const point = {clientX:x,clientY:y,identifier:1};
    await act(async()=>surface.dispatchEvent(Object.assign(new Event(type,{bubbles:true}), {
      touches:type==="touchstart"?[point]:[],changedTouches:[point]
    })));
  }
  await touch("touchstart",100,100);
  await touch("touchend",40,300);
  assert.ok(document.body.textContent.includes("Booking image 3 of 4"));
  await touch("touchstart",100,100);
  await touch("touchend",15,110);
  assert.ok(document.body.textContent.includes("Booking image 4 of 4"));
  const zoom = document.querySelector('dialog[aria-label="Full-size design gallery"]');
  assert.equal(zoom.querySelector("img"),null);
  zoom.showModal = () => {zoom.open=true;};
  zoom.close = () => {zoom.open=false;zoom.dispatchEvent(new Event("close"));};
  await click(button("Enlarge"));
  assert.equal(zoom.querySelector("img").src, images[3].image_url);
  await click(button("Zoom 2x"));
  assert.ok(button("Fit image"));
  await click([...zoom.querySelectorAll("button")].find(el=>el.textContent==="Close"));
  assert.equal(zoom.querySelector("img"),null);
  await click(button("3D"));
  assert.match(document.body.textContent,/Interactive garment preview/);
  await click(button("Book this designer"));
  const draft = JSON.parse(sessionStorage.getItem("booking-tool:viewer:"+new URLSearchParams(location.search).get("tool_draft")));
  assert.equal(decoded,images[3].image_url);
  assert.equal(new URLSearchParams(location.search).get("tool_draft"),draft.id);
  assert.equal(new URLSearchParams(location.search).get("designer_id"),fixture.designer_id);
  await mount('designer');
  assert.match(document.body.textContent, /Interactive garment preview/);
  assert.ok(!button("Customize in Fashion Editor"));
  assert.ok(!button('Open in Fashion Editor'));
  assert.ok(!button('Virtual try-on'));
  assert.doesNotMatch(document.body.textContent, /Open in AI Tools/);
  assert.ok(!document.querySelector('a[href*="bookings/new"]'));
  assert.ok(document.querySelector('a[href="/designer/explore"]'));
  await mount('creator', { owner_role: 'creator', designer_id: null, preview_3d: null });
  assert.ok(!document.querySelector('a[href*="bookings/new"]'));
  assert.ok(button('Open in Fashion Editor'));
  // Open an uploaded public design directly in the real try-on form.
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  const fetched = [];
  globalThis.fetch = async url => {
    fetched.push(url);
    return new Response(new Blob(['test garment'], { type: 'image/png' }));
  };
  await click(button('Virtual try-on'));
  assert.deepEqual(fetched, [fixture.watermarked_preview_url]);
  assert.match(document.querySelector("dialog").textContent,/0 of 7 try-ons remaining/);
  assert.equal(document.querySelector("dialog time").dateTime,"2030-01-01T00:00:00Z");
  assert.ok(button("Daily limit reached").disabled);
  assert.ok(document.querySelector('dialog[open] img[alt="Garment photo"]'));
  assert.equal(document.querySelector('dialog button[type="submit"]').disabled, true);
  assert.ok(!calls.some(([method]) => method === 'post'));
  await click(button('Close try-on'));
  assert.equal(document.querySelector('dialog'), null);
  assert.equal(location.pathname, '/creator/showcase/linen-shirt');
  failOpen = true;
  await click(button('Open in Fashion Editor'));
  assert.match(document.querySelector('[role="alert"]').textContent, /Try opening again/);
  assert.equal(location.pathname, '/creator/showcase/linen-shirt');
  failOpen = false; failLoad = true;
  await mount('designer');
  assert.ok(document.querySelector('a[href="/designer/explore"]'));
  failLoad = false;
  await click(button('Try again'));
  assert.equal(document.querySelector('h1').textContent.trim(), 'Linen shirt');
  await act(() => root.unmount());
  console.log('PASS: shared 3D detail, role-specific actions, booking context, editor navigation/error recovery, role-safe back links and retry.');
})().catch(error => { console.error(error); process.exitCode = 1; });
