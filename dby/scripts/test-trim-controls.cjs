const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const { build } = require("esbuild");

test("shared trim controls preview, apply and insert new styles", async t => {
  const dom = new JSDOM('<div id="root"></div>',{url:"http://localhost/"});
  for (const key of ["window","document","HTMLElement","HTMLCanvasElement","Event","File"]) global[key]=dom.window[key];
  const errors=[];
  window.addEventListener("error",event=>errors.push(event.message));
  global.IS_REACT_ACT_ENVIRONMENT=true;
  const React = require("react");
  const {act,createElement:h} = React;
  const root=require("react-dom/client").createRoot(document.querySelector("#root"));
  t.after(async()=>{await act(()=>root.unmount()); window.close();});
  const result = await build({
    stdin:{contents:`
      export {default as Brushes} from "./FashionBrushDialog";
      export {default as Accessories} from "./TrimsDialog";
    `,resolveDir:path.resolve(__dirname,"../src/pages/sketches/editor")},
    bundle:true,platform:"node",packages:"external",jsx:"automatic",write:false,format:"cjs",
    plugins:[{name:"unused-image", setup(b){
      b.onResolve({filter:/objects\/ImageObject$/},()=>({path:"image",namespace:"stub"}));
      b.onLoad({filter:/.*/,namespace:"stub"},()=>({contents:"export function useCachedImage(){}"}));
    }}],
  });
  const mod={};
  new Function("require","module",result.outputFiles[0].text)(require,mod);
  const {Brushes,Accessories}=mod.exports;
  const click=async label=>{
    const btn=[...document.querySelectorAll("button")].find(el=>el.textContent.trim().startsWith(label));
    assert.ok(btn,label);
    await act(async()=>btn.click());
  };
  let current;
  await act(async()=>root.render(h(Brushes,{initial:{},onApply:settings=>current=settings})));
  for(const [category,name,id] of [["Stitches","Flatlock","seam-flat"],["Buttons","Wood button","btn-wood"],["Zippers","Half-open","zip-half"]]){
    await click(category);
    await click(name);
    await click("Use brush");
    assert.equal(current.id,id);
  }
  assert.equal(document.querySelector('[aria-label="Opening"]').value,"0.5");
  let inserted,returned;
  await act(async()=>root.render(h(Accessories,{initial:current,onBrushes:settings=>returned=settings,regions:[{id:"front",label:"Front"}],onClose(){},
    onInsert(file,region){inserted={file,region};}})));
  assert.equal(document.querySelector("select").value,"zip-half");
  await click("Draw along a path");
  assert.equal(returned.id,"zip-half");
  assert.equal(returned.slider,.5);
  const select=async value=>{
    const field=[...document.querySelectorAll("select")].find(el=>[...el.options].some(opt=>opt.value===value));
    assert.ok(field,value);
    await act(async()=>{field.value=value;field.dispatchEvent(new Event("change",{bubbles:true}));});
  };
  const renders=new Set();
  for (const [kind,style] of [["Button","btn-heart"],["Stitch","seam-chain"],["Zipper","zip-two"]]) {
    await click(kind);
    await select(style);
    renders.add(document.querySelector("canvas").toDataURL());
  }
  assert.equal(renders.size,3);
  await select("front");
  await act(async()=>{
    document.querySelector("section > button:last-child").click();
    for(let i=0;i<100&&!inserted;i++)await new Promise(resolve=>setTimeout(resolve,10));
  });
  assert.equal(inserted?.region,"front");
  assert.equal(inserted.file.type,"image/png");
  assert.ok(inserted.file.size>100);
  assert.deepEqual(errors,[]);
});
