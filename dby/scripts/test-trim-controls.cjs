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
      export {CLOTHING_TEMPLATES} from "../templates/ClothingTemplates.js";
      export {default as Brushes} from "./FashionBrushDialog";
      export {default as FabricPicker} from "./FabricPicker";
      export {default as PanelFabric} from "./PanelFabric";
      export {normalizeRegionArtworkStack} from "./Garment3DTextures";
      export {editorMaterials} from "../../Creator/editorPackMaterials";
      export {trimBounds} from "./OutfitPreview";
      export {trimRecipe} from "./trimRecipe.js";
      export {default as Accessories,quickTrimFile} from "./TrimsDialog";
      export {styles,accessoryLabel,findAccessories} from "./accessoryCatalog.js";
    `,resolveDir:path.resolve(__dirname,"../src/pages/sketches/editor")},
    bundle:true,platform:"node",packages:"external",jsx:"automatic",write:false,format:"cjs",
    plugins:[{name:"unused-image", setup(b){
      b.onResolve({filter:/objects\/ImageObject$/},()=>({path:"image",namespace:"stub"}));
      b.onLoad({filter:/.*/,namespace:"stub"},()=>({contents:"export function useCachedImage(){return {}}"}));
    }}],
  });
  const mod={};
  new Function("require","module",result.outputFiles[0].text)(require,mod);
  const {Brushes,Accessories,quickTrimFile,trimRecipe,trimBounds}=mod.exports;
  const scene={width:600,height:800},stamp={width:80,height:40};
  assert.deepEqual(trimBounds(scene,stamp,{size:20,x:.5,y:.5}),{x:240,y:370,width:120,height:60});
  assert.deepEqual(trimBounds(scene,stamp,{size:20,x:1,y:0}),{x:480,y:0,width:120,height:60});
  for(const id of ["button","btn-wood","ruffle-double"]){
    const file=await quickTrimFile(trimRecipe({version:1,id,count:3,color:"#ff4455",ruffle:{path:"curve",bend:30}}));
    assert.equal(file.type,"image/png");
    assert.ok(file.size>100,id);
  }
  const click=async label=>{
    const btn=[...document.querySelectorAll("button")].find(el=>el.textContent.trim().startsWith(label));
    assert.ok(btn,label);
    await act(async()=>btn.click());
  };
  let current,edge;
  await act(async()=>root.render(h(Brushes,{initial:{},edges:[{label:"Front hem"}],owner:"creator",
    onApply:(settings,_fabric,_panel,selected)=>{current=settings;edge=selected;}})));
  await click("Ruffles");
  assert.equal(document.querySelectorAll('[aria-label="Trims brushes"] button').length,8);
  await click("Double frill");
  await click("Curved");
  await click("Flip bend");
  await click("Use brush");
  assert.equal(current.id,"ruffle-double");
  assert.equal(current.ruffle.bend,-32);
  await click("Ruffles & pleats");
  await click("Layered ruffle");
  await act(async()=>document.querySelector('input[type="checkbox"]').click());
  await click("Save current settings");
  await click("Hardware");
  await click("Eyelets");
  await click("Layered ruffle");
  await click("Apply along edge");
  assert.equal(edge.label,"Front hem");
  assert.equal(current.id,"tiers");
  assert.equal(current.reverse,true);
  assert.equal(JSON.parse(window.localStorage.getItem("dby:brushes:v1:creator"))[0].id,"tiers");
  for(const [category,name,id] of [["Stitches","Flatlock","seam-flat"],["Buttons","Wood button","btn-wood"],["Zippers","Half-open","zip-half"]]){
    await click(category);
    await click(name);
    await click("Use brush");
    assert.equal(current.id,id);
  }
  assert.equal(document.querySelector('[aria-label="Opening"]').value,"0.5");
  const zipper=current;
  await click("Lacing");
  await click("Waist bow");
  assert.ok(document.querySelector('[aria-label="Cord separation"]'));
  await click("Use brush");
  assert.equal(current.id,"cord-bow");
  await click("Corset cross");
  assert.ok(document.querySelector('[aria-label="Eyelet spacing"]'));
  await click("Apply along edge");
  assert.equal(current.id,"cord-corset");
  assert.equal(edge.label,"Front hem");
  await act(()=>root.render(h(Brushes,{key:"edit",editing:true,initial:{id:"stud-star",name:"Star stud",
    size:37,color:"#bfc7d1",spacing:1.35,align:false,studFinish:"Silver"},onApply:settings=>current=settings})));
  const metal=document.querySelector('[aria-label="Metal finish"]');
  assert.equal(metal.value,"Silver");
  await act(()=>{metal.value="Rose gold";metal.dispatchEvent(new Event("change",{bubbles:true}));});
  await click("Heart stud");
  await click("Apply changes");
  assert.equal(current.id,"stud-heart");
  assert.equal(current.studFinish,"Rose gold");
  assert.equal(current.color,"#d38c78");
  assert.equal(current.align,false);
  assert.equal(current.size,37);
  assert.equal(current.spacing,1.35);
  current=zipper;
  let applied;
  const photo=document.createElement("canvas");
  photo.width=200;photo.height=300;
  await act(async()=>root.render(h(Accessories,{key:"test-preview",onClose(){},getOutfit:()=>({image:photo,width:400,height:600}),
    onInsert(...args){applied=args;}})));
  await click("Preview on design");
  const live=document.querySelector('[aria-label="Live accessory placement"]');
  assert.ok(live);
  await act(async()=>live.dispatchEvent(new window.KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true})));
  assert.equal(applied,undefined);
  await click("Apply placement");
  await act(async()=>{for(let i=0;i<50&&!applied;i++)await new Promise(resolve=>setTimeout(resolve,10));});
  assert.ok(applied);
  assert.equal(applied[4].x+applied[4].width/2,204);
  assert.equal(applied[6].id,"button");
  const copy=trimRecipe({version:1,id:"button",count:4,color:"#aa3355",gap:110});
  await act(async()=>root.render(h(Accessories,{key:"preset-copy",initial:{preset:copy},onClose(){},
    onInsert(...args){applied=args;}})));
  assert.ok(document.body.textContent.includes("Placing a new copy"));
  applied=null;
  await click("Place on canvas");
  await act(async()=>{for(let i=0;i<50&&!applied;i++)await new Promise(resolve=>setTimeout(resolve,10));});
  assert.equal(applied[6].count,4);
  assert.equal(applied[6].color,"#aa3355");
  assert.equal(applied[6].gap,110);
  let inserted,returned,studPath;
  await act(async()=>root.render(h(Accessories,{owner:"creator:8",fabrics:[{id:"fabric-unloaded",name:"Pending",src:"data:image/png;base64,AAAA"}],initial:current,onBrushes:settings=>returned=settings,regions:[{id:"front",label:"Front"}],onClose(){},
    onStudPath:(brush,edge)=>{studPath={brush,edge};},
    onInsert(file,region,settings,size,_position,trimKey,recipe){inserted={file,region,settings,size,trimKey,recipe};}})));
  assert.equal(document.querySelector('[aria-label="Accessory style"]').value,"zip-half");
  assert.equal(document.querySelector('[aria-label="Place on"]').value,"");
  assert.equal(document.querySelectorAll('[aria-label="Accessory type"] button').length,10);
  await click("Draw along a path");
  assert.equal(returned.id,"zip-half");
  assert.equal(returned.slider,.5);
  const select=async value=>{
    const field=value===""?document.querySelector('[aria-label="Place on"]'):
      [...document.querySelectorAll("select")].find(el=>[...el.options].some(opt=>opt.value===value));
    assert.ok(field,value);
    await act(async()=>{field.value=value;field.dispatchEvent(new Event("change",{bubbles:true}));});
  };
  await click("Ruffles");
  assert.equal(document.querySelectorAll('[aria-label="Ruffle styles"] button').length,8);
  await select("Luxury");
  await click("Organza frill");
  await click("Follow edge");
  assert.equal(document.querySelector('[data-guide="trim-place"]').disabled,true);
  assert.ok(document.body.textContent.includes("Select an unlocked garment template"));
  await click("Straight");
  await select("velvet");
  // The image loader stub has no decoded pixels. Never bake an unready print.
  await select("fabric-unloaded");
  assert.equal(document.querySelector('[data-guide="trim-place"]').disabled,true);
  const fabricField=document.querySelector('[aria-label="Ruffle fabric"]');
  await act(async()=>{fabricField.value="";fabricField.dispatchEvent(new Event("change",{bubbles:true}));});
  assert.equal(document.querySelector('[data-guide="trim-place"]').disabled,false);
  await click("Curved");
  await click("Draw along a path");
  assert.equal(returned.id,"ruffle-organza");
  assert.equal(mod.exports.findAccessories("luxury ruffles").length,8);
  assert.equal(mod.exports.findAccessories("ruffles").length,60);
  assert.equal(mod.exports.accessoryLabel({fashion:{id:returned.id}}).name,"Organza frill");
  await act(async()=>{
    document.querySelector('[data-guide="trim-place"]').click();
    for(let i=0;i<100&&!inserted;i++)await new Promise(resolve=>setTimeout(resolve,10));
  });
  assert.equal(inserted?.trimKey,"Ruffle/ruffle-organza");
  assert.equal(returned.ruffle.path,"curve");
  assert.equal(returned.ruffle.finish,"velvet");
  assert.deepEqual(inserted.recipe.ruffle,returned.ruffle);
  await click("Freehand");
  await click("Use ruffle brush");
  assert.equal(studPath.brush.ruffle.path,"freehand");
  studPath=null;
  assert.ok(inserted.file.size>100);
  inserted=null;
  const renders=new Set();
  for (const [kind,style] of [["Button","btn-heart"],["Stitch","seam-chain"],["Zipper","zip-two"]]) {
    await click(kind);
    await select(style);
    renders.add(document.querySelector('[aria-label="Trim preview"]').toDataURL());
  }
  assert.equal(renders.size,3);
  await select("front");
  await act(async()=>{
    document.querySelector("section > button:last-child").click();
    for(let i=0;i<100&&!inserted;i++)await new Promise(resolve=>setTimeout(resolve,10));
  });
  assert.equal(inserted?.region,"front");
  assert.equal(inserted.file.type,"image/png");
  assert.equal(inserted.trimKey,"Zipper/zip-two");
  assert.ok(inserted.file.size>100);
  await click("Decorative Studs");
  const studOptions=()=>document.querySelectorAll('[aria-label="Stud styles"] button');
  assert.equal(studOptions().length,26);
  const studPreview=()=>document.querySelector('[aria-label="Trim preview"]').toDataURL();
  const shapes=new Set();
  for(const option of studOptions()){
    await act(()=>option.click());
    shapes.add(studPreview());
  }
  assert.equal(shapes.size,26);
  assert.equal(mod.exports.accessoryLabel({metadata:{trimKey:"Stud/classic"}}).name,"Metal stud");
  await select("Pyramid");
  assert.equal(studOptions().length,3);
  await click("Raised pyramid");
  const finishes=new Set();
  const metals=document.querySelector('[aria-label="Metal finish"]');
  assert.equal(metals.options.length,10);
  for(const option of metals.options){
    await select(option.value);
    finishes.add(studPreview());
  }
  assert.equal(finishes.size,10);
  const placeStud=async(region,key)=>{
    inserted=null;
    await act(async()=>{
      document.querySelector('[data-guide="trim-place"]').click();
      for(let i=0;i<100&&!inserted;i++)await new Promise(resolve=>setTimeout(resolve,10));
    });
    assert.equal(inserted.region,region);
    assert.equal(inserted.trimKey,key);
    assert.equal(inserted.file.type,"image/png");
    assert.ok(inserted.file.size>100);
    assert.equal(inserted.settings,null);
  };
  await select("Antique bronze");
  await placeStud("front","Stud/raised");
  await select("");
  await select("Decorative");
  await click("Star stud");
  await select("Silver");
  await placeStud("","Stud/star");
  const modes=new Set();
  for(const mode of ["Single","Straight","Curved","Circular"]){
    await click(mode);
    modes.add(studPreview());
    assert.equal(Boolean(document.querySelector('[aria-label="Bend"]')),mode==="Curved");
    if(mode==="Curved"){
      const right=studPreview();
      await click("Left");
      assert.notEqual(studPreview(),right);
      await click("Right");
      assert.equal(studPreview(),right);
    }
  }
  assert.equal(modes.size,4);
  await placeStud("","Stud/star");
  await click("Outline");
  assert.ok(document.querySelector('[data-guide="trim-place"]').disabled);
  await click("Freehand");
  await click("Use stud brush");
  assert.equal(studPath.brush.id,"stud-star");
  assert.equal(studPath.brush.studFinish,"Silver");
  assert.equal(studPath.edge,null);
  await click("Open Fashion brushes");
  assert.deepEqual(returned,studPath.brush);
  await click("Straight");
  await select("front");
  await click("Lacing");
  const laces=document.querySelectorAll('[aria-label="Lacing styles"] button');
  assert.equal(laces.length,16);
  const laceImages=new Set();
  for(const option of laces){
    await act(()=>option.click());
    laceImages.add(studPreview());
  }
  assert.equal(laceImages.size,16);
  assert.ok(mod.exports.findAccessories("waist laces").some(e=>e.key==="Lacing/cord-waist"));
  assert.equal(mod.exports.accessoryLabel({metadata:{trimKey:"Lacing/classic"}}).name,"Cross lacing");
  await select("cord-waist");
  const bend=document.querySelector('[aria-label="Bend"]');
  const original=studPreview();
  await act(()=>{
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(bend,"0.8");
    bend.dispatchEvent(new Event("input",{bubbles:true}));
  });
  assert.notEqual(studPreview(),original);
  await click("Straighten");
  assert.equal(studPreview(),original);
  await click("Draw along a path");
  assert.equal(returned.id,"cord-waist");
  await placeStud("front","Lacing/cord-waist");
  const previews=new Set();
  for(const kind of ["Shoes","Jewellery","Decorations"]){
    await click(kind);
    const options=document.querySelectorAll('[aria-label="'+kind+' styles"] button');
    assert.equal(options.length,10);
    for(const option of options){
      await act(()=>option.click());
      previews.add(document.querySelector('[aria-label="Trim preview"]').toDataURL());
    }
  }
  assert.equal(previews.size,30);
  const apply=async()=>{
    inserted=null;
    await act(async()=>{
      document.querySelector('[data-guide="trim-place"]').click();
      for(let i=0;i<100&&!inserted;i++)await new Promise(resolve=>setTimeout(resolve,10));
    });
    if(inserted.region)assert.equal(inserted.file,null);
    else assert.ok(inserted.file.size>100);
  };
  await apply();
  assert.equal(inserted.region,"front");
  await select("");
  await click("Shoes");
  await click("Pointed pump");
  const preview=()=>document.querySelector('[aria-label="Trim preview"]').toDataURL();
  const before=preview();
  await click("Mirror");
  assert.notEqual(preview(),before);
  await apply();
  assert.equal(inserted.region,"");
  assert.equal(inserted.settings.id,"pump");
  assert.equal(inserted.size,.075);
  const results=()=>document.querySelector('[aria-label="Accessory results"]');
  const search=async term=>{
    const field=document.querySelector('[aria-label="Search accessories"]');
    await act(async()=>{
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(field,term);
      field.dispatchEvent(new Event("input",{bubbles:true}));
    });
  };
  await act(async()=>document.querySelector('[aria-label="Add to favourites"]').click());
  await click("Favourites");
  assert.equal(results().querySelectorAll("button").length,1);
  assert.match(results().textContent,/Pointed pumpShoes/);
  await click("Recent");
  assert.match(results().textContent,/Two-way zipperZipper/);
  await click("Browse");
  await search("footwear");
  assert.equal(results().querySelectorAll("canvas").length,24);
  await click("Show more");
  assert.equal(results().querySelectorAll("canvas").length,48);
  await search("studded chunky sneaker");
  await click("Studded chunky sneaker");
  const family=document.querySelector('[aria-label="Footwear family"]');
  assert.equal(family.value,"trainer");
  assert.equal(document.querySelectorAll('[aria-label="Shoes styles"] button').length,18);
  await apply();
  assert.equal(inserted.settings.id,"trainer-bold-stud");
  await act(()=>{family.value="boot";family.dispatchEvent(new Event("change",{bubbles:true}));});
  assert.equal(document.querySelectorAll('[aria-label="Shoes styles"] button').length,18);
  await click("Beaded chelsea boot");
  await apply();
  assert.equal(inserted.settings.id,"boot-slim-beads");
  await search("pearl necklace");
  assert.match(results().textContent,/Pearl strandJewellery/);
  await search("decorative studs diamond");
  assert.equal(results().querySelectorAll("button").length,1);
  await click("Diamond stud");
  assert.equal(document.querySelector('[aria-label="Metal finish"]').value,"Silver");
  await act(async()=>document.querySelector('[aria-label="Add to favourites"]').click());
  await click("Favourites");
  assert.match(results().textContent,/Diamond studStud/);
  await click("Browse");
  await act(async()=>document.querySelector('[aria-label="Remove from favourites"]').click());
  await search("missing style");
  assert.ok(document.querySelector('[data-guide="trim-place"]').disabled);
  await search("wood button");
  await click("Wood button");
  assert.equal(document.querySelector('[aria-label="Accessory style"]').value,"btn-wood");
  await click("Favourites");
  await click("Pointed pump");
  await click("Mirror");
  await apply();
  const saved=JSON.parse(JSON.stringify(inserted.settings));
  const mirrored=preview();
  await act(()=>root.render(h(Accessories,{key:"edit",initial:{accessory:saved},onClose(){},
    onInsert(file,region,settings){inserted={file,region,settings};}})));
  assert.equal(preview(),mirrored);
  await click("Mirror");
  assert.equal(preview(),before);
  await apply();
  assert.deepEqual(inserted.settings,{...saved,mirror:false});
  for(const [owner,count] of [["creator:8",1],["designer:8",0]]){
    await act(async()=>root.render(h(Accessories,{key:owner,owner,onClose(){}})));
    await click("Favourites");
    assert.equal(results().querySelectorAll("button").length,count);
  }
  let commits=0;
  const trimProps={onClose(){},onInsert(file,region,settings,size,position,trimKey,recipe){
    commits++;
    inserted={file,region,settings,trimKey,recipe};
  }};
  for(const recipe of [
    {version:1,id:"cord-satin",color:"#ee5533",weight:1.15,count:8,hardware:"#113355",spacing:1.45,laceBend:.4},
    {version:1,id:"stud-star",color:"#bfc7d1",studFinish:"Silver",studAccent:"#33ccff",align:true,
      count:9,mode:"curve",gap:105,studSize:46,sweep:135}
  ]){
    await act(()=>root.render(h(Accessories,{...trimProps,key:recipe.id,initial:{recipe}})));
    const original=preview();
    assert.equal(document.querySelector('[data-guide="trim-place"]').textContent,"Apply changes");
    assert.ok(!document.querySelector('[aria-label="Place on"]'));
    const target=document.querySelector('[aria-label="Trim preview"]');
    target.setPointerCapture=()=>{};
    const send=(type,x,y)=>act(()=>target.dispatchEvent(Object.assign(new Event(type,{bubbles:true}),
      {pointerId:42,isPrimary:true,button:0,clientX:x,clientY:y,pointerType:"touch"})));
    await send("pointerdown",50,50);
    await send("pointermove",25,80);
    assert.notEqual(preview(),original);
    await send("pointercancel",25,80);
    assert.equal(preview(),original);
    const previous=commits;
    await act(async()=>{
      const submit=document.querySelector('[data-guide="trim-place"]');
      submit.click();submit.click();
      for(let i=0;i<100&&commits===previous;i++)await new Promise(resolve=>setTimeout(resolve,10));
    });
    assert.equal(commits,previous+1);
    assert.deepEqual(inserted.recipe,recipe);
    const layer={id:"detail",source:original,trimRecipe:recipe,rotation:20,scale:.5};
    const panel=mod.exports.normalizeRegionArtworkStack(JSON.parse(JSON.stringify({logos:[layer]})));
    assert.deepEqual(panel.logos[0].trimRecipe,recipe);
    assert.equal(panel.logos[0].rotation,20);
    let selected;
    await act(()=>root.render(h(Accessories,{key:"panel-"+recipe.id,regions:[{id:"front",label:"Front"}],
      garment:{metadata:{clothingArtworkLayers:{front:panel}}},onClose(){},
      onEditPanel:(region,logo)=>{selected={region,logo};}})));
    await click("1. Front");
    assert.equal(selected.region,"front");
    await act(()=>root.render(h(Accessories,{...trimProps,key:"restore-"+recipe.id,initial:{recipe:selected.logo.trimRecipe}})));
    assert.equal(preview(),original);
    const handle=document.querySelector('[aria-label="Curve handle"]');
    await act(()=>{
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(handle,"-60");
      handle.dispatchEvent(new Event("input",{bubbles:true}));
    });
    assert.notEqual(preview(),original);
    await apply();
    assert.equal(inserted.recipe.laceBend??inserted.recipe.sweep,recipe.mode?-60:-.6);
  }
  for(const id of ["button",...mod.exports.styles.Button.map(style=>style.id)]){
    const recipe={version:1,id,color:"#223344",count:3,gap:100,holes:2,diameter:60,metal:true,rim:"#ffdd99",thread:"#ddeeff",colors:[]};
    await act(()=>root.render(h(Accessories,{...trimProps,key:id,initial:{recipe}})));
    const before=preview();
    await act(()=>{const el=document.querySelector('[aria-label="Button colour target"]');el.value="2";el.dispatchEvent(new Event("change",{bubbles:true}));});
    const color=document.querySelector('input[type=color]');
    await act(()=>{
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(color,"#fc1234");
      color.dispatchEvent(new Event("input",{bubbles:true}));
    });
    assert.notEqual(preview(),before);
    const after=preview();
    inserted=null;
    await act(async()=>{
      document.querySelector('[data-guide="trim-place"]').click();
      for(let i=0;i<100&&!inserted;i++)await new Promise(resolve=>setTimeout(resolve,10));
    });
    assert.deepEqual(inserted.recipe.colors,[null,"#fc1234",null]);
    assert.equal(inserted.recipe.color,recipe.color);
    await act(()=>root.render(h(Accessories,{...trimProps,key:id+"again",initial:{recipe:inserted.recipe}})));
    assert.equal(preview(),after);
  }
  const oldImage=global.Image;
  global.Image=class extends require("canvas").Image {async decode(){}};
  let tint;
  const legacy={src:preview(),metadata:{trimKey:"Button/btn-gold"}};
  await act(async()=>root.render(h(Accessories,{key:"legacy",initial:{tintButtons:true,target:legacy},onClose(){},onTint:(...args)=>{tint=args;}})));
  await click("Apply changes");
  assert.notEqual(tint[0],legacy.src);
  assert.equal(tint[2],legacy.src);
  await click("Restore");
  assert.equal(tint[0],legacy.src);
  global.Image=oldImage;
  const upload={id:"fabric-test",name:"My red silk",src:"data:image/png;base64,AA=="};
  let custom;
  await act(async()=>root.render(h(Brushes,{owner:"creator:8",fabrics:[upload],initial:{id:"linen",name:"Linen",color:"#ff0000"},
    onApply:(_,fabric)=>{custom=fabric;},onClose(){}})));
  await act(async()=>document.querySelector('[aria-label="Add fabric to favourites"]').click());
  await click("My Fabrics");
  await click("My red silk");
  await click("Use brush");
  assert.equal(custom,upload);
  for(const [owner,count] of [["creator:8",1],["designer:8",0]]){
    await act(async()=>root.render(h(mod.exports.FabricPicker,{key:owner,owner,onChoose(){}})));
    await click("Favourites");
    assert.equal(document.querySelectorAll('img[loading="lazy"]').length,count);
    assert.equal(document.querySelectorAll("canvas").length,0);
    if(count){
      await act(async()=>document.querySelector("img").dispatchEvent(new Event("error")));
      assert.equal(document.querySelectorAll("canvas").length,1);
    }
  }
  let batch;
  await act(async()=>root.render(h(mod.exports.PanelFabric,{owner:"creator:8",regions:["front","back"],
    setBusy(){},onApply(...args){batch=args;return true;}})));
  await click("Choose fabric");
  await click("Favourites");
  await click("Linen");
  await click("Apply fabric to 2 panels");
  const [ids,kind,{tile,panels}]=batch;
  assert.deepEqual(ids,["front","back"]);
  assert.equal(kind,"pattern");
  assert.match(tile,/^data:image\/png;base64,/);
  assert.equal(panels.front.fabric.id,"linen");
  assert.deepEqual(panels.front,panels.back);
  const fabric={...panels.front.fabric,finish:{shine:24,gap:11,accent:"#123456",privateField:"ignore"}};
  const stack=mod.exports.normalizeRegionArtworkStack({pattern:{...panels.front,source:tile,fabric,rotation:35,opacity:0.6}});
  assert.equal(stack.pattern.fabric.finish.privateField,undefined);
  assert.equal(stack.pattern.fabric.finish.shine,24);
  const back=mod.exports.normalizeRegionArtworkStack(JSON.parse(JSON.stringify(stack)));
  back.pattern.rotation=90;
  const hidden={pattern:{...stack.pattern,hidden:true}};
  const obj={layerId:"a",metadata:{clothingArtworkLayers:{front:stack,back,hidden}}};
  const pack=mod.exports.editorMaterials({obj},[{id:"a"}]);
  assert.deepEqual(Object.values(pack.images),[tile]);
  assert.equal(pack.pages[0].fabric.name,"Linen");
  assert.equal(pack.pages[0].fabric.placement,"front, back");
  assert.match(pack.pages[0].note,/front.*shine 24%.*angle 35°.*opacity 60%\nback.*angle 90°/);
  assert.ok(pack.pages[1].colours.some(c=>c.hex==="#123456"));
  await act(async()=>root.render(h(mod.exports.PanelFabric,{owner:"creator:8",uploads:[upload],regions:["front"],
    setBusy(){},onApply(...args){batch=args;return true;}})));
  await click("My Fabrics");
  assert.ok(document.querySelector("img").src===upload.src);
  const customFabric={id:upload.id,name:upload.name};
  const panel=mod.exports.normalizeRegionArtworkStack({pattern:{source:upload.src,fabric:customFabric}});
  assert.deepEqual(panel.pattern.fabric,customFabric);
  const mask={layers:[{settings:{tile:upload.src,fabric:customFabric,opacity:77,scale:11}}]};
  const materials=mod.exports.editorMaterials({obj:{layerId:"a",metadata:{fabricMask:mask,clothingArtworkLayers:{front:panel}}}},[{id:"a"}]);
  assert.equal(materials.pages[0].fabric.name,upload.name);
  assert.equal(materials.pages[0].fabric.placement,"front, Image mask");
  global.DOMParser=window.DOMParser;
  window.SVGElement.prototype.getTotalLength=()=>160;
  window.SVGElement.prototype.getPointAtLength=x=>({x,y:x/2});
  await act(async()=>root.render(h(Accessories,{initial:{id:"ruffle-double",size:24,straight:true},
    garment:{width:840,height:540},template:mod.exports.CLOTHING_TEMPLATES[0],onClose(){},
    onStudPath:(brush,edge)=>{studPath={brush,edge};}})));
  await click("Follow edge");
  assert.ok(document.querySelector('[aria-label="Garment edge"]').options.length);
  await click("Apply along edge");
  assert.ok(studPath.edge.d);
  assert.equal(studPath.brush.ruffle.path,"edge");
  delete global.DOMParser;
  assert.match(materials.pages[0].note,/Image mask.*repeat 11%.*opacity 77%/);
  assert.deepEqual(errors,[]);
});

test("placed illustration accessories retain their colours and position across undo and compact reload",async()=>{
  const result=await build({stdin:{contents:`
    export {createImageObject} from "./src/pages/sketches/tools/ImageTool";
    export {useFashionEditorStore as store} from "./src/pages/sketches/useFashionEditorStore";
  `,resolveDir:path.resolve(__dirname,"..")},bundle:true,format:"cjs",platform:"node",
    write:false,packages:"external",jsx:"automatic",define:{"import.meta.env":"{}","import.meta.glob":"Object"}});
  const mod={};
  new Function("module","require",result.outputFiles[0].text)(mod,require);
  const {store,createImageObject}=mod.exports;
  const state=store.getState;
  state().loadProject({layers:[{id:"art",objectIds:[]}],objects:[]});
  const settings={id:"pump",colour:"#bb1133",accent:"#bbbbcc",mirror:true};
  const obj=createImageObject({id:"shoe",layerId:"art",bounds:{x:23,y:42,width:86,height:60},
    asset:{dataUrl:"data:image/png;base64,AAAA",illustrationAccessory:settings}});
  state().addObject(obj);
  const trim=createImageObject({id:"trim",layerId:"art",bounds:{x:0,y:0,width:30,height:45},
    asset:{dataUrl:"data:image/png;base64,AAAA",trimKey:"Button/btn-wood"}});
  assert.equal(trim.metadata.trimKey,"Button/btn-wood");
  state().undo();
  assert.ok(!state().objects.shoe);
  state().redo();
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  const fabric={id:"fabric-123",name:"Stripe",src:require("canvas").createCanvas(4,4).toDataURL()};
  state().addFabricBrush(fabric);
  const ruffleRecipe={version:1,id:"ruffle-double",size:52,spacing:.8,ruffle:{path:"edge",from:12,to:85,offset:25,bend:-42,tiers:3,wave:15,fabricId:fabric.id,scale:125,angle:32,finish:"satin"}};
  const frill=createImageObject({id:"frill",layerId:"art",bounds:{x:0,y:0,width:80,height:40},
    asset:{dataUrl:"data:image/png;base64,AAAA",trimKey:"Ruffle/ruffle-double",trimRecipe:ruffleRecipe}});
  state().addObject(frill);
  state().addObject({id:"fold",layerId:"art",type:"brush",flatPoints:[0,0,100,20],fashion:ruffleRecipe,strokeWidth:52});
  state().undo();
  assert.ok(!state().objects.fold);
  state().undo();
  assert.ok(!state().objects.frill);
  state().redo();
  state().redo();
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  assert.deepEqual(state().objects.frill.metadata.trimRecipe,ruffleRecipe);
  assert.deepEqual(state().objects.fold.fashion,ruffleRecipe);
  assert.deepEqual(state().document.fabricBrushes,[fabric]);
  const shoe=state().objects.shoe;
  assert.deepEqual(shoe.metadata.illustrationAccessory,settings);
  assert.equal(shoe.x,23);
  assert.equal(shoe.width,86);
  const recipe={version:1,id:"cord-belt",count:8,weight:1,spacing:1,laceBend:.4,color:"#72432d",hardware:"#be975d"};
  const belt=createImageObject({id:"belt",layerId:"art",bounds:{x:30,y:25,width:200,height:35},
    asset:{dataUrl:"data:image/png;base64,AAAA",trimKey:"Lacing/cord-belt",trimRecipe:recipe}});
  state().addObject(belt);
  state().updateObject("belt",{metadata:{...belt.metadata,trimRecipe:{...recipe,laceBend:-.7}}});
  state().undo();
  assert.deepEqual(state().objects.belt.metadata.trimRecipe,recipe);
  state().redo();
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  assert.deepEqual(state().objects.belt.metadata.trimRecipe,{...recipe,laceBend:-.7});
  assert.equal(state().objects.belt.x,30);
  assert.equal(state().objects.belt.width,200);
  const fitted={...settings,footwear:true,finish:"suede",pose:"Runway",side:"pair",
    widthPct:104,lengthPct:92,heelMm:61,yaw:42,tilt:9};
  const bounds={x:48,y:52,width:129,height:90};
  state().updateObject("shoe",{...bounds,metadata:{illustrationAccessory:fitted}},"Edit accessory");
  state().undo();
  assert.equal(state().objects.shoe.x,23);
  assert.equal(state().objects.shoe.width,86);
  assert.deepEqual(state().objects.shoe.metadata.illustrationAccessory,settings);
  state().redo();
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  assert.deepEqual(state().objects.shoe.metadata.illustrationAccessory,fitted);
  for(const [key,value] of Object.entries(bounds))assert.equal(state().objects.shoe[key],value);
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
  function Panel({initial}){
    api=mod.exports.useHardware("shirt",true,data,next=>{data=next;saves++;},{current:{consumeClick:()=>true}},initial);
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
  const initial={kind:"accessory",style:"pump",colour:"#b62c31",accent:"#ffeedd",mirror:false,angle:0,
    size:1,path:[],panel:"front",panelLabel:"Front"};
  await act(()=>root.render(h(Panel,{key:"pin",initial})));
  await act(()=>api.onPick({...a,region:"back"}));
  assert.equal(data.length,1);
  assert.match(document.querySelector('[role="status"]').textContent,/Front/);
  await act(()=>api.onPick(a));
  assert.equal(data.length,2);
  assert.equal(data[1].style,"pump");
  assert.equal(data[1].panel,undefined);
  await click("Mirror");
  assert.equal(data[1].mirror,true);
  await click("Move");
  await act(()=>api.onPick(b));
  assert.deepEqual(data[1].path,[b]);
  await click("Remove");
  assert.equal(data.length,1);
  assert.deepEqual(errors,[]);
});
