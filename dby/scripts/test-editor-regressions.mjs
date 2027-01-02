import test from "node:test";
import { studLayout, studBrushes, paintStudRow } from "../src/pages/sketches/editor/decorativeStuds.js";
import { canCommitTrim } from "../src/pages/sketches/editor/trimRecipe.js";
import { repeatAlong, fashionPath, fashionBrushes, paintFashion } from "../src/pages/sketches/brushes/StampBrush.js";
import { createBrushSettingsFromPreset } from "../src/pages/sketches/brushes/BrushPresets.js";
import { textileTile, textiles, fabricFamilies, isSheer, repeatSize } from "../src/pages/sketches/brushes/TextileBrush.js";
import { drawFabric, drawFabricLayers } from "../src/pages/sketches/editor/imageFabric.js";
import { useFashionEditorStore } from "../src/pages/sketches/useFashionEditorStore.js";
import assert from "node:assert/strict";
import { newPack, campaignPrompt, viewForm } from "../src/pages/Creator/studioDesign.js";

test("delayed trim saves reject changed, deselected, locked or hidden targets",()=>{
  const target={id:"belt",layerId:"waist"};
  const state={layers:[{id:"waist"}],objects:{belt:target},selectedObjectIds:["belt"]};
  assert.ok(canCommitTrim(state,target));
  for(const changes of [{objects:{belt:{...target}}},{selectedObjectIds:[]},{layers:[]},
    {layers:[{id:"waist",locked:true}]},{layers:[{id:"waist",visible:false}]}]){
    assert.equal(canCommitTrim({...state,...changes},target),false);
  }
});

test("large trim previews are bounded without downsampling placed artwork",async()=>{
  const {createCanvas}=await import("canvas");
  const opts={stud:{id:"star"},finish:"Silver",colour:"#bfc7d1",count:14,spacing:144,mode:"circle"};
  const preview=createCanvas(1,1),output=createCanvas(1,1);
  paintStudRow(preview,{...opts,maxEdge:600});
  paintStudRow(output,opts);
  assert.ok(Math.max(preview.width,preview.height)<=600);
  assert.ok(output.width>preview.width*2);
});

test("garment laces render distinct editable paths and keep hardware and cord settings",async()=>{
  const {createCanvas}=await import("canvas");
  const laces=fashionBrushes.filter(b=>b.id.startsWith("cord-"));
  assert.equal(laces.length,15);
  const render=(settings,path=[60,40,70,90,110,135,115,200])=>{
    const canvas=createCanvas(180,250);
    paintFashion(canvas.getContext("2d"),path,settings);
    return canvas.toDataURL();
  };
  assert.equal(new Set(laces.map(lace=>render(lace))).size,15);
  for(const lace of laces){
    const settings={...lace,weight:1.25,hardware:"#cc0000",spacing:1.45};
    const image=render(settings);
    assert.equal(render(JSON.parse(JSON.stringify(settings))),image);
    assert.equal(render({...settings,reverse:true}),render(settings,[115,200,110,135,70,90,60,40]));
    for(const key of ["weight","hardware","spacing"]){
      assert.notEqual(image,render({...settings,[key]:lace[key]}),lace.id+" "+key);
    }
  }
});

test("stud bends and rings preserve spacing including the closing gap",()=>{
  for(const count of [3,6,14]){
    for(const [mode,bend] of [["curve",-170],["curve",0],["curve",170],["circle",360]]){
      const row=studLayout(count,72,mode,bend);
      assert.equal(row.length,count);
      if(mode==="circle")row.push(row[0]);
      for(let i=1;i<row.length;i++){
        const [x,y]=row[i-1];
        assert.ok(Math.abs(Math.hypot(row[i][0]-x,row[i][1]-y)-72)<1e-6);
      }
      if(!bend)assert.deepEqual(row,studLayout(count,72));
    }
  }
});

test("freehand studs retain their appearance across sampling rates and saved settings",async()=>{
  const {createCanvas}=await import("canvas");
  const brush=studBrushes.find(b=>b.id==="stud-star");
  const render=(path,settings)=>{
    const canvas=createCanvas(240,70);
    paintFashion(canvas.getContext("2d"),path,settings);
    return canvas.toDataURL();
  };
  const line=[20,35,220,35];
  const expected=render(line,brush);
  assert.notEqual(expected,createCanvas(240,70).toDataURL());
  assert.equal(expected,render([20,35,55,35,68,35,180,35,220,35],JSON.parse(JSON.stringify(brush))));
});

test("fabric finishes are independent, bounded, transparent and reversible",async()=>{
  const {createCanvas}=await import("canvas");
  const canvas=createCanvas(2,2);
  const tile=finish=>textileTile("weave-dhaka","#733355",canvas,finish);
  const original=tile().toDataURL();
  const variants=[null,{accent:"#1188bb"},{shine:65},{density:30},{gap:25}];
  assert.equal(new Set(variants.map(value=>tile(value).toDataURL())).size,5);
  assert.equal(tile({accent:"invalid",shine:-2,density:Infinity}).toDataURL(),original);
  assert.equal(tile({gap:500}),tile({gap:50}));
  const open=textileTile("lace","#ffbb22",canvas,{shine:75,gap:10,density:45});
  assert.equal(open.getContext("2d").getImageData(0,0,1,1).data[3],0);
  assert.equal(tile().toDataURL(),original);
});

test("157 unique fabric repeats retain legacy sizes and transparency across cache eviction",async()=>{
  const {createCanvas}=await import("canvas");
  const {createHash}=await import("node:crypto");
  assert.equal(textiles.length,157);
  assert.equal(new Set(fashionBrushes.map(item=>item.id)).size,fashionBrushes.length);
  assert.deepEqual(fabricFamilies.map(f=>textiles.filter(t=>t.family===f).length),
    [12,10,8,10,10,12,8,10,12,10,10,12,15,10,8]);
  assert.deepEqual(["lace","vine","denim","beetle"].map(repeatSize),[112,156,92,92]);
  const canvas=createCanvas(1,1);
  const hash=id=>{
    const tile=textileTile(id,"#795566",canvas);
    const pixels=tile.getContext("2d").getImageData(0,0,192,192).data;
    assert.equal(pixels.some((v,i)=>i%4===3&&v<255),isSheer(id),id);
    return createHash("sha256").update(pixels).digest("hex");
  };
  const hashes=textiles.map(t=>hash(t.id));
  assert.equal(new Set(hashes).size,157);
  assert.equal(hash("weave-muslin"),hashes[textiles.findIndex(t=>t.id==="weave-muslin")]);
});

