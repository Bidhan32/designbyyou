const {test}=require("node:test");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const {build}=require("esbuild");
const path=require("node:path");

test("legacy pack editing, order, zoom, undo, preview and booking visibility",async t=>{
  const {window}=new JSDOM("<div id='root'></div>",{url:"https://example.test"});
  Object.assign(globalThis,{window,document:window.document,requestAnimationFrame:fn=>fn(),IS_REACT_ACT_ENVIRONMENT:true});
  const React=require("react");
  const {act,createElement:h}=React;
  const {createRoot}=require("react-dom/client");
  const result=await build({
    absWorkingDir:path.resolve(__dirname,".."),
    entryPoints:["src/pages/Creator/TechnicalPack.jsx"],bundle:true,write:false,
    platform:"node",format:"cjs",packages:"external",jsx:"automatic",loader:{".css":"empty"},
    plugins:[{name:"offline",setup(b){
      b.onResolve({filter:/AuthContext.helpers|api\/axios|technicalPackIO|react-router-dom/},a=>({path:a.path,namespace:"mock"}));
      b.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:`
        export const useAuth=()=>({user:{id:"owner"}}),useNavigate=()=>()=>{};
        export const references=(i,f)=>({...i,...f}), extraViews=[], endpoint="/", propose=k=>globalThis.testGenerate(k);
        export const snapshot=async pack=>{globalThis.copy=pack;return pack};
        export default {post:async()=>({data:{id:"saved"}})};
      `}));
    }}]
  });
  const mod={exports:{}};
  new Function("module","exports","require",result.outputFiles[0].text)(mod,mod.exports,require);
  const {newPack}=await import("../src/pages/Creator/studioDesign.js");
  let pack;
  function Screen(){
    const [data,update]=React.useState(newPack("Cotton"));
    const [flats,setFlats]=React.useState({});
    pack=data;
    return h(mod.exports.default,{pack,update,images:{Front:"image"},flats,setFlats,setCloud:()=>{}});
  }
  const root=createRoot(document.getElementById("root"));
  t.after(async()=>{await act(()=>root.unmount());window.close();});
  await act(async()=>root.render(h(Screen)));
  const find=s=>document.querySelector(s);
  const click=label=>act(async()=>[...document.querySelectorAll("button")].find(b=>b.getAttribute("aria-label")===label||b.textContent.includes(label)).click());
  assert.equal(document.querySelectorAll(".tp-list button").length,4);
  assert.equal(find('[aria-label="Delete page"]').disabled,true);
  const jobs=[];
  globalThis.testGenerate=async key=>{
    jobs.push(key);
    if(key==="drawings"){
      if(jobs.length===2)throw new Error("Offline");
      return {drawings:{"Front flat":"flat1","Back flat":"flat2"}};
    }
    return {specs:{style:"Trousers",notes:"Check rise",measurements:[["Inseam","70","71","72","1"]],materials:[["Shell","Wool","Grey",""]]},
      sections:{fabric:"Wool",colours:"Grey",hardware:"",quality:"Test",labels:"Review"}};
  };
  await click("Generate complete tech pack");
  assert.match(document.body.textContent,/20 credits maximum/);
  await click("Generate draft");
  assert.equal(pack.style,"");
  assert.match(document.body.textContent,/Offline/);
  await click("Retry missing step");
  assert.deepEqual(jobs,["specs","drawings","drawings"]);
  assert.match(document.body.textContent,/Skipped for insufficient visual evidence: Hardware and trims/);
  await click("Adjust selection");
  assert.match(document.body.textContent,/0 credits maximum/);
  await click("Preview without charge");
  await click("Apply draft");
  assert.equal(pack.style,"Trousers");
  assert.equal(pack.materials[0][1],"Cotton");
  assert.equal(pack.verified,false);
  assert.ok(pack.pages.some(p=>p.kind==="drawings"));
  assert.equal(pack.pages.filter(p=>p.kind==="notes").length,2);
  assert.equal(pack.pages.find(p=>p.kind==="fabric").fabric.name,"Cotton");
  assert.deepEqual(pack.pages.find(p=>p.kind==="colourway").colours,[]);
  await click("Undo edit");
  assert.equal(pack.style,"");
  await click("Redo edit");
  await click("Generate complete tech pack");
  assert.match(document.body.textContent,/both saved drawings/);
  await click("Back to editor");
  await click("Undo edit");
  const picker=find('[aria-label="Add page"]');
  await act(()=>{picker.value="colourway";picker.dispatchEvent(new window.Event("change",{bubbles:true}));});
  await click("Duplicate page");
  await click("Add colour");
  assert.equal(pack.pages[1].colours.length,1);
  assert.equal(pack.pages[2].colours.length,2);
  await click("Delete page");
  await click("Colourway");
  await click("Delete page");
  await click("Garment views");
  await click("Garment measurements");
  const choose=async(label,value)=>act(()=>{
    const select=[...document.querySelectorAll(".pm-tools label")].find(l=>l.textContent.startsWith(label)).querySelector("select");
    select.value=value;select.dispatchEvent(new window.Event("change",{bubbles:true}));
  });
  await choose("Add standard size","XS");
  assert.deepEqual(pack.sizing.sizes,["XS","S","M","L"]);
  await choose("Sample size","S");
  assert.equal(pack.sizing.base,"S");
  await choose("Units","in");
  assert.equal(pack.units,"in");
  await click("Undo edit");
  await click("Undo edit");
  await click("Undo edit");
  await click("Garment views");
  await click("Zoom in");
  assert.match(find(".tp-controls").textContent,/110%/);
  const add=find('[aria-label="Add page"]');
  await act(()=>{add.value="detail";add.dispatchEvent(new window.Event("change",{bubbles:true}));});
  await click("Place detail on garment");
  assert.equal(pack.pages[1].pins[0].x,50);
  const target=find('[aria-label="Move target 1"]');
  await act(()=>target.dispatchEvent(new window.KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true})));
  assert.equal(pack.pages[1].pins[0].x,51);
  await click("Add marker");
  await click("Place at centre");
  assert.equal(document.querySelectorAll(".pd-card").length,2);
  await click("Remove marker");
  assert.equal(pack.pages[1].pins.length,1);
  await click("Duplicate page");
  await click("Move page earlier");
  assert.equal(pack.pages[1].title,"Detail reference copy");
  await click("Undo edit");
  assert.equal(pack.pages[2].title,"Detail reference copy");
  await click("Redo edit");
  await click("Remove marker");
  assert.equal(pack.pages[1].pins.length,0);
  assert.equal(pack.pages[2].pins[0].x,51);
  await click("Bill of materials");
  await click("Delete page");
  assert.equal(pack.materials[0][1],"Cotton");
  await click("Save to My Projects");
  assert.equal(globalThis.copy.materials[0][1],"Cotton");
  await click("Preview pack");
  assert.equal(document.querySelectorAll(".pack-sheet .tp-paper").length,5);
  assert.equal(document.querySelectorAll(".tp-paper h4")[1].textContent,"Detail reference copy");
  await click("Attach technical pack to booking");
  assert.deepEqual(globalThis.copy.materials,[]);
  assert.deepEqual(globalThis.copy.pages,pack.pages);
  assert.equal(globalThis.copy.pages[2].pins[0].x,51);
  assert.equal(document.querySelectorAll(".pack-print .pd-number").length,1);
});

