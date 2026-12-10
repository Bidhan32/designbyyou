import { Box3, Vector3 } from "three";

export const measureKeys = ["height","chest","waist","hips"];
const bands = ["hips","waist","chest"];

// Intersect the indexed skin with a horizontal plane. Stitch across UV seams by
// position and choose the closed torso contour that spans the body centreline.
export function section(geometry, y, centerX) {
  const positions=geometry.attributes.position, index=geometry.index;
  const links=new Map(), points=new Map();
  const key=p=>Math.round(p.x*1e5)+","+Math.round(p.z*1e5);
  for(let i=0;i<index.count;i+=3){
    const hits=[];
    for(let k=0;k<3;k++){
      const a=index.getX(i+k), b=index.getX(i+(k+1)%3);
      const ya=positions.getY(a), yb=positions.getY(b);
      if((ya>y)===(yb>y))continue;
      const t=(y-ya)/(yb-ya);
      const p=new Vector3().fromBufferAttribute(positions,a).lerp(new Vector3().fromBufferAttribute(positions,b),t);
      const id=key(p);
      points.set(id,{a,b,t,p});
      hits.push(id);
    }
    if(hits.length!==2 || hits[0]===hits[1])continue;
    for(let k=0;k<2;k++){
      if(!links.has(hits[k]))links.set(hits[k],new Set());
      links.get(hits[k]).add(hits[1-k]);
    }
  }
  const seen=new Set(), loops=[];
  for(const start of links.keys()){
    if(seen.has(start))continue;
    let id=start, previous=null;
    const loop=[];
    while(id!==undefined && !seen.has(id)){
      seen.add(id); loop.push(points.get(id));
      const neighbors=links.get(id);
      const next=neighbors?.size===2 ? [...neighbors].find(k=>k!==previous) : undefined;
      previous=id; id=next;
    }
    if(id!==start || loop.length<3)continue;
    const box=new Box3().setFromPoints(loop.map(v=>v.p));
    if(box.min.x<centerX && box.max.x>centerX)loops.push({loop,width:box.max.x-box.min.x});
  }
  loops.sort((a,b)=>b.width-a.width);
  if(!loops.length)throw Error("The mannequin has no closed torso section at this landmark.");
  return loops[0].loop;
}

function contour(positions,ring){
  return ring.map(({a,b,t})=>new Vector3().fromBufferAttribute(positions,a).lerp(new Vector3().fromBufferAttribute(positions,b),t));
}
function perimeter(points){
  return points.reduce((sum,p,i)=>sum+p.distanceTo(points[(i+1)%points.length]),0)*100;
}
export function calibrate(geometry,sex){
  geometry.computeBoundingBox();
  const box=geometry.boundingBox, center=box.getCenter(new Vector3());
  const height=box.max.y-box.min.y;
  // Fixed neutral-pose landmarks for the bundled Niclas bodies.
  const fractions=sex==="female"?[0.536,0.62,0.745]:[0.54,0.63,0.752];
  const levels=bands.map((key,i)=>{
    const y=box.min.y+height*fractions[i];
    const ring=section(geometry,y,center.x);
    const bounds=new Box3().setFromPoints(ring.map(r=>r.p));
    return {key,y,ring,center:bounds.getCenter(new Vector3()),base:perimeter(ring.map(r=>r.p))};
  });
  return {height:height*100,levels,original:geometry.attributes.position.clone(),floor:box.min.y,center};
}

export function measurementLimits(base,key){
  return [Math.ceil(base*(key==="height"?.85:.8)),Math.floor(base*(key==="height"?1.15:1.25))];
}

function influence(y, level, previous, next){
  // Keep the immediate neighborhood of each ring at a constant scale.
  // Smoothly taper between landmarks and into the thighs and shoulders.
  const delta=y-level, gap=delta<0 ? level-previous : next-level;
  const u=Math.max(0,Math.min(1,(Math.abs(delta)-.035)/(gap-.07)));
  return 1-u*u*(3-2*u);
}

function targetValue(targets,base,key){
  if(!Number.isFinite(targets[key]))return base;
  const [lo,hi]=measurementLimits(base,key);
  return Math.min(hi,Math.max(lo,targets[key]));
}

// Each landmark has a fixed influence in the rest pose. Cache its offsets so
// dragging a slider only blends the three sets of displacements.
const calibrationOffsets=new WeakMap();
export function deformSurface(geometry,calibration,targets={}){
  const {original,levels}=calibration;
  let offsets=calibrationOffsets.get(calibration);
  if(!offsets){
    offsets=levels.map(({center,y},n)=>{
      const data=new Float32Array(original.count*2);
      for(let i=0;i<original.count;i++){
        const x=original.getX(i)-center.x;
        const lateral=Math.min(1,Math.max(0,(.34-Math.abs(x))/.10));
        const weight=lateral*influence(original.getY(i),y,levels[n-1]?.y??y-.21,levels[n+1]?.y??y+.14);
        data[i*2]=x*weight;
        data[i*2+1]=(original.getZ(i)-center.z)*weight;
      }
      return data;
    });
    calibrationOffsets.set(calibration,offsets);
  }
  const changes=levels.map(({base,key})=>targetValue(targets,base,key)/base-1);
  const pos=geometry.attributes.position;
  for(let i=0;i<pos.count;i++){
    let x=original.getX(i),z=original.getZ(i);
    for(let n=0;n<offsets.length;n++){
      x+=changes[n]*offsets[n][i*2]; z+=changes[n]*offsets[n][i*2+1];
    }
    pos.setXYZ(i,x,original.getY(i),z);
  }
  pos.needsUpdate=true;
  geometry.computeVertexNormals();
}

export function fitGeometry(geometry,calibration,targets={}){
  deformSurface(geometry,calibration,targets);
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  const {height,levels}=calibration, pos=geometry.attributes.position;
  const heightScale=targetValue(targets,height,"height")/height;
  const values={height:height*heightScale};
  for(const {key,ring} of levels)values[key]=perimeter(contour(pos,ring));
  return {heightScale,values};
}

export function posedRing(mesh,ring){
  const a=new Vector3(), b=new Vector3();
  return ring.map(edge=>mesh.localToWorld(mesh.getVertexPosition(edge.a,a).lerp(mesh.getVertexPosition(edge.b,b),edge.t).clone()));
}