test("workspace keeps front and rear roles, carries fabric and leaves sizes unguessed",()=>{
  const front=new Blob(["front"],{type:"image/png"}),rear=new File(["back"],"back.jpg",{type:"image/jpeg"});
  const data=viewForm(front,rear,"  plain rear  ","demo");
  assert.equal(data.get("source_image").name,"front.png");
  assert.equal(data.get("context_image").name,"back.jpg");
  assert.equal(data.get("subject_type"),"packshot");
  assert.equal(data.get("instruction"),"plain rear");
  assert.equal(data.get("request_key"),"demo");
  const pack=newPack("denim");
  assert.equal(pack.materials[0][1],"denim");
  assert.ok(pack.measurements.every(row=>row.slice(1).every(value=>value==="")));
  assert.equal(newPack("as-drawn").materials[0][1],"");
  const prompt=campaignPrompt("Instant film","Walking","Warm afternoon");
  assert.match(prompt,/instant-film border/);
  assert.match(prompt,/walking toward camera/);
  assert.match(prompt,/Warm afternoon/);
  assert.ok(prompt.length+350<1000);
});
import { liquify, mockupPainter } from "../src/pages/sketches/editor/mockupPaint.js";
import { pickArea } from "../src/pages/sketches/editor/paintSelection.js";
import { waistSeam,refineEdges,removeFootwear } from "../src/pages/sketches/editor/outfitSelection.js";
import { padPanel } from "../src/pages/sketches/editor/studioPanels.js";

test("panel texture padding keeps clear pixels inside a panel and excludes neighbours",()=>{
  const data=new Uint8ClampedArray([99,25,0,65,99].flatMap(x=>[x,0,0,x]));
  const mask=new Uint8ClampedArray([0,255,255,255,0].flatMap(a=>[0,0,0,a]));
  padPanel(data,mask,5,1);
  assert.deepEqual([...data.filter((_,i)=>i%4===3)],[25,25,0,65,65]);
});

test("small detached footwear is excluded while two separated garments remain",()=>{
  const mask=new Uint8ClampedArray(40*100*4);
  mask.fill(255,40*10*4,40*30*4);mask.fill(255,40*35*4,40*80*4);
  mask.fill(255,40*95*4,40*96*4);
  removeFootwear(mask,40,100);
  assert.equal(mask[40*95*4+3],0);
  for(const y of [14,50])assert.equal(mask[40*y*4+3],255);
});
import { cleanGarmentRegionStack,summarizeGarmentArtwork } from "../src/pages/sketches/editor/GarmentArtworkCleanup.js";

test("automatic separation follows a curved hem and leaves a single fabric intact",()=>{
  const w=80,h=128;
  const mask=new Uint8ClampedArray(w*h*4).fill(255);
  const rgb=new Uint8ClampedArray(w*h*4).fill(36);
  assert.equal(waistSeam(rgb,mask,w,h),null);
  const hem=x=>40+Math.round(Math.sin(x/12)*4);
  for(let x=0;x<w;x++)for(let y=hem(x);y<h;y++)rgb.fill(214,4*(y*w+x),4*(y*w+x+1));
  const seam=waistSeam(rgb,mask,w,h);
  assert.ok(seam.every((value,x)=>Math.abs(value-hem(x))<=1));
  const edge=(40*w+1)*4+3;
  mask[edge]=120;
  refineEdges(rgb,mask,w,h);
  assert.ok(mask[edge]>200);
});

test("clearing logos preserves studio paint and resetting the garment removes it",()=>{
  const studio={id:"studio-cuff",source:"data:image/png;base64,AAAA"};
  const stack={studio,logos:[{...studio,id:"print"}],texts:[]};
  assert.equal(summarizeGarmentArtwork(stack).total,2);
  const cleared=cleanGarmentRegionStack(stack,"clear-logos");
  assert.deepEqual(cleared.stack.studio,studio);
  assert.equal(cleanGarmentRegionStack(cleared.stack,"reset-garment").stack.studio,null);
  assert.equal(stack.studio,studio);
});

test("a clothing pick stays on connected colours and respects excluded skin",()=>{
  const source={width:6,height:1,data:new Uint8ClampedArray([40,48,46,45,170,46].flatMap(x=>[x,x,x,255]))};
  const mask={data:new Uint8ClampedArray(24).fill(255)};
  mask.data[11]=0;
  assert.equal(pickArea(source,mask,2,0,20),false);
  assert.ok(pickArea(source,mask,0,0,20));
  assert.deepEqual([...mask.data.filter((_,i)=>i%4===3)],[255,255,0,0,0,0]);
});

test("Liquify affects only the footprint and Restore recovers the original paint", async () => {
  const {createCanvas}=await import("canvas");
  const ctx=createCanvas(80,80).getContext("2d");
  ctx.fillStyle="#ff6020";
  ctx.fillRect(0,0,39,80);
  const original=ctx.getImageData(0,0,80,80);
  for(const mode of ["Push","Twirl","Expand","Pinch","Smooth"]){
    ctx.putImageData(original,0,0);
    liquify(ctx,mode,40,40,8,0,24,1,original);
    assert.notDeepEqual(ctx.getImageData(0,0,80,80).data,original.data,mode);
    assert.deepEqual([...ctx.getImageData(5,5,1,1).data],[255,96,32,255]);
    if(mode==="Push")assert.equal(ctx.getImageData(40,40,1,1).data[3],255);
    liquify(ctx,"Restore",40,40,0,0,24,1,original);
    assert.equal(ctx.getImageData(40,40,1,1).data[3],0);
  }
});

