import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { components, recipeId, firstLook, readRecipe, flatPanels } from "../src/pages/sketches/templates/ModularGarment.js";
import { createClothingTemplateMetadata, getClothingTemplate, createClothingTemplatePreview, createClothingTemplateSvg, getClothingTemplateArtworkBox } from "../src/pages/sketches/templates/ClothingTemplates.js";
import { useFashionEditorStore } from "../src/pages/sketches/useFashionEditorStore.js";
import { defaults, library, controls, looks, choose } from "../src/pages/sketches/templates/GarmentLibrary.js";
import { garmentEdges, sampleEdge, edgeStroke } from "../src/pages/sketches/editor/garmentEdges.js";
import { CLOTHING_TEMPLATES } from "../src/pages/sketches/templates/ClothingTemplates.js";

test("edge tracing lists panel outlines, named seams and separate trouser hems",()=>{
  const dom=new JSDOM();
  globalThis.DOMParser=dom.window.DOMParser;
  try {
    for(const template of CLOTHING_TEMPLATES) assert.ok(garmentEdges(template).length,template.id);
    const seams=garmentEdges(getClothingTemplate(recipeId(defaults)));
    for(const label of ["Neckline","Waist","Hem"]) assert.equal(seams.filter(s=>s.label.endsWith(label)).length,2);
    const legs=garmentEdges(getClothingTemplate(recipeId(looks.suit.parts)));
    assert.equal(legs.filter(s=>s.label.endsWith("hem")).length,4);
  } finally {delete globalThis.DOMParser;dom.window.close();}
});

test("edge samples respect the image frame, offset and rotation and are editable after undo",()=>{
  const edge={tx:30,ty:16,scale:.9,d:"M0 0 H100"};
  const line={getTotalLength:()=>100,getPointAtLength:x=>({x,y:0}),setAttribute(){}};
  const image={x:20,y:40,width:840,height:640,layerId:"layer"};
  const points=sampleEdge(image,edge,line);
  assert.deepEqual(points.slice(0,2),[50,106]);
  assert.deepEqual(points.slice(-2),[140,106]);
  const turned=sampleEdge({...image,rotation:90,offsetX:30},edge,line);
  assert.deepEqual(turned.slice(-2).map(Math.round),[-46,130]);
  assert.throws(()=>sampleEdge({...image,fit:"cover"},edge,line),/uncropped/);
  globalThis.document={createElementNS:()=>line};
  try {
    const item=edgeStroke(image,edge,{fashion:{id:"ruffle",name:"Ruffle",reverse:true,straight:true},size:35,opacity:.8,color:"#aabbcc"});
    const state=useFashionEditorStore.getState;
    state().loadProject({layers:[{id:"layer",objectIds:[]}],objects:[]});
    const id=state().addObject(item);
    assert.ok(id);
    state().undo();
    assert.equal(state().objects[id],undefined);
    state().redo();
    assert.deepEqual(state().objects[id].flatPoints,points);
    assert.equal(state().objects[id].fashion.straight,false);
    assert.equal(state().objects[id].fashion.reverse,true);
    const fashion={id:"stud-star",name:"Star stud",studFinish:"Silver",studAccent:"#88aacc",align:true,spacing:1.2,straight:false};
    const stars=edgeStroke(image,edge,{fashion,size:22,opacity:1,color:"#dddddd"});
    const starId=state().addObject(stars);
    assert.ok(starId);
    state().undo();
    assert.equal(state().objects[starId],undefined);
    assert.ok(state().objects[id]);
    state().redo();
    assert.deepEqual(state().objects[starId].fashion,fashion);
    assert.deepEqual(state().objects[starId].flatPoints,points);
  } finally {delete globalThis.document;}
});

