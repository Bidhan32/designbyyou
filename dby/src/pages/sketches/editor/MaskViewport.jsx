import { useEffect, useRef, useState } from "react";
import { Hand, Maximize2, Minimize2, Minus, Plus } from "lucide-react";
import { fitView, gesture, transformView } from "./maskView";

const button="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md border border-line px-2 text-xs font-semibold disabled:opacity-40 aria-pressed:bg-action aria-pressed:text-on-action";

export default function MaskViewport({children,expanded,setExpanded,onRollback,onFit,focus,compact=false}) {
  const stage=useRef(null);
  const pointers=useRef(new Map());
  const navigating=useRef(false);
  const rollback=useRef(null);
  const [view,setView]=useState(fitView);
  const [pan,setPan]=useState(false);
  const canPan=pan && view.scale>1;

  const [panel,setPanel]=useState(focus);
  if(panel!==focus){
    setPanel(focus);
    setView(fitView);
    setPan(false);
  }
  if(pan && view.scale===1)setPan(false);
  useEffect(()=>{
    const node=stage.current;
    const wheel=e=>{
      e.preventDefault();
      if(pointers.current.size)return;
      const rect=node.getBoundingClientRect();
      const point={x:e.clientX-rect.left,y:e.clientY-rect.top};
      const delta=e.deltaY*(e.deltaMode ? 16 : 1);
      const factor=Math.exp(-Math.max(-300,Math.min(300,delta))*.002);
      setView(old=>transformView(old,rect,point,point,factor));
    };
    node.addEventListener("wheel",wheel,{passive:false});
    let previous=node.getBoundingClientRect();
    const observer=new ResizeObserver(()=>{
      const rect=node.getBoundingClientRect();
      const {width,height}=previous;
      previous=rect;
      if(width && height && (width!==rect.width || height!==rect.height)){
        setView(old=>({...old,x:old.x*rect.width/width,y:old.y*rect.height/height}));
      }
    });
    observer.observe(node);
    return ()=>{node.removeEventListener("wheel",wheel);observer.disconnect();};
  },[]);

  function zoom(factor){
    const rect=stage.current.getBoundingClientRect();
    const center={x:rect.width/2,y:rect.height/2};
    setView(old=>transformView(old,rect,center,center,factor));
  }
  function handle(e){
    const map=pointers.current;
    const id=e.pointerId;
    if(e.type==="pointerdown"){
      if(e.button!==0)return;
      if(!map.size){
        navigating.current=canPan;
        // Retain the immutable pre-stroke layer state if this becomes a pinch.
        rollback.current=canPan ? null : onRollback;
      }else if(!navigating.current){
        rollback.current?.();
        rollback.current=null;
        navigating.current=true;
      }
      map.set(id,{x:e.clientX,y:e.clientY});
      const target=navigating.current ? stage.current : (e.target.ownerSVGElement || e.target);
      target.setPointerCapture(id);
    }else if(!map.has(id))return;
    if(navigating.current){
      e.stopPropagation();
      e.preventDefault();
      if(e.type==="pointermove"){
        const before=gesture(map.values());
        map.set(id,{x:e.clientX,y:e.clientY});
        const after=gesture(map.values());
        const rect=stage.current.getBoundingClientRect();
        const local=p=>({x:p.x-rect.left,y:p.y-rect.top});
        const factor=before.distance>1 && after.distance>1 ? after.distance/before.distance : 1;
        setView(old=>transformView(old,rect,local(before),local(after),factor));
      }
    }else if(e.type==="pointermove"){
      map.set(id,{x:e.clientX,y:e.clientY});
    }
    if(e.type==="pointerup" || e.type==="pointercancel" || e.type==="lostpointercapture"){
      map.delete(id);
      if(!map.size){navigating.current=false;rollback.current=null;}
    }
  }

  return <div className="min-w-0 shrink-0 space-y-1">
    <div role="group" aria-label="Mask view" className="flex flex-wrap items-center justify-center gap-1">
      <button type="button" className={button} aria-label="Zoom out" disabled={view.scale<=1} onClick={()=>zoom(1/1.5)}><Minus size={16}/></button>
      <span className="w-11 text-center text-xs tabular-nums">{Math.round(view.scale*100)}%</span>
      <button type="button" className={button} aria-label="Zoom in" disabled={view.scale>=8} onClick={()=>zoom(1.5)}><Plus size={16}/></button>
      <button type="button" className={button} onClick={()=>{setView(fitView);setPan(false);onFit?.();}}>Fit</button>
      <button type="button" className={button} disabled={view.scale<=1} aria-pressed={canPan} onClick={()=>setPan(!canPan)}><Hand size={15}/>Pan</button>
      <button type="button" className={button} aria-label={expanded?"Exit full screen":"Full screen"} title={expanded?"Exit full screen":"Full screen"} onClick={()=>setExpanded(!expanded)}>
        {expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>}
      </button>
    </div>
    <p className="text-center text-xs text-muted">{canPan?"Drag to move. Turn Pan off to edit.":"Scroll or pinch to zoom. Drag with two fingers to move."}</p>
    <div data-mask-stage ref={stage} className={"mx-auto touch-none select-none overflow-hidden rounded-lg "+(compact?"w-fit max-w-full ":"w-full ")+(canPan?"cursor-grab":"")}
      onPointerDownCapture={handle} onPointerMoveCapture={handle} onPointerUpCapture={handle}
      onPointerCancelCapture={handle} onLostPointerCaptureCapture={handle}>
      <div className="origin-top-left" style={{transform:`translate(${view.x}px,${view.y}px) scale(${view.scale})`}}>
        {children}
      </div>
    </div>
  </div>;
}
