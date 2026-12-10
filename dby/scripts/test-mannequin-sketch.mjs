import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { pinAtHit, pinPosition, seamSamples } from "../src/pages/sketches/editor/mannequinSurface.js";

for (const sex of ["female", "male"]) {
  test(sex + " seams follow the skinned surface when the shoulder rotates", async () => {
    const bytes = await readFile(new URL("../public/models/mannequins/"+sex+".glb", import.meta.url));
    const {scene} = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length), "");
    scene.updateMatrixWorld(true);
    let body;
    scene.traverse(node => { if(node.isSkinnedMesh && node.material.name === "grey") body = node; });
    const joint = body.skeleton.bones.findIndex(b => b.name.startsWith("DEF-upper_armL_"));
    assert.ok(joint >= 0);
    const {skinWeight,skinIndex} = body.geometry.attributes;
    const index = body.geometry.index;
    const anchors = [];
    for(let face=0; face<index.count/3 && anchors.length<3; face++) {
      const vertex=index.getX(face*3);
      if ([0,1,2,3].some(k => skinIndex.getComponent(vertex,k) === joint && skinWeight.getComponent(vertex,k) > 0.3)) {
        anchors.push([face, 0.3, 0.4]);
      }
    }
    assert.equal(anchors.length,3);
    const samples=seamSamples(body,anchors);
    assert.ok(samples.length>3);
    const before=samples.map(pin=>pinPosition(body,pin));
    body.skeleton.bones[joint].rotateZ(0.6);
    scene.updateMatrixWorld(true);
    const after=samples.map(pin=>pinPosition(body,pin));
    assert.ok(after.some((point,i)=>point.distanceTo(before[i])>0.001));
    for(let i=0;i<samples.length;i++){
      const [face,a,b]=samples[i];
      const expected=new Vector3();
      [a,b,1-a-b].forEach((weight,k)=>expected.addScaledVector(body.getVertexPosition(index.getX(3*face+k),new Vector3()),weight));
      assert.ok(body.localToWorld(expected).distanceTo(after[i])<1e-6);
    }
    const pin=pinAtHit(body,anchors[0][0],after[0]);
    assert.ok(Math.abs(pin[1]-anchors[0][1])<1e-5 && Math.abs(pin[2]-anchors[0][2])<1e-5);
  });
}

import { Box3 } from "three";
import { calibrate, fitGeometry, measurementLimits, posedRing } from "../src/pages/sketches/editor/mannequinMeasurements.js";

for (const sex of ["female","male"]) {
  test(sex+" neutral mesh matches fitted height and torso tape measurements",async()=>{
    const bytes=await readFile(new URL("../public/models/mannequins/"+sex+".glb",import.meta.url));
    const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),"");
    scene.updateMatrixWorld(true);
    let mesh;
    scene.traverse(n=>{if(n.material?.name==="grey")mesh=n;});
    const c=calibrate(mesh.geometry,sex);
    const tape=ring=>{
      const points=posedRing(mesh,ring);
      return points.reduce((sum,p,i)=>sum+100*p.distanceTo(points[(i+1)%points.length]),0);
    };
    for(const targets of [{height:183,waist:80}, ...[0,1].map(n=>Object.fromEntries([
      ["height",measurementLimits(c.height,"height")[n]],
      ...c.levels.map(l=>[l.key,measurementLimits(l.base,l.key)[n]])
    ])),{}]){
      const {heightScale,values}=fitGeometry(mesh.geometry,c,targets);
      scene.scale.y=heightScale;
      scene.updateMatrixWorld(true);
      for(const level of c.levels){
        const actual=tape(level.ring), requested=targets[level.key]??level.base;
        assert.ok(Math.abs(actual-requested)<.1,level.key+" measured "+actual+" vs "+requested);
        assert.ok(Math.abs(actual-values[level.key])<.1);
      }
      const height=new Box3().setFromObject(mesh,true).getSize(new Vector3()).y*100;
      assert.ok(Math.abs(height-(targets.height??c.height))<.1,"Height: "+height);
    }
  });
}
import { Mesh, PlaneGeometry } from "three";
import { fabricSampler, outlinePins, panelPins } from "../src/pages/sketches/editor/fabricPanel.js";

