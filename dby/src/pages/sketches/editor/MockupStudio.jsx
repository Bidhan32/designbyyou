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

async function loadImage(src){
  const img=new Image();img.crossOrigin="anonymous";img.src=src;await img.decode();return img;
}
async function decodeLayer(layer){
  const decode=src=>{
    if(!/^data:image\/png;base64,/.test(src))throw new Error("Invalid paint layer");
    return loadImage(src);
  };
  return {...layer,paint:layer.paint?await decode(layer.paint):null,selection:await decode(layer.selection)};
}
const stamps=["Fill","Stripes","Pick","Item"];
export default function MockupStudio({manualOnly=false,kind,source,layout,initial,placing=!source,onApply,onClose}){
  const canvas=useRef(null),engine=useRef(null),frame=useRef(null),stroke=useRef(null);
  const [ready,setReady]=useState(false),[busy,setBusy]=useState(false);
  const [error,setError]=useState(""),[compare,setCompare]=useState(false);
  const [[undo,redo],setCounts]=useState([0,0]);
  const [status,setStatus]=useState("");
  const [info,inspect]=useState(null);
  const [edited,mark]=useState(false);
  const [discard,setDiscard]=useState(false);
  const [opt,set]=useState({tool:"Brush",masking:false,tolerance:56,size:6,color:"#837264",angle:-25,gap:7,
    warp:false,texture:92,opacity:100,strength:72,...initial?.settings});
  const change=patch=>{if("texture" in patch || "opacity" in patch)mark(true);set(old=>({...old,...patch}));setCompare(false);setError("");};
  const close=()=>{if(edited||undo)setDiscard(true);else onClose();};
  const dialog=useModalFocus(true,()=>discard?setDiscard(false):close(),!busy);
  const current=useRef(opt);
  useEffect(()=>{
    let live=true;
    async function prepare(){
      const img=await loadImage(source || "/images/mockups/"+kind+".webp");
      if(!live)return;
      const layers=initial?.layers?await Promise.all(initial.layers.slice(0,8).map(decodeLayer)):null;
      let mask=initial?.detected?.startsWith?.("data:image/png;base64,")?await loadImage(initial.detected):null;
      if(!manualOnly && !kind && !layout && !layers){
        setStatus("Checking for clothing on this device…");
        try{
          const {clothingMask}=await import("./clothingMask");
          if(!live)return;
          mask=await Promise.race([clothingMask(img),new Promise(resolve=>setTimeout(()=>resolve(null),10000))]);
        }catch{/* Keep selection tools available offline. */}
      }
      if(!live)return;
      const painter=mockupPainter(canvas.current,img,kind,{layout,layers,mask,removed:layout?.removed});
      if(!kind && !layout && !layers)set(old=>({...old,masking:true,tool:mask?"Item":"Pick"}));
      engine.current=painter;
      painter.render(current.current);
      inspect(painter.info());
      setStatus(layers?"Saved paint layers restored.":kind||layout?"":painter.info().groupPhoto?"Multiple garments detected. Tap one with Item to isolate it.":painter.info().split?"Upper garment selected. Switch to the lower garment or the full outfit below.":mask?"Clothing detected. Use Item to select a garment or Pick for a colour.":"Using the outline. Check the green selection before painting.");
      setReady(true);
    }
    prepare().catch(()=>{if(live)setError("Could not open this image. Try a PNG or JPG upload.");});
    return ()=>{live=false;cancelAnimationFrame(frame.current);frame.current=null;engine.current=null;};
  },[kind,source,layout,initial,manualOnly]);
  useEffect(()=>{
    current.current=opt;
    engine.current?.render(opt,compare);
  },[opt,compare]);
  function refresh(){
    inspect(engine.current.info());
    setCounts(engine.current.counts());
    engine.current.render(opt);
    setCompare(false);
  }
  function position(e,r=canvas.current.getBoundingClientRect()){
    const c=canvas.current;
    return {x:Math.max(0,Math.min(c.width,(e.clientX-r.left)*c.width/r.width)),
      y:Math.max(0,Math.min(c.height,(e.clientY-r.top)*c.height/r.height))};
  }
  function flush(){
    frame.current=null;
    const s=stroke.current;
    if(!s || !s.next)return;
    const dirty=engine.current.paint(s.opt,s.last,s.next,s.samples);
    s.samples.length=0;
    s.last=s.next;s.next=null;
    engine.current.render(current.current,false,dirty);
  }
  function start(e){
    if(!ready || busy || compare || discard || stroke.current || (info?.hidden && !opt.masking) || !e.isPrimary || e.button!==0)return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const last=position(e);
    stroke.current={id:e.pointerId,last,opt,next:last,samples:[]};
    engine.current.begin(opt.warp,opt.masking?"area":"art");
    flush();
  }
  function move(e){
    if(stroke.current?.id!==e.pointerId || stamps.includes(stroke.current.opt.tool))return;
    const s=stroke.current;
    const rect=canvas.current.getBoundingClientRect();
    // Preserve bends between frames for paint and mask strokes. Liquify has
    // its own distance-based interpolation and pixel budget.
    if(!s.opt.warp){
      if(s.next)s.samples.push(s.next);
      for(const sample of e.nativeEvent?.getCoalescedEvents?.() || []){
        s.samples.push(position(sample,rect));
      }
    }
    s.next=position(e,rect);
    if(frame.current===null)frame.current=requestAnimationFrame(flush);
  }
  function finish(e){
    if(stroke.current?.id!==e.pointerId)return;
    if(e.type==="pointerup"){
      const end=position(e),last=stroke.current.next || stroke.current.last;
      if(end.x!==last.x || end.y!==last.y)move(e);
    }
    cancelAnimationFrame(frame.current);
    flush();stroke.current=null;inspect(engine.current.info());
    setCounts(engine.current.counts());
  }
  async function save(){
    if(!ready || busy || stroke.current)return;
    setBusy(true);setError("");
    try{
      engine.current.render({...opt,masking:false});
      const panels=layout?.linked?engine.current.project(opt.opacity):null;
      const file=panels?null:await imageFile(canvas.current,mockups[kind]?.name || "Garment artwork");
      const state={kind,templateId:layout?.id,base:kind||panels?null:source,layers:engine.current.serialize(),
        projectionVersion:panels?2:undefined,
        continuous:panels?engine.current.continuous(opt.opacity):undefined,
        panelIds:panels?Object.keys(panels):undefined,
        detected:engine.current.detected(),
        settings:{texture:opt.texture,opacity:opt.opacity}};
      await onApply(file,state,panels);onClose();
    }catch(err){engine.current.render(opt);setError(err.message);setBusy(false);}
  }
  function slider(key,label,min,max,suffix="%"){
    return <label className="block text-xs font-medium">
      <span className="flex justify-between">{label}<span>{opt[key]}{suffix}</span></span>
      <input type="range" aria-label={label} min={min} max={max} value={opt[key]}
        onChange={e=>change({[key]:+e.target.value})} className="block h-10 w-full accent-action"/>
    </label>;
  }
  const stamp=stamps.includes(opt.tool);
  function adjust(action,value){
    engine.current.layer(action,value);
    if(action!=="select")mark(true);
    refresh();
    if(opt.warp && !engine.current.info().painted)change({warp:false,tool:"Brush",size:6});
  }
  function area(value){
    engine.current.setArea(value);refresh();setStatus("");change({masking:true,warp:false,tool:"Add",size:5});
  }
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
          {!ready && !error && <p className="absolute text-xs">{status||"Preparing garment…"}</p>}
          <button type="button" className={button+" absolute bottom-2 right-2"} aria-pressed={compare} disabled={!ready || busy || discard}
            onClick={()=>setCompare(!compare)}>{compare?"Show edits":"Original"}</button>
        </div>
        <fieldset disabled={!ready||busy||discard} className="min-h-0 min-w-0 space-y-3 overflow-y-auto overscroll-contain p-3">
          {info && <>
            <div className="flex items-center gap-1">
              <select aria-label="Paint layer" className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-sm"
                value={info.index} onChange={e=>adjust("select",Number(e.target.value))}>
                {info.names.map((name,i)=><option key={i} value={i}>{i+1} · {name||"Untitled"}</option>)}
              </select>
              <button type="button" className={button} disabled={info.names.length>=info.maxLayers} onClick={()=>adjust("add")}>+ Layer</button>
            </div>
            <details className="text-xs"><summary className="cursor-pointer py-1 font-semibold">Layer settings</summary>
              <input className="my-2 h-11 w-full rounded-lg border border-line bg-surface px-2 text-base" aria-label="Layer name" maxLength={40} value={info.names[info.index]}
                onChange={e=>adjust("name",e.target.value)}/>
              <div className="flex gap-1">
                <button type="button" className={button} onClick={()=>adjust("toggle")}>{info.hidden?"Show":"Hide"}</button>
                <button type="button" className={button} onClick={()=>adjust("clear")}>Clear paint</button>
                <button type="button" className={button} disabled={info.names.length===1} onClick={()=>adjust("remove")}>Delete layer</button>
              </div>
            </details>
            {info.hidden && <button type="button" className={button} onClick={()=>adjust("toggle")}>Show layer to paint</button>}
          </>}
          <div className="flex gap-1">
            {["Paint","Mask","Liquify"].map((name,i)=><button type="button" key={name} className={button+" flex-1"}
              aria-pressed={i===(opt.masking?1:opt.warp?2:0)} disabled={i===2 && !info?.painted}
              onClick={()=>change({warp:i===2,masking:i===1,tool:["Brush",info?.photo?"Item":"Pick","Push"][i],size:i===2?22:6})}>{name}</button>)}
          </div>
          <div className={opt.masking&&info?.photo?"grid grid-cols-4 gap-1":opt.warp||opt.masking?"grid grid-cols-3 gap-1":"grid grid-cols-2 gap-1 min-[360px]:grid-cols-4 min-[580px]:grid-cols-2 min-[800px]:grid-cols-4"}>
            {(opt.masking?(info?.photo?["Item","Pick","Add","Subtract"]:["Pick","Add","Subtract"]):opt.warp?warpTools:tools).map(tool=><button type="button" key={tool} className={button} aria-pressed={opt.tool===tool}
              onClick={()=>change({tool})}>{tool}</button>)}
          </div>
          <p className="text-xs text-muted" role="status">{opt.tool==="Item"?"Tap a garment to select its connected fabric across colours. Green shows the selection.":opt.masking?"Green shows where this layer can paint. Pick a connected colour or brush to add and subtract. Return to Paint when ready.":opt.warp?"Drag to reshape paint inside the mask. Restore blends back toward the start of this warp.":
            stamp?"Tap to apply "+opt.tool.toLowerCase()+" inside the mask.":info?.painted?"Choose Liquify to bend this layer or add a layer for another part.":"Paint first to unlock Liquify. Use a layer for each garment part."}</p>
          {status && <p className="text-xs text-muted">{status}</p>}
          {info?.split && !opt.warp && <div className="grid grid-cols-3 gap-1">
            {["Upper garment","Lower garment","Detected"].map((value,i)=>
              <button type="button" key={value} className={button} onClick={()=>area(value)}>{["Upper","Lower","Outfit"][i]}</button>)}
          </div>}
          {!opt.warp && info && (opt.masking||info.parts.length>0) &&
            <select aria-label="Paint area" className="h-11 w-full rounded-lg border border-line bg-surface px-2 text-sm"
              value="" onChange={e=>area(e.target.value)}>
              <option disabled value="">Choose layer mask…</option>
              {["Detected",...info.parts,"Empty","Entire image"].map(name=><option key={name} value={name}>
                {name==="Detected"?"Whole garment":name==="Empty"?"Clear mask":name}</option>)}
            </select>}
          {opt.tool==="Pick" && slider("tolerance","Colour tolerance",5,160,"")}
          {!opt.warp && !opt.masking && <>
            {opt.tool!=="Erase" && <div className="flex flex-wrap items-center gap-1">
              {colours.map(color=><button type="button" aria-label={"Colour "+color} aria-pressed={opt.color===color}
                key={color} className="grid size-10 place-items-center rounded-full aria-pressed:ring-2 aria-pressed:ring-action"
                onClick={()=>change({color})}><span className="size-8 rounded-full border border-line" style={{backgroundColor:color}}/></button>)}
              <input type="color" aria-label="Custom colour" value={opt.color} onChange={e=>change({color:e.target.value})} className="size-10"/>
            </div>}
          </>}
          {!["Fill","Pick","Item"].includes(opt.tool) && slider("size",opt.tool==="Stripes"?"Stripe width":"Brush diameter",1,opt.warp?42:30)}
          {opt.tool==="Stripes" && <>{slider("gap","Gap",1,30)}{slider("angle","Angle",-90,90,"\u00B0")}</>}
          {opt.warp && slider("strength","Strength",5,100)}
          {!layout?.linked && slider("texture","Fabric shadows",0,100)}
          {slider("opacity","Artwork opacity",1,100)}
          <p className="text-xs text-muted">{layout?.linked?"Paint the flat panels here. Apply updates the same garment in 2D and 3D.":"Select the placed image and open Paint & Liquify again to edit its layers."}</p>
        </fieldset>
      </div>
      <footer className="shrink-0 border-t border-line p-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {discard?<div className="flex flex-wrap items-center justify-end gap-2 text-sm">Discard edits?
          <button type="button" className={button} onClick={()=>setDiscard(false)}>Keep editing</button>
          <button type="button" className={button} onClick={onClose}>Discard</button></div>:
          <button type="button" disabled={!ready||busy||compare} className="min-h-11 w-full rounded-lg bg-action text-sm font-semibold text-on-action disabled:opacity-50"
            onClick={save}>{busy?"Preparing…":layout?.linked?"Apply to garment":placing?"Place on canvas":"Apply to image"}</button>}
      </footer>
    </section>
  </div>,document.body);
}
