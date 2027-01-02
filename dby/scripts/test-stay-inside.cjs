const test=require("node:test");
const assert=require("node:assert/strict");
const {buildSync}=require("esbuild");
const {JSDOM}=require("jsdom");
const path=require("node:path");
const {window}=new JSDOM("");
global.document=window.document;
global.window=window;
const code=buildSync({stdin:{contents:`
  export {preparePhoto,smartPhotoMask} from "./tools/smartPhotoMask";
  export {insideClip,panelClipFunction} from "./tools/panelBoundary";
  export {fillPanel} from "./tools/panelFill";
  export {createBrushTool} from "./tools/BrushTool";
  export {useFashionEditorStore as store} from "./useFashionEditorStore";
`,resolveDir:path.join(__dirname,"../src/pages/sketches")},bundle:true,platform:"node",packages:"external",
  format:"cjs",write:false,define:{"import.meta.env":"{}","import.meta.glob":"Object"}}).outputFiles[0].text;
const mod={};
new Function("module","require",code)(mod,require);
const {insideClip,panelClipFunction,fillPanel,createBrushTool,store}=mod.exports;

function drawing(){
  const objects={};
  for(const [id,flatPoints] of Object.entries({
    frame:[10,10,110,10,110,90,10,90,10,10], seam:[60,10,60,90],
    hole:[28,26,42,26,42,40,28,40,28,26]
  }))objects[id]={id,type:"brush",objectKind:"line",layerId:"art",flatPoints,strokeWidth:2};
  return {layers:[{id:"art",objectIds:Object.keys(objects),visible:true,opacity:1}],objects,
    activeLayerId:"art",document:{id:"test",width:120,height:100},fill:{stayInside:true},brush:{size:90}};
}
function paint(clip){
  const c=document.createElement("canvas").getContext("2d");
  if(clip){c.beginPath();panelClipFunction(clip)(c);c.clip();}
  c.fillRect(0,0,120,100);
  return (x,y)=>c.getImageData(x,y,1,1).data[3];
}
test("wide paint stays in the starting panel and preserves holes and linework",()=>{
  const state=drawing();
  const clip=insideClip(state,{x:20,y:20});
  const alpha=paint(JSON.parse(JSON.stringify(clip)));
  assert.equal(alpha(20,20),255);
  for(const x of [5,10,60,90])assert.equal(alpha(x,20),0);
  assert.equal(alpha(35,35),0);
  assert.equal(insideClip(state,{x:25,y:22}),clip);
  assert.equal(paint(insideClip(state,{x:90,y:20}))(20,20),0);
  state.objects.frame={...state.objects.frame,flatPoints:[10,10,110,10,110,90,10,90]};
  assert.match(insideClip(state,{x:20,y:20}),/closed outline/);
});
test("pointer preview and saved stroke use the same clip, Free Paint bypasses it",async()=>{
  const state=drawing(),tool=createBrushTool(),saved=[],previews=[],hints=[];
  const ctx={state,container:{getBoundingClientRect:()=>({left:0,top:0})},toDocumentPoint:p=>p,
    setTemporaryObject:o=>{if(o)previews.push(o);},onToolHint:m=>hints.push(m),
    actions:{addObjects:items=>{saved.push(...items);return items.map(o=>o.id);}}};
  const event=x=>({clientX:x,clientY:50,pointerId:1,pointerType:"mouse",buttons:1,button:0,preventDefault(){}});
  tool.onPointerDown(ctx,event(2));
  assert.equal(hints.length,1);
  assert.equal(saved.length,0);
  for(const enabled of [true,false]){
    state.fill.stayInside=enabled;
    tool.onPointerDown(ctx,event(20));
    tool.onPointerMove(ctx,event(95));
    await new Promise(r=>setTimeout(r,40));
    tool.onPointerUp(ctx,event(95));
    assert.equal(paint(previews.at(-1).metadata.insideClip)(90,50),enabled?0:255);
    assert.equal(paint(saved.at(-1).metadata.insideClip)(90,50),enabled?0:255);
  }
  assert.equal(saved.length,2);
  const current=store.getState;
  current().loadProject({layers:[{id:"art",objectIds:[]}],objects:[]});
  current().addObject(saved[0]);
  current().undo();
  assert.ok(!current().objects[saved[0].id]);
  current().redo();
  current().loadProject(JSON.parse(JSON.stringify(current().getProjectData({compact:true}))));
  assert.deepEqual(current().objects[saved[0].id].metadata.insideClip,saved[0].metadata.insideClip);
});
test("Fill panel still inserts an independent panel beneath the outline",()=>{
  let added;
  const state={...drawing(),addObject:o=>{added=o;}};
  fillPanel(state,{x:20,y:20},"#000000",1,false);
  assert.equal(added.metadata.panelFill.x,20);
  assert.ok(added.width<60);
});


