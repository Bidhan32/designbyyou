import { CatmullRomCurve3, Triangle, Vector3 } from "three";

// A pin is a triangle index and two barycentric weights. The third weight
// is implicit. This representation survives posing, zooming, and save/load.
function triangle(mesh, face, posed, target) {
  const geometry = mesh.geometry;
  [target.a, target.b, target.c].forEach((v, corner) => {
    const index = geometry.index.getX(face * 3 + corner);
    if (posed) mesh.getVertexPosition(index, v);
    else v.fromBufferAttribute(geometry.attributes.position, index);
  });
  return target;
}

export function pinAtHit(mesh, face, worldPoint) {
  const t = triangle(mesh, face, true, new Triangle());
  const weights = t.getBarycoord(mesh.worldToLocal(worldPoint.clone()), new Vector3());
  return weights && [face, weights.x, weights.y];
}

export function pinPosition(mesh, pin, posed = true, lift = 0) {
  const [face, a, b] = pin;
  const t = triangle(mesh, face, posed, new Triangle());
  const normal = lift ? t.getNormal(new Vector3()).multiplyScalar(lift) : null;
  const p = t.a.multiplyScalar(a).addScaledVector(t.b, b).addScaledVector(t.c, 1-a-b);
  if (normal) p.add(normal);
  return posed ? mesh.localToWorld(p) : p;
}

const grids = new WeakMap();
function surfaceIndex(mesh) {
  const geometry = mesh.geometry;
  if (grids.has(geometry)) return grids.get(geometry);
  geometry.computeBoundingBox();
  const cell = geometry.boundingBox.getSize(new Vector3()).length() / 55;
  const bins = new Map(), faces = [];
  const key = (x,y,z) => x + "," + y + "," + z;
  for (let i=0; i<geometry.index.count/3; i++) {
    const t = triangle(mesh, i, false, new Triangle());
    faces.push(t);
    const low = t.a.clone().min(t.b).min(t.c).divideScalar(cell).floor();
    const high = t.a.clone().max(t.b).max(t.c).divideScalar(cell).floor();
    for (let x=low.x;x<=high.x;x++) for(let y=low.y;y<=high.y;y++) for(let z=low.z;z<=high.z;z++) {
      const k=key(x,y,z);
      if (!bins.has(k)) bins.set(k,[]);
      bins.get(k).push(i);
    }
  }
  function project(point) {
    const c=point.clone().divideScalar(cell).floor();
    let best=Infinity, face=-1;
    const scratch=new Vector3(), nearest=new Vector3();
    function check(i) {
      faces[i].closestPointToPoint(point,scratch);
      const d=scratch.distanceToSquared(point);
      if(d<best){best=d;face=i;nearest.copy(scratch);}
    }
    const candidates=new Set();
    for(let x=-1;x<=1;x++) for(let y=-1;y<=1;y++) for(let z=-1;z<=1;z++)
      for(const i of bins.get(key(c.x+x,c.y+y,c.z+z)) || []) candidates.add(i);
    candidates.forEach(check);
    if(best>cell*cell) faces.forEach((_,i)=>check(i));
    const w=faces[face].getBarycoord(nearest,scratch);
    return w ? [face,w.x,w.y] : null;
  }
  const index={cell,project};
  grids.set(geometry,index);
  return index;
}

// Sample the curve on the neutral surface once. Only its pinned points
// need skinning when the shoulder pose changes.
export function seamSamples(mesh, anchors) {
  if(anchors.length<2) return anchors;
  const {cell,project}=surfaceIndex(mesh);
  const points=anchors.map(pin=>pinPosition(mesh,pin,false));
  const curve=new CatmullRomCurve3(points);
  const result=[anchors[0]];
  for(let i=1;i<anchors.length;i++){
    const count=Math.min(90,Math.max(4,Math.ceil(points[i].distanceTo(points[i-1])/(cell/3))));
    for(let j=1;j<count;j++){
      const pin=project(curve.getPoint((i-1+j/count)/(points.length-1)));
      if(pin) result.push(pin);
    }
    result.push(anchors[i]);
  }
  return result;
}
