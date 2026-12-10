import React, { useEffect, useRef } from "react";
import { outlinePins } from "./fabricPanel";
import { pinPosition } from "./mannequinSurface";

// Draw both elevations from the same surface anchors that Add outline inserts.
export default function OutlinePreview({mesh,panels}) {
  const ref=useRef(null);
  useEffect(()=>{
    if(!mesh)return;
    const ctx=ref.current.getContext("2d");
    if(!ctx)return;
    const shapes=panels.map(anchors=>{
      const pins=outlinePins(mesh,{tool:"line",closed:true,anchors});
      return pins.map(p=>pinPosition(mesh,p,false));
    });
    const all=shapes.flat();
    const xs=all.map(p=>p.x),ys=all.map(p=>p.y);
    const cx=(Math.max(...xs)+Math.min(...xs))/2,cy=(Math.max(...ys)+Math.min(...ys))/2;
    const scale=Math.min(108/(Math.max(...xs)-Math.min(...xs)),85/(Math.max(...ys)-Math.min(...ys)));
    ctx.clearRect(0,0,512,200);
    ctx.save();ctx.scale(2,2);
    for(const [index,sign] of [1,-1].entries()){
      const ordered=shapes.map(points=>({points,z:points.reduce((v,p)=>v+p.z,0)/points.length}));
      ordered.sort((a,b)=>sign*(a.z-b.z));
      ordered.forEach(({points},depth)=>{
        ctx.beginPath();
        points.forEach((p,i)=>{
          const x=64+128*index+sign*(p.x-cx)*scale,y=50-(p.y-cy)*scale;
          if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
        });
        ctx.closePath();
        ctx.fillStyle="hsl(192 22% "+(35+depth*3)+"%)";ctx.fill();
        ctx.strokeStyle="#334c51";ctx.lineWidth=.65;ctx.stroke();
      });
    }
    ctx.restore();
  },[mesh,panels]);
  return <canvas aria-hidden="true" width="512" height="200" ref={ref}/>;
}
