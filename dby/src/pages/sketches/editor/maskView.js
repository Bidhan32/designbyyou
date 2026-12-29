export const fitView = {scale:1,x:0,y:0};

export function gesture(points) {
  const [a,b=a]=points;
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.hypot(b.x-a.x,b.y-a.y)};
}

// Keep the same artwork point beneath a moving pinch midpoint until an edge is reached.
export function transformView(view,rect,from,to,factor) {
  const scale=Math.min(8,Math.max(1,view.scale*factor));
  const position=(axis,length)=>Math.min(0,Math.max(length*(1-scale),
    to[axis]-(from[axis]-view[axis])*scale/view.scale));
  return {scale,x:position("x",rect.width),y:position("y",rect.height)};
}