test("locked visible reference outlines guide a separate layer without changing Fill panel",()=>{
  const state=drawing();
  state.layers[0].locked=true;
  state.layers.push({id:"paint",objectIds:[]});
  state.activeLayerId="paint";
  const start={x:20,y:20};
  assert.equal(paint(insideClip(state,start))(20,20),255);
  assert.match(fillPanel(state,start,"#000000",1,false),/on this layer/);
  state.layers[0].visible=false;
  assert.equal(typeof insideClip(state,start),"string");
});
test("small gaps are bridged without editing the line and tolerance is reversible",()=>{
  const state=drawing();
  state.layers[0].objectIds=["frame"];
  const path=[10,44,10,10,110,10,110,90,10,90,10,49];
  state.objects.frame.flatPoints=path.slice();
  const start={x:20,y:20};
  assert.equal(paint(insideClip(state,start))(20,20),255);
  state.fill.insideGap=0;
  assert.match(insideClip(state,start),/closed outline/);
  assert.deepEqual(state.objects.frame.flatPoints,path);
  state.fill.insideGap=12;
  state.objects.frame={...state.objects.frame,flatPoints:[10,30,...path.slice(2)]};
  assert.match(insideClip(state,start),/closed outline/);
});
test("rotated shape boundaries stay in document coordinates",()=>{
  const state=drawing();
  state.layers[0].objectIds=["shape"];
  state.objects.shape={type:"shape",shapeType:"ellipse",width:40,height:20,x:60,y:20,rotation:90};
  const alpha=paint(insideClip(state,{x:50,y:40}));
  assert.equal(alpha(50,40),255);
  assert.equal(alpha(33,40),0);
  assert.equal(alpha(50,55),255);
});
test("photo detection follows the transformed image, ignores backgrounds and separates pieces",()=>{
  const {Group}=require("konva/lib/Group");
  const {Image}=require("konva/lib/shapes/Image");
  const state=drawing();
  state.layers[0].objectIds=["photo"];
  state.objects.photo={type:"image",id:"photo"};
  const image=document.createElement("canvas");
  image.width=80;image.height=60;
  const ctx=image.getContext("2d");
  ctx.fillStyle="white";ctx.fillRect(0,0,80,60);
  ctx.fillStyle="navy";ctx.fillRect(10,10,25,40);ctx.fillRect(48,10,20,40);
  ctx.clearRect(18,20,6,6);
  const stage=new Group({scaleX:2,scaleY:2,x:123});
  const root=new Group({name:"fashion-editor-image-object",id:"photo",width:80,height:60,x:20,y:15});
  const node=new Image({name:"fashion-editor-image-geometry",image,width:80,height:60});
  root.add(node);stage.add(root);
  const clip=insideClip(state,{x:35,y:30},stage);
  assert.equal(typeof clip,"object",String(clip));
  const alpha=paint(clip);
  assert.equal(alpha(35,30),255);
  assert.equal(alpha(40,37),0);
  assert.equal(alpha(75,30),0);
  assert.equal(alpha(25,30),0);
  assert.equal(typeof insideClip(state,{x:25,y:30},stage),"string");
  root.x(100);root.scaleX(-1);
  const flipped=paint(insideClip(state,{x:80,y:30},stage));
  assert.equal(flipped(80,30),255);
  assert.equal(flipped(35,30),0);
  state.layers[0].visible=false;
  assert.equal(typeof insideClip(state,{x:80,y:30},stage),"string");
  stage.destroy();
});


