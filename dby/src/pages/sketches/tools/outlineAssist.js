export function outlineAssist(state) {
  return state?.fill?.autoClose ?? Object.values(state?.objects || {}).some(
    item => item.metadata?.croquis?.guideId === item.id
  );
}

// Distances are in screen pixels. Small taps and backtracking seams stay open.
export function closesLoop(points, zoom = 1) {
  if (points.length < 3) return false;
  const first = points[0], end = points.at(-1);
  const radius = Math.min(28, 12 / Math.max(.1, zoom));
  if (Math.hypot(first.x-end.x, first.y-end.y) > radius) return false;
  let twiceArea = 0;
  for (let i=1; i<points.length; i++) {
    const a = points[i-1], b = points[i];
    twiceArea += (a.x-first.x)*(b.y-first.y) - (a.y-first.y)*(b.x-first.x);
  }
  return Math.abs(twiceArea) > 2*radius*radius;
}

// One bounded pass, retaining pressure, endpoints and intentional corners.
export function stabilize(points, strength, zoom = 1) {
  if (points.length < 3 || !strength) return points;
  const limit = 2.5 / Math.max(.1, zoom);
  return points.map((p,i) => {
    const a = points[i-1], b = points[i+1];
    if (!a || !b) return p;
    const dx = (a.x+b.x)/2-p.x, dy = (a.y+b.y)/2-p.y;
    const distance = Math.hypot(dx,dy);
    if (distance > limit*2) return p;
    const amount = Math.min(.8*strength, limit/(distance || 1));
    return {...p, x:p.x+dx*amount, y:p.y+dy*amount};
  });
}

export function finishOutline(points, zoom) {
  if (!closesLoop(points,zoom)) return points;
  const first = points[0], end = points.at(-1);
  const result = [...points];
  if (Math.hypot(first.x-end.x, first.y-end.y)*zoom < 2) result.pop();
  result.push({...first});
  return result;
}
