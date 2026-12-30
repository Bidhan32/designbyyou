import {memo,useEffect,useRef,useState} from "react";
import {fabricFamilies,textiles,textileTile} from "../brushes/TextileBrush";
import {fabricPreviews} from "../brushes/fabricPreviews";

const previews=new Map();
for(const [file,ids] of fabricPreviews){
  ids.forEach((id,i)=>previews.set(id,{file,left:-(i%4)*100+"%",top:-Math.floor(i/4)*100+"%"}));
}

export const FabricSwatch=memo(function FabricSwatch({item}){
  const preview=previews.get(item.id);
  const [failed,setFailed]=useState(null);
  if(!preview||failed===preview.file)return <RenderedSwatch item={item}/>;
  return <span aria-hidden="true" className="mb-1 flex h-14 w-full items-center justify-center overflow-hidden rounded bg-[#645c69]">
    <span className="relative aspect-square w-full min-w-14 shrink-0 overflow-hidden">
      <img alt="" loading="lazy" decoding="async" draggable={false}
        src={"/fabric-previews/"+preview.file} onError={()=>setFailed(preview.file)}
        className="absolute max-w-none" style={{width:"400%",height:"400%",left:preview.left,top:preview.top}}/>
    </span>
  </span>;
});

// Only the catalogue thumbnails are deferred. Active strokes and exports stay synchronous.
const pending=new Set();
let frame=null;
function drawNext(){
  frame=null;
  const start=performance.now();
  for(const draw of pending){
    pending.delete(draw);
    draw();
    if(performance.now()-start>=6)break;
  }
  if(pending.size)frame=requestAnimationFrame(drawNext);
}
function RenderedSwatch({item}){
  const ref=useRef(null);
  useEffect(()=>{
    const canvas=ref.current;
    const draw=()=>{
      const ctx=canvas.getContext("2d");
      if(!ctx)return;
      const tile=textileTile(item.id,item.color);
      ctx.clearRect(0,0,128,128);
      ctx.drawImage(tile,0,0,128,128);
      observer?.disconnect();
    };
    let observer;
    if(typeof IntersectionObserver==="undefined"){draw();return;}
    observer=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting){pending.delete(draw);return;}
      pending.add(draw);
      if(frame===null)frame=requestAnimationFrame(drawNext);
    });
    observer.observe(canvas);
    return ()=>{observer.disconnect();pending.delete(draw);};
  },[item]);
  return <canvas ref={ref} width="128" height="128" aria-hidden="true"
    className="mb-1 h-14 w-full rounded bg-[#645c69] object-cover"/>;
}

const categories=fabricFamilies.map(value=>({
  value,count:textiles.filter(entry=>entry.family===value).length
}));

export default function FabricCategory({value,onChange}){
  return <label className="flex min-w-0 shrink-0 items-center gap-2 text-xs font-medium">
    <span className="shrink-0 text-muted">{textiles.length} fabrics</span>
    <select aria-label="Fabric type" value={value} onChange={e=>onChange(e.target.value)}
      className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-sm text-ink">
      {categories.map(entry=><option key={entry.value} value={entry.value}>{entry.value} ({entry.count})</option>)}
    </select>
  </label>;
}