const {preparePhoto,smartPhotoMask}=mod.exports;
function busyPhoto(){
  const image=document.createElement("canvas");
  image.width=180;image.height=120;
  const ctx=image.getContext("2d");
  ctx.fillStyle="#ddd";ctx.fillRect(0,0,180,120);
  ctx.fillStyle="#594f31";
  for(let x=12;x<172;x+=20)ctx.fillRect(x,0,11,120);
  ctx.fillStyle="#083980";ctx.fillRect(40,20,90,80);
  ctx.fillStyle="#143b84";ctx.fillRect(40,65,90,35);
  return image;
}
test("busy flat lays use the touched colour and keep connected shading when the model is offline",async()=>{
  const image=busyPhoto();
  const info=preparePhoto(image,async()=>{throw Error("offline");});
  await info.pending;
  const mask=smartPhotoMask({image,u:.45,v:.35});
  const ctx=mask.getContext("2d");
  assert.equal(ctx.getImageData(80,80,1,1).data[3],255);
  assert.equal(ctx.getImageData(14,65,1,1).data[3],0);
  assert.equal(smartPhotoMask({image,u:.5,v:.7}),mask);
});
test("a pending prediction blocks paint and a detected garment excludes face and background",async()=>{
  const image=busyPhoto();
  let calls=0;
  const info=preparePhoto(image,async()=>{
    calls++;
    const mask=document.createElement("canvas");
    mask.width=180;mask.height=120;
    mask.getContext("2d").fillRect(40,65,90,35);
    return mask;
  });
  assert.equal(smartPhotoMask({image,u:.5,v:.7}),info.pending);
  assert.equal(preparePhoto(image),info);
  await info.pending;
  assert.equal(smartPhotoMask({image,u:.5,v:.3}),null);
  const ctx=smartPhotoMask({image,u:.5,v:.7}).getContext("2d");
  assert.equal(ctx.getImageData(80,30,1,1).data[3],0);
  assert.equal(ctx.getImageData(80,80,1,1).data[3],255);
  assert.equal(calls,1);
});
test("ambiguous full-frame predictions do not enable unrestricted strokes",async()=>{
  const image=busyPhoto();
  image.getContext("2d").fillRect(0,0,180,120);
  const info=preparePhoto(image,async()=>image);
  await info.pending;
  assert.equal(smartPhotoMask({image,u:.5,v:.5}),null);
});

test("overlapping fabrics stay separate and a covered area never joins disconnected pieces",async()=>{
  const image=busyPhoto(),ctx=image.getContext("2d");
  ctx.fillStyle="#eee";ctx.fillRect(85,20,45,80);
  const mask=document.createElement("canvas");
  mask.width=180;mask.height=120;
  const cut=mask.getContext("2d");
  cut.fillRect(40,20,90,80);
  cut.clearRect(40,55,90,6);
  cut.clearRect(60,30,8,11);
  await preparePhoto(image,async()=>mask).pending;
  const select=(u,mode)=>smartPhotoMask({image,u,v:.3,mode});
  const at=(m,x,y=36)=>m.getContext("2d").getImageData(x,y,1,1).data[3];
  const jacket=select(.3,"auto");
  assert.equal(at(jacket,54),255);
  assert.equal(at(jacket,64),0);
  assert.equal(at(jacket,110),0);
  assert.equal(at(jacket,54,82),0);
  assert.equal(at(select(.61,"auto"),54),0);
  assert.equal(at(select(.3,"whole"),110),255);
  assert.equal(select(.35,"tight"),null);
});

test("Tight stops at subtle seams even after Auto cached the same starting point",async()=>{
  const image=busyPhoto(),ctx=image.getContext("2d");
  ctx.fillStyle="#404040";ctx.fillRect(40,20,45,80);
  // Smooth shading has no abrupt seam but exceeds the Tight shade range.
  for(let x=85;x<130;x++){
    const grey=64+Math.min(48,3*(x-85));
    ctx.fillStyle="rgb("+grey+","+grey+","+grey+")";ctx.fillRect(x,20,1,80);
  }
  const mask=document.createElement("canvas");
  mask.width=180;mask.height=120;
  mask.getContext("2d").fillRect(40,20,90,80);
  await preparePhoto(image,async()=>mask).pending;
  const sample=mode=>smartPhotoMask({image,u:.3,v:.5,mode}).getContext("2d").getImageData(110,60,1,1).data[3];
  assert.equal(sample("auto"),255);
  assert.equal(sample("tight"),0);
  assert.equal(sample("auto"),255);
});

