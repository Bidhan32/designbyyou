import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import useModalFocus from "../../../components/useModalFocus";
import {cropReference,extractPalette,readReference,renderPiece,settingsFor} from "./inspiration.js";
import {finishes} from "../brushes/SurfaceFinish.js";
import {makeFabricTile} from "../brushes/CustomFabric.js";

const button="min-h-11 rounded-lg border border-line px-3 text-xs font-semibold disabled:opacity-50 hover:bg-subtle";
const action="min-h-11 rounded-lg bg-action px-3 text-xs font-bold text-on-action disabled:opacity-50";

function Selection({source,points,onChange}) {
  const ref=useRef(null),drag=useRef(null);
  const display=useMemo(()=>cropReference(source,[],720),[source]);
  function paint(path){
    const canvas=ref.current,ctx=canvas.getContext("2d");
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(display,0,0);
    if(!path.length)return;
    ctx.save();
    ctx.beginPath();
    for(const [x,y] of path)ctx.lineTo(x*canvas.width,y*canvas.height);
    ctx.closePath();
    ctx.fillStyle="#f7ce7238";ctx.fill("evenodd");
    ctx.strokeStyle="#171717";ctx.lineWidth=4;ctx.stroke();
    ctx.strokeStyle="#ffe09c";ctx.lineWidth=2;ctx.stroke();ctx.restore();
  }
  useLayoutEffect(()=>{paint(points);},[display,points]);
  function move(e){
    const current=drag.current;
    if(!current||e.pointerId!==current.id)return;
    const rect=ref.current.getBoundingClientRect();
    const clamp=n=>Math.max(0,Math.min(1,n));
    const x=clamp((e.clientX-rect.left)/rect.width),y=clamp((e.clientY-rect.top)/rect.height);
    const last=current.path.at(-1);
    if(last&&Math.hypot(last[0]-x,last[1]-y)<.004)return;
    if(current.path.length>=512)current.path=current.path.filter((_,i)=>i%2===0);
    current.path.push([x,y]);
    paint(current.path);
  }
  return <canvas ref={ref} aria-label="Trace the area to keep" width={display.width} height={display.height}
    className="block max-h-[29dvh] max-w-full touch-none cursor-crosshair sm:max-h-[47dvh]"
    onPointerDown={e=>{
      if(e.button!==0||drag.current)return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current={id:e.pointerId,path:[]};move(e);
    }} onPointerMove={move} onPointerUp={e=>{
      if(e.pointerId!==drag.current?.id)return;
      move(e);const path=drag.current.path;drag.current=null;
      if(path.length>=3)onChange(path);else paint(points);
    }} onLostPointerCapture={()=>{if(drag.current){drag.current=null;paint(points);}}}/>;
}

