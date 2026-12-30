import test from "node:test";
import assert from "node:assert/strict";
import {useFashionEditorStore} from "../src/pages/sketches/useFashionEditorStore.js";
import {paintScene,illustrationScale} from "../src/pages/sketches/editor/illustrationScene.js";
import {createCanvas} from "canvas";

const state = useFashionEditorStore.getState;
const setPose = pose => state().setIllustrationFigure({
  type:"image", src:"data:image/png;base64,AA==", width:400, height:1000
}, {pose,opacity:.75});
const current = () => state().objects[state().layers[0].objectIds[0]];

test("presentation, mirror and figure preferences survive save and undo",()=>{
  state().loadProject({document:{width:1200,height:1600},layers:[{id:"art",objectIds:[]}],objects:[]});
  const image={type:"image",x:200,y:20,width:400,height:1000,src:"data:image/png;base64,AA=="};
  state().setIllustrationFigure(image,{pose:"Power pose",hips:110,locked:false,visible:false,guides:true},{scene:"runway",mirror:true});
  const id=current().id;
  assert.equal(state().layers[0].locked,false);
  assert.equal(state().layers[0].visible,false);
  assert.equal(state().symmetry.axisX,400);
  state().setIllustrationFigure({...image,x:400},{pose:"Front"},{scene:"gallery",mirror:false});
  assert.equal(current().id,id);
  assert.equal(current().x,200);
  state().undo();
  assert.equal(state().symmetry.enabled,true);
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  assert.equal(state().document.illustrationScene,"runway");
  assert.equal(current().metadata.croquis.hips,110);
  state().setDocumentBackground("#ffffff");
  assert.equal(state().document.illustrationScene,"plain");
  state().setIllustrationScene("studio");
  assert.equal(state().document.illustrationScene,"studio");
});

test("all scenes render distinctly and HD fits memory limits",()=>{
  const images=["studio","gallery","runway","plain"].map(scene=>{
    const canvas=createCanvas(180,240);
    paintScene(canvas.getContext("2d"),180,240,scene);
    return canvas.toDataURL();
  });
  assert.equal(new Set(images).size,4);
  assert.equal(illustrationScale(1200,1600),2);
  for(const [w,h] of [[2000,3000],[2400,2300],[5000,4000]]){
    const scale=illustrationScale(w,h);
    assert.ok(w*h*scale**2<=12000000 && Math.max(w,h)*scale<=4096);
  }
});

test("mask links survive saves and duplication, guard layer order, and hide safely if a panel is deleted",()=>{
  state().loadProject({layers:[{id:"base",objectIds:["panel"]}],objects:[{id:"panel",type:"brush",layerId:"base"}]});
  const clip=state().addClippedLayer("base","panel");
  assert.ok(clip);
  const mark=state().addObject({type:"brush"});
  const nested=state().addClippedLayer(clip,mark);
  assert.ok(nested);
  assert.equal(state().setLayerClip(clip,nested),false);
  assert.equal(state().moveLayer("base",1),false);
  assert.equal(state().moveLayer(clip,0),false);
  const copy=state().duplicateLayer(clip);
  assert.ok(state().moveLayer(copy,1));
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  const layer=id=>state().layers.find(l=>l.id===id);
  assert.equal(layer(nested).clipTo,clip);
  assert.equal(layer(nested).clipObjectId,mark);
  assert.equal(layer(copy).clipObjectId,"panel");
  assert.equal(layer(clip).clipTo,"base");
  assert.equal(state().setLayerClip("base",clip),false);
  state().deleteObjects(["panel"]);
  assert.equal(layer(clip).visible,false);
  assert.equal(layer(copy).visible,false);
  assert.equal(layer(nested).visible,false);
  assert.ok(state().objects[mark]);
  state().undo();
  assert.equal(layer(clip).clipObjectId,"panel");
  assert.equal(layer(clip).visible,true);
  state().deleteLayer("base");
  assert.equal(layer(clip).visible,false);
  assert.equal(layer(clip).clipTo,null);
  state().undo();
  assert.equal(layer(copy).clipTo,"base");
  state().setLayerClip(copy,null);
  assert.equal(layer(copy).clipTo,null);
  assert.equal(layer(clip).clipTo,"base");
});

test("a locked figure sits below artwork, survives save, and can be changed independently",()=>{
  state().loadProject({layers:[{id:"art",objectIds:["line"]}],objects:[{id:"line",layerId:"art",type:"brush"}]});
  setPose("Front");
  assert.equal(state().activeLayerId,"art");
  assert.equal(state().layers[0].locked,true);
  assert.equal(state().layers[0].opacity,.75);
  assert.equal(state().addObject({type:"brush",layerId:current().layerId}),null);
  const stroke=state().addObject({type:"brush"});
  state().loadProject(JSON.parse(JSON.stringify(state().getProjectData({compact:true}))));
  assert.equal(current().metadata.croquis.guideId,current().id);
  state().toggleLayerVisibility(current().layerId);
  assert.equal(state().layers[0].visible,false);
  setPose("Back");
  assert.equal(state().layers.length,2);
  assert.equal(current().metadata.croquis.pose,"Back");
  state().undo();
  assert.equal(current().metadata.croquis.pose,"Front");
  state().redo();
  assert.equal(current().metadata.croquis.pose,"Back");
  state().setIllustrationFigure(null);
  assert.deepEqual(state().layers[0].objectIds,["line",stroke]);
  assert.equal(Object.keys(state().objects).length,2);
});

test("all existing layers locked creates a writable drawing layer without unlocking artwork",()=>{
  state().loadProject({layers:[{id:"art",locked:true,objectIds:[]}],objects:[]});
  setPose("Runway");
  assert.equal(state().layers[1].locked,true);
  assert.equal(state().layers[2].id,state().activeLayerId);
  assert.ok(state().addObject({type:"brush"}));
});
