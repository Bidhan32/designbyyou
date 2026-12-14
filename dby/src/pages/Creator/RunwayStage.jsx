import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Columns2, Download, Eye, Minus, Pause, Play, Plus } from "lucide-react";
import PrivateImage from "./PrivateImage";
import "./RunwayStage.css";

const studios=["Luxury Studio","Fashion Week","Minimal Studio"];
const initial={scale:1,x:0,y:0};
const clamp=(n,max)=>Math.max(-max,Math.min(n,max));

function ZoomView({children}){
  const viewport=useRef(null);
  const points=useRef(new Map());
  const [view,setView]=useState(initial);
  function move(factor,dx=0,dy=0,cx,cy){
    const rect=viewport.current.getBoundingClientRect();
    const offsetX=cx==null?0:cx-rect.left-rect.width/2;
    const offsetY=cy==null?0:cy-rect.top-rect.height/2;
    setView(prev=>{
      const scale=Math.max(1,Math.min(4,prev.scale*factor));
      const ratio=scale/prev.scale;
      return {scale,
        x:clamp(prev.x*ratio+offsetX*(1-ratio)+dx,rect.width*(scale-1)/2),
        y:clamp(prev.y*ratio+offsetY*(1-ratio)+dy,rect.height*(scale-1)/2)};
    });
  }
  useEffect(()=>{
    const node=viewport.current;
    function wheel(e){
      if(!e.deltaY)return;
      e.preventDefault();
      move(Math.exp(-clamp(e.deltaY,150)*.002),0,0,e.clientX,e.clientY);
    }
    node.addEventListener("wheel",wheel,{passive:false});
    return ()=>node.removeEventListener("wheel",wheel);
  },[]);
  function drag(e){
    const old=points.current.get(e.pointerId);
    if(!old)return;
    const other=[...points.current.values()].find(p=>p!==old);
    const x=e.clientX,y=e.clientY;
    points.current.set(e.pointerId,{x,y});
    if(!other){move(1,x-old.x,y-old.y);return;}
    const before=Math.hypot(old.x-other.x,old.y-other.y);
    const after=Math.hypot(x-other.x,y-other.y);
    if(before>1)move(after/before,(x-old.x)/2,(y-old.y)/2,(old.x+other.x)/2,(old.y+other.y)/2);
  }
  return <>
    <div ref={viewport} className="rw-viewport" data-zoom={view.scale>1}
      onDoubleClick={()=>setView(initial)}
      onPointerDown={e=>{
        if(e.button!==0 || points.current.size>=2)return;
        e.currentTarget.setPointerCapture(e.pointerId);
        points.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
      }}
      onPointerMove={drag} onLostPointerCapture={e=>points.current.delete(e.pointerId)}>
      <div className="rw-camera" style={{transform:"translate("+view.x+"px,"+view.y+"px) scale("+view.scale+")"}}>{children}</div>
    </div>
    <div className="rw-zoom">
      <button aria-label="Zoom in" disabled={view.scale>=4} onClick={()=>move(1.25)}><Plus size={16}/></button>
      <button aria-label="Reset zoom" onClick={()=>setView(initial)}>{Math.round(view.scale*100)}%</button>
      <button aria-label="Zoom out" disabled={view.scale<=1} onClick={()=>move(.8)}><Minus size={16}/></button>
    </div>
  </>;
}

