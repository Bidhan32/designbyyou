import { Box2, ShapeUtils, Triangle, Vector2, Vector3 } from "three";
import { pinPosition } from "./mannequinSurface.js";

// Weld UV duplicates for navigation across neighbouring skin triangles.
const cache = new WeakMap();
function topology(mesh) {
  const g = mesh.geometry;
  if (cache.has(g)) return cache.get(g);
  const edges = new Map(), faces = [], neighbors = [];
  const vertexKeys = Array.from({length:g.attributes.position.count}, (_,i) =>
    new Vector3().fromBufferAttribute(g.attributes.position,i).toArray().map(x=>Math.round(x*1e6)).join(","));
  for (let f=0; f<g.index.count/3; f++) {
    const ids=[0,1,2].map(k=>g.index.getX(f*3+k));
    faces.push(new Triangle(...ids.map(i=>new Vector3().fromBufferAttribute(g.attributes.position,i))));
    neighbors.push([]);
    ids.forEach((v,k)=>{
      const key=[vertexKeys[v],vertexKeys[ids[(k+1)%3]]].sort().join("/");
      const other=edges.get(key);
      if(other!==undefined){ neighbors[f].push(other); neighbors[other].push(f); }
      else edges.set(key,f);
    });
  }
  const result={faces,neighbors};
  cache.set(g,result);
  return result;
}

export function nearbyFaces(mesh,start,depth) {
  const {neighbors}=topology(mesh);
  const visited=new Set([start]);
  let layer=[start];
  for(let i=0;i<depth && layer.length;i++){
    const next=[];
    for(const face of layer) for(const n of neighbors[face]) if(!visited.has(n)){visited.add(n);next.push(n);}
    layer=next;
  }
  return visited;
}

function walk(mesh, pin, point) {
  const {faces,neighbors}=topology(mesh);
  let face=pin[0];
  const closest=new Vector3(), nearest=new Vector3();
  let best=faces[face].closestPointToPoint(point,nearest).distanceToSquared(point);
  for(let step=0;step<30;step++){
    const previous=face;
    for(const n of neighbors[previous]){
      const distance=faces[n].closestPointToPoint(point,closest).distanceToSquared(point);
      if(distance<best-1e-14){face=n;best=distance;nearest.copy(closest);}
    }
    if(previous===face)break;
  }
  const w=faces[face].getBarycoord(nearest,closest);
  return w?[face,w.x,w.y]:pin;
}

export function interpolatePin(mesh,a,b,fraction){
  const point=pinPosition(mesh,a,false).lerp(pinPosition(mesh,b,false),fraction);
  return walk(mesh,a,point);
}

export function outlinePins(mesh, seam) {
  const points=seam.anchors.map(p=>pinPosition(mesh,p,false));
  const count=points.length, result=[seam.anchors[0]];
  const at=i=>points[seam.closed?(i+count)%count:Math.max(0,Math.min(count-1,i))];
  for(let i=0;i<(seam.closed?count:count-1);i++){
    const j=(i+1)%count, a=points[i], b=points[j];
    const bend=k=>seam.bends?.[k]??1;
    const ta=at(i+1).clone().sub(at(i-1)).multiplyScalar(bend(i)/2);
    const tb=at(j+1).clone().sub(at(j-1)).multiplyScalar(bend(j)/2);
    if(seam.handles?.[i])ta.copy(pinPosition(mesh,seam.handles[i],false)).sub(a).multiplyScalar(3);
    if(seam.handles?.[j])tb.copy(pinPosition(mesh,seam.handles[j],false)).sub(b).multiplyScalar(3);
    const steps=Math.max(2,Math.min(96,Math.ceil(a.distanceTo(b)/.009)));
    for(let k=1;k<steps;k++){
      const t=k/steps;
      const point=(seam.segments?.[i]??seam.tool)==="line"?a.clone().lerp(b,t):new Vector3()
        .addScaledVector(a,(1+2*t)*(1-t)**2).addScaledVector(ta,t*(1-t)**2)
        .addScaledVector(b,t*t*(3-2*t)).addScaledVector(tb,t*t*(t-1));
      result.push(walk(mesh,result.at(-1),point));
    }
    result.push(seam.anchors[j]);
  }
  return result;
}

