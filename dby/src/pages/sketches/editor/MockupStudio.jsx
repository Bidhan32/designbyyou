import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import useModalFocus from "../../../components/useModalFocus";
import {imageFile} from "./imageFabric";
import {mockups,mockupPainter} from "./mockupPaint";
import { RotateCcw, RotateCw } from "lucide-react";

const button="min-h-11 rounded-lg border border-line bg-surface px-2 text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action disabled:opacity-40";
const tools=["Brush","Erase","Fill","Stripes"];
const warpTools=["Push","Twirl","Expand","Pinch","Smooth","Restore"];
const colours=["#e95720","#ab263c","#245346","#3157a0","#837264","#18181b","#fff7e4"];

export default function MockupStudio({kind,source,onApply,onClose}){
  const canvas=useRef(null),engine=useRef(null),frame=useRef(null),stroke=useRef(null);
  const [ready,setReady]=useState(false),[busy,setBusy]=useState(false);
  const [error,setError]=useState(""),[compare,setCompare]=useState(false);
  const [[undo,redo],setCounts]=useState([0,0]);
  const [discard,setDiscard]=useState(false);
  const [opt,set]=useState({tool:"Brush",part:"Whole garment",size:6,color:"#837264",angle:-25,gap:7,
    warp:false,texture:92,opacity:100,strength:72,detect:true});
  const change=patch=>{set(old=>({...old,...patch}));setCompare(false);setError("");};
  const close=()=>{if(undo)setDiscard(true);else onClose();};
  const dialog=useModalFocus(true,()=>discard?setDiscard(false):close(),!busy);
  const current=useRef(opt);
  useEffect(()=>{
    let live=true;
    const img=new Image();
    img.crossOrigin="anonymous";
    img.src=source || "/images/mockups/"+kind+".webp";
    img.decode().then(()=>{
      if(!live)return;
      engine.current=mockupPainter(canvas.current,img,kind);
      engine.current.render(current.current);
      setReady(true);
    }).catch(()=>{if(live)setError("Could not open this image. Try a PNG or JPG upload.");});
    return ()=>{live=false;cancelAnimationFrame(frame.current);frame.current=null;engine.current=null;};
  },[kind,source]);
  useEffect(()=>{
    current.current=opt;
    engine.current?.render(opt,compare);
  },[opt,compare]);
  function refresh(){
    setCounts(engine.current.counts());
    engine.current.render(opt);
    setCompare(false);
  }
  function position(e){
    const c=canvas.current,r=c.getBoundingClientRect();
    return {x:Math.max(0,Math.min(c.width,(e.clientX-r.left)*c.width/r.width)),
      y:Math.max(0,Math.min(c.height,(e.clientY-r.top)*c.height/r.height))};
  }
  function flush(){
    frame.current=null;
    const s=stroke.current;
    if(!s || !s.next)return;
    const dirty=engine.current.paint(s.opt,s.last,s.next);
    s.last=s.next;s.next=null;
    engine.current.render(current.current,false,dirty);
  }
  function start(e){
    if(!ready || busy || compare || discard || stroke.current || !e.isPrimary || e.button!==0)return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const last=position(e);
    stroke.current={id:e.pointerId,last,opt,next:last};
    engine.current.begin(opt.warp);
    flush();
  }
  function move(e){
    if(stroke.current?.id!==e.pointerId || ["Fill","Stripes"].includes(stroke.current.opt.tool))return;
    stroke.current.next=position(e);
    if(frame.current===null)frame.current=requestAnimationFrame(flush);
  }
  function finish(e){
    if(stroke.current?.id!==e.pointerId)return;
    if(e.type==="pointerup"){
      const end=position(e),last=stroke.current.next || stroke.current.last;
      if(end.x!==last.x || end.y!==last.y)move(e);
    }
    cancelAnimationFrame(frame.current);
    flush();stroke.current=null;
    setCounts(engine.current.counts());
  }
  async function save(){
    if(!ready || busy || stroke.current)return;
    setBusy(true);setError("");
    try{
      engine.current.render(opt);
      const file=await imageFile(canvas.current,mockups[kind]?.name || "Garment artwork");
      await onApply(file);onClose();
    }catch(err){setError(err.message);setBusy(false);}
  }
  function slider(key,label,min,max,suffix="%"){
    return <label className="block text-xs font-medium">
      <span className="flex justify-between">{label}<span>{opt[key]}{suffix}</span></span>
      <input type="range" aria-label={label} min={min} max={max} value={opt[key]}
        onChange={e=>change({[key]:+e.target.value})} className="block h-10 w-full accent-action"/>
    </label>;
  }
  const stamp=["Fill","Stripes"].includes(opt.tool);
  return createPortal(<div className="fixed inset-0 z-[210] grid grid-cols-1 place-items-center bg-black/60 md:p-3">
    <section role="dialog" aria-label="Mockup studio" aria-modal="true" tabIndex={-1} ref={dialog}
      className="flex h-dvh max-h-dvh w-full max-w-6xl flex-col overflow-hidden bg-surface text-ink md:h-[94dvh] md:rounded-2xl">
      <header className="flex shrink-0 items-center justify-between gap-1 border-b border-line p-2">
        <h2 className="text-sm font-bold sm:px-2 sm:text-lg">Mockup studio</h2>
        <div className="flex gap-1">
          <button type="button" className={button+" grid w-11 place-items-center"} aria-label="Undo" disabled={!undo||busy||discard} onClick={()=>{engine.current.history(true);refresh();}}><RotateCcw size={16}/></button>
          <button type="button" className={button+" grid w-11 place-items-center"} aria-label="Redo" disabled={!redo||busy||discard} onClick={()=>{engine.current.history(false);refresh();}}><RotateCw size={16}/></button>
          <button type="button" disabled={busy} className={button} onClick={close}>Cancel</button>
        </div>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[42%_minmax(0,1fr)] min-[580px]:grid-cols-[minmax(0,1fr)_min(42%,21rem)] min-[580px]:grid-rows-1">
        <div className="relative flex min-h-0 min-w-0 items-center justify-center bg-subtle p-2">
          <canvas ref={canvas} aria-label="Paint garment" onPointerDown={start} onPointerMove={move} onPointerUp={finish}
            onLostPointerCapture={finish} onPointerCancel={finish}
            className="block max-h-full max-w-full touch-none cursor-crosshair select-none"/>
          {!ready && !error && <p className="absolute text-xs">Preparing garment…</p>}
          <button type="button" className={button+" absolute bottom-2 right-2"} aria-pressed={compare} disabled={!ready || busy || discard}
            onClick={()=>setCompare(!compare)}>{compare?"Show edits":"Original"}</button>
        </div>
        <fieldset disabled={!ready||busy||discard} className="min-h-0 min-w-0 space-y-3 overflow-y-auto overscroll-contain p-3">
          <div className="flex gap-1">
            {["Paint","Liquify"].map((name,i)=><button type="button" key={name} className={button+" flex-1"} aria-pressed={opt.warp===!!i}
              disabled={!!i && !undo} onClick={()=>change({warp:!!i,tool:i?"Push":"Brush",size:i?22:6})}>{name}</button>)}
          </div>
          <div className={opt.warp?"grid grid-cols-3 gap-1":"grid grid-cols-2 gap-1 min-[360px]:grid-cols-4 min-[580px]:grid-cols-2 min-[800px]:grid-cols-4"}>
            {(opt.warp?warpTools:tools).map(tool=><button type="button" key={tool} className={button} aria-pressed={opt.tool===tool}
              onClick={()=>change({tool})}>{tool}</button>)}
          </div>
          <p className="text-xs text-muted" role="status">{opt.warp?"Drag to shape the painted artwork. Restore blends it back to the start of this warp session.":
            stamp?"Tap the garment to apply "+opt.tool.toLowerCase()+" to the chosen area.":"Draw on the garment. Add paint first to unlock Liquify."}</p>
          {!opt.warp && <>
            {kind && <label className="flex items-center justify-between gap-1 text-xs">Paint area
              <select className="h-11 min-w-0 rounded-lg border border-line bg-surface px-2" value={opt.part} onChange={e=>change({part:e.target.value})}>
                {["Whole garment",...Object.keys(mockups[kind].parts)].map(part=><option key={part}>{part}</option>)}
              </select></label>}
            {opt.tool!=="Erase" && <div className="flex flex-wrap items-center gap-1">
              {colours.map(color=><button type="button" aria-label={"Colour "+color} aria-pressed={opt.color===color}
                key={color} className="grid size-10 place-items-center rounded-full aria-pressed:ring-2 aria-pressed:ring-action"
                onClick={()=>change({color})}><span className="size-8 rounded-full border border-line" style={{backgroundColor:color}}/></button>)}
              <input type="color" aria-label="Custom colour" value={opt.color} onChange={e=>change({color:e.target.value})} className="size-10"/>
            </div>}
          </>}
          {opt.tool!=="Fill" && slider("size",opt.tool==="Stripes"?"Stripe width":"Brush diameter",1,opt.warp?42:30)}
          {opt.tool==="Stripes" && <>{slider("gap","Gap",1,30)}{slider("angle","Angle",-90,90,"°")}</>}
          {opt.warp && slider("strength","Strength",5,100)}
          {slider("texture","Fabric shadows",0,100)}
          {slider("opacity","Artwork opacity",1,100)}
          {!kind && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={opt.detect} onChange={e=>change({detect:e.target.checked})}/>Detect garment on plain background</label>}
          <p className="text-xs text-muted">Apply merges paint with this image. You can undo the change in the editor.</p>
        </fieldset>
      </div>
      <footer className="shrink-0 border-t border-line p-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {discard?<div className="flex flex-wrap items-center justify-end gap-2 text-sm">Discard edits?
          <button type="button" className={button} onClick={()=>setDiscard(false)}>Keep editing</button>
          <button type="button" className={button} onClick={onClose}>Discard</button></div>:
          <button type="button" disabled={!ready||busy||compare} className="min-h-11 w-full rounded-lg bg-action text-sm font-semibold text-on-action disabled:opacity-50"
            onClick={save}>{busy?"Preparing…":kind?"Place on canvas":"Apply to image"}</button>}
      </footer>
    </section>
  </div>,document.body);
}