test("a closed line panel follows the fitted skin and uses world-centimetre clearance",()=>{
  const mesh=new Mesh(new PlaneGeometry(1,1,4,4));
  mesh.scale.set(1.1,1.2,.7);
  mesh.rotation.y=.4;
  mesh.updateMatrixWorld(true);
  const sample=fabricSampler(mesh);
  const anchors=[[0,.2,.4],[6,.2,.4],[30,.2,.4],[24,.2,.4]];
  const boundary=outlinePins(mesh,{tool:"line",closed:true,anchors});
  const pins=panelPins(mesh,boundary);
  assert.ok(pins.length>6);
  for(const pin of [...boundary,...pins]){
    const baseline=pinPosition(mesh,pin);
    for(const clearance of [.015,.02]){
      assert.ok(Math.abs(sample(pin,clearance).distanceTo(baseline)-clearance)<1e-6);
    }
  }
});
import { measuredEdges, panelUV } from "../src/pages/sketches/editor/panelDrafting.js";

test("draft labels follow curve length and include the closing edge",()=>{
  const a=[1,.3,.4], b=[2,.2,.4], mid=[3,.1,.1];
  const points=[new Vector3(),new Vector3(.03,.04,0),new Vector3(.06,0,0),new Vector3()];
  const edges=measuredEdges([a,mid,b,a],points,[a,b]);
  assert.deepEqual(edges.map(e=>Math.round(e.cm)),[10,6]);
  assert.ok(edges[0].midpoint.distanceTo(points[1])<1e-6);
});

test("fabric texture mapping assigns finite UVs to a side-facing panel",()=>{
  const result=panelUV([new Vector3(0,0,0),new Vector3(0,1,0),new Vector3(0,0,1)]);
  assert.equal(result.length,6);
  assert.ok(result.every(n=>Number.isFinite(n) && n>=0 && n<=1));
  assert.equal(new Set([result.slice(0,2).join(),result.slice(2,4).join(),result.slice(4).join()]).size,3);
});

import { divideRegion, panelRegions, insideRegion } from "../src/pages/sketches/editor/panelRegions.js";
import { reflectPin } from "../src/pages/sketches/editor/fabricPanel.js";

test("curved dividers keep region identities through nested splits and reload",()=>{
  const square=[[0,0],[1,0],[1,1],[0,1]];
  const cuts=[{region:"r",from:.125,to:.625,bend:.12},{region:"r0",from:.17,to:.66,bend:0}];
  const regions=panelRegions(square,JSON.parse(JSON.stringify(cuts)));
  assert.deepEqual([...regions.keys()],["r1","r00","r01"]);
  for(const point of [[.13,.21],[.4,.74],[.83,.31],[.89,.79]])
    assert.equal([...regions.values()].filter(poly=>insideRegion(poly,point)).length,1);
  assert.equal(divideRegion(square,{from:0,to:.2,bend:0}),null);
});
test("mirrored anchors reflect around the neutral body centre and round-trip",()=>{
  const mesh=new Mesh(new PlaneGeometry(2,2,6,6));
  const pin=[17,.2,.4], reflected=reflectPin(mesh,pin);
  const expected=pinPosition(mesh,pin,false);expected.x*=-1;
  assert.ok(expected.distanceTo(pinPosition(mesh,reflected,false))<1e-6);
  assert.deepEqual(reflectPin(mesh,reflected),pin);
});