test("Mockup paint respects transparency, comparison and undo/redo", async () => {
  const {createCanvas}=await import("canvas");
  const previous=globalThis.document;
  try{
    globalThis.document={createElement:()=>createCanvas(1,1)};
    const blank=createCanvas(80,80),out=createCanvas(1,1);
    blank.naturalWidth=blank.naturalHeight=80;
    blank.getContext("2d").fillStyle="#c0c0c0";
    blank.getContext("2d").fillRect(10,10,60,60);
    const studio=mockupPainter(out,blank,"hoodie");
    const opt={tool:"Fill",color:"#ff0000",size:6,opacity:100,texture:100,detect:true};
    const pixel=x=>[...out.getContext("2d").getImageData(x,40,1,1).data];
    studio.begin();studio.paint(opt);studio.render(opt);
    assert.equal(pixel(0)[3],0);
    const red=pixel(40);
    const brush={...opt,tool:"Brush",color:"#0000ff",size:12};
    studio.begin();
    const rect=studio.paint(brush,{x:20,y:20},{x:60,y:20},[{x:40,y:40}]);
    studio.render(brush,false,rect);
    assert.ok(pixel(40)[2]>250 && pixel(40)[0]<3);
    studio.history(true);studio.render(opt);
    assert.deepEqual(pixel(40),red);
    assert.ok(red[0]>250 && red[1]<3);
    studio.render(opt,true);
    assert.deepEqual(pixel(40),[192,192,192,255]);
    studio.history(true);studio.render(opt);
    assert.deepEqual(pixel(40),[192,192,192,255]);
    studio.history(false);studio.render(opt);
    assert.deepEqual(pixel(40),red);
    studio.layer("add");studio.setArea("Empty");
    studio.begin(false,"area");
    studio.paint({...opt,masking:true,tool:"Add",size:20},{x:40,y:40},{x:45,y:40});
    studio.begin();studio.paint({...opt,color:"#0000ff"});studio.render(opt);
    const blue=pixel(40);
    assert.ok(blue[2]>250 && blue[0]<3);
    assert.deepEqual(pixel(22),red);
    studio.layer("toggle");studio.render(opt);
    assert.deepEqual(pixel(40),red);
    studio.history(true);studio.render(opt);
    assert.deepEqual(pixel(40),blue);
    const {loadImage}=await import("canvas");
    const layers=await Promise.all(studio.serialize().map(async layer=>({...layer,
      paint:await loadImage(layer.paint),selection:await loadImage(layer.selection)})));
    const reopened=mockupPainter(out,blank,"hoodie",{layers});
    reopened.render(opt);
    assert.deepEqual(pixel(40),blue);
    assert.deepEqual(pixel(22),red);
  }finally{
    if(previous===undefined)delete globalThis.document;
    else globalThis.document=previous;
  }
});

test("fashion repeats follow arc length, rotate at corners and handle a tap", async () => {
  const {createCanvas} = await import("canvas");
  const samples = [];
  repeatAlong([0,0,1,0,1,0,9,0,20,0,20,20],10,(x,y,a)=>samples.push([x,y,a]));
  assert.deepEqual(samples.map(([x,y])=>[x,y]),[[0,0],[10,0],[20,0],[20,10],[20,20]]);
  assert.equal(samples[3][2], Math.PI/2);
  assert.deepEqual(fashionPath([0,2,5,3,8,0],true),[0,2,8,0]);
  const ctx = createCanvas(240,100).getContext("2d");
  for (const preset of fashionBrushes) {
    for (const points of [[50,50],[30,40,90,60,200,30]]) {
      ctx.clearRect(0,0,240,100);
      paintFashion(ctx,points,preset);
      const painted=ctx.getImageData(0,0,240,100).data.some(n=>n);
      assert.equal(painted,!["smudge","blur"].includes(preset.id),preset.id);
    }
  }
});

test("fabric angle rotates the repeat without moving the brush footprint", async () => {
  const {createCanvas}=await import("canvas");
  function draw(fabricAngle) {
    const ctx=createCanvas(270,160).getContext("2d");
    paintFashion(ctx,[40,70,200,70],{...textiles.find(t=>t.id==="tweed"),size:58,fabricAngle});
    return ctx.getImageData(0,0,270,160).data;
  }
  const aligned=draw(0),rotated=draw(45);
  assert.notDeepEqual(aligned,rotated);
  assert.deepEqual(rotated,draw(45));
  for(let i=3;i<aligned.length;i+=4) assert.equal(aligned[i]>127,rotated[i]>127);
});

test("uploaded fabric retains colour, transparency, aspect and repeat alignment", async () => {
  const {createCanvas,loadImage} = await import("canvas");
  const {makeFabricTile,validFabric} = await import("../src/pages/sketches/brushes/CustomFabric.js");
  const cloth = createCanvas(800,400);
  const ink = cloth.getContext("2d");
  ink.fillStyle="#cc3300";
  ink.fillRect(0,0,400,400);
  const src = makeFabricTile(cloth,createCanvas(1,1));
  const tile = await loadImage(src);
  assert.deepEqual([tile.width,tile.height],[256,128]);
  assert.ok(validFabric({id:"fabric-test",name:"Print",src}));
  assert.ok(!validFabric({id:"fabric-test",name:"Print",src:"https://example.com/photo.jpg"}));
  assert.throws(()=>makeFabricTile(createCanvas(10,10),createCanvas(1,1)));
  const ctx = createCanvas(300,120).getContext("2d");
  const brush = {id:"fabric-test",size:30,spacing:1,tile};
  paintFashion(ctx,[10,25,280,25],brush);
  paintFashion(ctx,[72,60,280,60],brush);
  paintFashion(ctx,[10,95,280,95],{...brush,spacing:2});
  const pixel = (x,y)=>Array.from(ctx.getImageData(x,y,1,1).data);
  assert.deepEqual(pixel(20,25),[204,51,0,255]);
  assert.equal(pixel(65,25)[3],0);
  assert.deepEqual(pixel(112,60),pixel(20,25));
  assert.deepEqual(pixel(65,95),pixel(20,25));
  assert.equal(pixel(20,2)[3],0);
});

test("large denim taps and short strokes keep their painted diameter across zoom levels", async () => {
  const {createCanvas} = await import("canvas");
  const original = globalThis.document;
  globalThis.document = {createElement:()=>createCanvas(1,1)};
  try {
    const denim = textiles.find(item=>item.id==="denim");
    for (const zoom of [.25,1,2]) {
      for (const points of [[180,180],[180,180,210,180]]) {
        const ctx = createCanvas(400*zoom,360*zoom).getContext("2d");
        ctx.scale(zoom,zoom);
        paintFashion(ctx,points,{...denim,size:300});
        const alpha = x=>ctx.getImageData(Math.floor(x*zoom),180*zoom,1,1).data[3];
        assert.equal(alpha(22),0);
        for (let x=36; x<=points.at(-2)+144; x+=4) assert.ok(alpha(x)>0, `gap at ${x}, zoom ${zoom}`);
        assert.equal(alpha(points.at(-2)+158),0);
      }
    }
  } finally {
    if(original===undefined) delete globalThis.document;
    else globalThis.document=original;
  }
});

