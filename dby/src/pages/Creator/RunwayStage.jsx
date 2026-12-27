import { createContext, useContext, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Columns2, Download, Eye, Minus, Pause, Play, Plus } from "lucide-react";
import "./RunwayStage.css";

const studios=["Luxury Atelier","Paris Fashion Week","Minimal Studio","Photo only"];
const initial={scale:1,x:0,y:0};
const clamp=(n,max)=>Math.max(-max,Math.min(n,max));

const StudioEnabled=createContext(false);
const MaskCache=createContext(null);

function Portrait({src,...props}){
  const enabled=useContext(StudioEnabled);
  const image=useRef(null);
  const cache=useContext(MaskCache);
  const [mask,setMask]=useState(()=>cache.get(src));
  useEffect(()=>{
    if(!enabled || !src || mask?.src===src || src.startsWith("/images/runway/"))return;
    const cached=cache.get(src);
    if(cached){setMask(cached);return;}
    const node=image.current;
    const controller=new AbortController();
    const {signal}=controller;
    async function soften(){
      try{
        const {portraitMask}=await import("./runwayMask");
        if(signal.aborted)return;
        const url=await portraitMask(node,signal);
        if(!signal.aborted && url){
          const entry={src,url};
          if(cache.size>=12)cache.delete(cache.keys().next().value);
          cache.set(src,entry);
          setMask(entry);
        }
      }catch{ /* Keep the original image on unsupported devices or unavailable masks. */ }
    }
    let task;
    function schedule(){
      if(window.requestIdleCallback)task=window.requestIdleCallback(soften,{timeout:350});
      else task=setTimeout(soften,30);
    }
    if(node.complete && node.naturalWidth)schedule();
    else node.addEventListener("load",schedule,{once:true});
    return ()=>{
      controller.abort();node.removeEventListener("load",schedule);
      if(window.requestIdleCallback)window.cancelIdleCallback(task);
      else clearTimeout(task);
    };
  },[src,enabled,mask,cache]);
  const style=enabled && mask && mask.src===src ? {maskImage:"url("+mask.url+")"} : undefined;
  return <img decoding="async" {...props} ref={image} src={src} style={style}/>;
}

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
      if(!e.deltaY || (!e.ctrlKey && !e.metaKey && node.dataset.zoom==="false" && e.deltaY>0))return;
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
    if(!other){if(view.scale>1)move(1,x-old.x,y-old.y);return;}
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

function Fitting({photo,portrait,current,ready}){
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
  const inStudio=useContext(StudioEnabled);
  return <>
    <ZoomView>
      <div className="rw-before" data-covered={!!current && !holding && !comparing} style={inStudio && current && !holding ? {clipPath:"inset(0 "+(100-(split??0))+"% 0 0)"}:undefined}>
        {ready && (!photo || portrait) && <Portrait src={photo?portrait:"/images/runway/navy-tee.webp"}
          draggable={false} alt={photo?"Original fitting photo":"Sample runway model"}/>}
      </div>
      {current && <div className="rw-output" data-compare={comparing} style={{"--split":split+"%",visibility:holding?"hidden":"visible"}}>
        <Portrait src={current.url} draggable={false} alt="Your saved fitting" onLoad={()=>setFailed(false)} onError={()=>setFailed(true)}/>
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
  const [hidden,setHidden]=useState(document.hidden);
  const [loaded,setLoaded]=useState(()=>new Set());
  const upcoming=useRef(null);
  const [missed,setMissed]=useState(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const change=()=>setHidden(document.hidden);
    function keys(event){
      if(event.target?.matches?.("select,input,textarea") || event.altKey || event.metaKey || event.ctrlKey)return;
      if(event.key!=="ArrowRight" && event.key!=="ArrowLeft")return;
      event.preventDefault();
      setFailed(false);
      setIndex(i=>(i+(event.key==="ArrowRight"?1:-1)+slides.length)%slides.length);
    }
    document.addEventListener("keydown",keys);
    document.addEventListener("visibilitychange",change);
    return ()=>{
      document.removeEventListener("visibilitychange",change);
      document.removeEventListener("keydown",keys);
    };
  },[slides.length]);
  const total=slides.length;
  const next=(index+1)%total;
  const url=slides[index].image_url;
  const ready=loaded.has(url);
  const preload=total>1 && playing && !hidden && ready && missed!==slides[next].image_url && !window.navigator.connection?.saveData;
  async function loadedImage(src,node){
    try{await node.decode?.();}catch{ /* A successful load is usable even if decode is unsupported. */ }
    if(!node.isConnected)return;
    setLoaded(old=>old.has(src)?old:new Set([...old,src]));
  }
  function step(direction){
    setFailed(false);
    setIndex(i=>(i+direction+total)%total);
  }
  useEffect(()=>{
    if(!playing || failed || hidden || !ready)return;
    let cancelled=false;
    const timer=setTimeout(async()=>{
      // Hold the visible look if the preloaded image is still decoding.
      const image=upcoming.current?.querySelector("img");
      try{await image?.decode?.();}catch{ /* Keep the normal image error and retry controls. */ }
      if(!cancelled)setIndex(next);
    },4500);
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[playing,index,next,failed,hidden,ready]);
  return <>
    {(preload?[index,next]:[index]).map(i=>
      <div className="rw-slide" key={slides[i].id} ref={i!==index ? upcoming : null} aria-hidden={i!==index}>
        <Portrait src={slides[i].image_url} alt={"Saved look "+(i+1)}
          onLoad={e=>loadedImage(slides[i].image_url,e.currentTarget)}
          onError={()=>{if(i===index){setFailed(true);setPlaying(false);}else setMissed(slides[i].image_url);}}/>
      </div>
    )}
    {failed && <p className="rw-progress" role="alert">Image unavailable. Choose another look.</p>}
    <div className="rw-player">
      <button aria-label="Previous look" onClick={()=>step(-1)}><ChevronLeft/></button>
      <button aria-label={playing?"Pause runway":"Play runway"} onClick={()=>{if(failed)step(1);setPlaying(!playing);}}>{playing?<Pause/>:<Play/>}</button>
      <span>Look {index+1} / {total}</span>
      <button aria-label="Next look" onClick={()=>step(1)}><ChevronRight/></button>
    </div>
  </>;
}

export default function RunwayStage({backdrop,maskCache,studio,setStudio,paused=false,slides,photo,portrait,current,waiting,message,ready}){
  const enabled=backdrop.active && studio!=="Photo only";
  return <div className="rw-stage" data-paused={paused} data-webgl={enabled} data-studio={studio} data-waiting={waiting} data-show={!!slides}>
    <div className="rw-set" aria-hidden="true"/>
    <div ref={paused ? null : backdrop.bind} className="rw-world" aria-hidden="true"/>
    <MaskCache.Provider value={maskCache}>
    <StudioEnabled.Provider value={enabled}>
    {slides ? <FashionShow slides={slides}/> :
      <Fitting key={(photo?.id || "")+"-"+(current?.lookId || "")} photo={photo} portrait={portrait} current={current} ready={ready}/>}
    </StudioEnabled.Provider>
    </MaskCache.Provider>
    <select className="rw-studios" aria-label="Runway environment" value={studio} onChange={e=>setStudio(e.target.value)}>
      {studios.map(name=><option key={name}>{name}</option>)}
    </select>
    {waiting && <><div className="rw-scan"/><span className="rw-progress" role="status">{message}</span></>}
    <div className="rw-curtain" aria-hidden="true"/>
  </div>;
}