const cross=(a,b,p)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
// Clip the actual connected skin triangles against the drawn outline. Each
// output vertex retains a body pin so measurement and pose edits follow it.
export function panelPins(mesh,boundary) {
  if(boundary.length<4)return [];
  const {faces,neighbors}=topology(mesh);
  const normal=new Vector3();
  for(const [face] of boundary) normal.add(faces[face].getNormal(new Vector3()));
  if(normal.lengthSq()<1e-10)return [];
  normal.normalize();
  const u=new Vector3(Math.abs(normal.y)<.8?0:1,Math.abs(normal.y)<.8?1:0,0).cross(normal).normalize();
  const v=normal.clone().cross(u);
  const project=p=>new Vector2(p.dot(u),p.dot(v));
  const contour=boundary.slice(0,-1).map(pin=>project(pinPosition(mesh,pin,false)));
  // A single panel needs one unambiguous inside in this projection.
  // A wrapping garment can be drawn as adjoining front, back and side panels.
  if(boundary.some(([face])=>faces[face].getNormal(new Vector3()).dot(normal)<-.05))return [];
  for(let i=0;i<contour.length;i++){
    const a=contour[i],b=contour[(i+1)%contour.length];
    for(let j=i+2;j<contour.length;j++){
      if(i===0 && j===contour.length-1)continue;
      const c=contour[j],d=contour[(j+1)%contour.length];
      if(cross(a,b,c)*cross(a,b,d)<-1e-16 && cross(c,d,a)*cross(c,d,b)<-1e-16)return [];
    }
  }
  const bounds=new Box2().setFromPoints(contour);
  const ears=ShapeUtils.triangulateShape(contour,[]).map(ids=>{
    const points=ids.map(i=>contour[i]);
    if(cross(...points)<0)points.reverse();
    return {points,box:new Box2().setFromPoints(points)};
  });
  const work=[boundary[0][0]], seen=new Set(work), result=[];
  while(work.length){
    const face=work.pop(), tri=faces[face];
    if(tri.getNormal(new Vector3()).dot(normal)<=.01)continue;
    const points=[tri.a,tri.b,tri.c].map(project);
    const box=new Box2().setFromPoints(points);
    if(!box.intersectsBox(bounds))continue;
    for(const n of neighbors[face])if(!seen.has(n)){seen.add(n);work.push(n);}
    for(const ear of ears){
      if(!box.intersectsBox(ear.box))continue;
      let poly=points;
      for(let k=0;k<3 && poly.length;k++){
        const a=ear.points[k],b=ear.points[(k+1)%3], clipped=[];
        poly.forEach((p,i)=>{
          const q=poly[(i+1)%poly.length],d=cross(a,b,p),e=cross(a,b,q);
          if(d>=0)clipped.push(p);
          if((d>=0)!==(e>=0))clipped.push(p.clone().lerp(q,d/(d-e)));
        });
        poly=clipped;
      }
      const area=cross(...points);
      const pin=p=>[face,cross(points[1],points[2],p)/area,cross(points[2],points[0],p)/area];
      for(let k=2;k<poly.length;k++)if(Math.abs(cross(poly[0],poly[k-1],poly[k]))>1e-12)
        result.push(pin(poly[0]),pin(poly[k-1]),pin(poly[k]));
    }
  }
  return result;
}
export function fabricSampler(mesh) {
  const geometry=mesh.geometry, index=geometry.index;
  const vertices=new Map(), normals=new Map(), faces=new Map();
  function vertex(i){
    if(!vertices.has(i))vertices.set(i,mesh.localToWorld(mesh.getVertexPosition(i,new Vector3())));
    return vertices.get(i);
  }
  // Average the deformed neighbouring face normals before interpolating
  // across each triangle. Work in world metres, including fitted height scale.
  for(let i=0;i<index.count;i+=3){
    const ids=[index.getX(i),index.getX(i+1),index.getX(i+2)];
    const [a,b,c]=ids.map(vertex);
    const n=b.clone().sub(a).cross(c.clone().sub(a));
    for(const id of ids){
      if(!normals.has(id))normals.set(id,new Vector3());
      normals.get(id).add(n);
    }
  }
  normals.forEach(n=>n.normalize());
  return (pin,clearance,unitNormal)=>{
    const [face,a,b]=pin;
    if(!faces.has(face))faces.set(face,[0,1,2].map(k=>index.getX(face*3+k)));
    const ids=faces.get(face);
    const weights=[a,b,1-a-b], position=new Vector3(), normal=new Vector3();
    ids.forEach((id,i)=>{position.addScaledVector(vertices.get(id),weights[i]);normal.addScaledVector(normals.get(id),weights[i]);});
    normal.normalize();
    if(unitNormal)unitNormal.copy(normal);
    return position.addScaledVector(normal,clearance);
  };
}
export function transformPanel(mesh,seam,originPin,displacement,angle=0) {
  const origin=pinPosition(mesh,originPin,false);
  const axis=topology(mesh).faces[originPin[0]].getNormal(new Vector3());
  function transform(pin){
    if(!pin)return null;
    const start=pinPosition(mesh,pin,false);
    const end=start.clone().sub(origin).applyAxisAngle(axis,angle).add(origin).add(displacement);
    const steps=Math.max(1,Math.ceil(start.distanceTo(end)/.008));
    let result=pin;
    for(let i=1;i<=steps;i++)result=walk(mesh,result,start.clone().lerp(end,i/steps));
    return result;
  }
  return {anchors:seam.anchors.map(transform),...(seam.handles && {handles:seam.handles.map(transform)})};
}
export function curveHandle(mesh,seam,i) {
  if(seam.handles?.[i])return seam.handles[i];
  const count=seam.anchors.length;
  if(count<2)return null;
  const outgoing=seam.segments?.[i]??seam.tool;
  const incoming=seam.segments?.[(i+count-1)%count]??seam.tool;
  if(outgoing!=="pen" && incoming!=="pen")return null;
  const prev=seam.anchors[i===0?(seam.closed?count-1:0):i-1];
  const next=seam.anchors[i===count-1?(seam.closed?0:i):i+1];
  const pin=seam.anchors[i];
  const target=pinPosition(mesh,pin,false).addScaledVector(
    pinPosition(mesh,next,false).sub(pinPosition(mesh,prev,false)),(seam.bends?.[i]??1)/6);
  return walk(mesh,pin,target);
}

