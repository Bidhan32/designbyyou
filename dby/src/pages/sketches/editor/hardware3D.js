import {pinSurface,slitSegments,applyOpenings} from "./zipperOpening.js";
import * as T from "three";
import {accessoryMesh} from "./accessoryMesh.js";
import {accessoryById} from "./IllustrationAccessories.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const hardwareTypes = {zip:"Zipper", snap:"Snap", button:"Button", seam:"Stitch row"};
const vec = () => new T.Vector3();
const clamp = T.MathUtils.clamp;
import {validHardware} from "./hardwareRules.js";
export {validHardware,canPlaceHardware} from "./hardwareRules.js";

// Hardware normally ignores pointer events so painting and orbiting work.
// Test the solid meshes only on a deliberate tap in hardware mode.
export function detailAtRay(layer,ray,distance,items) {
  if(!layer)return -1;
  const caster=new T.Raycaster(ray.origin,ray.direction,0,distance+.002);
  const hits=[];
  for(const group of layer.children)for(const mesh of group.children)
    T.Mesh.prototype.raycast.call(mesh,caster,hits);
  hits.sort((a,b)=>a.distance-b.distance);
  return hits.length?items.indexOf(hits[0].object.parent.detail):-1;
}

// Keep triangle coordinates instead of screen coordinates so hardware follows reshaping.
export function pinHit(hit, regions, ray) {
  if(!hit?.face || !hit.point) return null;
  for(const [region,meshes] of regions) {
    const mesh=meshes.indexOf(hit.object);
    if(mesh<0)continue;
    const {geometry,face}=pinSurface(hit.object,hit.face,hit.faceIndex);
    const {a,b,c}=face;
    const vertices=[a,b,c];
    const triangle=new T.Triangle(...vertices.map(i=>vec().fromBufferAttribute(geometry.attributes.position,i)));
    const weights=triangle.getBarycoord(hit.object.worldToLocal(hit.point.clone()),vec());
    if(!weights)return null;
    const normal=triangle.getNormal(vec()).applyNormalMatrix(new T.Matrix3().getNormalMatrix(hit.object.matrixWorld));
    return {region,mesh,vertices,weights:weights.toArray(),flip:normal.dot(ray.direction)>0};
  }
  return null;
}

function resolve(pin,regions) {
  const mesh=regions.get(pin.region)?.[pin.mesh];
  if(!mesh)return null;
  const attr=pinSurface(mesh).geometry.attributes.position;
  if(pin.vertices.some(i=>i>=attr.count))return null;
  mesh.updateWorldMatrix(true,false);
  const pts=pin.vertices.map(i=>vec().fromBufferAttribute(attr,i).applyMatrix4(mesh.matrixWorld));
  const normal=new T.Triangle(...pts).getNormal(vec()).multiplyScalar(pin.flip?-1:1);
  const point=vec();
  pts.forEach((p,i)=>point.addScaledVector(p,pin.weights[i]));
  return {point,normal};
}

export function traceSurface(first,last,regions) {
  const start=resolve(first,regions),end=resolve(last,regions);
  if(!start || !end || start.normal.dot(end.normal)<.1)return null;
  const length=start.point.distanceTo(end.point);
  if(length<.055)return null;
  const count=clamp(Math.ceil(length/.043),3,48);
  const meshes=[...regions.values()].flat();
  const path=[first];
  const raycaster=new T.Raycaster();
  const depth=Math.min(.25,length*.35);
  raycaster.far=depth*2;
  let previous=start.point;
  for(let i=1;i<count;i++){
    const t=i/count;
    const normal=start.normal.clone().lerp(end.normal,t).normalize();
    const origin=start.point.clone().lerp(end.point,t).addScaledVector(normal,depth);
    raycaster.set(origin,normal.negate());
    const hit=raycaster.intersectObjects(meshes,false)[0];
    if(!hit || hit.point.distanceTo(previous)>length/count*2.5)return null;
    const pin=pinHit(hit,regions,raycaster.ray);
    if(!pin)return null;
    previous=hit.point;
    path.push(pin);
  }
  if(end.point.distanceTo(previous)>length/count*2.5)return null;
  return [...path,last];
}

// Open only the panels touched by the zipper. Restore the original buffers on close.
export function openFabric(regions,items,unit) {
  const cuts=new Map();
  for(const item of validHardware(items)) {
    if(item.kind!=="zip" || !item.open || item.path.length<2)continue;
    const path=item.path.map(pin=>resolve(pin,regions));
    if(path.some(p=>!p))continue;
    const curve=new T.CatmullRomCurve3(path.map(p=>p.point));
    if(curve.getLength()<.01)continue;
    const sections=slitSegments(curve,path,unit*.026*item.size,item.open);
    const meshes=new Set(item.path.map(pin=>regions.get(pin.region)[pin.mesh]));
    for(const mesh of meshes) {
      if(!cuts.has(mesh))cuts.set(mesh,[]);
      cuts.get(mesh).push(...sections);
    }
  }
  return applyOpenings(cuts);
}