test("image masks erase independently and respect stacking, visibility and original alpha",async()=>{
  const {createCanvas}=await import("canvas");
  const original=globalThis.document;
  globalThis.document={createElement:()=>createCanvas(1,1)};
  try {
    const base=createCanvas(100,100),out=createCanvas(100,100);
    base.getContext("2d").fillRect(5,5,90,90);
    const red={marks:[{type:"all"}],settings:{colour:"#ff0000",opacity:100}};
    const blue={marks:[{type:"all"},{type:"erase",size:.3,points:[[.5,.5]]}],settings:{colour:"#0000ff",opacity:100}};
    const pixel=x=>[...out.getContext("2d").getImageData(x,50,1,1).data];
    drawFabricLayers(out,base,[red,blue]);
    assert.deepEqual(pixel(1),[0,0,0,0]);
    assert.deepEqual(pixel(50),[255,0,0,255]);
    assert.deepEqual(pixel(20),[0,0,255,255]);
    drawFabricLayers(out,base,[blue,red]);
    assert.deepEqual(pixel(20),[255,0,0,255]);
    drawFabricLayers(out,base,[blue,{...red,hidden:true}]);
    assert.deepEqual(pixel(20),[0,0,255,255]);
    drawFabricLayers(out,base,[]);
    assert.deepEqual(pixel(20),[0,0,0,255]);
  } finally {
    if(original===undefined)delete globalThis.document;
    else globalThis.document=original;
  }
});

test("fabric repeats, lace openings and sheer mesh survive masked image export", async () => {
  const {createCanvas,DOMMatrix} = await import("canvas");
  const image=createCanvas(192,192), out=createCanvas(192,192);
  const base=image.getContext("2d");
  base.fillStyle="#225544";
  base.fillRect(0,0,192,192);
  const ctx=out.getContext("2d");
  const original=globalThis.document, matrix=globalThis.DOMMatrix;
  globalThis.document={createElement:()=>createCanvas(1,1)};
  globalThis.DOMMatrix=DOMMatrix;
  try {
    for(const item of textiles) {
      const tile=textileTile(item.id,item.color,out);
      const open=["lace","veil","mesh","tulle","rosette","vine","bridal","glitter","crystal","sequin","pearl-net",
        "weave-crochet","weave-pointelle","weave-devore","weave-perf","weave-fishnet"].includes(item.id)
        ||["Embroidery","Jewels","Lace"].includes(item.family);
      const pixels=tile.getContext("2d").getImageData(0,0,192,192).data;
      assert.equal(pixels.some((n,i)=>i%4===3 && n===0),open,item.id);
      if(["organza","chiffon","gossamer"].includes(item.id)) {
        assert.ok(pixels.every((v,i)=>i%4!==3 || (v>0 && v<255)),item.id);
      }
      const settings={tile,opacity:100,shade:false,scale:100,angle:0,x:0,y:0};
      drawFabric(out,image,[{type:"outline",points:[[0,0],[.5,0],[.5,1],[0,1]]}],settings);
      assert.deepEqual(ctx.getImageData(97,0,95,192).data,base.getImageData(97,0,95,192).data);
      const inside=ctx.getImageData(0,0,95,192).data;
      assert.ok(inside.some((v,i)=>i%4===0 && v!==34),item.id);
      if(open) assert.ok(inside.some((v,i)=>i%4===0 && v===34),item.id);
      const shaded={...settings,shade:true,fabric:item};
      drawFabric(out,image,[{type:"all"}],shaded,true);
      if(item.id==="lace") {
        const lace=ctx.getImageData(0,0,192,192).data;
        assert.ok(lace.some((v,i)=>i%4===0 && v>160),"light threads remain visible over dark fabric");
        assert.ok(lace.some((v,i)=>i%4===0 && v===34),"lace gaps retain the original colour");
      }
      drawFabric(out,image,[],shaded,true);
      assert.deepEqual(ctx.getImageData(0,0,192,192).data,base.getImageData(0,0,192,192).data);
    }
  } finally {
    if(original===undefined) delete globalThis.document; else globalThis.document=original;
    if(matrix===undefined) delete globalThis.DOMMatrix; else globalThis.DOMMatrix=matrix;
  }
});

test("smudge carries existing colour, blur softens edges and neither leaks outside a stroke",async()=>{
  const {createCanvas}=await import("canvas");
  for(const zoom of [.5,1,2]) for(const id of ["smudge","blur"]) {
    const ctx=createCanvas(240*zoom,120*zoom).getContext("2d");
    ctx.scale(zoom,zoom);
    ctx.translate(10,5);
    ctx.fillStyle="#ff0000";ctx.fillRect(0,0,100,100);
    ctx.fillStyle="#0000ff";ctx.fillRect(100,0,100,100);
    const pixel=(x,y)=>ctx.getImageData((x+10)*zoom,(y+5)*zoom,1,1).data;
    paintFashion(ctx,[40,50,150,50],{id,size:60,spacing:1});
    assert.ok(pixel(id==="smudge"?110:100,50)[0]>0,id);
    assert.equal(pixel(110,5)[0],0);
    assert.equal(ctx.globalCompositeOperation,"source-over");
    assert.equal(ctx.getTransform().a,zoom);
    assert.equal(ctx.globalAlpha,1);
  }
});

test("fold direction, taper and shading blends affect pixels without changing the backdrop outside",async()=>{
  const {createCanvas}=await import("canvas");
  const ctx=createCanvas(260,100).getContext("2d");
  const ink=(x,y)=>ctx.getImageData(x,y,1,1).data[0];
  for(const flip of [true,false]){
    ctx.fillStyle="#888888";ctx.fillRect(0,0,260,100);
    paintFashion(ctx,[10,50,250,50],{id:"ridge",flip,size:80,taper:1});
    assert.equal(ink(130,39)>ink(130,61),!flip);
    assert.equal(ink(11,39),136);
  }
  for (const blendMode of ["multiply","screen"]) {
    ctx.fillStyle="#888888";ctx.fillRect(0,0,260,100);
    paintFashion(ctx,[10,50,250,50],{id:"air",color:"#999999",blendMode,size:50});
    assert.equal(ink(130,50)>136,blendMode==="screen");
    assert.equal(ink(130,1),136);
  }
});

