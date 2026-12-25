import {Box3, BufferGeometry, Float32BufferAttribute, Vector3} from "three";

// Only the displayed mesh changes. Keep original face indices for future pins.
const sources = new WeakMap();
export function pinSurface(mesh,face,faceIndex) {
  const original=sources.get(mesh.geometry);
  if(!original)return {geometry:mesh.geometry,face};
  const indices=original.faces.get(faceIndex);
  return {geometry:original.geometry,face:indices || face};
}

// Intersect a tapered slit with the front layer. Each plane keeps its positive side.
function wedge(a,b,normal,start,end,depth) {
  const axis=b.clone().sub(a);
  const length=axis.length();
  if(length<1e-7)return null;
  axis.normalize();
  const side=new Vector3().crossVectors(normal,axis).normalize();
  const up=new Vector3().crossVectors(axis,side);
  if(side.lengthSq()<.99)return null;
  const slope=(end-start)/length;
  const plane=(v,p,offset=0)=>[v,offset-v.dot(p)];
  const bounds=new Box3().setFromPoints([a,b]).expandByScalar(depth+start+end);
  return {bounds,planes:[
    plane(axis,a,.00002),plane(axis.clone().negate(),b,.00002),
    plane(side.clone().addScaledVector(axis,slope),a,start),
    plane(side.negate().addScaledVector(axis,slope),a,start),
    plane(up,a,depth),plane(up.clone().negate(),a,depth)
  ]};
}

export function slitSegments(curve,path,size,open) {
  const count=Math.max(1,Math.ceil((path.length-1)*open));
  const cuts=[];
  let previous=curve.getPoint(0);
  for(let i=0;i<count;i++) {
    const t=i*open/count, next=curve.getPoint((i+1)*open/count);
    const n=path[Math.round(t*(path.length-1))].normal;
    const cut=wedge(previous,next,n,size*.85*(open-t),size*.85*open*(1-(i+1)/count),size*.26);
    if(cut)cuts.push(cut);
    previous=next;
  }
  return cuts;
}

// Split convex polygons only at crossed boundaries. New vertices carry an
// interpolation recipe for all UV sets, normals, vertex colours and tangents.
function subtract(poly,planes) {
  let inside=poly;
  const kept=[];
  for(const [axis,offset] of planes) {
    const distances=inside.map(v=>axis.dot(v.p)+offset);
    if(distances.every(d=>d<=0))return [poly];
    if(distances.every(d=>d>=0))continue;
    const left=[],right=[];
    for(let i=0;i<inside.length;i++) {
      const j=(i+1)%inside.length,a=inside[i],b=inside[j],d=distances[i],e=distances[j];
      if(d>=0)left.push(a);
      if(d<=0)right.push(a);
      if((d<0 && e>0)||(d>0 && e<0)) {
        const t=d/(d-e);
        const v={p:a.p.clone().lerp(b.p,t),w:a.w.clone().lerp(b.w,t)};
        left.push(v);right.push(v);
      }
    }
    if(right.length>=3)kept.push(right);
    if(left.length<3)return [poly];
    inside=left;
  }
  return kept;
}

function cutPanel(mesh,cuts) {
  mesh.updateWorldMatrix(true,false);
  const geometry=mesh.geometry, {position}=geometry.attributes;
  if(!geometry.boundingBox)geometry.computeBoundingBox();
  const box=geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
  const relevant=cuts.filter(c=>box.intersectsBox(c.bounds));
  if(!relevant.length)return;
  const original=geometry.index;
  const count=original?.count ?? position.count;
  const ids=[],extra=[],faces=new Map(),groups=[];
  const point=i=>new Vector3().fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
  const triBox=new Box3();
  const index=i=>original?original.getX(i):i;
  function append(v,face) {
    if(v.id==null) {
      v.id=position.count+extra.length;
      extra.push({w:v.w,face});
    }
    ids.push(v.id);
  }
  let changed=false;
  for(const range of geometry.groups.length?geometry.groups:[{start:0,count,materialIndex:0}]) {
    const start=ids.length;
    for(let i=range.start;i<range.start+range.count;i+=3) {
      const a=index(i),b=index(i+1),c=index(i+2);
      const pa=point(a),pb=point(b),pc=point(c);
      triBox.makeEmpty().expandByPoint(pa).expandByPoint(pb).expandByPoint(pc);
      let polys=null;
      for(const cut of relevant) {
        if(!triBox.intersectsBox(cut.bounds))continue;
        polys??=[[{p:pa,id:a,w:new Vector3(1,0,0)},{p:pb,id:b,w:new Vector3(0,1,0)},{p:pc,id:c,w:new Vector3(0,0,1)}]];
        polys=polys.flatMap(poly=>subtract(poly,cut.planes));
        if(!polys.length)break;
      }
      if(!polys || (polys.length===1 && polys[0].length===3 && polys[0][0].id===a && polys[0][1].id===b && polys[0][2].id===c)) {
        ids.push(a,b,c);continue;
      }
      changed=true;
      const face={a,b,c};
      for(const poly of polys)for(let j=1;j+1<poly.length;j++) {
        faces.set(ids.length/3,face);
        append(poly[0],face);append(poly[j],face);append(poly[j+1],face);
      }
    }
    groups.push({start,count:ids.length-start,materialIndex:range.materialIndex});
  }
  if(!changed)return;
  const display=new BufferGeometry();
  display.setIndex(ids);
  if(geometry.groups.length)display.groups=groups;
  for(const [key,attr] of Object.entries(geometry.attributes)) {
    const n=attr.itemSize;
    const values=new Float32Array((position.count+extra.length)*n);
    for(let i=0;i<attr.count;i++)for(let k=0;k<n;k++)values[i*n+k]=attr.getComponent(i,k);
    extra.forEach(({w,face},i)=>{
      for(let k=0;k<n;k++)values[(i+position.count)*n+k]=
        values[face.a*n+k]*w.x+values[face.b*n+k]*w.y+values[face.c*n+k]*w.z;
    });
    display.setAttribute(key,new Float32BufferAttribute(values,n));
  }
  sources.set(display,{geometry,faces});
  mesh.geometry=display;
  return ()=>{
    if(mesh.geometry===display)mesh.geometry=geometry;
    display.dispose();
  };
}

export function applyOpenings(cuts) {
  const restore=[];
  for(const [mesh,sections] of cuts) {
    const undo=cutPanel(mesh,sections);
    if(undo)restore.push(undo);
  }
  return ()=>restore.forEach(undo=>undo());
}