test("selection respects verified sizes, annotations, pack limits and existing references",async()=>{
  const {newPack}=await import("../src/pages/Creator/studioDesign.js");
  const {makePage,usedFigures}=await import("../src/pages/Creator/packPages.js");
  const {composePack,initialSelection,maxPages,planJobs}=await import("../src/pages/Creator/packGeneration.js");
  const pack={...newPack("Silk"),style:"Coat",verified:true,units:"in",notes:"Keep my seams",
    pages:[makePage("overview"),{...makePage("notes"),title:"Fabric specifications",note:"My fabric"}]};
  const custom={Front:"a","Close-up 1":"b","Close-up 2":"c"};
  assert.deepEqual(usedFigures(pack,custom),{Front:"a"});
  assert.deepEqual(usedFigures({pages:[makePage("detail","Close-up 2")]},custom),{Front:"a","Close-up 2":"c"});
  const figures={"Front flat":"abc","Back flat":"def","Campaign reference":"photo"};
  pack.materials[0][2]="Blue";
  const selected=initialSelection(pack,figures);
  assert.equal(selected.materials,false);
  assert.equal(selected.construction,false);
  assert.equal(selected.measurements,false);
  assert.equal(selected.fabric,false);
  assert.deepEqual(planJobs(selected,figures),["specs"]);
  assert.deepEqual(planJobs({campaign:true,cover:true,drawings:true},figures),[]);
  const {draft}=composePack(pack,figures,selected,{specs:{style:"New",notes:"Replace"},sections:{quality:"Review"}});
  assert.equal(draft.verified,true);
  assert.equal(draft.units,"in");
  assert.equal(draft.style,"Coat");
  assert.equal(draft.notes,"Keep my seams");
  assert.equal(draft.pages[1].note,"");
  assert.ok(draft.pages.some(p=>p.note==="My fabric"));
  assert.ok(draft.pages.some(p=>p.view==="Campaign reference"));
  assert.ok(maxPages({...pack,pages:Array(20).fill(makePage("overview"))},figures,selected)>20);
});

