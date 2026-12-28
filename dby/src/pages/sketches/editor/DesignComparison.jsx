import {useLayoutEffect,useRef,useState} from "react";
import useModalFocus from "../../../components/useModalFocus";

export default function DesignComparison({before,after,onClose}){
  const dialog=useModalFocus(true,onClose);
  const canvas=useRef(null);
  const [split,setSplit]=useState(50);
  useLayoutEffect(()=>{
    const target=canvas.current,ctx=target.getContext("2d");
    const {width,height}=target;
    const divide=Math.round(width*split/100);
    ctx.clearRect(0,0,width,height);
    for(const [scene,start,end] of [[before,0,divide],[after,divide,width]]){
      ctx.save();
      ctx.beginPath();
      ctx.rect(start,0,end-start,height);
      ctx.clip();
      const scale=Math.min(width/scene.width,height/scene.height);
      const w=scene.width*scale,h=scene.height*scale;
      const x=(width-w)/2,y=(height-h)/2;
      ctx.fillStyle=scene.background || "#fff";
      ctx.fillRect(x,y,w,h);
      ctx.drawImage(scene.image,x,y,w,h);
      ctx.restore();
    }
    if(divide>0 && divide<width){
      ctx.fillStyle="#111";
      ctx.fillRect(divide-2,0,4,height);
      ctx.fillStyle="#efd190";
      ctx.fillRect(divide-1,0,2,height);
    }
  },[before,after,split]);
  function slide(e){
    const box=e.currentTarget.getBoundingClientRect();
    setSplit(Math.max(0,Math.min(100,Math.round((e.clientX-box.left)*100/box.width))));
  }
  return <div className="fixed inset-0 z-[220] grid place-items-center bg-black/70 p-2">
    <section ref={dialog} role="dialog" aria-modal="true" aria-label="Before and after" tabIndex={-1}
      className="flex max-h-[96dvh] w-full max-w-3xl flex-col overflow-y-auto rounded-xl bg-surface p-3 text-sm text-ink">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Before and after</h2>
        <button type="button" className="min-h-11 px-3 text-action" onClick={onClose}>Done</button>
      </div>
      <canvas ref={canvas} width={after.image.width} height={after.image.height}
        className="mx-auto block min-h-0 max-h-[65dvh] max-w-full cursor-ew-resize touch-none bg-subtle"
        aria-label="Drag to compare the two versions"
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);slide(e);}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))slide(e);}}/>
      <div className="flex shrink-0 items-center gap-3">
        <button type="button" className="min-h-11" onClick={()=>setSplit(100)}>Before</button>
        <input type="range" min="0" max="100" className="h-11 min-w-0 flex-1 accent-action"
          aria-label="Show before" aria-valuetext={split+"% before"} value={split} onChange={e=>setSplit(+e.target.value)}/>
        <button type="button" className="min-h-11" onClick={()=>setSplit(0)}>After</button>
      </div>
    </section>
  </div>;
}
