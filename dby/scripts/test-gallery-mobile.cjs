const { test } = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const { build } = require("esbuild");
const path = require("node:path");

test("six touch controls preserve cover, labels and bounded thumbnail decodes", async t => {
  const {window} = new JSDOM("<div id='root'></div>",{url:"https://example.test"});
  Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
  const React = require("react");
  const {act, createElement:h} = React;
  const { createRoot } = require("react-dom/client");
  const result = await build({
    absWorkingDir:path.resolve(__dirname,".."),entryPoints:["src/components/DesignGalleryImages.jsx"],
    bundle:true,write:false,platform:"node",format:"cjs",packages:"external",jsx:"automatic",
    define:{"import.meta.env":"{}"},
  });
  const mod = {exports:{}};
  new Function("module","exports","require",result.outputFiles[0].text)(mod,mod.exports,require);
  const {UploadOrder} = mod.exports;
  const items = Array.from({length:6},(_,n)=>({file:new File(["data"],n+".png"),label:n===2?"Sketch":"Other",id:String(n)}));
  let active=0, peak=0, closed=0;
  const sizes=[];
  const revoked = t.mock.method(URL,"revokeObjectURL");
  globalThis.createImageBitmap = async () => {
    peak = Math.max(peak,++active);
    return {width:4000,height:2000,close(){active--;closed++;}};
  };
  window.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}});
  window.HTMLCanvasElement.prototype.toBlob=function(resolve){
    sizes.push([this.width,this.height]);
    resolve(new Blob(["test"]));
  };
  function Screen(){
    const [state,set]=React.useState({items,cover:items[2].file});
    return h(UploadOrder,{...state,change:(items,cover)=>set({items,cover})});
  }
  const root=createRoot(document.getElementById("root"));
  await act(async()=>root.render(h(Screen)));
  assert.equal(peak,1);
  assert.equal(closed,6);
  assert.ok(sizes.every(([w,h])=>w===320&&h===160));
  const click=label=>act(async()=>document.querySelector('[aria-label="'+label+'"]').click());
  await click("Move image 3 earlier");
  assert.equal(document.querySelectorAll("select")[1].value,"Sketch");
  assert.ok(document.querySelectorAll("input")[1].checked);
  await click("Move image 2 later");
  assert.ok(document.querySelectorAll("input")[2].checked);
  await click("Remove image 3");
  assert.ok(document.querySelectorAll("input")[0].checked);
  assert.equal(document.querySelectorAll("img").length,5);
  await act(async()=>root.unmount());
  assert.equal(revoked.mock.callCount(),6);
  window.close();
});