test("shading controls are independent and repeated strokes render consistently",async()=>{
  const {createCanvas}=await import("canvas");
  const ctx=createCanvas(220,100).getContext("2d");
  const points=[20,50,80,35,145,58,200,50];
  function draw(id,options={}) {
    ctx.globalAlpha=1;
    ctx.fillStyle="#bd2647";ctx.fillRect(0,0,110,100);
    ctx.fillStyle="#253451";ctx.fillRect(110,0,110,100);
    ctx.globalAlpha=options.opacity ?? .7;
    paintFashion(ctx,points,{id,size:70,...options});
    return ctx.getImageData(0,0,220,100).data;
  }
  for(const id of ["smudge","blur"]) {
    const low=draw(id,{strength:.15});
    assert.notDeepEqual(low,draw(id,{strength:.9}));
    assert.notDeepEqual(low,draw(id,{strength:.15,opacity:.2}));
    assert.notDeepEqual(low,draw(id,{strength:.15,spacing:2}));
    assert.deepEqual(low,draw(id,{strength:.15}));
  }
  for(const id of ["gloss","ridge","pleat"]) {
    const normal=draw(id);
    for(const options of [{lightPosition:.2},{flip:true},{light:"#12efff"},{taper:.9},{spacing:.4}])
      assert.notDeepEqual(normal,draw(id,options));
    assert.deepEqual(normal,draw(id));
  }
  const modes=["source-over","screen","multiply","overlay","soft-light"];
  const samples=modes.map(blendMode=>draw("air",{blendMode}));
  for(let i=0;i<modes.length;i++) for(let j=0;j<i;j++) assert.notDeepEqual(samples[i],samples[j]);
});

test("shading fades at the edges and reversing a fold reverses the highlight", async () => {
  const {createCanvas}=await import("canvas");
  const ctx=createCanvas(200,100).getContext("2d");
  const pixel=y=>ctx.getImageData(100,y,1,1).data;
  paintFashion(ctx,[0,50,200,50],{id:"shadow",size:80,color:"#161616",spacing:1});
  assert.ok(pixel(50)[3]>pixel(21)[3] && pixel(21)[3]>pixel(2)[3]);
  for (const direction of [1,-1]) {
    ctx.clearRect(0,0,200,100);
    paintFashion(ctx,direction===1?[0,50,200,50]:[200,50,0,50],{id:"fold",size:80,color:"#151515",spacing:1});
    assert.ok(pixel(50-direction*13)[0]>pixel(50+direction*13)[0]);
  }
});

test("large fabric repeats store once and restore in every layer even with reordered JSON keys",async()=>{
  const {assertProjectSize}=await import("../src/pages/sketches/editor/fabricStorage.js");
  const source="data:image/png;base64,"+"a".repeat(1024*1024);
  const stacks=Object.fromEntries(Array.from({length:14},(_,i)=>["panel"+i,{patterns:[{source}],pattern:{source}}]));
  const metadata={clothingArtworkLayers:stacks,fabricMask:{layers:[{settings:{tile:source}}]}};
  const image={type:"image",id:"item",layerId:"layer",src:"data:image/png;base64,AA",metadata};
  const store=useFashionEditorStore.getState();
  assert.throws(()=>assertProjectSize(image),/25 MB/);
  store.loadProject({objects:[image],layers:[{id:"layer",objectIds:["item"]}]});
  const saved=store.getProjectData({compact:true});
  assertProjectSize(saved);
  const meta=saved.objects.item.metadata;
  assert.equal(JSON.stringify(meta).split(source).length,2);
  meta.clothingArtworkLayers=Object.fromEntries(Object.entries(meta.clothingArtworkLayers).reverse());
  store.loadProject(saved);
  assert.deepEqual(useFashionEditorStore.getState().objects.item.metadata,metadata);
});

test("manufacturing stays active until manufacturing completion or request closure",async()=>{
  const {activeManufacturing,nextStep}=await import("../src/components/bookingProgress.js");
  for (const stage of ["manufacturing_requested","manufacturing_accepted","making","quality_check"]) {
    const booking={status:"completed",tracking_stage:stage};
    assert.ok(activeManufacturing(booking));
    assert.ok(!nextStep(booking,"creator").includes("booking is complete"));
    assert.equal(activeManufacturing({...booking,scheduled_at:"2027-01-01"}),false);
  }
  for (const stage of ["manufactured","received","declined","withdrawn","completed"]) {
    assert.equal(activeManufacturing({status:"completed",tracking_stage:stage}),false);
  }
});

test("large legacy images save once and reopen with their original editable sources", () => {
  const src = "data:image/png;base64," + "a".repeat(4 * 1024 * 1024);
  const layer = { id: "layer", objectIds: ["a", "b"] };
  const image = { id: "a", type: "image", layerId: layer.id, src, source: src, dataUrl: src, imageSource: src };
  const project = { layers: [layer], objects: [image, { ...image, id: "b", source: "original" }] };
  assert.ok(JSON.stringify(project).length > 28 * 1024 * 1024);
  const store = useFashionEditorStore.getState();
  store.loadProject(project);
  const saved = store.getProjectData({ compact: true });
  assert.ok(JSON.stringify(saved).length < 9 * 1024 * 1024);
  assert.equal(saved.objects.a.source, undefined);
  assert.equal(useFashionEditorStore.getState().objects.a.source, src);
  store.loadProject(saved);
  const { a, b } = useFashionEditorStore.getState().objects;
  for (const key of ["src", "dataUrl", "source", "imageSource"]) assert.ok(a[key] === src);
  assert.equal(b.source, "original");
});
import { fileURLToPath } from "node:url";
import { screenPointToDocumentPoint } from "../src/pages/sketches/editor/EditorCanvas.helpers.js";
import { projectedUvToArtworkOffset } from "../src/pages/sketches/editor/Garment3DViewer.helpers.js";
import { findKonvaNodeById, readNodeTransform } from "../src/pages/sketches/editor/SelectionTransformer.helpers.js";
import { calculateTextOverlayLayout } from "../src/pages/sketches/editor/TextEditOverlay.helpers.js";
import { COMMAND_TYPES, canMergeCommands } from "../src/pages/sketches/history/Commands.js";
import { IMAGE_RESOURCE_CACHE, clearImageObjectCache } from "../src/pages/sketches/objects/ImageObject.helpers.js";

