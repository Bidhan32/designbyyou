import { pinAtHit } from "./mannequinSurface.js";
import React, { useMemo, useRef } from "react";
import { Vector3, Raycaster } from "three";
import { nearbyFaces } from "./fabricPanel.js";

// An orthographic drafting plane through the selected panel. Length labels
// come from the fitted 3D edge even when the panel curves away from the plane.
export default function FlatOutline({path,edges,seam,mesh,neutral,sample,anchor,handle,onPick,onPreview,onMove}) {
  const drag=useRef(null);
  const basis=useMemo(()=>{
    const n=new Vector3(), temp=new Vector3();
    for(const pin of seam.anchors){sample(pin,0,temp);n.add(temp);}
    n.normalize();
    const up=Math.abs(n.y)>.9?new Vector3(0,0,1):new Vector3(0,1,0);
    const right=up.clone().cross(n).normalize();
    up.crossVectors(n,right);
    const project=p=>({x:100*p.dot(right),y:-100*p.dot(up)});
    const points=path.map(project);
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    const left=Math.min(...xs),top=Math.min(...ys);
    const size=Math.max(8,Math.max(...xs)-left,Math.max(...ys)-top);
    return {n,up,right,project,size,view:[left-size*.22,top-size*.22,size*1.44,size*1.44].join(" ")};
  },[path,seam.anchors,sample]);
  const plane=drag.current?.plane||basis;
  const coords=p=>{const {x,y}=plane.project(p);return [x,y];};
  const r=plane.size*.025;
  function position(event){
    const svg=event.currentTarget.ownerSVGElement;
    const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;
    return p.matrixTransform(svg.getScreenCTM().inverse());
  }
  function move(event){
    const d=drag.current;
    if(!d || d.pointer!==event.pointerId)return;
    const p=position(event);
    const target=d.origin.clone().addScaledVector(plane.right,(p.x-d.start.x)/100)
      .addScaledVector(plane.up,(d.start.y-p.y)/100).addScaledVector(plane.n,2);
    const allowed=nearbyFaces(neutral,d.pin[0],12);
    const hit=new Raycaster(target,plane.n.clone().negate()).intersectObject(mesh,false).find(h=>allowed.has(h.faceIndex));
    if(!hit)return;
    const pin=pinAtHit(mesh,hit.faceIndex,hit.point);
    if(pin){d.pin=pin;d.moved=true;onPreview(d.i,pin,d.tangent);}
  }
  function control(pin,i,tangent=false){
    const [cx,cy]=coords(sample(pin,(seam.clearance??1.5)/100));
    return <circle key={(tangent?"handle":"anchor")+i} cx={cx} cy={cy} r={r} fill={tangent?"#447bcb":anchor===i?"#c08026":"#373038"}
      onPointerDown={e=>{
        e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);
        drag.current={pointer:e.pointerId,plane,start:position(e),origin:sample(pin,0),pin,i,tangent};onPick(i);
      }} onPointerMove={move} onPointerCancel={()=>{drag.current=null;onPreview(null);}}
      onPointerUp={event=>{const d=drag.current;
        if(d && !d.moved){
          const end=position(event);
          if(Math.hypot(end.x-d.start.x,end.y-d.start.y)>.001)move(event);
        }
        drag.current=null;if(d?.moved)onMove(d.i,d.pin,d.tangent);onPreview(null);}}/>;
  }

  return <svg aria-label="Flat panel outline" viewBox={plane.view} className="h-44 w-44 rounded-md border border-line bg-surface shadow-md sm:h-56 sm:w-56"
    style={{touchAction:"none",pointerEvents:"auto"}} onPointerDown={e=>e.stopPropagation()}>
    <polyline points={path.map(p=>coords(p).join(",")).join(" ")} fill={seam.closed?"#dcdfde":"none"} stroke="#514957" strokeWidth={r*.28}/>
    {edges.map(({midpoint,cm},i)=>{const [x,y]=coords(midpoint);return <text key={i} x={x+r} y={y-r} fontSize={r*1.7} fill="currentColor">{cm.toFixed(2)}</text>;})}
    {handle && <polyline points={[seam.anchors[anchor],handle].map(pin=>coords(sample(pin,seam.clearance/100)).join(",")).join(" ")} stroke="#447bcb" strokeWidth={r*.25}/>}
    {seam.anchors.map((p,i)=>control(p,i))}
    {handle && control(handle,anchor,true)}
  </svg>;
}

