const test=require("node:test");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const esbuild=require("esbuild");
const path=require("node:path");
const {window}=new JSDOM("<div id='root'></div>",{url:"http://localhost"});
Object.assign(global,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
window.HTMLElement.prototype.scrollIntoView=()=>{};
const React=require("react");
const {createRoot}=require("react-dom/client");
const {MemoryRouter}=require("react-router-dom");
const {act,createElement:h}=React;

test("measurement editor, guided fields, unit conversions and profile",async t=>{
  let saved={cm:{},revision:0,unit:"cm",weightKg:null,size:null,fit:null};
  let stale=false;
  global.measureAPI={
    get:async()=>({data:saved}),
    put:async(url,data)=>{
      assert.equal(url,"/creators/measurements");
      if(stale) throw {response:{status:409,data:{message:"Conflict"}}};
      saved={...data,revision:data.revision+1,updatedAt:new Date().toISOString()};
      return {data:saved};
    }
  };
  const bundle=await esbuild.build({
    entryPoints:[path.resolve(__dirname,"../src/pages/Creator/MyMeasurements.jsx")],
    jsx:"automatic",bundle:true,write:false,platform:"node",format:"cjs",packages:"external",loader:{".css":"empty"},
    plugins:[{name:"measurement-fixture",setup(build){
      build.onResolve({filter:/api\/axios$/},()=>({path:"api",namespace:"mock"}));
      build.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:"export default global.measureAPI"}));
    }}]
  });
  const m={exports:{}};
  new Function("require","module","exports",bundle.outputFiles[0].text)(require,m,m.exports);
  const root=createRoot(document.querySelector("#root"));
  t.after(()=>act(async()=>root.unmount()));
  const mount=editable=>act(async()=>root.render(h(MemoryRouter,{key:String(editable),initialEntries:["/creator/settings#measurements"]},h(m.exports.default,{editable}))));
  const click=text=>act(async()=>{
    const el=[...document.querySelectorAll("button")].find(b=>b.textContent===text);
    assert.ok(el,text);
    el.click();
  });
  const input=(key,value)=>act(async()=>{
    const el=document.querySelector('[name="'+key+'"]');
    el.focus();
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(el,value);
    el.dispatchEvent(new window.Event("input",{bubbles:true}));
  });
  await mount(true);
  await input("neck","34.7");
  assert.equal(document.querySelector(".body-guide strong").textContent,"Neck");
  await click("in");
  await click("Lower body");
  await input("waist","30");
  await click("cm");
  assert.equal(document.querySelector("[name=waist]").value,"76.2");
  await click("General");
  await input("height","-4");
  await click("Save measurements");
  assert.equal(saved.revision,0);
  assert.ok(document.querySelector("[role=alert]"));
  await input("height","165,5");
  await click("Save measurements");
  assert.deepEqual(saved.cm,{neck:34.7,waist:76.2,height:165.5});
  await mount(false);
  assert.equal(document.querySelector("a").getAttribute("href"),"/creator/settings#measurements");
  assert.equal(document.querySelector("details").open,false);
  assert.ok(document.querySelector("dl").textContent.includes("76.2 cm"));
  await mount(true);
  stale=true;
  await click("Save measurements");
  assert.equal(document.querySelector("[role=alert]").textContent,"Conflict");
  await click("Discard edits and reload");
  stale=false;
  await click("Clear all");
  await click("Yes, remove all");
  assert.deepEqual(saved.cm,{});
});

test("booking shares a reviewed copy and pack imports only adjusted sample values",async t=>{
  const saved={cm:{chest:101.6},unit:"cm",weightKg:72,size:"M",fit:"regular",revision:4};
  global.measureAPI={get:async()=>({data:saved})};
  const bundle=await esbuild.build({
    stdin:{resolveDir:path.resolve(__dirname,"../src/pages/Creator"),contents:
      'export {BookingMeasurements} from "./MyMeasurements"; export {MeasurementInputs} from "./PackMeasurements";'},
    jsx:"automatic",bundle:true,write:false,platform:"node",format:"cjs",packages:"external",loader:{".css":"empty"},
    plugins:[{name:"offline",setup(build){
      build.onResolve({filter:/api\/axios$/},()=>({path:"api",namespace:"mock"}));
      build.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:"export default global.measureAPI"}));
    }}]
  });
  const m={exports:{}};
  new Function("require","module","exports",bundle.outputFiles[0].text)(require,m,m.exports);
  const root=createRoot(document.querySelector("#root"));
  t.after(()=>act(async()=>root.unmount()));
  let state;
  function Booking(){
    const [value,change]=React.useState(null);
    state=value;
    return h("form",null,h(m.exports.BookingMeasurements,{value,change,designerId:"recipient",name:"Taylor"}));
  }
  const click=text=>act(async()=>{
    const el=[...document.querySelectorAll("button")].find(b=>b.textContent===text);
    assert.ok(el&&!el.disabled,text);el.click();
  });
  const set=(el,value)=>act(async()=>{
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,value);
    el.dispatchEvent(new window.Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));
  });
  await act(async()=>root.render(h(Booking)));
  assert.equal(state,null);
  await click("Use My Measurements");
  await set(document.querySelector("[name=chest]"),"103");
  await click("Review measurements");
  assert.ok(!state.share);
  await click("Share with Taylor after payment");
  assert.deepEqual(state,{designerId:"recipient",share:true,cm:{chest:103},unit:"cm",weightKg:null,size:"M",fit:"regular"});
  await click("Edit");assert.equal(state.share,false);
  await click("Cancel");assert.equal(state,null);
  await click("Enter manually");await click("Review measurements");
  assert.ok(document.querySelector("[role=alert]"));
  await click("Cancel");
  let pack={units:"in",verified:true,measurements:[["Chest","18","19","21","0.5"]]};
  await act(async()=>root.render(h(m.exports.MeasurementInputs,{pack,update:v=>{pack=v},figures:{}})));
  await click("Use My Measurements");
  const area=document.querySelector(".pm-tools section");
  await set(area.querySelector("select"),"chest");
  await set(area.querySelector("input"),"4");
  await act(async()=>area.querySelector("input[type=checkbox]").click());
  await set(area.querySelectorAll("select")[1],"0");
  assert.match(area.textContent,/19 to 22 in/);
  assert.equal(pack.verified,true);
  await click("Replace sample value");
  assert.deepEqual(pack.measurements,[["Chest","18","22","21","0.5"]]);
  assert.equal(pack.verified,false);
  assert.equal(saved.cm.chest,101.6);
  assert.ok(!JSON.stringify(pack).includes("weightKg"));
});