test("a thin connection between similar garments cannot carry a stroke across",async()=>{
  const image=busyPhoto();
  const mask=document.createElement("canvas");
  mask.width=180;mask.height=120;
  const ctx=mask.getContext("2d");
  ctx.fillRect(40,20,40,80);
  ctx.fillRect(85,20,45,80);
  ctx.fillRect(80,50,5,1);
  await preparePhoto(image,async()=>mask).pending;
  for(const mode of ["auto","tight"]){
    const m=smartPhotoMask({image,u:.3,v:.4,mode}).getContext("2d");
    assert.equal(m.getImageData(55,48,1,1).data[3],255);
    assert.equal(m.getImageData(110,48,1,1).data[3],0);
  }
});

test("Auto follows a faint seam in either direction and leaves soft folds paintable",async()=>{
  for(const vertical of [true,false]){
    const image=busyPhoto(),ctx=image.getContext("2d");
    ctx.fillStyle="#727272";ctx.fillRect(40,20,90,80);
    ctx.fillStyle="#818181";
    if(vertical)ctx.fillRect(85,20,45,80);
    else ctx.fillRect(40,60,90,40);
    const mask=document.createElement("canvas");
    mask.width=180;mask.height=120;
    mask.getContext("2d").fillRect(40,20,90,80);
    await preparePhoto(image,async()=>mask).pending;
    const m=smartPhotoMask({image,u:.3,v:.3,mode:"auto"});
    assert.equal(m.getContext("2d").getImageData(110,80,1,1).data[3],0);
    assert.equal(m.getContext("2d").getImageData(70,45,1,1).data[3],255);
    assert.equal(smartPhotoMask({image,u:.33,v:.33,mode:"auto"}),m);
  }
});

test("touch painting on identical panels respects a guide and survives undo, redo and compact reload",async()=>{
  const {Group}=require("konva/lib/Group"),{Image}=require("konva/lib/shapes/Image");
  const state=drawing(),image=document.createElement("canvas");
  image.width=120;image.height=100;
  image.getContext("2d").fillRect(10,10,100,80);
  state.objects.photo={type:"image",id:"photo"};
  state.layers[0].objectIds=["photo","seam"];
  const stage=new Group(),root=new Group({name:"fashion-editor-image-object",id:"photo",width:120,height:100});
  root.add(new Image({name:"fashion-editor-image-geometry",image,width:120,height:100}));
  stage.add(root);
  const clip=insideClip(state,{x:20,y:50},stage);
  assert.equal(insideClip(state,{x:22,y:51},stage),clip);
  assert.equal(paint(clip)(90,50),0);
  const tool=createBrushTool(),saved=[];
  const ctx={state,stage,container:{getBoundingClientRect:()=>({left:0,top:0})},toDocumentPoint:p=>p,
    setTemporaryObject:()=>{},actions:{addObjects:items=>{saved.push(...items);return items.map(o=>o.id);}}};
  const e=x=>({clientX:x,clientY:50,pointerId:3,pointerType:"touch",isPrimary:true,buttons:1,button:0,preventDefault(){}});
  tool.onPointerDown(ctx,e(20));tool.onPointerMove(ctx,e(95));
  await new Promise(r=>setTimeout(r,40));
  tool.onPointerUp(ctx,e(95));
  assert.equal(saved.length,1);
  const current=store.getState,id=saved[0].id;
  current().loadProject({layers:[{id:"art",objectIds:[]}],objects:[]});
  current().addObject(saved[0]);
  current().undo();assert.ok(!current().objects[id]);current().redo();
  current().loadProject(JSON.parse(JSON.stringify(current().getProjectData({compact:true}))));
  const alpha=paint(current().objects[id].metadata.insideClip);
  assert.equal(alpha(20,50),255);
  assert.equal(alpha(90,50),0);
  stage.destroy();
});

