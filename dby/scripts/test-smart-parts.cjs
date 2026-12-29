const {test}=require("node:test");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const {build}=require("esbuild");
const {createCanvas,Image}=require("canvas");

test("Pattern Mask creates editable suggestions, keeps existing layers and restores corrections",async()=>{
  const {window}=new JSDOM('<main id="root"></main>',{pretendToBeVisual:true,url:"https://dby.test/"});
  global.window=window;
  for(const name of ["document","HTMLElement","requestAnimationFrame","cancelAnimationFrame","File"])
    global[name]=window[name];
  global.IS_REACT_ACT_ENVIRONMENT=true;
  global.Image=class extends Image {async decode(){assert.ok(this.width);}};
  global.ResizeObserver=class {observe(){} disconnect(){}};
  window.HTMLElement.prototype.scrollIntoView=()=>{};
  const {createElement:h,act}=require("react");
  const {createRoot}=require("react-dom/client");
  const compile=entry=>build({absWorkingDir:require("node:path").resolve(__dirname,".."),
    entryPoints:["src/pages/sketches/editor/"+entry+".jsx"],bundle:true,platform:"node",
    packages:"external",format:"cjs",write:false,jsx:"automatic",define:{"import.meta.env":"{}"},
    plugins:[{name:"detector",setup(b){
      b.onResolve({filter:/clothingMask$/},()=>({namespace:"test",path:"detector"}));
      b.onLoad({filter:/.*/,namespace:"test"},()=>({contents:"export async function clothingMask(){return null;}"}));
    }}]});
  const bundle=await compile("ImageFabricDialog");
  const mod={};
  new Function("module","require",bundle.outputFiles[0].text)(mod,require);
  const root=createRoot(document.querySelector("main"));
  const image=createCanvas(120,160),ctx=image.getContext("2d");
  ctx.fillStyle="white";ctx.fillRect(35,8,50,145);ctx.fillRect(8,12,104,48);
  const source=image.toDataURL();
  let saved;
  const button=name=>Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()===name);
  const click=async name=>{
    const target=button(name);
    assert.ok(target,name);
    assert.equal(target.disabled,false);
    await act(async()=>target.click());
  };
  const wait=async condition=>{
    for(let i=0;i<50 && !condition();i++)await act(()=>new Promise(resolve=>setTimeout(resolve,20)));
    assert.ok(condition(),document.body.textContent.slice(0,320));
  };
  const mount=async(key,data)=>{
    await act(async()=>root.render(h(mod.exports.default,{key,source,saved:data,onClose(){},onApply:async(file,value)=>{saved=value;}})));
    await wait(()=>button("Left sleeve"));
  };
  try{
    await mount(1);
    await click("Entire image");
    await click("Create all region layers");
    assert.match(document.body.textContent,/Layers \(4\)/);
    await click("Left sleeve");
    const colour=document.querySelector("input[type=color]");
    await act(async()=>{
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(colour,"#884499");
      colour.dispatchEvent(new window.Event("input",{bubbles:true}));
    });
    await click("Apply");
    await wait(()=>saved);
    assert.equal(saved.source,source);
    assert.equal(saved.layers[0].settings.lighting,"natural");
    assert.equal(saved.layers[0].marks[0].type,"all");
    const left=saved.layers.find(l=>l.marks[0].region==="Left sleeve");
    assert.equal(left.settings.colour,"#884499");
    assert.equal(left.settings.unpainted,false);
    assert.match(left.marks[0].mask,/^data:image\/png;base64,/);
    left.marks.push({type:"erase",size:.05,points:[[.15,.15]]});
    await mount(2,JSON.parse(JSON.stringify(saved)));
    await click("Left sleeve");
    assert.equal(document.querySelector("input[type=color]").value,"#884499");
    await click("Right sleeve");
    const copy=document.querySelector("select");
    copy.value=Array.from(copy.options).find(o=>o.textContent.includes("Left sleeve")).value;
    await act(async()=>copy.dispatchEvent(new window.Event("change",{bubbles:true})));
    const shadows=document.querySelector('input[aria-label="Shadows"]');
    await act(async()=>{
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(shadows,"32");
      shadows.dispatchEvent(new window.Event("input",{bubbles:true}));
    });
    saved=null;
    await click("Apply");
    await wait(()=>saved);
    assert.equal(saved.layers.length,4);
    const right=saved.layers.find(l=>l.marks[0].region==="Right sleeve");
    assert.equal(right.settings.colour,left.settings.colour);
    assert.equal(right.settings.shadows,32);
    assert.equal(saved.layers.find(l=>l.marks[0].region==="Left sleeve").settings.shadows,90);
    assert.notEqual(right.marks[0].mask,left.marks[0].mask);
    await mount(3,JSON.parse(JSON.stringify(saved)));
    await click("Right sleeve");
    assert.equal(document.querySelector('input[aria-label="Shadows"]').value,"32");
    assert.deepEqual(saved.layers.find(l=>l.marks[0].region==="Left sleeve").marks[1],left.marks[1]);
    const trace=await compile("GarmentSketchDialog"),sketch={};
    new Function("module","require",trace.outputFiles[0].text)(sketch,require);
    let created;
    await act(async()=>root.render(h(sketch.exports.default,{
      image:{src:source,width:120,height:160,layerId:"photo",metadata:{fabricMask:saved}},
      layers:[{id:"photo",objectIds:["shirt"]}],onClose(){},
      onCreate(paths,hide){created={paths,hide};return true;}
    })));
    await wait(()=>!button("Create sketch layer").disabled);
    const mode=document.querySelector("select");
    mode.value=Array.from(mode.options).find(o=>o.textContent.includes("Right sleeve")).value;
    await act(async()=>mode.dispatchEvent(new window.Event("change",{bubbles:true})));
    await wait(()=>!button("Create sketch layer").disabled);
    await click("Create sketch layer");
    assert.equal(created.hide,true);
    assert.ok(created.paths.length && created.paths.every(path=>path.penNodes.every(p=>p.x>=60)));
  }finally{await act(()=>root.unmount());window.close();}
});