// Batch repeated parts by finish. No per-tooth draw calls or shared GLTF mutations.
export function buildHardware(root,regions,items,unit) {
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert();
  const group=new T.Group();
  group.name="Garment hardware";
  const batches=new Map();
  const cube=new T.BoxGeometry(), disc=new T.CylinderGeometry(.5,.5,1,24).rotateX(Math.PI/2);
  const ring=new T.TorusGeometry(.41,.045,6,28);
  const helper=new T.Object3D();
  for(const item of validHardware(items)) {
    const path=item.path.map(pin=>resolve(pin,regions));
    if(path.some(p=>!p))continue;
    const size=unit*.026*item.size;
    let frame;
    function align(p,tangent) {
      const z=p.normal;
      const y=vec().crossVectors(z,tangent).normalize();
      if(y.lengthSq()<.01)y.crossVectors(z,new T.Vector3(0,1,0)).normalize();
      frame=new T.Matrix4().makeBasis(vec().crossVectors(y,z),y,z).setPosition(p.point);
    }
    function part(shape,ink,x,y,z,w,h,d) {
      helper.position.set(x,y,z).multiplyScalar(size);
      helper.scale.set(w,h,d).multiplyScalar(size);
      helper.updateMatrix();
      const local=inverse.clone().multiply(frame).multiply(helper.matrix);
      if(!batches.has(ink))batches.set(ink,[]);
      batches.get(ink).push(shape.clone().applyMatrix4(local));
    }
    if(item.kind==="accessory"){
      const style=accessoryById(item.style);
      const extent=unit*item.size*Math.max(.035,style.size);
      const scale=extent/Math.max(style.w,style.h);
      const normal=path[0].normal;
      const right=vec().crossVectors(new T.Vector3(0,1,0),normal);
      if(right.lengthSq()<.001)right.crossVectors(new T.Vector3(0,0,1),normal);
      align(path[0],right.normalize());
      const local=inverse.clone().multiply(frame)
        .multiply(new T.Matrix4().makeRotationZ(-item.angle*Math.PI/180))
        .scale(new T.Vector3(scale,scale,scale));
      group.add(accessoryMesh(item,local));
      continue;
    }
    const ink=item.colour, dark="#27252a";
    if(item.kind==="button" || item.kind==="snap") {
      align(path[0],new T.Vector3(1,0,0));
      const snap=item.kind==="snap";
      if(snap) {
        part(disc,dark,0,0,.07,.85,.85,.14);
        part(disc,ink,0,0,.19,.38,.38,.24);
      }
      const lift=snap ? .35+item.open*.85 : .12;
      part(disc,ink,0,0,lift,1,1,.22);
      part(ring,ink,0,0,lift+.1,1,1,1);
      if(!snap)for(const x of [-.12,.12])for(const y of [-.12,.12])part(disc,dark,x,y,lift+.111,.12,.12,.012);
      continue;
    }
    if(path.length<2)continue;
    const curve=new T.CatmullRomCurve3(path.map(p=>p.point));
    const len=curve.getLength();
    if(len<.01)continue;
    const steps=clamp(Math.round(len/(size*(item.kind==="zip"?.28:.53))),2,128);
    const pitch=len/steps/size;
    const sample=t=>{
      const u=t*(path.length-1), i=Math.min(path.length-2,Math.floor(u));
      align({point:curve.getPoint(t),normal:path[i].normal.clone().lerp(path[i+1].normal,u-i).normalize()},curve.getTangent(t));
    };
    for(let i=0;i<steps;i++) {
      const t=(i+.5)/steps;
      sample(t);
      if(item.kind==="seam") {
        part(cube,ink,0,0,.025,pitch*.74,.075,.06);
        continue;
      }
      const gap=Math.max(0,item.open-t)*.85;
      for(const side of [-1,1]) {
        part(cube,dark,0,side*(gap+.24),.033,pitch*1.09,.46,.064);
        part(cube,ink,side*pitch*.23,side*(gap+.094),.108,pitch*.45,.27,.105);
      }
    }
    if(item.kind==="zip"){
      sample(item.open);
      part(cube,ink,0,0,.19,.52,.64,.22);
      part(ring,ink,item.open>.5?-.36:.36,0,.33,1.2,.54,1.5);
    }
  }
  for (const [ink,parts] of batches) {
    const geom=mergeGeometries(parts);
    parts.forEach(part=>part.dispose());
    const mesh=new T.Mesh(geom,new T.MeshStandardMaterial({color:ink,metalness:.38,roughness:.39}));
    mesh.raycast=()=>{};
    group.add(mesh);
  }
  for(const geometry of [cube,disc,ring])geometry.dispose();
  return group;
}

export function releaseHardware(group) {
  group.removeFromParent();
  for(const part of group.children) {
    part.geometry.dispose();
    part.material.dispose();
  }
}
