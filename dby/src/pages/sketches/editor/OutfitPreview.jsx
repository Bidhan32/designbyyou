import {createFrameQueue} from "./touchViewport";
import React,{useEffect,useRef,useMemo} from "react";

export function trimBounds(scene,canvas,point){
  const {width,height}=scene;
  const edge=Math.min(width,height)*point.size/100;
  const ratio=edge/Math.max(1,canvas.width,canvas.height);
  const w=canvas.width*ratio,h=canvas.height*ratio;
  return {width:w,height:h,x:Math.max(0,Math.min(width-w,width*point.x-w/2)),
    y:Math.max(0,Math.min(height-h,height*point.y-h/2))};
}

export default function OutfitPreview({scene,canvas,point,change,refresh}){
  const ref=useRef(null);
  const queue=useMemo(()=>createFrameQueue(draw=>draw()),[]);
  useEffect(()=>()=>queue.cancel(),[queue]);
  useEffect(()=>{
    function draw(){
      const c=ref.current,trim=canvas.current;
      if(!c||!trim?.width||!trim.height)return;
      const ctx=c.getContext("2d");
      const {x,y,width,height}=trimBounds(scene,trim,point);
      ctx.setTransform(1,0,0,1,0,0);
      ctx.clearRect(0,0,c.width,c.height);
      ctx.globalCompositeOperation="source-over";
      ctx.scale(c.width/scene.width,c.height/scene.height);
      ctx.drawImage(trim,x,y,width,height);
      ctx.setTransform(1,0,0,1,0,0);
      if(scene.clip){
        ctx.globalCompositeOperation="destination-in";
        ctx.drawImage(scene.clip,0,0);
      }
      ctx.globalCompositeOperation="destination-over";
      ctx.drawImage(scene.image,0,0);
    }
    // Keep one frame queued during continuous dragging. A changed swatch
    // requests the same frame instead of cancelling the gesture preview.
    const request=()=>typeof requestAnimationFrame==="undefined"?draw():queue.schedule(draw);
    refresh.current=request;
    request();
    return ()=>{refresh.current=null;};
  },[scene,canvas,point,queue,refresh]);
  function move(e){
    const r=e.currentTarget.getBoundingClientRect();
    change({...point,x:Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),y:Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))});
  }
  return <div className="space-y-1 rounded-lg border border-line bg-surface p-2 text-xs">
    <p>Tap or drag to position on your design. Use arrow keys for fine adjustments.</p>
    <canvas ref={ref} tabIndex={0} aria-label="Live accessory placement" width={scene.image.width} height={scene.image.height}
      className="mx-auto block max-h-[29dvh] max-w-full touch-none rounded bg-subtle" style={{backgroundColor:typeof scene.background==="string"?scene.background:undefined}}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);move(e);}}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))move(e);}}
      onKeyDown={e=>{
        const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
        if(!step)return;
        e.preventDefault();
        change({...point,x:Math.min(1,Math.max(0,point.x+step[0]*.01)),y:Math.min(1,Math.max(0,point.y+step[1]*.01))});
      }}/>
    <label className="flex items-center gap-2">Size {point.size}%
      <input className="h-11 min-w-0 flex-1" type="range" min="1" max="100" value={point.size} onChange={e=>change({...point,size:Number(e.target.value)})}/>
    </label>
  </div>;
}