test("drawing coordinates stay correct after pan and zoom", () => {
  assert.deepEqual(screenPointToDocumentPoint({ x: 300, y: 220 }, { x: 100, y: 20, zoom: 2 }), { x: 100, y: 100 });
  assert.equal(screenPointToDocumentPoint({ x: NaN, y: 0 }, {}), null);
});

test("3D artwork placement retains SVG axis direction and bounds", () => {
  const box = { width: 200, height: 100 };
  assert.deepEqual(projectedUvToArtworkOffset({ x: 0.5, y: 0.5 }, box), { offsetX: 0, offsetY: 0 });
  assert.deepEqual(projectedUvToArtworkOffset({ x: 2, y: -1 }, box), { offsetX: 100, offsetY: 50 });
  assert.equal(projectedUvToArtworkOffset({ x: Infinity, y: 0 }, box), null);
});

test("selection lookup and transforms preserve mirrored artwork", () => {
  const node = { id: () => "logo", x: () => 15.123456, y: () => -3, rotation: () => 450,
    scaleX: () => -2, scaleY: () => 0 };
  assert.equal(findKonvaNodeById({ getChildren: () => [node] }, "logo"), node);
  const transform = readNodeTransform(node);
  assert.equal(transform.x, 15.1235);
  assert.equal(transform.rotation, 90);
  assert.equal(transform.scaleX, -2);
  assert.equal(transform.scaleY, 0.0001);
});

test("HTML text overlay follows canvas CSS scaling", () => {
  const layout = calculateTextOverlayLayout({
    stage: { width: () => 1000, height: () => 800 },
    node: { getAbsoluteTransform: () => ({ getMatrix: () => [2, 0, 0, 2, 100, 80] }) },
    container: { getBoundingClientRect: () => ({ left: 20, top: 40, width: 500, height: 400 }) },
    width: 240, height: 64,
  });
  assert.deepEqual(layout, { left: 20, top: 40, width: 240, height: 64, matrix: [1, 0, 0, 1, 50, 40] });
});

for (const type of [COMMAND_TYPES.UPDATE_OBJECTS, COMMAND_TYPES.MOVE_OBJECTS, COMMAND_TYPES.TRANSFORM_OBJECTS]) {
  test(`${type} only merges edits to the same objects`, () => {
    const first = { type, mergeable: true, payload: { objectIds: ["shirt", "logo"] } };
    assert.equal(canMergeCommands(first, { ...first, payload: { objectIds: ["logo", "shirt"] } }), true);
    assert.equal(canMergeCommands(first, { ...first, payload: { objectIds: ["other"] } }), false);
    assert.equal(canMergeCommands({ ...first, transactionId: "one" }, { ...first, transactionId: "two" }), false);
  });
}

test("viewport history retains intentional command grouping", () => {
  for (const type of [COMMAND_TYPES.SET_VIEWPORT, COMMAND_TYPES.SET_ZOOM, COMMAND_TYPES.PAN_VIEWPORT]) {
    const command = { type, mergeable: true, payload: {} };
    assert.equal(canMergeCommands(command, command), true);
    assert.equal(canMergeCommands(command, { ...command, mergeable: false }), false);
  }
});

test("image cache invalidation shares the renderer cache and preserves other sources", () => {
  IMAGE_RESOURCE_CACHE.set("first", { loaded: true });
  IMAGE_RESOURCE_CACHE.set("second", { loaded: true });
  clearImageObjectCache("first");
  assert.equal(IMAGE_RESOURCE_CACHE.has("first"), false);
  assert.equal(IMAGE_RESOURCE_CACHE.has("second"), true);
  clearImageObjectCache();
  assert.equal(IMAGE_RESOURCE_CACHE.size, 0);
});

