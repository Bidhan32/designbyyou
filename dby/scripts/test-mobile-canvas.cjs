const {test} = require("node:test");
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const {build} = require("esbuild");

test("phone canvas separates drawing, pinching, cancellation and panning",async()=>{
  const {window}=new JSDOM("<div id='root'></div>",{pretendToBeVisual:true,url:"https://dby.test/"});
  global.window=window;
  for(const name of ["document","navigator","HTMLElement","HTMLCanvasElement","Image","requestAnimationFrame","cancelAnimationFrame"])
    Object.defineProperty(global,name,{value:window[name],configurable:true});
  global.IS_REACT_ACT_ENVIRONMENT=true;
  const bounds={left:0,top:0,width:360,height:480};
  window.HTMLElement.prototype.getBoundingClientRect=()=>({...bounds});
  window.matchMedia=query=>({matches:query==="(pointer: coarse)"});
  const React=require("react");
  const {act}=React;
  const {createRoot}=require("react-dom/client");
  const result=await build({stdin:{contents:`
    export {pickTargets} from "./src/pages/sketches/editor/CanvasPicking";
    export {default as EditorCanvas} from "./src/pages/sketches/editor/EditorCanvas";
    export {useFashionEditorStore as store,EDITOR_TOOLS} from "./src/pages/sketches/useFashionEditorStore";
  `,resolveDir:require("node:path").resolve(__dirname,"..")},bundle:true,format:"cjs",platform:"node",
    write:false,packages:"external",jsx:"automatic",define:{"import.meta.env":"{}","import.meta.glob":"Object"}});
  const mod={};
  new Function("module","require",result.outputFiles[0].text)(mod,require);
  const {EditorCanvas,store,EDITOR_TOOLS}=mod.exports;
  const root=createRoot(document.getElementById("root"));
  const state=store.getState;
  const count=()=>Object.keys(state().objects).length;
  try {
    state().newDocument();
    state().setActiveTool(EDITOR_TOOLS.PENCIL);
    await act(async()=>root.render(React.createElement(EditorCanvas,{autoFit:false,minimumHeight:0})));
    const target=document.querySelector(".konvajs-content");
    assert.ok(target);
    const fire=(type,id,x,y,device="touch",samples=[])=> {
      const event=new window.MouseEvent(type,{clientX:x,clientY:y,bubbles:true,cancelable:true,buttons:1});
      Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:device},isPrimary:{value:device==="pen"||id===1},
        pressure:{value:device==="pen"?.75:.5},getCoalescedEvents:{value:()=>samples}});
      target.dispatchEvent(event);
    };
    await act(async()=>state().setViewport({x:0,y:0,zoom:1}));
    await act(async()=>{
      fire("pointerdown",1,60,80);
      fire("pointermove",1,80,80);
      fire("pointerdown",2,180,80);
      fire("pointermove",2,280,80);
      fire("pointerup",2,280,80);
      fire("pointermove",1,100,120);
      fire("pointerup",1,100,120);
    });
    assert.equal(state().viewport.zoom,2);
    assert.equal(state().viewport.x,-80);
    assert.equal(state().viewport.y,-80);
    assert.equal(count(),0);
    for(const interruption of ["pointercancel","lostpointercapture"]){
      await act(async()=>{
        fire("pointerdown",1,60,80);
        fire("pointermove",1,90,120);
        fire(interruption,1,90,120);
        fire("pointerup",1,90,120);
      });
      assert.equal(count(),0);
    }
    await act(async()=>state().setActiveTool(EDITOR_TOOLS.PAN));
    await act(async()=>{
      fire("pointerdown",1,80,80);
      fire("pointermove",1,100,120);
      fire("pointerup",1,100,120);
    });
    assert.equal(state().viewport.x,-60);
    assert.equal(state().viewport.y,-40);
    assert.equal(count(),0);
    await act(async()=>state().setActiveTool(EDITOR_TOOLS.PENCIL));
    await act(async()=>{
      fire("pointerdown",1,60,80);
      fire("pointermove",1,120,140);
      fire("pointerup",1,150,150);
    });
    assert.equal(count(),1);

    const waitFit=()=>act(async()=>{await new Promise(resolve=>window.setTimeout(resolve,100));});
    async function resize(width,height) {
      Object.assign(bounds,{width,height});
      await act(async()=>{
        window.dispatchEvent(new window.Event("resize"));
        await new Promise(resolve=>window.requestAnimationFrame(resolve));
      });
      await waitFit();
    }
    await act(async()=>root.render(React.createElement(EditorCanvas,{autoFit:true,minimumHeight:0})));
    await waitFit();
    await act(async()=>state().setViewport({x:-52,y:-66,zoom:2.3}));
    const editedView={...state().viewport};
    await resize(360,290);
    assert.deepEqual(state().viewport,editedView,"opening a phone keyboard preserves zoom");
    await resize(360,480);
    assert.deepEqual(state().viewport,editedView,"closing a phone keyboard preserves zoom");
    await resize(680,320);
    assert.notEqual(state().viewport.zoom,editedView.zoom,"rotating the phone still refits the document");
    assert.equal(count(),1);
    await act(async()=>{
      root.render(React.createElement(EditorCanvas,{autoFit:false,minimumHeight:0}));
      state().newDocument();
      state().setViewport({x:0,y:0,zoom:1});
      state().setFillSettings({autoClose:true,color:"#ff0000"});
      state().setBrushSettings({size:3,smoothing:.3});
      state().setActiveTool(EDITOR_TOOLS.PENCIL);
    });
    Object.defineProperties(target,{clientWidth:{value:bounds.width},clientHeight:{value:bounds.height}});
    const draw = points=>act(async()=>{
      fire("pointerdown",1,...points[0]);
      for(const p of points.slice(1,-1)) fire("pointermove",1,...p);
      fire("pointerup",1,...points.at(-1));
    });
    await draw([[60,60],[230,60],[230,230],[60,230],[64,62]]);
    const stroke=Object.values(state().objects)[0];
    assert.equal(stroke.points.at(-1).x,stroke.points[0].x);
    assert.equal(stroke.points.at(-1).y,stroke.points[0].y);
    await act(async()=>state().setActiveTool(EDITOR_TOOLS.FILL));
    const tap=(x,y)=>draw([[x,y],[x,y]]);
    await tap(120,120);
    assert.equal(count(),2,"tap creates a panel under the ink");
    const bottom=()=>state().objects[state().layers[0].objectIds[0]];
    assert.equal(bottom().type,"image");
    const red=bottom().src;
    await act(async()=>state().setFillSettings({color:"#0000ff",opacity:.55}));
    await tap(150,150);
    assert.equal(count(),2);
    assert.notEqual(bottom().src,red);
    assert.equal(bottom().opacity,.55);
    await act(async()=>state().undo());
    assert.equal(bottom().src,red);
    await act(async()=>state().setFillSettings({mode:"none"}));
    await tap(120,120);
    assert.equal(count(),1);
    await act(async()=>state().setFillSettings({mode:"solid"}));
    await tap(310,260);
    assert.equal(count(),1,"an exterior tap cannot flood the page");
    await act(async()=>{
      state().newDocument();
      state().setViewport({x:0,y:0,zoom:1});
      state().setIllustrationFigure({type:"image",src:red,width:300,height:300},{pose:"Front",opacity:.5});
      state().setActiveTool(EDITOR_TOOLS.PEN);
    });
    const guide=bottom();
    await draw([[50,50],[250,50],[250,250],[50,250],[53,53]]);
    const path=Object.values(state().objects).find(item=>item.objectKind==="pen");
    assert.deepEqual(path.penNodes[0],path.penNodes.at(-1));
    await act(async()=>state().setActiveTool(EDITOR_TOOLS.LINE));
    await draw([[155,35],[155,265]]);
    await act(async()=>state().setActiveTool(EDITOR_TOOLS.FILL));
    await act(async()=>state().setFillSettings({panelFabric:{id:"rosette",spacing:1.25,fabricAngle:45},color:"#991832"}));
    await tap(90,110);
    await act(async()=>state().setFillSettings({panelFabric:{id:"tulle",spacing:1,fabricAngle:0}}));
    await tap(205,110);
    const patches=()=>Object.values(state().objects).filter(o=>o.metadata?.panelFill);
    assert.equal(patches().length,2);
    const [left,right]=patches().sort((a,b)=>a.x-b.x);
    assert.ok(left.x+left.width<=156 && right.x>=154);
    assert.equal(bottom().src,guide.src);
    await act(async()=>state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true})))));
    assert.equal(patches().length,2);
    assert.equal(bottom().metadata.croquis.pose,"Front");
    assert.deepEqual(patches().map(p=>p.metadata.panelFill.fabric.id).sort(),["rosette","tulle"]);
    assert.equal(patches().find(p=>p.name==="Rose lace panel").metadata.panelFill.fabric.fabricAngle,45);
    await act(async()=>{
      state().setViewport({x:0,y:0,zoom:1});
      state().setActiveTool(EDITOR_TOOLS.BRUSH);
      state().setBrushSettings({size:40,opacity:.8,fashion:{id:"ridge",name:"Curved fold",
        spacing:1.3,taper:.82,flip:true,light:"#f9d9b8",blendMode:"soft-light"}});
    });
    await draw([[80,90],[100,110],[130,115]]);
    await act(async()=>state().setBrushSettings({fashion:{id:"smudge",name:"Smudge",spacing:1}}));
    await act(async()=>{fire("pointerdown",1,90,90);fire("pointermove",1,105,105);});
    await act(async()=>fire("pointerup",1,115,140));
    const effects=()=>Object.values(state().objects).filter(o=>o.fashion);
    assert.equal(effects().length,2);
    await act(async()=>state().undo());
    assert.equal(effects().length,1);
    await act(async()=>state().redo());
    await act(async()=>state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true})))));
    assert.equal(effects().find(o=>o.fashion.id==="ridge").fashion.taper,.82);
    assert.ok(effects().some(o=>o.fashion.id==="smudge"));
    assert.equal(bottom().src,guide.src);
    // Render two distinct islands and a single crossing stroke through the
    // actual editor, including preview, hit canvas and high-DPI export.
    const stage=React.createRef();
    const line=(id,x,y,x2,y2,color,size)=>({id,type:"brush",renderMode:"line",
      brushType:"pencil",flatPoints:[x,y,x2,y2],points:[{x,y},{x:x2,y:y2}],
      color,strokeWidth:size,size,strokeOpacity:1});
    let base,clip;
    await act(async()=>{
      root.render(React.createElement(EditorCanvas,{ref:stage,autoFit:false,minimumHeight:0}));
      state().newDocument();
      state().setViewport({x:0,y:0,zoom:1});
      base=state().activeLayerId;
      state().addObject(line("first",80,40,80,200,"#ff0000",54));
      state().addObject(line("second",170,40,170,200,"#00ff00",54));
      clip=state().addClippedLayer(base,"first");
      state().addObject(line("ink",20,100,225,100,"#0000ff",34),{select:false});
      state().setActiveTool(EDITOR_TOOLS.PENCIL);
    });
    const art=stage.current.findOne(".fashion-editor-artwork-layer");
    const exportRow=(scale=1)=>{
      const ctx=art.toCanvas({pixelRatio:scale}).getContext("2d");
      return [80,120,170].map(x=>[...ctx.getImageData(x*scale,100*scale,1,1).data]);
    };
    const blue=[0,0,255,255],green=[0,255,0,255],clear=[0,0,0,0];
    assert.deepEqual(exportRow(2),[blue,clear,green]);
    art.draw();
    assert.equal(art.getIntersection({x:120,y:100}),null);
    assert.ok(art.getIntersection({x:80,y:100}));
    assert.ok(!mod.exports.pickTargets(stage.current,{x:120,y:100},true,state()).some(o=>o.id==="ink"));
    await act(async()=>{fire("pointerdown",1,35,140);fire("pointermove",1,220,140);});
    const preview=art.toCanvas().getContext("2d");
    assert.equal(preview.getImageData(120,140,1,1).data[3],0);
    assert.notDeepEqual([...preview.getImageData(80,140,1,1).data],[255,0,0,255]);
    await act(async()=>fire("pointercancel",1,220,140));
    let nested;
    await act(async()=>{
      nested=state().addClippedLayer(clip,"ink");
      state().addObject(line("top",20,100,225,100,"#ff00ff",75),{select:false});
    });
    assert.deepEqual(exportRow(2),[[255,0,255,255],clear,green]);
    assert.deepEqual([...art.toCanvas().getContext("2d").getImageData(80,125,1,1).data],[255,0,0,255]);
    await act(async()=>state().setLayerClip(nested,clip));
    assert.deepEqual(exportRow(),[[255,0,255,255],clear,green]);
    await act(async()=>state().deleteLayer(nested));
    await act(async()=>state().setLayerClip(clip,base));
    assert.deepEqual(exportRow(),[blue,clear,blue]);
    await act(async()=>state().toggleLayerVisibility(base));
    assert.deepEqual(exportRow(),[clear,clear,clear]);
    await act(async()=>state().toggleLayerVisibility(base));
    await act(async()=>state().setLayerClip(clip,null));
    assert.deepEqual(exportRow(),[blue,blue,blue]);

    let blocked=0;
    const resetInput=async penOnly=>act(async()=>{
      state().newDocument();
      state().setViewport({x:0,y:0,zoom:1});
      state().setActiveTool(EDITOR_TOOLS.PENCIL);
      root.render(React.createElement(EditorCanvas,{ref:stage,penOnly,onFingerBlocked:()=>blocked++,autoFit:false,minimumHeight:0}));
    });
    const pen=(phase,x,y,samples)=>fire(phase,7,x,y,"pen",samples);
    await resetInput(false);
    for(const interruption of ["pointercancel","lostpointercapture"]){
      await act(async()=>{
        pen("pointerdown",40,40);
        pen("pointermove",80,80);
        pen(interruption,80,80);
      });
      assert.equal(count(),0);
    }
    await act(async()=>{
      fire("pointerdown",1,230,270);
      fire("pointermove",1,250,270);
      pen("pointerdown",40,40);
      fire("pointerdown",2,260,270);
      fire("pointermove",2,300,300);
      pen("pointermove",95,80,[{clientX:60,clientY:100,pressure:.25,pointerType:"pen",timeStamp:1}]);
      fire("pointerup",1,250,270);
      pen("pointerup",120,80);
      fire("pointerup",2,300,300);
    });
    assert.equal(count(),1,"only the pen stroke should survive palm contact");
    assert.equal(state().viewport.zoom,1);
    const ink=Object.values(state().objects)[0];
    assert.ok(ink.points.some(p=>p.pressure===.25),"Pencil retains intermediate pen pressure");
    assert.ok(ink.points.every(p=>p.x<160),"palm coordinates must never enter the stroke");
    await resetInput(true);
    await act(async()=>{
      fire("pointerdown",1,60,80);
      fire("pointermove",1,80,80);
      fire("pointerup",1,80,80);
      fire("pointerdown",1,80,80);
      fire("pointerdown",2,180,80);
      fire("pointermove",2,280,80);
      fire("pointerup",2,280,80);
      fire("pointerup",1,80,80);
    });
    assert.equal(blocked,1,"only single finger attempts show a hint");
    assert.equal(count(),0);
    assert.equal(state().viewport.zoom,2);
    await act(async()=>{
      pen("pointerdown",40,40);
      pen("pointermove",80,80,[{clientX:60,clientY:120,pressure:.3,pointerType:"pen"}]);
      pen("pointerup",110,110);
    });
    assert.equal(count(),1);
    const zoomed=Object.values(state().objects)[0].points.find(p=>p.pressure===.3);
    assert.ok(zoomed);
    assert.equal(zoomed.x,70);
    assert.equal(zoomed.y,100);
    const {pickTargets}=mod.exports;
    const objects={},nodes=[];
    for(const id of ["dress","button","locked","hidden"]){
      objects[id]={id,layerId:id==="hidden"?"hidden":"main",type:"image",locked:id==="locked"};
      nodes.push({id:()=>id,isVisible:()=>true,getClientRect:()=>({x:0,y:0,width:id==="dress"?300:10,height:id==="dress"?300:10})});
    }
    const mockStage={find:fn=>nodes.filter(fn),getIntersection:()=>nodes[0]};
    const scene={objects,layers:[{id:"main"},{id:"hidden",visible:false}]};
    const hits=(x,touch)=>pickTargets(mockStage,{x,y:5},touch,scene).map(o=>o.id);
    assert.deepEqual(hits(20,true),["button","dress"]);
    assert.deepEqual(hits(20,false),["dress"]);
    assert.deepEqual(hits(5,false),["button","dress"]);
    assert.deepEqual(hits(350,true),[]);
  } finally {
    await act(async()=>root.unmount());
    window.close();
  }
});