export function anchorPatch(mesh,seam,i,pin,tangent) {
  const handles=seam.anchors.map((_,k)=>seam.handles?.[k]??null);
  if(tangent){handles[i]=pin;return {handles};}
  const anchors=seam.anchors.map((a,k)=>k===i?pin:a);
  if(!handles[i])return {anchors};
  const delta=pinPosition(mesh,pin,false).sub(pinPosition(mesh,seam.anchors[i],false));
  handles[i]=walk(mesh,handles[i],pinPosition(mesh,handles[i],false).add(delta));
  return {anchors,handles};
}

const reflectedPins=new WeakMap();
export function reflectPin(mesh,pin){
  if(!pin)return null;
  let cache=reflectedPins.get(mesh.geometry);
  if(!cache){cache=new Map();reflectedPins.set(mesh.geometry,cache);}
  const key=pin.join(",");
  if(cache.has(key))return cache.get(key);
  if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
  const box=mesh.geometry.boundingBox, p=pinPosition(mesh,pin,false);
  p.x=box.min.x+box.max.x-p.x;
  const {faces}=topology(mesh),near=new Vector3(),nearest=new Vector3();
  let index=0,best=Infinity;
  faces.forEach((tri,i)=>{
    const d=tri.closestPointToPoint(p,near).distanceToSquared(p);
    if(d<best){index=i;best=d;nearest.copy(near);}
  });
  const w=faces[index].getBarycoord(nearest,near);
  const result=[index,w.x,w.y];
  cache.set(key,result);cache.set(result.join(","),pin);
  return result;
}

export function shiftHemPin(mesh,pin,delta){
  if(!pin || !delta)return pin;
  const position=pinPosition(mesh,pin,false),target=position.clone();
  // Short steps keep the projection on the same side of the fitted torso.
  const steps=Math.ceil(Math.abs(delta)/.004);
  let next=pin;
  for(let i=1;i<=steps;i++){
    target.copy(pinPosition(mesh,next,false));
    const normal=topology(mesh).faces[next[0]].getNormal(new Vector3());
    const vertical=new Vector3(0,1,0).addScaledVector(normal,-normal.y);
    if(vertical.y<.12)break;
    const height=position.y+delta*i/steps;
    target.addScaledVector(vertical,(height-target.y)/vertical.y);
    next=walk(mesh,next,target);
  }
  return next;
}
