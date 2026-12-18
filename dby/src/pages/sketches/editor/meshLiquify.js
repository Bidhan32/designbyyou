import { Matrix4, Vector3, Plane, Raycaster } from "three";

import {indexShape,packShape,readSnapshot,unpackShape} from "./meshSnapshot.js";

// Older files have up to 512 individual strokes. New edits periodically
// fold the previous batch into the mesh, retaining a short editable tail.
const BATCH=128;
export function strokeCount(pulls){
  return pulls?.[0]?.version===1?pulls[0].strokes+pulls.length-1:pulls?.length||0;
}
export function validPulls(value){
  if(!Array.isArray(value))return [];
  const snapshot=readSnapshot(value[0]);
  const tail=value.slice(snapshot?1:0,snapshot?BATCH+1:512).filter(p=>
    Array.isArray(p)&&p.length===7&&p.every(Number.isFinite)&&
    Math.hypot(...p.slice(0,3))<2 && p[3]>=.04 && p[3]<=.5 &&
    Math.hypot(...p.slice(4))<=p[3]*.46);
  return snapshot?[snapshot,...tail]:tail;
}

// Bind once in centred, unit-size garment space. All panels, including
// disconnected seams and trims, use the same continuous displacement field.
export function bindMesh(root,span){
  root.updateWorldMatrix(true,true);
  const inv=new Matrix4().makeScale(1/span,1/span,1/span);
  if(root.parent)inv.multiply(root.parent.matrixWorld.clone().invert());
  const meshes=[];
  root.traverse(node=>{
    if(!node.isMesh || !node.geometry.attributes.position)return;
    const g=node.geometry, pos=g.attributes.position;
    const matrix=inv.clone().multiply(node.matrixWorld);
    const base=new Float32Array(pos.count*3),local=new Float32Array(pos.count*3),v=new Vector3();
    for(let i=0;i<pos.count;i++){
      v.fromBufferAttribute(pos,i).toArray(local,i*3);
      v.applyMatrix4(matrix).toArray(base,i*3);
    }
    meshes.push({g,pos,base,local,current:base.slice(),inverse:matrix.invert(),normal:g.attributes.normal?.clone()});
  });
  const v=new Vector3();
  // The centre and radius stay fixed during a pull. Compute the affected
  // vertices once, then only upload changes on panels inside the brush.
  let footprint;
  function apply(p,commit){
    const [x,y,z,r,dx,dy,dz]=p;
    if(!footprint || footprint.some((n,i)=>p[i]!==n)){
      footprint=[x,y,z,r];
      for(const mesh of meshes){
        const {current}=mesh;
        mesh.indices??=new Uint32Array(current.length/3);
        mesh.weights??=new Float32Array(current.length/3);
        mesh.count=0;
        for(let i=0;i<current.length;i+=3){
          const d=((current[i]-x)**2+(current[i+1]-y)**2+(current[i+2]-z)**2)/(r*r);
          if(d>=1)continue;
          mesh.indices[mesh.count]=i;
          mesh.weights[mesh.count++]=(1-d)**2;
        }
      }
    }
    for(const mesh of meshes){
      const {pos,current,inverse,indices,weights,count}=mesh;
      if(!count)continue;
      for(let j=0;j<count;j++){
        const i=indices[j],t=weights[j];
        v.set(current[i]+t*dx,current[i+1]+t*dy,current[i+2]+t*dz);
        if(commit)v.toArray(current,i);
        v.applyMatrix4(inverse);
        pos.setXYZ(i/3,v.x,v.y,v.z);
      }
      pos.needsUpdate=true;
      mesh.changed=true;
    }
    if(commit)footprint=null;
  }
  let saved=[],index;
  function nextStroke(pulls,pull){
    const count=pulls.length-(pulls[0]?.version===1?1:0);
    if(count<BATCH)return [...pulls,pull];
    const snapshot=packShape(meshes,index??=indexShape(meshes),strokeCount(pulls));
    if(!snapshot)throw new Error("Unable to save this garment shape.");
    return [snapshot,pull];
  }
  function restore(pulls){
    const snapshot=pulls[0]?.version===1?pulls[0]:null;
    const append=pulls.length>=saved.length && (!snapshot || saved.length>0) &&
      saved.every((p,i)=>Array.isArray(p)?Array.isArray(pulls[i])&&p.every((v,j)=>v===pulls[i][j]):
        snapshot && p.strokes===snapshot.strokes&&p.data===snapshot.data&&p.unit===snapshot.unit&&p.layout===snapshot.layout);
    const delta=!append && snapshot?unpackShape(index??=indexShape(meshes),snapshot):null;
    const start=append?saved.length:0;
    saved=pulls;
    if(footprint)apply([...footprint,0,0,0],false);
    if(!append)footprint=null;
    if(!append)for(const mesh of meshes){
      const {g,pos,base,current,local,normal,inverse}=mesh;
      mesh.changed=true;
      current.set(base);
      for(let i=0;i<base.length;i+=3){
        v.fromArray(local,i);
        if(delta){
          const j=mesh.pointIds[i/3]*3;
          if(delta[j] || delta[j+1] || delta[j+2]){
            current[i]+=delta[j];current[i+1]+=delta[j+1];current[i+2]+=delta[j+2];
            v.fromArray(current,i).applyMatrix4(inverse);
          }
        }
        pos.setXYZ(i/3,v.x,v.y,v.z);
      }
      pos.needsUpdate=true;
      if(normal)g.setAttribute("normal",normal.clone());
    }
    for(const p of pulls.slice(Math.max(start,snapshot?1:0)))apply(p,true);
    for(const mesh of meshes){
      if(!mesh.changed)continue;
      const {g}=mesh;
      mesh.changed=false;
      if(pulls.length)g.computeVertexNormals();
      g.computeBoundingBox();g.computeBoundingSphere();
    }
  }
  return {restore,nextStroke,preview:p=>apply(p,false)};
}