test("starter garments wrap both mannequins with fillable panels and matching side anchors",async()=>{
  const starters=JSON.parse(await readFile(new URL("../src/pages/sketches/editor/starterOutlines.json",import.meta.url),"utf8"));
  for(const sex of ["female","male"]){
    const bytes=await readFile(new URL("../public/models/mannequins/"+sex+".glb",import.meta.url));
    const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),"");
    let body;
    scene.traverse(node=>{if(node.isSkinnedMesh && node.material.name==="grey")body=node;});
    for(const panels of Object.values(starters[sex])){
      assert.equal(panels.length,8);
      panels.forEach((anchors,i)=>{
        const next=panels[(i+1)%panels.length];
        assert.deepEqual([anchors[2],anchors[3],anchors[4]],[next[0],next[7],next[6]]);
        const boundary=outlinePins(body,{anchors,closed:true,tool:"line"});
        assert.ok(panelPins(body,boundary).length>=3);
      });
    }
  }
});

test("hem adjustments keep the bodice top fixed and shift the lower anchors on both bodies",async()=>{
  const {shiftHemPin}=await import("../src/pages/sketches/editor/fabricPanel.js");
  const outlines=JSON.parse(await readFile(new URL("../src/pages/sketches/editor/starterOutlines.json",import.meta.url),"utf8"));
  for(const sex of ["female","male"]){
    const bytes=await readFile(new URL("../public/models/mannequins/"+sex+".glb",import.meta.url));
    const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),"");
    let body;
    scene.traverse(n=>{if(n.isSkinnedMesh && n.material.name==="grey")body=n;});
    for(const panel of outlines[sex].bodice){
      assert.equal(shiftHemPin(body,panel[0],0),panel[0]);
      for(const pin of panel.slice(4,7)){
        const moved=shiftHemPin(body,pin,-.01);
        const actual=pinPosition(body,moved,false).y-pinPosition(body,pin,false).y;
        assert.ok(Math.abs(actual+.01)<.001,"Hem displacement "+actual);
      }
    }
  }
});

test("both bodices retain fillable panels at the limits of the neckline control",async()=>{
  const {shiftHemPin}=await import("../src/pages/sketches/editor/fabricPanel.js");
  const starters=JSON.parse(await readFile(new URL("../src/pages/sketches/editor/starterOutlines.json",import.meta.url),"utf8"));
  for(const sex of ["female","male"]){
    const bytes=await readFile(new URL("../public/models/mannequins/"+sex+".glb",import.meta.url));
    const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),"");
    let body;
    scene.traverse(n=>{if(n.isSkinnedMesh && n.material.name==="grey")body=n;});
    for(const cm of [-3,3]){
      for(const panel of starters[sex].bodice){
        const upperWeights=[1,1,1,.5,0,0,0,.5];
        const anchors=panel.map((pin,i)=>shiftHemPin(body,pin,cm*upperWeights[i]/100));
        const boundary=outlinePins(body,{anchors,closed:true,tool:"line"});
        assert.ok(panelPins(body,boundary).length>0,sex+" neckline "+cm);
      }
    }
  }
});

test("matching fabric colors respect nested region inheritance and isolate legacy garment copies",async()=>{
  const {fabricColor,replaceFabricColor,garmentPanels,panelNames}=await import("../src/pages/sketches/editor/garmentColors.js");
  const panels=Array.from({length:16},(_,i)=>({id:String(i),name:"Bandeau top · "+panelNames[i%8],color:"#508498"}));
  assert.deepEqual(garmentPanels(panels,panels[11]),panels.slice(8));
  const original={...panels[11],fills:{r0:"#ffeecc",r01:"#508498",r11:"#508498"}};
  assert.equal(fabricColor(original,"r001"),"#ffeecc");
  const result=replaceFabricColor(original,"#508498","#111111");
  assert.equal(fabricColor(result,"r010"),"#111111");
  assert.equal(fabricColor(result,"r1"),"#111111");
  assert.equal(fabricColor(result,"r00"),"#ffeecc");
  assert.equal(original.fills.r01,"#508498");
});