test("editor fabric handoff uses visible applied materials and limits the scope of exports",async()=>{
  const {editorMaterials}=await import("../src/pages/Creator/editorPackMaterials.js");
  const {seedMaterials,usedFigures,figuresFor}=await import("../src/pages/Creator/packPages.js");
  const {newPack}=await import("../src/pages/Creator/studioDesign.js");
  const src="data:image/png;base64,AAAA",other="data:image/webp;base64,BBBB";
  const garment={layerId:"a",metadata:{clothingColours:{front_panel:"#112233",back_panel:"#224466"},
    clothingArtworkLayers:{front_panel:{patterns:[{source:src},{source:other,hidden:true}]},back_panel:{pattern:{source:src}}}}};
  const stroke={layerId:"a",fashion:{id:"fabric-test"}};
  const layers=[{id:"a"},{id:"hidden",visible:false}];
  const brushes=[{id:"fabric-test",name:"Linen",src:other},{id:"fabric-unused",src:src+"AAA"}];
  const objects={garment,stroke,hidden:{...garment,layerId:"hidden",metadata:{clothingColours:{extra:"#000000"}}}};
  const source=editorMaterials(objects,layers,brushes);
  const pack=seedMaterials(newPack(""),source);
  assert.deepEqual(source.images,{"Swatch 1":src,"Swatch 2":other});
  assert.equal(pack.pages[4].fabric.placement,"front panel, back panel");
  assert.equal(pack.pages[5].fabric.name,"Linen");
  assert.deepEqual(pack.pages[6].colours.map(c=>c.hex),["#112233","#224466"]);
  assert.deepEqual(editorMaterials(objects,layers,brushes,garment).images,{"Swatch 1":src});
  assert.deepEqual(figuresFor(pack.pages[0],source.images),[]);
  assert.deepEqual(usedFigures({...pack,pages:pack.pages.slice(0,5)},source.images),{"Swatch 1":src});
});

test("grading follows size order, protects overrides and converts the complete chart",async()=>{
  const {convertChart,gradedRow,resizeChart,sampleReady,sizingFor,replaceChart}=await import("../src/pages/Creator/packSizing.js");
  const {forBooking,makePage}=await import("../src/pages/Creator/packPages.js");
  const {initialSelection,composePack}=await import("../src/pages/Creator/packGeneration.js");
  const {newPack}=await import("../src/pages/Creator/studioDesign.js");
  const pack={...newPack(""),units:"in",verified:true,measurements:[["Chest","17","20","","\u00b11/2"]]};
  pack.sizing={...sizingFor(pack),steps:["1 1/2"],arrows:[{view:"Front",x1:14,x2:82,y1:34,y2:34}]};
  assert.equal(sampleReady(pack),true);
  assert.deepEqual(gradedRow(pack,0),["Chest","17","20","21.5","\u00b11/2"]);
  assert.equal(gradedRow(pack,0,true)[1],"18.5");
  const cm=convertChart(pack,"cm");
  assert.deepEqual(cm.measurements[0],["Chest","43.18","50.8","","\u00b11.27"]);
  assert.deepEqual(cm.sizing.steps,["3.81"]);
  assert.equal(cm.verified,false);
  assert.equal(convertChart(cm,"in").measurements[0][2],"20");
  assert.equal(convertChart(cm,"in").measurements[0][4],"\u00b10.5");
  const reordered=resizeChart(pack,["M","S","Tall","L"]);
  assert.equal(reordered.sizing.base,"M");
  assert.equal(reordered.measurements[0][1],"20");
  assert.deepEqual(reordered.sizing.arrows,pack.sizing.arrows);
  assert.equal(gradedRow(reordered,0)[3],"23");
  assert.throws(()=>resizeChart(pack,["Tall","TALL"]));
  assert.throws(()=>convertChart({...pack,measurements:[["Hem","10","20","unknown","1"]]},"cm"),/row 1/);
  assert.throws(()=>gradedRow({...pack,sizing:{...pack.sizing,steps:["-30"]}},0));
  assert.equal(sampleReady({...pack,measurements:[["Length","","20","",""]]}),false);
  assert.equal(forBooking({...pack,pages:[makePage("overview")]}).sizing,undefined);
  assert.equal(initialSelection(reordered,{}).measurements,false);
  assert.equal(replaceChart(reordered,[]).sizing,undefined);
  const result=composePack(reordered,{}, {measurements:true},{specs:{style:"Shirt",measurements:pack.measurements}});
  assert.equal(result.draft.sizing,undefined);
  assert.equal(result.draft.verified,false);
});