export function attachBrush(canvas,camera,root,binding,span,pulls,radius,save,invalidate){
  const ray=new Raycaster(),plane=new Plane(),point=new Vector3();
  let drag,frame;
  function aim(e){
    const rect=canvas.getBoundingClientRect();
    ray.setFromCamera({x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height},camera);
  }
  function down(e){
    if(drag||!e.isPrimary||e.button!==0)return;
    aim(e);
    const hit=ray.intersectObject(root,true)[0];
    if(!hit)return;
    plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(point),hit.point);
    const start=root.parent.worldToLocal(hit.point.clone()).divideScalar(span);
    drag={id:e.pointerId,start,x:e.clientX,y:e.clientY};
    canvas.setPointerCapture(e.pointerId);
  }
  function move(e){
    if(drag?.id!==e.pointerId)return;
    if(!drag.pull && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<3)return;
    aim(e);
    if(!ray.ray.intersectPlane(plane,point))return;
    const delta=root.parent.worldToLocal(point).divideScalar(span).sub(drag.start).clampLength(0,radius*.45);
    drag.pull=[...drag.start.toArray(),radius,...delta.toArray()];
    if(!frame)frame=requestAnimationFrame(()=>{
      frame=0;
      if(drag?.pull){binding.preview(drag.pull);invalidate();}
    });
  }
  function finish(e){
    if(!drag || (e && drag.id!==e.pointerId))return;
    if(e?.type==="pointerup")move(e);
    const {id,pull}=drag;
    drag=null;
    cancelAnimationFrame(frame);frame=0;
    if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
    if(pull)binding.preview([...pull.slice(0,4),0,0,0]);
    invalidate();
    if(e?.type==="pointerup"&&pull&&Math.hypot(...pull.slice(4))>.001)save(binding.nextStroke(pulls,pull));
  }
  const events={pointerdown:down,pointermove:move,pointerup:finish,pointercancel:finish,lostpointercapture:finish};
  for(const [type,fn] of Object.entries(events))canvas.addEventListener(type,fn);
  return ()=>{
    for(const [type,fn] of Object.entries(events))canvas.removeEventListener(type,fn);
    finish();
  };
}