test("extended styles and proportion limits render with valid editable panels",()=>{
  const presets=Object.values(looks).map(item=>item.parts);
  for(const [field,group] of Object.entries(library)) {
    for(const key of Object.keys(group.choices)) presets.push(choose(defaults,field,key));
  }
  const dom=new JSDOM();
  const parser=new dom.window.DOMParser();
  for(const preset of presets) {
    for(const limit of [1,2]){
      const parts={...preset};
      for(const [field,range] of Object.entries(controls)) parts[field]=range[limit];
      const id=recipeId(parts);
      assert.deepEqual(readRecipe(id),parts);
      const svg=createClothingTemplateSvg(id);
      assert.doesNotMatch(svg,/undefined|NaN|Infinity/);
      const doc=parser.parseFromString(svg,"image/svg+xml");
      assert.equal(doc.querySelector("parsererror"),null);
      for(const view of ["front","back"]){
        const panels=flatPanels(parts,view);
        assert.equal(new Set(panels.map(panel=>panel.id)).size,panels.length);
        for(const panel of panels){
          const box=getClothingTemplateArtworkBox(id,panel.id);
          assert.ok(box.x>=0 && box.y>=0 && box.width>0 && box.height>0);
          assert.ok(box.x+box.width<=400 && box.y+box.height<=540);
          assert.ok(doc.querySelector('[data-clothing-region="'+panel.id+'"]'));
        }
        const base=panels.find(item=>item.group==="skirt");
        if(base){
          const [,a,y,b]=base.d.match(/^M(\d+) (\d+) H(\d+)/);
          assert.ok(panels.find(item=>item.group==="bodice").d.includes(b+" "+y+" H"+a+" "));
        }
        assert.equal(panels.filter(item=>item.group==="pocket").length,view==="front" && parts.pocket!=="none"?2:0);
      }
    }
  }
  dom.window.close();
});

test("new IDs reject incompatible combinations and unsafe slider values",()=>{
  assert.equal(readRecipe(recipeId({...defaults,sleeve:"none"})),null);
  assert.equal(choose(defaults,"sleeve","none").cuff,"none");
  for(const key of Object.keys(controls)) for(const value of [0,999,100.5,NaN]){
    assert.equal(readRecipe(recipeId({...defaults,[key]:value})),null);
  }
  assert.equal(getClothingTemplate(recipeId({...defaults,neck:"constructor"})),null);
  const cuff=length=>getClothingTemplateArtworkBox(recipeId({...defaults,sleeveLength:length}),"frontLeftCuff");
  assert.ok(cuff(120).y>cuff(75).y);
});

test("every combination has paired editable panels and shared waist, sleeve and neck edges",()=>{
  const looks=Object.entries(components).reduce((list,[key,{choices}])=>
    list.flatMap(item=>Object.keys(choices).map(value=>({...item,[key]:value}))),[{}]);
  assert.equal(new Set(looks.map(recipeId)).size,432);
  const dom=new JSDOM();
  const parser=new dom.window.DOMParser();
  for(const look of looks){
    const template=getClothingTemplate(recipeId(look));
    assert.deepEqual(template.recipe,look);
    const svg=createClothingTemplateSvg(template);
    assert.doesNotMatch(svg,/NaN|undefined/);
    const doc=parser.parseFromString(svg,"image/svg+xml");
    assert.equal(doc.querySelector("parsererror"),null);
    assert.equal(doc.querySelectorAll("[data-mask-panel]").length,template.colourRegions.length);
    for(const view of ["front","back"]){
      const panels=flatPanels(look,view);
      const path=key=>panels.find(p=>p.id===view+key)?.d;
      for(const {id} of panels){
        assert.ok(getClothingTemplateArtworkBox(template,id));
        assert.ok(doc.querySelector('[data-clothing-view="'+view+'"] [data-clothing-region="'+id+'"]'));
      }
      if(look.skirt!=="none"){
        const [,right,left]=path("Body").match(/(\d+) 220 H(\d+)/);
        assert.ok(path("Skirt").startsWith("M"+left+" 220 H"+right+" "));
      }
      if(look.sleeve!=="none"){
        assert.ok(path("Body").includes(path("RightSleeve").split("126")[0].slice(1)));
        assert.ok(path("LeftSleeve").startsWith("M120 60 C142 79 142 106 125 126"));
      }
      if(look.collar!=="none") assert.ok(path("Collar").startsWith(path("Body").split(" L280")[0]));
    }
  }
  dom.window.close();
});