export default function InspirationStudio({board,setBoard,selected,editing,component,onClose,onColour,onUse,onPin}){
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const dialog=useModalFocus(true,onClose,!busy);
  const input=useRef(null);
  const mounted=useRef(true);
  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;};
  },[]);
  const [piece,setPiece]=useState(null);
  const [index,setIndex]=useState(0);
  const [points,setPoints]=useState([]);
  const [settings,setSettings]=useState(()=>settingsFor(component?.settings||editing?.metadata.inspiration?.settings));
  const change=patch=>setSettings(old=>({...old,...patch}));
  const source=editing||component?piece?.canvas:board[index]?.canvas;
  useEffect(()=>{
    if(!editing&&!component)return;
    let live=true;
    readReference(component?.base||editing.metadata.inspiration.base).then(item=>{if(live)setPiece(item);})
      .catch(()=>{if(live)setError("Could not open the saved cutout.");});
    return ()=>{live=false;};
  },[editing,component]);
  function switchTo(i){setIndex(i);setPoints([]);setError("");}
  async function add(files){
    setBusy(true);setError("");
    const next=[...board];
    let failed=0;
    for(const file of files){
      if(next.length===6)break;
      try{next.push(await readReference(file));}catch{failed++;}
      // A project switch can close the studio while an image is decoding.
      if(!mounted.current)return;
    }
    if(next.length>board.length){setBoard(next);switchTo(board.length);}
    if(failed)setError("Some images could not be opened. Choose JPEG, PNG, WebP or AVIF up to 20 MB each.");
    else if(board.length+files.length>6)setError("The board holds six references. Remove one to add another.");
    setBusy(false);
  }
  const sample=useMemo(()=>{
    if(!source)return null;
    try{return cropReference(source,points,380);}catch{return null;}
  },[source,points]);
  const preview=useMemo(()=>{
    if(!sample)return null;
    const rendered=renderPiece(sample,settings,380);
    return {src:rendered.toDataURL(),palette:extractPalette(rendered)};
  },[sample,settings]);
  const ok=!busy&&!!preview?.palette.length;
  async function use(kind){
    if(!ok)return;
    setBusy(true);setError("");
    try{
      const base=cropReference(source,points);
      const rendered=renderPiece(base,settings);
      if(kind==="fabric"){
        const name=(finishes[settings.finish]+" fabric").slice(0,32);
        const src=makeFabricTile(rendered,document.createElement("canvas"));
        await onUse(kind,{name,src,id:"fabric-"+crypto.randomUUID()});
      }else{
        const src=rendered.toDataURL("image/png");
        await onUse(kind,{src,width:rendered.width,height:rendered.height,
          swatch:preview.src,palette:preview.palette,name:component?.name||editing?.metadata.inspiration?.name,
          base:kind==="warp"?null:editing?.metadata.inspiration.base||base.toDataURL("image/png"),settings});
      }
      onClose();
    }catch(e){setError(e.message||"Unable to use this selection.");setBusy(false);}
  }
  return <div className="fixed inset-0 z-[215] grid place-items-center bg-black/70 sm:p-3">
    <section ref={dialog} tabIndex={-1} role="dialog" aria-label="Inspiration Studio" aria-modal="true"
      className="flex max-h-[98dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-line bg-surface text-sm text-ink">
      <header className="flex items-center justify-between gap-2 border-b border-line p-3">
        <h2 className="font-bold">{editing?"Edit inspiration piece":"Inspiration Studio"}</h2>
        <button className={button} disabled={busy} onClick={onClose}>Close</button>
      </header>
      <div className="min-h-0 overflow-y-auto overscroll-contain p-3">
        {!editing&&!component&&<>
          <div className="flex flex-wrap items-center gap-2">
            <input hidden multiple type="file" ref={input} accept="image/png,image/jpeg,image/webp,image/avif"
              onChange={e=>{const files=[...e.target.files];e.target.value="";if(files.length)add(files);}}/>
            <button className={action} disabled={busy||board.length>=6} onClick={()=>input.current.click()}>Add references ({board.length}/6)</button>
            {selected&&<button className={button} disabled={busy||board.length>=6} onClick={()=>add([selected])}>Use selected image</button>}
            {source&&<>
              <button className={button} disabled={busy} onClick={()=>{onPin(board[index]);onClose();}}>Pin beside canvas</button>
              <button className={button} disabled={busy} onClick={()=>{setBoard(board.filter((_,i)=>i!==index));switchTo(0);}}>Remove reference</button>
            </>}
          </div>
          <p className="my-2 text-xs text-muted">References stay on this device while the project is open. Only pieces and brushes you add are saved with the design.</p>
          <div className="flex gap-2 overflow-x-auto">
            {board.map((item,i)=><button key={item.id} disabled={busy} aria-pressed={i===index} onClick={()=>switchTo(i)}
              className="shrink-0 rounded-lg border-2 border-transparent p-1 aria-pressed:border-action">
              <img src={item.thumbnail} className="h-14 w-16 rounded-md object-cover" alt={"Reference "+(i+1)}/>
            </button>)}
          </div>
        </>}
        {source&&<div className="mt-3 grid min-w-0 gap-4 md:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0">
            {!editing&&<div className="mb-2 flex items-center justify-between gap-2 text-xs">
              <span>Trace around a detail to cut it out.</span>
              <button className={button} onClick={()=>setPoints([])}>Whole image</button>
            </div>}
            <div className="grid min-h-28 place-items-center overflow-hidden rounded-xl bg-subtle p-2">
              {editing?<img src={editing.metadata.inspiration.base} alt="Original cutout" className="max-h-[35dvh]"/>:
                <Selection key={board[index].id} source={source} points={points} onChange={setPoints}/>}
            </div>
            <p className="mt-3 text-xs font-semibold">Choose a colour for drawing</p>
            <div className="flex flex-wrap gap-1">
              {preview?.palette.map(hex=><button key={hex} className="min-h-11 min-w-10 rounded-lg border border-line" title={hex}
                aria-label={"Use "+hex} style={{backgroundColor:hex}} disabled={busy} onClick={()=>{onColour(hex);onClose();}}/>)}
            </div>
          </div>
          <div className="min-w-0 space-y-2">
            <div className="sticky top-0 z-10 grid h-[18dvh] place-items-center rounded-xl bg-subtle p-1">
              {preview?.palette.length?<img src={preview.src} className="max-h-[16dvh] max-w-full object-contain" alt="Live piece preview"/>:
                <span>Trace a larger area with visible fabric.</span>}
            </div>
            <label className="flex items-center justify-between gap-2 text-xs font-semibold">Surface finish
              <select className={button+" bg-surface"} value={settings.finish} onChange={e=>change({finish:e.target.value})}>
                {Object.entries(finishes).map(([id,label])=><option value={id} key={id}>{label}</option>)}
              </select>
            </label>
            {[["stretch","Width",50,200],["bend","Bend",-60,60],...(settings.finish==="plain"?[]:[["amount","Strength",0,100],["angle","Light angle",-180,180]])].map(([key,title,min,max])=>
              <label className="flex items-center gap-2 text-xs" key={key}><span className="w-20">{title}</span>
                <input aria-label={title} className="h-10 min-w-0 flex-1 accent-action" type="range" min={min} max={max} value={settings[key]}
                  onChange={e=>change({[key]:Number(e.target.value)})}/><span className="w-11 text-right">{settings[key]}{key==="angle"?"°":"%"}</span>
              </label>)}
            <div className="flex items-center justify-between">
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={settings.mirror} onChange={e=>change({mirror:e.target.checked})}/>Mirror</label>
              <button className={button} onClick={()=>setSettings(settingsFor())}>Reset effects</button>
            </div>
          </div>
        </div>}
      </div>
      {error&&<p role="alert" className="px-3 py-2 text-xs">{error}</p>}
      {source&&<footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line p-3">
        <button disabled={!ok} className={button} onClick={()=>use("fabric")}>Save fabric brush</button>
        <button disabled={!ok} className={button} onClick={()=>use("warp")}>Liquify a copy</button>
        <button disabled={!ok} className={action} onClick={()=>use("place")}>{editing?"Apply changes":"Add editable piece"}</button>
      </footer>}
    </section>
  </div>;
}