test("Excel preserves size order and literal text while omitting removed specifications",async()=>{
  const {workbook}=await import("../src/pages/Creator/packExcel.js");
  const pack={style:"=SUM(A1)&<test>\u0001",notes:"DO_NOT_EXPORT",materials:[],units:"cm",
    measurements:[["Chest","17","18","0.5"]],sizing:{sizes:["XS","Tall"],base:"XS",steps:["1"],arrows:[null]},
    pages:[{kind:"overview"},{kind:"measurements"}]};
  const files=require("uzip").parse(workbook(pack));
  const xml=key=>new TextDecoder().decode(files[key]);
  assert.match(xml("xl/worksheets/sheet0.xml"),/=SUM\(A1\)&amp;&lt;test&gt;/);
  assert.match(xml("xl/worksheets/sheet2.xml"),/XS.*Tall.*<v>17<\/v>.*<v>18<\/v>/);
  for(const key of Object.keys(files))assert.doesNotMatch(xml(key),/DO_NOT_EXPORT|<f>|\u0001/);
});

test("review refresh reuses only the matching snapshot and resets when switching bookings",async t=>{
  const {window}=new JSDOM("<div id='root'></div>",{url:"https://example.test"});
  Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
  const {act,createElement:h}=require("react");
  const {createRoot}=require("react-dom/client");
  const buildResult=await build({
    absWorkingDir:path.resolve(__dirname,".."),entryPoints:["src/components/PackReview.jsx"],
    bundle:true,write:false,platform:"node",format:"cjs",packages:"external",jsx:"automatic",
    plugins:[{name:"review",setup(b){
      b.onResolve({filter:/axios|technicalPackIO|PackAttachment/},a=>({path:a.path,namespace:"mock"}));
      b.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:a.path.includes("PackAttachment")?
        "export default ({reference})=>reference.pack.style":
        "export const endpoint='/packs'; export default globalThis.reviewApi;"}));
    }}]
  });
  const known=[];
  const doc=style=>({pack:{style}});
  let revision=2;
  globalThis.reviewApi={get:async(path,{params})=>{
    known.push(params.knownRevision);
    const unchanged=params.knownRevision===revision;
    return {data:{actions:[],events:[],revision,viewing:revision,unchanged,
      action:unchanged?"approve":"share",document:unchanged?null:doc(path.split("/")[2]+"-v"+revision)}};
  }};
  const mod={exports:{}};
  new Function("module","exports","require",buildResult.outputFiles[0].text)(mod,mod.exports,require);
  const root=createRoot(document.getElementById("root"));
  t.after(async()=>{await act(()=>root.unmount());window.close();delete globalThis.reviewApi;});
  const render=id=>act(async()=>root.render(h(mod.exports.default,{bookingId:id,original:doc("Initial")})));
  const refresh=()=>act(async()=>[...document.querySelectorAll("button")].find(b=>b.textContent==="Refresh latest").click());
  await render("first");
  await refresh();
  assert.match(document.body.textContent,/Approved for manufacturing.*first-v2/);
  revision=3;
  await refresh();
  assert.match(document.body.textContent,/first-v3/);
  await render("second");
  assert.match(document.body.textContent,/second-v3/);
  assert.doesNotMatch(document.body.textContent,/first-v/);
  assert.deepEqual(known,[undefined,2,2,undefined]);
});

test("production checks, revision comparison and offset drawing splits",async()=>{
  const {sampleReady,chartProblems}=await import("../src/pages/Creator/packSizing.js");
  const {changes}=await import("../src/pages/Creator/packCompare.js");
  const {suggestCut}=await import("../src/pages/Creator/drawingCrop.js");
  const {newPack}=await import("../src/pages/Creator/studioDesign.js");
  const pack={...newPack("Cotton"),measurements:[["Chest","40","42","44","0.5"]]};
  for(const v of ["0","-3","xyz","1/0"])assert.equal(sampleReady({...pack,measurements:[["Chest",v,"42","44","1"]]}),false);
  assert.equal(chartProblems(pack,true).length,0);
  assert.equal(chartProblems({...pack,measurements:[["Chest","","42","44","1"]]},true).length,1);
  const before={pack,images:[{label:"Front",src:"private1"}]};
  const after={pack:{...pack,measurements:[["Chest","40","42","45","0.5"]]},images:[{label:"Front",src:"private2"}]};
  const rows=changes(before,after);
  assert.ok(rows.some(([key,a,b])=>key.endsWith("/ L")&&a==="44"&&b==="45"));
  assert.ok(rows.some(([key])=>key==="Front"));
  assert.doesNotMatch(JSON.stringify(rows),/private/);
  const pixels=new Uint8ClampedArray(100*40*4).fill(255);
  for(let y=4;y<35;y++)for(let x=4;x<95;x++)if(x<55||x>65)pixels[(100*y+x)*4]=0;
  const cut=suggestCut(pixels,100,40);
  assert.ok(cut.percent>55&&cut.percent<65);
  assert.equal(cut.uncertain,false);
  assert.equal(suggestCut(pixels.fill(255),100,40).uncertain,true);
});