function Fitting({photo,current,ready}){
  const [split,setSplit]=useState(null);
  const [holding,setHolding]=useState(false);
  const [downloadError,setDownloadError]=useState(false);
  const [failed,setFailed]=useState(false);
  async function download(){
    setDownloadError(false);
    try {
      const response=await fetch(current.url);
      if(!response.ok)throw Error();
      const blob=await response.blob();
      const anchor=document.createElement("a");
      anchor.href=URL.createObjectURL(blob);
      anchor.download="DBY-fitting."+ (blob.type.split("/")[1] || "jpg");
      anchor.click();
      setTimeout(()=>URL.revokeObjectURL(anchor.href),30000);
    }catch{setDownloadError(true);}
  }
  const comparing=split!==null;
  const release=()=>setHolding(false);
  return <>
    <ZoomView key={comparing?"compare":"single"}>
      {ready && <PrivateImage path={photo?"/creators/runway/photos/"+photo.id+"/file":null}
        fallback={photo?.url || "/images/runway/navy-tee.webp"} alt={photo?"Original fitting photo":"Sample runway model"}/>}
      {current && <div className="rw-output" data-compare={comparing} style={{"--split":split+"%",visibility:holding?"hidden":"visible"}}>
        <img src={current.url} draggable={false} alt="Your saved fitting" onLoad={()=>setFailed(false)} onError={()=>setFailed(true)}/>
      </div>}
      {comparing && !holding && <div className="rw-divider" style={{"--split":split+"%"}}/>}
    </ZoomView>
    {current && <div className="rw-options">
      {failed ? <p role="alert">Preview unavailable. Reload the page to refresh it.</p> : <>
        {comparing && <label>Before<input type="range" min="0" max="100" value={split} aria-label="Compare original and fitting"
          onChange={e=>setSplit(Number(e.target.value))}/>After</label>}
        <button className="rw-pill" aria-pressed={comparing} onClick={()=>setSplit(comparing?null:50)}><Columns2 size={15}/>{comparing?"Done":"Compare"}</button>
        <button className="rw-pill rw-hold" title="Hold to see original" aria-label="Hold to see original"
          onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);setHolding(true);}}
          onLostPointerCapture={release} onPointerUp={release} onPointerCancel={release} onBlur={release}
          onKeyDown={e=>{if([" ","Enter"].includes(e.key)){e.preventDefault();setHolding(true);}}}
          onKeyUp={release} onContextMenu={e=>e.preventDefault()}><Eye size={16}/>Hold</button>
        {downloadError?<a href={current.url} target="_blank" rel="noreferrer" className="rw-pill">Open image</a>:
          <button className="rw-pill" aria-label="Download fitting" onClick={download}><Download size={16}/></button>}
      </>}
    </div>}
    {ready && !photo && <span className="rw-sample">Sample model</span>}
  </>;
}

// Playback only reads completed images. It never changes the active fitting.
function FashionShow({slides}){
  const [index,setIndex]=useState(0);
  const [playing,setPlaying]=useState(true);
  const [failed,setFailed]=useState(false);
  const total=slides.length;
  function step(direction){
    setFailed(false);
    setIndex(i=>(i+direction+total)%total);
  }
  useEffect(()=>{
    if(!playing || failed)return;
    const timer=setTimeout(()=>setIndex(i=>(i+1)%total),4500);
    return ()=>clearTimeout(timer);
  },[playing,index,total,failed]);
  return <>
    <div className="rw-slide" key={slides[index].id}>
      <img src={slides[index].image_url} alt={"Saved look "+(index+1)} onError={()=>{setFailed(true);setPlaying(false);}}/>
    </div>
    {failed && <p className="rw-progress" role="alert">Image unavailable. Choose another look.</p>}
    <div className="rw-player">
      <button aria-label="Previous look" onClick={()=>step(-1)}><ChevronLeft/></button>
      <button aria-label={playing?"Pause runway":"Play runway"} onClick={()=>{if(failed)step(1);setPlaying(!playing);}}>{playing?<Pause/>:<Play/>}</button>
      <span>Look {index+1} / {total}</span>
      <button aria-label="Next look" onClick={()=>step(1)}><ChevronRight/></button>
    </div>
  </>;
}

export default function RunwayStage({studio,setStudio,slides,photo,current,waiting,message,ready}){
  return <div className="rw-stage" data-studio={studio} data-waiting={waiting} data-show={!!slides}>
    <div className="rw-set" aria-hidden="true"/>
    {slides ? <FashionShow slides={slides}/> :
      <Fitting key={(photo?.id || "")+"-"+(current?.lookId || "")} photo={photo} current={current} ready={ready}/>}
    <select className="rw-studios" aria-label="Runway environment" value={studio} onChange={e=>setStudio(e.target.value)}>
      {studios.map(name=><option key={name}>{name}</option>)}
    </select>
    {waiting && <><div className="rw-scan"/><span className="rw-progress" role="status">{message}</span></>}
    <div className="rw-curtain" aria-hidden="true"/>
  </div>;
}
