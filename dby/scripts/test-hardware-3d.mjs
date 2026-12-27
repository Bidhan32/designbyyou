import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {readFile} from "node:fs/promises";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {detailAtRay,openFabric,buildHardware,releaseHardware,pinHit,traceSurface,validHardware} from "../src/pages/sketches/editor/hardware3D.js";

test("all accessory styles build solid geometry and survive API validation",async()=>{
  const {accessories}=await import("../src/pages/sketches/editor/IllustrationAccessories.js");
  const {default:api}=await import("../../server/services/hardwareRules.js");
  const root=new THREE.Group();
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(2,2,4,4));
  root.add(panel);
  root.updateMatrixWorld(true);
  const regions=new Map([["front",[panel]]]);
  const path=[pin(regions,0,0)];
  for(const style of accessories){
    const item={kind:"accessory",style:style.id,colour:style.colour,accent:"#eedc91",path,mirror:true,size:1.2,angle:-24};
    const project={objects:[{metadata:{hardware3D:[item]}}]};
    assert.ok(api.validateProjectHardware(project),style.id);
    assert.deepEqual(project.objects[0].metadata.hardware3D,validHardware([item]));
    const group=buildHardware(root,regions,[item],2.65);
    root.add(group);
    const box=new THREE.Box3().setFromObject(group);
    assert.ok(box.max.z-box.min.z>.001,style.id);
    for(const attr of Object.values(group.children[0].geometry.attributes))assert.ok(attr.array.every(Number.isFinite),style.id);
    releaseHardware(group);
  }
  assert.deepEqual(api.validHardware([{kind:"accessory",style:"unknown",path}]),[]);
});

function pin(regions,x,y) {
  const caster=new THREE.Raycaster(new THREE.Vector3(x,y,4),new THREE.Vector3(0,0,-1));
  return pinHit(caster.intersectObjects([...regions.values()].flat(),false)[0],regions,caster.ray);
}

test("zipper teeth move, snaps lift, panel edits follow stored triangle anchors",()=>{
  const root=new THREE.Group();
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(2,2,4,4));
  root.add(panel);
  root.scale.setScalar(1.325);
  root.updateMatrixWorld(true);
  const regions=new Map([["front",[panel]]]);
  const a=pin(regions,0,.8),b=pin(regions,0,-.8);
  const path=traceSurface(a,b,regions);
  assert.ok(path.length>2);
  assert.equal(traceSurface(a,a,regions),null);
  const size=(kind,open)=>{
    const data=JSON.parse(JSON.stringify([{kind,path,open,size:1,colour:"#df9011"}]));
    const group=buildHardware(root,regions,data,2.65);
    root.add(group);
    const box=new THREE.Box3().setFromObject(group);
    assert.ok(!box.isEmpty());
    releaseHardware(group);
    assert.equal(root.children.length,1);
    return box;
  };
  assert.ok(size("zip",1).max.x>size("zip",0).max.x);
  assert.ok(size("snap",1).max.z>size("snap",0).max.z);
  const z=size("button",0).max.z;
  panel.geometry.translate(0,0,.2);
  assert.ok(size("button",0).max.z>z+.2);
  assert.ok(size("seam",0).max.z>z);
  assert.deepEqual(validHardware([{kind:"zip",path:[{}]}]),[]);
});

for(const file of ["DBY_AGC_Jacket_12Regions.glb","DBY_Realistic_TShirt_8Regions.glb","DBY_Hoodie_Sketchfab_15Regions_BETA.glb"]) {
  test("hardware picks and attaches on "+file,async()=>{
    const buffer=await readFile(new URL("../public/models/garments/"+file,import.meta.url));
    // Geometry is read from the shipped GLBs. No browser image decoder is needed here.
    const loader=new GLTFLoader().register(()=>({name:"test-material",loadMaterial:async()=>new THREE.MeshStandardMaterial()}));
    const {scene}=await loader.parseAsync(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength),"");
    const box=new THREE.Box3().setFromObject(scene);
    const root=new THREE.Group();
    root.add(scene);
    scene.position.sub(box.getCenter(new THREE.Vector3()));
    root.scale.setScalar(2.65/Math.max(...box.getSize(new THREE.Vector3()).toArray()));
    root.updateMatrixWorld(true);
    const regions=new Map();
    scene.traverse(mesh=>{
      if(!mesh.isMesh)return;
      mesh.material.side=THREE.DoubleSide;
      regions.set(mesh.name,[mesh]);
    });
    const start=pin(regions,.1,.24),end=pin(regions,.1,-.24);
    assert.ok(start && end);
    const path=traceSurface(start,end,regions);
    assert.ok(path?.length>1);
    const original=regions.get(start.region)[start.mesh].geometry;
    const restore=openFabric(regions,[{kind:"zip",path,open:.8}],2.65);
    assert.notEqual(regions.get(start.region)[start.mesh].geometry,original);
    restore();
    assert.equal(regions.get(start.region)[start.mesh].geometry,original);
    const accessory={kind:"accessory",style:"daisy",path:[start],angle:30,mirror:true,colour:"#eeeeee"};
    const layer=new THREE.Group();
    root.add(layer);
    const detail=buildHardware(root,regions,[accessory],2.65);
    detail.detail=accessory;
    layer.add(detail);
    root.updateMatrixWorld(true);
    const ray=new THREE.Ray(new THREE.Vector3(.1,.24,4),new THREE.Vector3(0,0,-1));
    assert.equal(detailAtRay(layer,ray,6,[accessory]),0);
    releaseHardware(detail);
    const hardware=buildHardware(root,regions,[{kind:"zip",path}],2.65);
    assert.equal(hardware.children.length,2);
    releaseHardware(hardware);
  });
}