test("fashion drawing tools commit editable objects and preserve garment artwork on reload", async () => {
  const { build } = await import("esbuild");
  const { createRequire } = await import("node:module");
  const names = ["Pencil", "Pen", "Brush", "Line", "Shape", "Fill", "Text", "Clothing", "Image", "Pattern", "PatternMask", "Eraser"];
  const entries = names.map(name => `export {default as ${name}} from "./tools/${name}Tool";`);
  entries.push('export {createToolManager} from "./tools/ToolManager";', 'export {useFashionEditorStore as store} from "./useFashionEditorStore";');
  const bundle = await build({
    stdin: { contents: entries.join("\n"), resolveDir: fileURLToPath(new URL("../src/pages/sketches/", import.meta.url)) },
    bundle: true, platform: "node", format: "cjs", write: false,
  });
  const mod = { exports: {} };
  new Function("module", "require", bundle.outputFiles[0].text)(mod, createRequire(import.meta.url));
  const { store, createToolManager } = mod.exports;
  let point;
  const stage = { getPointerPosition: () => point, getPointersPositions: () => [point], batchDraw() {} };
  const manager = createToolManager({
    getContext: () => ({ store, state: store.getState(), actions: store.getState(), stage, toDocumentPoint: p => p }),
    onError: error => { throw error; },
  });
  async function draw(name, targetId, gesture = [["handlePointerDown",50,40], ["handlePointerMove",80,60], ["handlePointerUp",100,100]]) {
    const tool = mod.exports[name];
    if (!manager.hasTool(tool.id)) manager.register(tool);
    store.getState().setActiveTool(tool.id);
    manager.activate(tool.id);
    const target = { getStage: () => stage, getAttr: key => key === "editorObjectId" ? targetId : undefined };
    for (const [method, x, y, extra] of gesture) {
      point = { x, y };
      await manager[method]({ evt: { clientX:x, clientY:y, pointerId:1, button:0, ...extra }, target });
    }
  }
  const asset = { fileName: "garment.png", naturalWidth: 100, naturalHeight: 150, dataUrl: "data:image/png;base64,AAAA" };
  const paintStudio={kind:"hoodie",layers:[{name:"Cuffs",paint:asset.dataUrl,selection:asset.dataUrl}]};
  let shapeId,paintedId;
  for (const name of ["Pencil", "Brush", "Line", "Shape", "Text", "Clothing", "Image", "Pattern"]) {
    if (mod.exports[name].queueAsset) await mod.exports[name].queueAsset(name==="Image"?{...asset,paintStudio}:asset);
    const before = new Set(Object.keys(store.getState().objects));
    await draw(name);
    const created = Object.keys(store.getState().objects).filter(id => !before.has(id));
    assert.equal(created.length, 1, name);
    if (name === "Shape") shapeId = created[0];
    if (name === "Image") paintedId = created[0];
  }
  store.getState().setFillSettings({ color: "#337799", opacity: 0.4 });
  await draw("Fill", shapeId);
  assert.equal(store.getState().objects[shapeId].fill, "#337799");
  assert.equal(store.getState().objects[shapeId].fillOpacity, 0.4);
  await mod.exports.PatternMask.queueAsset(asset);
  await draw("PatternMask", shapeId);
  assert.ok(JSON.stringify(store.getState().objects[shapeId]).includes(asset.dataUrl));
  const tap = (x, y) => draw("Pen", null, [["handlePointerDown", x, y], ["handlePointerUp", x, y]]);
  const lastObject = () => store.getState().objects[store.getState().selectedObjectIds[0]];
  await draw("Pen");
  assert.equal(lastObject().penNodes.length, 3);
  store.getState().setShapeSettings({ penMode: "curvature" });
  await tap(200, 200);
  await tap(240, 160);
  await tap(280, 200);
  manager.handleKeyDown({ key: "Enter" });
  const curve = lastObject();
  assert.equal(curve.penNodes.length, 3);
  assert.ok(curve.points.length > 3);
  store.getState().updateObject(curve.id, { x: 30, y: 10 });
  store.getState().setShapeSettings({ penMode: "add" });
  const middle = curve.points[Math.floor(curve.points.length / 4)];
  await tap(middle.x + 30, middle.y + 10);
  assert.equal(lastObject().penNodes.length, 4);
  const inserted = lastObject().penNodes[1];
  const x = inserted.x + 30, y = inserted.y + 10;
  await draw("Pen", null, [["handlePointerDown", x, y], ["handlePointerMove", x, y+20], ["handlePointerUp", x, y+20]]);
  assert.ok(Math.abs(lastObject().penNodes[1].y - inserted.y - 20) < 0.01);
  store.getState().setShapeSettings({ penMode: "delete" });
  await tap(x, y+20);
  assert.equal(lastObject().penNodes.length, 3);
  store.getState().undo();
  assert.equal(lastObject().penNodes.length, 4);
  store.getState().setShapeSettings({ snapLineAngle: true, drawFromCenter: true });
  await draw("Line", null, [["handlePointerDown",200,200], ["handlePointerUp",300,204]]);
  const line = Object.values(store.getState().objects).at(-1);
  assert.equal(line.objectKind, "line");
  assert.equal(line.points[0].y, line.points[1].y);
  await draw("Shape", null, [["handlePointerDown",200,200], ["handlePointerUp",230,220]]);
  const centeredShape = Object.values(store.getState().objects).at(-1);
  assert.equal(centeredShape.width, 60);
  assert.equal(centeredShape.height, 40);
  const saved = JSON.parse(JSON.stringify(store.getState().getProjectData()));
  await draw("Eraser");
  assert.notDeepEqual(store.getState().objects, saved.objects);
  store.getState().undo();
  assert.deepEqual(JSON.parse(JSON.stringify(store.getState().objects)), saved.objects);
  store.getState().loadProject(saved);
  assert.deepEqual(store.getState().objects[paintedId].metadata.paintStudio,paintStudio);
  assert.deepEqual(store.getState().objects, saved.objects);
  const fashion = {id:"pearl",name:"Pearls",spacing:1.2,straight:false};
  store.getState().setPrimaryColor("#efefef");
  store.getState().setBrushSettings({...createBrushSettingsFromPreset("technical-pen"),fashion,size:25,opacity:.75});
  await draw("Brush");
  const newest = () => Object.values(store.getState().objects).at(-1);
  const strand = newest();
  assert.deepEqual(strand.fashion,fashion);
  assert.equal(strand.strokeWidth,25);
  assert.equal(strand.color,"#efefef");
  assert.equal(strand.strokeOpacity,.75);
  assert.ok(strand.flatPoints.length>=4);
  store.getState().updateObject(strand.id,{fashion:{...fashion,straight:true}});
  store.getState().undo();
  assert.equal(newest().fashion.straight,false);
  store.getState().redo();
  store.getState().loadProject(JSON.parse(JSON.stringify(store.getState().getProjectData({compact:true}))));
  assert.equal(newest().fashion.straight,true);
  const count = Object.keys(store.getState().objects).length;
  await draw("Brush",null,[["handlePointerDown",80,80],["handlePointerUp",80,80]]);
  assert.equal(Object.keys(store.getState().objects).length,count+1);
  assert.deepEqual(newest().fashion,fashion);
  for (const detail of [
    {id:"zip-half",name:"Half-open zipper",slider:.37,hardware:"#b88741"},
    {id:"seam-chain",name:"Chain stitch",weight:1.4},
    {id:"btn-wood",name:"Wood button"},
  ]) {
    const settings = {...detail,spacing:1.2,straight:false};
    store.getState().setBrushSettings({fashion:settings,size:24,opacity:1});
    await draw("Brush");
    store.getState().loadProject(JSON.parse(JSON.stringify(store.getState().getProjectData({compact:true}))));
    assert.deepEqual(newest().fashion,settings);
  }
  const denim = {id:"denim",name:"Denim",spacing:1,straight:false};
  store.getState().setBrushSettings({fashion:denim,size:300,maximumSize:300,opacity:1});
  for (const d of [0, .25, 1, 3, 8, 30]) {
    await draw("Brush", null, [
      ["handlePointerDown",80,80],
      ["handlePointerMove",80+d/2,80+d/2],
      ["handlePointerUp",80+d,80],
    ]);
    assert.equal(newest().strokeWidth,300);
    assert.deepEqual(newest().flatPoints.slice(0,2),[80,80]);
    assert.deepEqual(newest().flatPoints.slice(-2),[80+d,80]);
    if (!d) assert.equal(newest().flatPoints.length,2);
  }
  const pen = {pointerType:"pen",pressure:.6};
  await draw("Brush", null, [
    ["handlePointerDown",80,80,pen],
    ["handlePointerUp",83,80,{...pen,getCoalescedEvents:()=>[{...pen,clientX:81,clientY:81}]}],
  ]);
  assert.deepEqual(newest().flatPoints.slice(-2),[83,80]);
  const path = [...newest().flatPoints];
  store.getState().undo();
  store.getState().redo();
  store.getState().loadProject(JSON.parse(JSON.stringify(store.getState().getProjectData({compact:true}))));
  assert.deepEqual(newest().flatPoints,path);
  store.getState().setBrushSettings({fashion:null});
  await draw("Brush");
  assert.ok(!newest().fashion);
  assert.deepEqual(newest().flatPoints.slice(-2),[100,100]);
  const {createCanvas} = await import("canvas");
  const fabric = {id:"fabric-abc",name:"My print",src:createCanvas(4,4).toDataURL()};
  store.getState().addFabricBrush(fabric);
  store.getState().addFabricBrush(fabric);
  assert.deepEqual(store.getState().document.fabricBrushes,[fabric]);
  store.getState().undo();
  assert.deepEqual(store.getState().document.fabricBrushes,[]);
  store.getState().redo();
  const print = {id:fabric.id,name:fabric.name,spacing:1.5,straight:false};
  store.getState().setBrushSettings({fashion:print});
  await draw("Brush");
  await draw("Brush");
  const packed = JSON.stringify(store.getState().getProjectData({compact:true}));
  assert.equal(packed.split(fabric.src).length,2);
  store.getState().loadProject(JSON.parse(packed));
  assert.deepEqual(store.getState().document.fabricBrushes,[fabric]);
  assert.deepEqual(newest().fashion,print);
});

