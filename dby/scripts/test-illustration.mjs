import test from "node:test";
import assert from "node:assert/strict";
import {useFashionEditorStore} from "../src/pages/sketches/useFashionEditorStore.js";

const state = useFashionEditorStore.getState;
const setPose = pose => state().setIllustrationFigure({
  type:"image", src:"data:image/png;base64,AA==", width:400, height:1000
}, {pose,opacity:.75});
const current = () => state().objects[state().layers[0].objectIds[0]];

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