test("Auto paints freely on blank areas and clips inside a closed outline without changing strict mode",()=>{
  const state=drawing();
  state.fill.stayInside="auto";
  assert.equal(insideClip(state,{x:3,y:4}),null);
  const clip=insideClip(state,{x:20,y:50});
  assert.equal(paint(clip)(90,50),0);
  assert.equal(paint(clip)(20,50),255);
  state.layers[0].objectIds=[];
  assert.equal(insideClip(state,{x:20,y:50}),null);
  state.fill.stayInside=true;
  assert.equal(typeof insideClip(state,{x:20,y:50}),"string");
});
test("automatic detection leaves freehand sketching and unbounded canvas strokes intact",()=>{
  const state=drawing(),saved=[];
  state.fill.stayInside="auto";
  const context={state,container:{getBoundingClientRect:()=>({left:0,top:0})},toDocumentPoint:p=>p,
    actions:{addObjects:items=>{saved.push(...items);return items.map(o=>o.id);}}};
  for(const [id,x,expected] of [["brush",4,false],["brush",20,true],["pencil",20,false]]){
    const tool=createBrushTool({id});
    const event=x=>({clientX:x,clientY:50,pointerId:5,pointerType:"mouse",buttons:1,button:0,preventDefault(){}});
    tool.onPointerDown(context,event(x));tool.onPointerMove(context,event(95));tool.onPointerUp(context,event(95));
    assert.equal(Boolean(saved.at(-1)?.metadata?.insideClip),expected);
  }
  assert.equal(saved.length,3);
});

test("the first touch waits for a photo boundary and never paints outside it",async()=>{
  const {Group}=require("konva/lib/Group"),{Image}=require("konva/lib/shapes/Image");
  const image=busyPhoto(),state=drawing();
  state.document.width=180;state.document.height=120;
  state.fill.insidePhotoMode="whole";
  state.objects.photo={type:"image",id:"photo"};
  state.layers[0].objectIds=["photo"];
  const stage=new Group(),root=new Group({name:"fashion-editor-image-object",id:"photo",width:180,height:120});
  root.add(new Image({name:"fashion-editor-image-geometry",image,width:180,height:120}));
  stage.add(root);
  const info=preparePhoto(image,async()=>{
    const mask=document.createElement("canvas");mask.width=180;mask.height=120;
    mask.getContext("2d").fillRect(40,65,90,35);return mask;
  });
  const tool=createBrushTool(),saved=[];
  const context={state,stage,container:{getBoundingClientRect:()=>({left:0,top:0})},toDocumentPoint:p=>p,
    actions:{addObjects:items=>{saved.push(...items);return items.map(o=>o.id);}}};
  const e=x=>({clientX:x,clientY:80,pointerId:3,pointerType:"touch",isPrimary:true,buttons:1,button:0,preventDefault(){}});
  tool.onPointerDown(context,e(75));tool.onPointerMove(context,e(12));tool.onPointerUp(context,e(12));
  assert.equal(saved.length,0);
  await info.pending;await new Promise(r=>setTimeout(r,10));
  assert.equal(saved.length,1);
  const alpha=paint(saved[0].metadata.insideClip);
  assert.equal(alpha(75,80),255);assert.equal(alpha(12,80),0);
  stage.destroy();
});

test("smooth contours are cached while inset and precise controls preserve holes",()=>{
  const state=drawing(),point={x:20,y:20};
  const smooth=insideClip(state,point);
  const previous=global.Path2D;
  try{
    global.Path2D=class {
      points=[];
      moveTo(x,y){this.points.push([x,y]);}
      lineTo(x,y){this.points.push([x,y]);}
      closePath(){}
    };
    const [path]=panelClipFunction(smooth)();
    assert.equal(panelClipFunction(smooth)()[0],path);
    assert.ok(path.points.length>0&&path.points.flat().every(Number.isFinite));
  }finally{global.Path2D=previous;}
  state.fill.insideEdge="precise";state.fill.insideInset=1;
  const precise=insideClip(state,point);
  assert.equal(precise.smooth,false);
  assert.equal(precise.inset,1);
  assert.equal(paint(precise)(35,35),0);
  assert.equal(paint(precise)(20,20),255);
});