test("layer groups and reusable garment boundaries preserve order, undo and compact reload",()=>{
  const state=useFashionEditorStore.getState;
  state().loadProject({layers:[{id:"layer",objectIds:["base"]},{id:"top",objectIds:[]},{id:"fixed",locked:true,objectIds:[]}],objects:[
    {id:"base",type:"image",layerId:"layer",src:"data:image/png;base64,AA",metadata:{garmentBoundary:true}}
  ]});
  assert.equal(state().groupLayers(["layer","fixed"],"Test"),false);
  assert.ok(state().groupLayers(["layer","top"]," Dress "));
  assert.equal(state().layers[0].folder,"Dress");
  state().undo();
  assert.ok(!state().layers[0].folder);
  state().redo();
  const boundary=state().objects.base;
  const detail={id:"detail",type:"image",layerId:"layer",src:"data:image/png;base64,AA"};
  const opts={newLayerName:"Clipped trim",boundary};
  assert.equal(state().addObjects([detail],{...opts,boundary:{...boundary}}).length,0);
  assert.equal(state().addObjects([detail],opts).length,1);
  assert.equal(state().moveLayer("layer",3),false);
  state().undo();
  assert.equal(state().layers.length,3);
  state().redo();
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  assert.equal(state().objects.base.metadata.garmentBoundary,true);
  assert.equal(state().layers[1].folder,"Dress");
  assert.equal(state().layers.at(-1).clipObjectId,"base");
  assert.equal(state().layers.at(-1).clipTo,"layer");
});

test("3D hardware edits survive undo, redo and compact project reload",()=>{
  const state=useFashionEditorStore.getState;
  const path=[{region:"front",mesh:0,vertices:[1,2,3],weights:[.2,.4,.4],flip:false}];
  const hardware3D=[{kind:"snap",size:1,open:1,colour:"#ffcc77",path}];
  state().loadProject({layers:[{id:"layer",objectIds:["shirt"]}],objects:[
    {id:"shirt",type:"image",layerId:"layer",src:"data:image/png;base64,AA",metadata:{}}
  ]});
  state().updateObject("shirt",{metadata:{hardware3D}});
  state().undo();
  assert.equal(state().objects.shirt.metadata?.hardware3D,undefined);
  state().redo();
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  assert.deepEqual(state().objects.shirt.metadata.hardware3D,hardware3D);
});

test("undo shares unchanged image versions and isolates changed ones",()=>{
  const store=useFashionEditorStore.getState();
  store.loadProject({layers:[{id:"layer",objectIds:["item"]}],objects:[
    {id:"item",type:"image",layerId:"layer",src:"data:image/png;base64,AA",x:7}
  ]});
  store.setDocumentName("First");
  store.setDocumentName("Second");
  const past=useFashionEditorStore.getState().history.past;
  assert.equal(past.at(-1).snapshot.objects.item,past.at(-2).snapshot.objects.item);
  assert.notEqual(past.at(-1).snapshot.objects.item,useFashionEditorStore.getState().objects.item);
  store.updateObject("item",{x:100});
  store.undo();
  assert.equal(useFashionEditorStore.getState().objects.item.x,7);
  store.redo();
  assert.equal(useFashionEditorStore.getState().objects.item.x,100);
});

test("undo and redo reuse the same unchanged image snapshots after normalization",()=>{
  const state=useFashionEditorStore.getState;
  const src="data:image/png;base64,"+"A".repeat(200000);
  state().loadProject({layers:[{id:"layer",objectIds:["item"]}],objects:[
    {id:"item",type:"image",layerId:"layer",src,source:"original"}
  ]});
  for(let i=1;i<=40;i++)state().setDocumentName("Revision "+i);
  const versions=()=>new Set([...state().history.past,...state().history.future].map(e=>e.snapshot.objects.item));
  for(let i=0;i<20;i++)state().undo();
  assert.equal(state().document.name,"Revision 20");
  assert.equal(versions().size,1);
  for(let i=0;i<20;i++)state().redo();
  assert.equal(versions().size,1);
  assert.equal(state().objects.item.src,src);
  assert.equal(state().objects.item.source,"original");
  state().updateObject("item",{x:21});
  state().undo();
  assert.equal(state().objects.item.x,0);
  state().redo();
  assert.equal(state().objects.item.x,21);
});