test("rejects unknown options and leaves regular templates intact",()=>{
  for(const id of ["flat1-","flat1-__proto__-short-v-band-aline",recipeId(firstLook)+"-more",recipeId(firstLook)+'"']){
    assert.equal(readRecipe(id),null);
    assert.equal(getClothingTemplate(id),null);
  }
  assert.equal(getClothingTemplate("tshirt").id,"tshirt");
});

test("editor history and serialized projects preserve the cut, colour and artwork",()=>{
  const state=useFashionEditorStore.getState;
  const item=parts=>{
    const template=getClothingTemplate(recipeId(parts));
    const metadata=createClothingTemplateMetadata(template,{frontBody:"#aa4477"},{
      frontBody:{type:"image",source:"data:image/png;base64,AA=="}
    });
    const src=createClothingTemplatePreview(template,metadata.clothingColours,metadata.clothingArtwork);
    assert.match(decodeURIComponent(src),/data:image\/png/);
    return {metadata,src};
  };
  const before=item(firstLook), after=item({...firstLook,skirt:"pencil"});
  state().loadProject({layers:[{id:"layer",objectIds:["item"]}],objects:[
    {id:"item",type:"image",layerId:"layer",x:17,...before}
  ]});
  state().updateObject("item",after,"Edit modular garment");
  state().undo();
  assert.equal(state().objects.item.metadata.clothingTemplateId,before.metadata.clothingTemplateId);
  state().redo();
  const saved=JSON.stringify({objects:Object.values(state().objects),layers:state().layers});
  state().loadProject(JSON.parse(saved));
  const {x,src,metadata}=state().objects.item;
  assert.equal(x,17);
  assert.equal(src,after.src);
  assert.equal(getClothingTemplate(metadata.clothingTemplateId).recipe.skirt,"pencil");
  assert.equal(metadata.clothingColours.frontBody,"#aa4477");
  assert.equal(metadata.clothingArtwork.frontBody.source,"data:image/png;base64,AA==");
});

test("builder previews changes locally, applies once and can cancel",async()=>{
  const require=createRequire(import.meta.url);
  const {window}=new JSDOM('<div id="mount"></div>');
  Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  window.HTMLDialogElement.prototype.close=function(){this.open=false};
  const {act,createElement}=require("react");
  const {createRoot}=require("react-dom/client");
  const result=await build({entryPoints:[fileURLToPath(new URL("../src/pages/sketches/editor/GarmentBuilder.jsx",import.meta.url))],
    platform:"node",format:"cjs",packages:"external",bundle:true,write:false,jsx:"automatic",define:{"import.meta.env":"{}"}});
  const mod={exports:{}};
  new Function("require","module",result.outputFiles[0].text)(require,mod);
  const root=createRoot(document.querySelector("#mount"));
  const applied=[];
  let closed=0;
  const click=label=>act(async()=>[...document.querySelectorAll("button")].find(el=>el.textContent.startsWith(label)).click());
  try{
    await act(async()=>root.render(createElement(mod.exports.default,{onApply:t=>applied.push(t),onClose:()=>closed++})));
    const initial=document.querySelector("img").src;
    await click("Sleeves");
    await click("Short");
    assert.notEqual(document.querySelector("img").src,initial);
    const range=document.querySelector("#builder-sleeveLength");
    await act(async()=>{
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(range,"110");
      range.dispatchEvent(new window.Event("input",{bubbles:true}));
    });
    await click("Bottoms");
    await click("Palazzo");
    await click("Cuffs");
    await click("Buttoned");
    assert.equal(applied.length,0);
    await click("Place on canvas");
    assert.equal(applied[0].recipe.sleeve,"short");
    assert.equal(applied[0].recipe.cuff,"button");
    assert.equal(applied[0].recipe.sleeveLength,110);
    assert.equal(applied[0].recipe.skirt,"palazzo");
    await click("Cancel");
    assert.equal(applied.length,1);
    assert.equal(closed,2);
  } finally {await act(async()=>root.unmount());window.close();}
});
