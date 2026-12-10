import { Vector3 } from "three";

export function measuredEdges(pins, path, anchors) {
  const edges = [];
  let start = 0;
  for (let i = 1; i < pins.length; i++) {
    if (pins[i] !== anchors[(edges.length + 1) % anchors.length]) continue;
    let length = 0;
    for (let k = start + 1; k <= i; k++) length += path[k].distanceTo(path[k-1]);
    let remaining = length / 2;
    let midpoint = path[start];
    for (let k = start + 1; k <= i; k++) {
      const step = path[k].distanceTo(path[k-1]);
      if (step >= remaining && step > 0) {
        midpoint = path[k-1].clone().lerp(path[k], remaining / step);
        break;
      }
      remaining -= step;
    }
    edges.push({midpoint, cm: length * 100, start, end:i});
    start = i;
  }
  return edges;
}

// Use the panel's neutral local plane for stable artwork when posing or orbiting.
export function panelUV(points, extra=[]) {
  if (!points.length) return [];
  const normal = new Vector3();
  for(let i=0;i<points.length;i+=3)normal.add(
    points[i+1].clone().sub(points[i]).cross(points[i+2].clone().sub(points[i])));
  normal.normalize();
  const up = Math.abs(normal.y)>.9 ? new Vector3(0,0,1) : new Vector3(0,1,0);
  const right = up.clone().cross(normal).normalize();
  up.crossVectors(normal,right);
  const uv = points.map(p=>[p.dot(right),p.dot(up)]);
  let left=Infinity,rightmost=-Infinity,bottom=Infinity,top=-Infinity;
  for(const [x,y] of uv){left=Math.min(left,x);rightmost=Math.max(rightmost,x);bottom=Math.min(bottom,y);top=Math.max(top,y);}
  return [...uv,...extra.map(p=>[p.dot(right),p.dot(up)])].flatMap(([x,y])=>[(x-left)/(rightmost-left||1),(y-bottom)/(top-bottom||1)]);
}
