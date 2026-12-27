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
  assert.equal(document.querySelector('[aria-label="Accessory style"]').value,"zip-half");
  assert.equal(document.querySelector('[aria-label="Place on"]').value,"");
  assert.equal(document.querySelectorAll('[aria-label="Accessory type"] button').length,6);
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

test("hardware commits once per slider gesture and resets placement on undo", async t => {
  const dom = new JSDOM('<div id="root"></div>',{url:"http://localhost/"});
  for (const key of ["window","document","HTMLElement","HTMLCanvasElement","Event","File"]) global[key]=dom.window[key];
  const errors=[];
  window.addEventListener("error",event=>errors.push(event.message));
  global.IS_REACT_ACT_ENVIRONMENT=true;
  const React = require("react");
  const {act,createElement:h} = React;
  const root=require("react-dom/client").createRoot(document.querySelector("#root"));
  t.after(async()=>{await act(()=>root.unmount()); window.close();});
  const result=await build({
    entryPoints:[path.resolve(__dirname,"../src/pages/sketches/editor/useHardware.jsx")],
    bundle:true,platform:"node",packages:"external",jsx:"automatic",write:false,format:"cjs",
  });
  const mod={};
  new Function("require","module",result.outputFiles[0].text)(require,mod);
  const a={region:"front",mesh:0,vertices:[0,1,2],weights:[1,0,0]};
  const b={...a,weights:[0,1,0]};
  const original=[{kind:"zip",path:[a,b],open:0,size:1}];
  let api,data=original,saves=0;
  function Panel(){
    api=mod.exports.useHardware("shirt",true,data,next=>{data=next;saves++;},{current:{consumeClick:()=>true}});
    return api.controls;
  }
  const click=async label=>act(()=>[...document.querySelectorAll("button")].find(el=>el.textContent===label).click());
  await act(()=>root.render(h(Panel)));
  await act(()=>api.open());
  const slider=document.querySelector('[aria-label="Open"]');
  for(const v of [.2,.4,.7])await act(()=>{
    slider.value=v;
    slider.dispatchEvent(new Event("input",{bubbles:true}));
  });
  assert.equal(saves,0);
  await act(()=>{slider.dispatchEvent(new Event("change",{bubbles:true}));});
  assert.equal(saves,1);
  assert.equal(data[0].open,.7);
  await click("Duplicate");
  await act(()=>api.onPick(a));
  await act(()=>api.onPick(b,()=>[a,b]));
  assert.equal(data.length,2);
  await click("Move");
  await act(()=>api.onPick(b));
  await act(()=>api.onPick(a,()=>[b,a]));
  assert.equal(data.length,2);
  assert.deepEqual(data[1].path[0].weights,b.weights);
  await click("Move");
  await act(()=>api.onPick(a));
  data=original;
  await act(()=>root.render(h(Panel)));
  assert.equal(api.onPick,null);
  assert.equal(api.items.length,1);
  assert.equal(document.querySelector('[aria-label="Open"]').value,"0");
  assert.deepEqual(errors,[]);
});
