import { useEffect, useRef, useState } from "react";
import useModalFocus from "../../../components/useModalFocus";
import { IMAGE_FILE_ACCEPT, loadImageAsset } from "../tools/ImageTool";
import { drawFabric, imageFile, silhouette } from "./imageFabric";
import FabricPicker from "./FabricPicker";

const control="min-h-11 rounded-md border border-line px-3 text-sm aria-pressed:bg-action aria-pressed:text-on-action disabled:opacity-40";
async function decode(src){
  const img=new Image();
  img.crossOrigin="anonymous";
  img.src=src;
  await img.decode();
  return img;
}
export default function ImageFabricDialog({source,onClose,onApply,placeCopy=false}){
  const canvas=useRef(null), pen=useRef(null), library=useRef(null);
  const [image,setImage]=useState(null);
  const [marks,setMarks]=useState([]);
  const [mode,setMode]=useState("outline");
  const [size,setSize]=useState(6);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [settings,setSettings]=useState({tile:null,colour:"#178f82",scale:22,angle:0,x:0,y:0,opacity:90,shade:true});
  const dialog=useModalFocus(true,onClose,!busy);
  const change=patch=>setSettings(old=>({...old,...patch}));
  useEffect(()=>{
    let live=true;
    decode(source).then(img=>{if(live)setImage(img);}).catch(()=>{if(live)setError("Unable to open this image. Upload it again.");});
    return ()=>{live=false;};
  },[source]);
  const frame=useRef(null);
  const latest=useRef(null);
  useEffect(()=>{
    if(!image)return;
    latest.current={image,marks,settings};
    // Fast pointer streams must not keep cancelling the next paint.
    if(frame.current!==null)return;
    frame.current=requestAnimationFrame(()=>{
      frame.current=null;
      const c=canvas.current;
      if(!c)return;
      const {image,marks,settings}=latest.current;
      const ratio=Math.min(1,860/Math.max(image.width,image.height));
      const w=Math.max(1,Math.round(image.width*ratio)),h=Math.max(1,Math.round(image.height*ratio));
      if(c.width!==w)c.width=w;
      if(c.height!==h)c.height=h;
      drawFabric(c,image,marks,settings,true);
    });
  },[image,marks,settings]);
  useEffect(()=>()=>{cancelAnimationFrame(frame.current);frame.current=null;},[]);
  function append(event,start){
    if(!image || busy || (start && event.button!==0) || !event.isPrimary || (!start && pen.current!==event.pointerId))return;
    if(start){
      pen.current=event.pointerId;
      event.currentTarget.setPointerCapture(event.pointerId);
      setError("");
    }
    const rect=event.currentTarget.getBoundingClientRect();
    const point=[(event.clientX-rect.left)/rect.width,(event.clientY-rect.top)/rect.height].map(n=>Math.max(0,Math.min(1,n)));
    setMarks(old=>{
      const last=old.at(-1);
      if(start && !(mode==="outline" && last?.type==="outline" && !last.closed))
        return [...old,{type:mode,points:[point],size:size/100}];
      if(!last?.points || last.points.length>=2000)return old;
      const [x,y]=last.points.at(-1);
      if(!start && Math.hypot((x-point[0])*rect.width,(y-point[1])*rect.height)<3)return old;
      return [...old.slice(0,-1),{...last,points:[...last.points,point]}];
    });
  }
  async function choose(file){
    if(!file)return;
    setBusy(true);setError("");
    try{change({tile:await decode((await loadImageAsset(file)).dataUrl),fabric:null});}
    catch{setError("Could not read this fabric. Try another image.");}
    finally{setBusy(false);}
  }
  async function apply(){
    setBusy(true);setError("");
    try{
      const out=document.createElement("canvas");
      const ratio=Math.min(1,3072/Math.max(image.width,image.height));
      out.width=Math.max(1,Math.round(image.width*ratio));out.height=Math.max(1,Math.round(image.height*ratio));
      drawFabric(out,image,marks,settings);
      await onApply(await imageFile(out,"Fabric design"));
      onClose();
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  const last=marks.at(-1);
  const open=last?.type==="outline" && !last.closed;
  const incomplete=open && last.points.length<3;
  return <div className="fixed inset-0 z-[200] grid grid-cols-1 place-items-center bg-black/60 md:p-4">
    <section role="dialog" aria-modal="true" aria-label="Image pattern mask" ref={dialog} tabIndex={-1} className="flex h-dvh pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] w-full max-w-5xl flex-col overflow-hidden bg-surface text-ink md:h-[94dvh] md:rounded-xl">
      <header className="flex shrink-0 items-center justify-between border-b border-line px-3 py-1">
        <h2 className="font-semibold">Pattern Mask</h2>
        <button type="button" className="min-h-11 px-1 text-xs font-semibold text-action md:hidden"
          onClick={()=>library.current?.scrollIntoView({block:"start"})}>Fabrics</button>
        <button type="button" className="min-h-11 px-2 text-xs font-semibold text-action md:hidden"
          onClick={()=>canvas.current?.scrollIntoView({block:"center"})}>Preview</button>
        <button type="button" className={control} disabled={busy} onClick={onClose}>Cancel</button>
      </header>
      <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-2 bg-subtle p-2 md:self-start [@media(min-width:768px)_and_(min-height:650px)]:sticky [@media(min-width:768px)_and_(min-height:650px)]:top-0">
          <div className="flex flex-wrap gap-1">
            {["outline","brush","erase"].map(name=><button type="button" key={name} className={control+" capitalize"} disabled={busy || (incomplete && name!=="outline")} aria-pressed={mode===name} onClick={()=>setMode(name)}>{name}</button>)}
            <button type="button" className={control} disabled={busy || !marks.length} onClick={()=>setMarks(open && last.points.length>1 ? [...marks.slice(0,-1),{...last,points:last.points.slice(0,-1)}] : marks.slice(0,-1))}>Undo</button>
            <button type="button" className={control} disabled={busy} onClick={()=>{setMarks([]);setError("");}}>Clear</button>
          </div>
          {mode==="outline" ? <p className="text-xs">Trace an area or tap corners. The outline closes automatically.</p> :
            <label className="flex items-center gap-3 text-xs">Size {size}%<input type="range" min="1" max="35" value={size} onChange={e=>setSize(+e.target.value)}/></label>}
          <canvas ref={canvas} aria-label="Draw fabric selection" className="mx-auto block max-h-[45dvh] max-w-full touch-none bg-white md:max-h-[min(55dvh,max(112px,calc(100dvh-280px)))]" onPointerDown={e=>append(e,true)} onPointerMove={e=>append(e,false)} onLostPointerCapture={()=>{pen.current=null;}}/>
          {open && !incomplete && <button type="button" className={control} onClick={()=>setMarks([...marks.slice(0,-1),{...last,closed:true}])}>Finish outline</button>}
        </div>
        <fieldset className="min-w-0 space-y-3 p-3 text-sm md:max-h-[min(74dvh,max(130px,calc(100dvh-175px)))] md:overflow-y-auto" disabled={busy || !image}>
          <div className="flex flex-wrap gap-1">
            <button type="button" className={control} onClick={()=>{setMarks([{type:"auto",mask:silhouette(image)}]);setMode("brush");}}>Detect garment</button>
            <button type="button" className={control} onClick={()=>{setMarks([{type:"all"}]);setMode("erase");}}>Entire image</button>
          </div>
          <p className="text-xs text-muted">Detection works best on plain backgrounds. Check the edges with Brush and Erase. Entire image includes the background.</p>
          <label className="flex items-center gap-3">Solid colour<input type="color" className="h-10" value={settings.colour} onChange={e=>change({tile:null,fabric:null,colour:e.target.value})}/></label>
          <div ref={library}><FabricPicker selected={settings.fabric} onChoose={(fabric,tile)=>{
            change({fabric,tile}); setError("");
          }}/></div>
          <label className="flex items-center gap-2"><input type="checkbox" checked={settings.shade} onChange={e=>change({shade:e.target.checked})}/>Keep outlines and shadows</label>
          {[["opacity","Opacity",5,100],...(settings.tile ? [["scale","Repeat size",3,100],["angle","Rotation",-180,180],["x","Horizontal offset",-100,100],["y","Vertical offset",-100,100]] : [])].map(([key,label,min,max])=><label className="block" key={key}>{label} · {settings[key]}{key==="angle"?"°":"%"}<input type="range" min={min} max={max} value={settings[key]} className="block h-8 w-full" onChange={e=>change({[key]:+e.target.value})}/></label>)}
          <p className="text-xs text-muted">{placeCopy?"Place a fabric copy to keep the original paint layers editable.":"Apply updates this image. Undo in the editor restores the previous version."}</p>
        </fieldset>
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-line p-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
        {error && <p role="alert" className="col-span-2 text-sm text-red-600">{error}</p>}
        <label className={control+" flex cursor-pointer items-center justify-center focus-within:ring-2"}>{settings.tile?"Change fabric":"Choose fabric"}<input type="file" className="sr-only" disabled={busy} accept={IMAGE_FILE_ACCEPT} onChange={e=>{choose(e.target.files?.[0]);e.target.value="";}}/></label>
        <button type="button" className={control+" bg-action text-on-action"} disabled={busy || !image || !marks.length || incomplete} onClick={apply}>{busy?"Working…":placeCopy?"Place copy":"Apply"}</button>
      </div>
    </section>
  </div>;
}
