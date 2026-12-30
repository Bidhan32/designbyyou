import test from "node:test";
import assert from "node:assert/strict";
import {useFashionEditorStore} from "../src/pages/sketches/useFashionEditorStore.js";
import {editorMaterials} from "../src/pages/Creator/editorPackMaterials.js";

test("restoring a variation preserves project identity and supports undo and redo",()=>{
  const state=useFashionEditorStore.getState;
  const id=state().addObject({type:"image",src:"data:image/png;base64,YQ==",metadata:{inspiration:{settings:{finish:"foil"}}}});
  const saved=state().getProjectData({compact:true});
  state().setDocumentName("Current");
  state().deleteObjects([id]);
  assert.ok(!state().objects[id]);
  assert.throws(()=>state().restoreVariation({...saved,document:{id:"another"}}));
  state().restoreVariation(saved);
  assert.equal(state().document.name,"Current");
  assert.equal(state().objects[id].metadata.inspiration.settings.finish,"foil");
  assert.equal(state().persistence.dirty,true);
  state().undo();
  assert.ok(!state().objects[id]);
  state().redo();
  assert.ok(state().objects[id]);
});
test("only visible inspiration swatches and valid colours enter the technical pack",()=>{
  const swatch="data:image/png;base64,YQ==";
  const piece={base:"private",swatch,name:"Collar",settings:{finish:"beetle"},palette:["#123456","invalid","#123456"]};
  const obj={layerId:"a",metadata:{inspiration:piece}};
  const layers=[{id:"a"}];
  const pack=editorMaterials({obj},layers);
  assert.deepEqual(Object.values(pack.images),[swatch]);
  assert.equal(pack.pages[0].fabric.name,"Iridescent finish");
  assert.equal(pack.pages[0].fabric.placement,"Collar");
  assert.deepEqual(pack.pages[1].colours.map(c=>c.hex),["#123456"]);
  assert.ok(!JSON.stringify(pack).includes("private"));
  assert.deepEqual(editorMaterials({obj},[{id:"a",visible:false}]).pages,[]);
  assert.deepEqual(editorMaterials({obj:{...obj,opacity:0}},layers).pages,[]);
});