test("open zipper creates a real, reversible aperture without cutting the back or breaking UVs",()=>{
  const root=new THREE.Group(),geometry=new THREE.PlaneGeometry(2,2,12,12);
  geometry.setAttribute("uv1",geometry.attributes.uv.clone());
  const front=new THREE.Mesh(geometry),back=new THREE.Mesh(geometry.clone());
  back.position.z=-.25;
  root.add(front,back);
  root.updateMatrixWorld(true);
  const regions=new Map([["front",[front]],["back",[back]]]);
  const path=traceSurface(pin(regions,0,.8),pin(regions,0,-.8),regions);
  const zipper={kind:"zip",path,open:.5,size:1,colour:"#888888"};
  const details=Array.from({length:80},()=>({kind:"button",path:[path[0]]}));
  details.push(zipper);
  assert.equal(validHardware(details).length,81);
  const restore=openFabric(regions,details,2.65);
  assert.equal(pin(regions,0,.55).region,"back");
  assert.equal(pin(regions,.16,.55).region,"front");
  assert.equal(pin(regions,0,-.55).region,"front");
  assert.equal(front.geometry.attributes.position.count,front.geometry.attributes.uv1.count);
  for(const attr of Object.values(front.geometry.attributes))assert.ok(attr.array.every(Number.isFinite));
  const another=pin(regions,.055,.49);
  assert.ok(another.vertices.every(i=>i<geometry.attributes.position.count));
  restore();
  assert.equal(front.geometry,geometry);
  assert.equal(pin(regions,0,.55).region,"front");
});

test("direct selection only hits visible hardware",()=>{
  const root=new THREE.Group(), layer=new THREE.Group();
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(2,2));
  root.add(panel,layer);
  const regions=new Map([["front",[panel]]]);
  const detail={kind:"button",path:[pin(regions,0,0)]};
  const group=buildHardware(root,regions,[detail],2.65);
  group.detail=detail;
  layer.add(group);
  root.updateMatrixWorld(true);
  const ray=new THREE.Ray(new THREE.Vector3(.006,0,4),new THREE.Vector3(0,0,-1));
  assert.equal(detailAtRay(layer,ray,4,[detail]),0);
  assert.equal(detailAtRay(layer,ray,3,[detail]),-1);
  releaseHardware(group);
});

test("editor and API agree on geometry, colour, size, budget and invalid paths",async()=>{
  const {default:api}=await import("../../server/services/hardwareRules.js");
  const a={region:"front",mesh:0,vertices:[0,1,2],weights:[.2,.5,.3],extra:"private"};
  const zip={kind:"zip",path:[a,a],open:4,size:99,colour:"invalid"};
  const invalid=[{...a,mesh:-1},{...a,vertices:[0,1,-1]},{...a,weights:[0,1,1]},{...a,region:"x".repeat(101)}];
  const data=[zip,...invalid.map(pin=>({...zip,path:[a,pin]}))];
  const clean=validHardware(data);
  assert.deepEqual(clean,api.validHardware(data));
  assert.equal(clean.length,1);
  assert.equal(clean[0].size,2);
  assert.equal(clean[0].open,1);
  assert.equal(clean[0].path[0].extra,undefined);
  const project=hardware3D=>({objects:{shirt:{metadata:{hardware3D}}}});
  assert.ok(api.validateProjectHardware(project([zip])));
  assert.equal(api.validateProjectHardware(project(data)),false);
  assert.equal(api.validateProjectHardware(project(Array(86).fill(zip))),false);
  assert.equal(validHardware(Array(86).fill(zip)).length,85);
});
