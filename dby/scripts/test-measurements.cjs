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
  const confirmed=state;
  await click("Edit");assert.equal(state.share,false);
  await set(document.querySelector("[name=chest]"),"112");
  await click("Cancel");assert.deepEqual(state,confirmed);
  await click("Edit");await click("Review measurements");
  assert.ok(!state.share&&!state.previous);
  await click("Remove");assert.equal(state,null);
  await click("Enter manually");await click("Review measurements");
  assert.ok(document.querySelector("[role=alert]"));
  await click("Cancel");
  saved.cm.waist=76.2;
  let pack={units:"in",verified:true,measurements:[["Chest","18","19","21","0.5"],["Waist","14","15","16","1"]]};
  const render=()=>root.render(h(m.exports.MeasurementInputs,{pack,update:v=>{pack=v;render()},figures:{}}));
  await act(async()=>render());
  await click("Use My Measurements");
  const area=document.querySelector(".pm-tools section");
  const select=(index,value)=>set(area.querySelectorAll("select")[index],value);
  await select(0,"chest");
  await set(area.querySelector("input"),"4");
  await act(async()=>area.querySelector("input[type=checkbox]").click());
  await select(1,"0");
  assert.match(area.textContent,/19 to 22 in/);
  await select(0,"waist");
  await select(2,"0");
  assert.match(area.textContent,/different destination/);
  await select(2,"1");
  await click("Review import");
  assert.equal(pack.verified,true);
  await click("Back to editing");
  await click("Review import");
  await click("Confirm replacement");
  assert.deepEqual(pack.measurements,[["Chest","18","22","21","0.5"],["Waist","14","30","16","1"]]);
  assert.equal(pack.verified,false);
  assert.equal(saved.cm.chest,101.6);
  assert.ok(!JSON.stringify(pack).includes("weightKg"));
  await click("Use My Measurements");
  await select(0,"chest");
  await select(1,"0");
  await click("Review import");
  window.confirm=()=>true;
  await click("Remove point");
  assert.match(area.textContent,/chart changed/);
  assert.doesNotMatch(area.textContent,/Confirm replacement/);
  assert.equal(pack.measurements[0][2],"30");
  await select(1,"");
  await click("Review import");
  await click("Apply to sample");
  assert.deepEqual(pack.measurements[1],["Chest / bust circumference","","40","",""]);
  assert.equal(pack.sizing.steps.length,2);
  assert.equal(pack.sizing.arrows.length,2);
});

test("pack recovery keeps annotations and images together within the owner's tab",async t=>{
  global.sessionStorage=window.sessionStorage;
  window.confirm=()=>true;
  const bundle=await esbuild.build({
    entryPoints:[path.resolve(__dirname,"../src/pages/Creator/usePackDraft.jsx")],
    jsx:"automatic",bundle:true,write:false,platform:"node",format:"cjs",packages:"external",
    plugins:[{name:"offline",setup(build){
      build.onResolve({filter:/technicalPackIO$/},()=>({path:"io",namespace:"mock"}));
      build.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:'export const snapshot=async(pack,figures)=>({pack,images:Object.entries(figures).map(([label,src])=>({label,src}))})'}));
    }}]
  });
  const m={exports:{}};
  new Function("require","module","exports",bundle.outputFiles[0].text)(require,m,m.exports);
  const root=createRoot(document.querySelector("#root"));
  t.after(async()=>{await act(async()=>root.unmount());sessionStorage.clear();delete global.sessionStorage;});
  const key="dby:pack:recovery:person:1:1";
  const seed={style:"demo",materials:[],measurements:[],pages:[]};
  const edited={...seed,pages:[{kind:"detail",view:"Front",pins:[{x:10,y:20}]}],sizing:{arrows:[{view:"Front flat"}]}};
  const views={Front:"data:image/webp;base64,YQ==","Campaign reference":"data:image/png;base64,Yw=="};
  const flats={"Front flat":"data:image/png;base64,Yg=="};
  let restored,current,draft,change;
  function Page({name}){
    const [pack,update]=React.useState(seed);
    current=pack;change=update;
    draft=m.exports.usePackDraft(name,pack,update,null,flats,false,{views,restore:images=>{restored=images;}});
    return draft.notice;
  }
  const mount=(name,id)=>act(async()=>root.render(h(Page,{name,key:id})));
  const click=text=>act(async()=>{
    const el=[...document.querySelectorAll("button")].find(b=>b.textContent===text);
    assert.ok(el,text);el.click();
  });
  await mount(key,1);
  await act(async()=>change(edited));
  await click("Back up with images");
  const stored=sessionStorage.getItem("pack-images:"+key);
  assert.ok(stored&&!stored.includes("Campaign reference"));
  const proto=Object.getPrototypeOf(sessionStorage),original=proto.setItem;
  try{
    proto.setItem=()=>{throw Error("quota")};
    await click("Back up with images");
    assert.match(document.body.textContent,/Could not back up/);
    assert.equal(sessionStorage.getItem("pack-images:"+key),stored);
  }finally{proto.setItem=original;}
  await mount(key+"-other",2);
  assert.doesNotMatch(document.body.textContent,/Restore with images/);
  await mount(key,3);
  await click("Restore with images");
  assert.deepEqual(current,edited);
  assert.deepEqual(restored,{Front:views.Front,...flats});
  await act(async()=>draft.saved({id:"1",revision:2}));
  assert.equal(sessionStorage.getItem("pack-images:"+key),null);
});
