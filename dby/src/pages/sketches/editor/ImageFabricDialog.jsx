import {isCustomFabric} from "../brushes/CustomFabric";
import SmartParts from "./SmartParts";
import MaskViewport from "./MaskViewport";
import { useEffect, useRef, useState } from "react";
import useModalFocus from "../../../components/useModalFocus";
import { fabricTile } from "./maskTile";
import { IMAGE_FILE_ACCEPT } from "../tools/ImageTool";
import MaskLayers, {useMaskLayers} from "./MaskLayers";
import { textileTile } from "../brushes/TextileBrush";
import { drawFabricLayers, imageFile } from "./imageFabric";
import {photoParts} from "./detectPhotoParts";
import {garmentMark,selectionFrame} from "./fabricFit";
import FabricPresets from "./FabricPresets";
import FabricPicker from "./FabricPicker";
import TextureControls,{TextureCorners} from "./TextureControls";

const control="min-h-11 rounded-md border border-line px-3 text-sm aria-pressed:bg-action aria-pressed:text-on-action disabled:opacity-40";
async function decode(src){
  const img=new Image();
  img.crossOrigin="anonymous";
  img.src=src;
  await img.decode();
  return img;
}
function styleName(s){
  const base=s.weave || (s.originalGrain?"Original":s.fabric?.id || (s.tile?"Uploaded fabric":"Solid "+s.colour));
  return [base,s.finishEffect,s.noise?"Noise":null].filter(Boolean).join(" + ");
}
const emptyLayer=()=>({marks:[],settings:{tile:null,colour:"#178f82",scale:22,angle:0,x:0,y:0,opacity:100,shade:true,lighting:"natural",shadows:90,highlights:65,foldDetail:45,drape:25}});
async function restoreLayer({marks,settings,hidden}){
  const restore=src=>{
    if(!/^data:image\//i.test(src)) throw new Error("Invalid layer image");
    return decode(src);
  };
  const tile=settings.fabric && !isCustomFabric(settings.fabric.id) ? textileTile(settings.fabric.id,settings.fabric.color,undefined,settings.fabric.finish) :
    settings.tile ? await restore(settings.tile) : null;
  return {hidden,settings:{...settings,tile},marks:await Promise.all(marks.map(async mark=>
    mark.type==="auto" ? {...mark,mask:await restore(mark.mask)} : mark))};
}
function saveLayer({marks,settings,hidden}){
  const src=image=>image?.src || image?.toDataURL() || null;
  return {hidden,settings:{...settings,tile:settings.fabric && !isCustomFabric(settings.fabric.id) ? null : src(settings.tile)},
    marks:marks.map(mark=>mark.type==="auto"?{...mark,mask:src(mark.mask)}:mark)};
}

export default function ImageFabricDialog({uploads,owner,source,saved,onClose,onApply,placeCopy=false,boundary,onReset}){
  const canvas=useRef(null), pen=useRef(null), library=useRef(null), fabric=useRef(null);
  const [image,setImage]=useState(null);
  const [split,setSplit]=useState(null);
  const [expanded,setExpanded]=useState(false);
  const stack=useMaskLayers(emptyLayer);
  const {layers,index,active,setLayers}=stack;
  const {marks,settings}=active;
  const lighting=settings.shade ? settings.lighting || "multiply" : "flat";
  const styles=layers.map((layer,i)=>({layer,i})).filter(({layer,i})=>
    i!==index && layer.marks.length && !layer.settings.unpainted);
  const setMarks=next=>stack.change(old=>{
    const marks=typeof next==="function"?next(old.marks):next;
    if(!marks.length && old.settings.unpainted)return {marks,settings:{...old.settings,unpainted:false}};
    return {marks};
  });
  const [mode,setMode]=useState("outline");
  const textured=!!(settings.tile||settings.weave);
  const perspective=mode==="perspective" && textured && !active.hidden;
  const [size,setSize]=useState(6);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");

  const dialog=useModalFocus(true, expanded ? ()=>setExpanded(false) : onClose, !busy);
  const [fit,setFit]=useState(null);
  const fitting=!!fit && fit.marks===marks && fit.image===image && fit.index===index && !active.hidden;
  function detect(automatic){
    if(image&&!active.hidden)setFit({marks,image,index,automatic});
  }
  useEffect(()=>{
    if(!fit)return;
    if(!fitting){setFit(null);return;}
    let live=true;
    photoParts(image).then(result=>{
      if(!live)return;
      const mark=garmentMark(result,fit.automatic);
      if(!mark){
        setError(result?"Multiple outfits found. Choose a Smart region or draw an outline.":"No clear garment found. Draw an outline or brush the fabric area.");
        return;
      }
      const frame=settings.placement==="single"?selectionFrame(image,[mark]):null;
      setLayers(old=>old.map((layer,i)=>i!==index||layer.marks!==fit.marks||layer.hidden?layer:{
        ...layer,marks:[mark],settings:{...layer.settings,
          unpainted:!layer.settings.tile&&!layer.settings.weave,
          ...(layer.settings.placement==="single"&&!layer.settings.frame?{frame}:{})}
      }));
      setMode("brush");
      setError("");
    }).catch(()=>{if(live)setError("Detection unavailable. Draw an outline or brush the area.");})
      .finally(()=>{if(live)setFit(null);});
    return ()=>{live=false;};
  },[fit,fitting,image,index,setLayers,settings.placement]);
  const change=patch=>{
    if((patch.tile||patch.weave)&&!marks.length)detect(true);
    if(patch.placement==="single"&&!settings.frame&&marks.length)patch={...patch,frame:selectionFrame(image,marks)};
    if(Object.hasOwn(patch,"tile") && !patch.tile && !patch.weave && mode==="perspective")setMode("brush");
    stack.change(old=>({settings:{...old.settings,
      ...(Object.hasOwn(patch,"tile") ? {unpainted:false,weave:null,originalGrain:false} : {}),
      ...patch}}));
  };
  function selectRegion(){
    pen.current=null;
    setSplit(null);
    setMode("brush");
    setError("");
    canvas.current?.closest("[data-mask-stage]")?.scrollIntoView({block:"center"});
  }
  useEffect(()=>{
    let live=true;
    Promise.all([decode(saved?.source || source),Promise.all((saved?.layers || []).map(restoreLayer))])
      .then(([img,items])=>{
        if(!live)return;
        if(items.length)setLayers(items);
        else if(boundary){
          const layer=emptyLayer(),mask=document.createElement("canvas");
          const ratio=Math.min(1,768/Math.max(img.width,img.height));
          mask.width=Math.max(1,Math.round(img.width*ratio));mask.height=Math.max(1,Math.round(img.height*ratio));
          const ctx=mask.getContext("2d");
          ctx.drawImage(img,0,0,mask.width,mask.height);
          ctx.globalCompositeOperation="source-in";ctx.fillStyle="#000";ctx.fillRect(0,0,mask.width,mask.height);
          layer.marks=[{type:"auto",region:"Saved garment boundary",mask}];
          layer.settings.unpainted=true;
          setLayers([layer]);
        }
        setImage(img);
      }).catch(()=>{if(live)setError("Unable to open this image. Upload it again.");});
    return ()=>{live=false;};
  },[source,saved,setLayers,boundary]);
  const mobilePreview=useRef(null);
  const frame=useRef(null);
  const latest=useRef(null);
  useEffect(()=>{
    if(!image)return;
    latest.current={image,layers,index,perspective};
    // Fast pointer streams must not keep cancelling the next paint.
    if(frame.current!==null)return;
    frame.current=requestAnimationFrame(()=>{
      frame.current=null;
      const c=canvas.current;
      if(!c)return;
      const {image,layers,index,perspective}=latest.current;
      const draped=layers.some(({marks,hidden,settings:s})=>!hidden&&marks.length&&s.shade&&s.lighting==="natural"&&s.drape>0&&(s.tile||s.weave));
      const maxEdge=perspective?768:draped?(window.innerWidth<768?768:1024):1536;
      const ratio=Math.min(1,maxEdge/Math.max(image.width,image.height));
      const w=Math.max(1,Math.round(image.width*ratio)),h=Math.max(1,Math.round(image.height*ratio));
      if(c.width!==w)c.width=w;
      if(c.height!==h)c.height=h;
      try{drawFabricLayers(c,image,layers,index);}
      catch{setError("Could not preview this fabric. Try a smaller texture or a different image.");return;}
      const mini=mobilePreview.current;
      if(mini?.offsetWidth){
        const ctx=mini.getContext("2d");
        const scale=Math.min(mini.width/w,mini.height/h);
        ctx.clearRect(0,0,mini.width,mini.height);
        ctx.drawImage(c,(mini.width-w*scale)/2,(mini.height-h*scale)/2,w*scale,h*scale);
      }
    });
  },[image,layers,index,perspective,expanded]);
  useEffect(()=>()=>{cancelAnimationFrame(frame.current);frame.current=null;},[]);
  function append(event,start){
    if(split!==null || mode==="perspective" || !image || active.hidden || busy || (start && event.button!==0) || !event.isPrimary || (!start && pen.current!==event.pointerId))return;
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
    try{change({tile:await decode(await fabricTile(file)),fabric:null});}
    catch{setError("Could not read this fabric. Try another image.");}
    finally{setBusy(false);}
  }
  async function apply(){
    setBusy(true);setError("");
    try{
      const out=document.createElement("canvas");
      const ratio=Math.min(1,3072/Math.max(image.width,image.height));
      out.width=Math.max(1,Math.round(image.width*ratio));out.height=Math.max(1,Math.round(image.height*ratio));
      drawFabricLayers(out,image,layers);
      const used=layers.filter(layer=>layer.marks.length);
      await onApply(await imageFile(out,"Fabric design"),used.length ? {
        source:saved?.source || source,layers:used.map(saveLayer),
      } : null);
      onClose();
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  const last=marks.at(-1);
  const open=last?.type==="outline" && !last.closed;
  const incomplete=open && last.points.length<3;
  const unfinished=layers.findIndex(layer=>layer.marks.some(m=>m.type==="outline" && m.points.length<3));
  return <div className="fixed inset-0 z-[200] grid grid-cols-1 place-items-center bg-black/60 md:p-4">
    <section style={expanded?{position:"fixed",inset:0,maxWidth:"none",height:"100dvh",maxHeight:"100dvh",borderRadius:0}:undefined} role="dialog" aria-modal="true" aria-label="Image pattern mask" ref={dialog} tabIndex={-1} className="flex h-dvh pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] w-full max-w-5xl flex-col overflow-hidden bg-surface text-ink md:h-[94dvh] md:rounded-xl">
      <header className="flex shrink-0 items-center justify-between border-b border-line px-3 py-1">
        <h2 className="font-semibold">Pattern Mask</h2>
        <button type="button" className={"min-h-11 px-1 text-xs font-semibold text-action"+(expanded?"":" md:hidden")}
          onClick={()=>library.current?.scrollIntoView({block:"start"})}>Layers</button>
        <button type="button" className={"min-h-11 px-2 text-xs font-semibold text-action"+(expanded?"":" md:hidden")}
          onClick={()=>canvas.current?.closest("[data-mask-stage]")?.scrollIntoView({block:"center"})}>Preview</button>
        {onReset&&<button type="button" className={control} disabled={busy} onClick={onReset}>Reset</button>}
        <button type="button" className={control} disabled={busy} onClick={onClose}>Cancel</button>
      </header>
      <div style={expanded?{gridTemplateColumns:"minmax(0,1fr)"}:undefined} className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_18rem]">
        <div style={expanded?{position:"static"}:undefined} className="min-w-0 space-y-2 bg-subtle p-2 md:self-start [@media(min-width:768px)_and_(min-height:650px)]:sticky [@media(min-width:768px)_and_(min-height:650px)]:top-0">
          <div className="flex flex-wrap gap-1">
            {["outline","brush","erase"].map(name=><button type="button" key={name} className={control+" capitalize"} disabled={busy || (incomplete && name!=="outline")} aria-pressed={mode===name} onClick={()=>setMode(name)}>{name}</button>)}
            <button type="button" className={control} disabled={busy || perspective || !marks.length} onClick={()=>setMarks(open && last.points.length>1 ? [...marks.slice(0,-1),{...last,points:last.points.slice(0,-1)}] : marks.slice(0,-1))}>Undo</button>
            <button type="button" className={control} disabled={busy || perspective} onClick={()=>{setMarks([]);setError("");}}>Clear layer</button>
          </div>
          {perspective ? <div className="flex flex-wrap items-center gap-2 text-xs">
            <p>Drag the four corners to fit the print.</p>
            <button type="button" className={control} onClick={()=>change({frame:null})}>Reset corners</button>
            <button type="button" className={control} onClick={()=>setMode("brush")}>Done</button>
          </div> : mode==="outline" ? <p className="text-xs">Trace an area or tap corners. The outline closes automatically.</p> :
            <label className="flex items-center gap-3 text-xs">Size {size}%<input type="range" min="1" max="35" value={size} onChange={e=>setSize(+e.target.value)}/></label>}
          {marks[0]?.region && !active.hidden && <div className="flex flex-wrap items-center gap-2 text-xs">
            <p role="status" className="min-w-32 flex-1"><strong>{marks[0].region}</strong> &middot; {settings.unpainted ? "Teal shows the selection only. Refine with Brush or Erase, then choose a colour or fabric." : styleName(settings)}</p>
            <label className="flex items-center gap-1">Colour<input type="color" className="h-11 w-11" value={settings.colour} onChange={e=>change({colour:e.target.value,tile:null,fabric:null})}/></label>
            <button type="button" className={control} onClick={()=>fabric.current?.scrollIntoView({block:"start"})}>Edit style</button>
          </div>}
          <div className="flex items-center gap-2 text-xs">
            <button type="button" className={control} disabled={busy||!image||perspective}
              aria-pressed={split!==null} onClick={()=>setSplit(split===null?50:null)}>
              {split===null?"Compare original":"Resume editing"}
            </button>
            {split!==null&&<label className="flex min-w-0 flex-1 items-center gap-1">Before
              <input className="h-11 min-w-0 flex-1 accent-action" type="range" min="0" max="100"
                aria-label="Before and after split" value={split} onChange={e=>setSplit(+e.target.value)}/>After
            </label>}
          </div>
          {active.hidden && <p className="text-xs" role="status">Show layer {index+1} to draw on it.</p>}
          <MaskViewport compact expanded={expanded} setExpanded={setExpanded}
            onRollback={()=>{pen.current=null;setLayers(layers);}}>
          <div className="relative mx-auto w-fit max-w-full">
          <canvas style={expanded?{maxHeight:"max(160px,calc(100dvh - 270px))"}:undefined} ref={canvas} aria-label="Draw fabric selection" className="mx-auto block max-h-[45dvh] max-w-full touch-none bg-white md:max-h-[min(55dvh,max(112px,calc(100dvh-280px)))]" onPointerDown={e=>append(e,true)} onPointerMove={e=>append(e,false)} onLostPointerCapture={()=>{pen.current=null;}}/>
          {split!==null&&image&&<div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <img alt="" src={image.src} className="absolute inset-0 h-full w-full bg-white" style={{clipPath:"inset(0 "+(100-split)+"% 0 0)"}}/>
            <span className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_3px_black]" style={{left:split+"%"}}/>
          </div>}
          {perspective && !busy && <TextureCorners settings={settings} change={change}/>}
          </div>
          </MaskViewport>
          {open && !incomplete && <button type="button" className={control} onClick={()=>setMarks([...marks.slice(0,-1),{...last,closed:true}])}>Finish outline</button>}
        </div>
        <fieldset style={expanded?{maxHeight:"none"}:undefined} className="min-w-0 space-y-3 p-3 text-sm md:max-h-[min(74dvh,max(130px,calc(100dvh-175px)))] md:overflow-y-auto" disabled={busy || !image}>
          {!expanded && <button type="button" className="sticky top-0 z-10 flex w-full items-center justify-center gap-2 rounded-lg border border-line bg-surface text-xs md:hidden"
            onClick={()=>canvas.current?.closest("[data-mask-stage]")?.scrollIntoView({block:"center"})}>
            <canvas ref={mobilePreview} width={320} height={160} aria-hidden="true" className="h-[min(14dvh,80px)] w-auto max-w-[60%] object-contain"/>View full preview
          </button>}
          <div data-guide="mask-layers" ref={library}><MaskLayers stack={stack} onSwitch={()=>{pen.current=null;setSplit(null);setMode("outline");setError("");}}
            label={({settings:s,marks})=>marks[0]?.region || styleName(s)}/></div>
          <FabricPresets selected={settings.fabric?.id} change={change} disabled={active.hidden||incomplete}/>
          {image && <SmartParts image={image} stack={stack} createLayer={emptyLayer} onSelect={selectRegion} disabled={busy || unfinished>=0}/>}
          <div className="flex flex-wrap gap-1">
            <button type="button" className={control} disabled={fitting||active.hidden||incomplete}
              onClick={()=>detect(false)}>Detect garment</button>
            {textured&&marks.length>0&&<button type="button" className={control} disabled={active.hidden||incomplete}
              onClick={()=>{
                const frame=selectionFrame(image,marks);
                if(!frame)return setError("Select a larger fabric area first.");
                change({placement:"single",frame});setError("");
              }}>Fit print to selection</button>}
            <button type="button" className={control} onClick={()=>{stack.change({marks:[{type:"all"}],settings:{...settings,unpainted:false}});setMode("erase");}}>Entire image</button>
          </div>
          <p className="text-xs text-muted">Choose fabric on an empty layer to detect clothing automatically. Check edges with Brush and Erase. Entire image includes the background.</p>
          <div ref={fabric} className="space-y-2 border-t border-line pt-3">
          <h3 className="font-semibold">{marks[0]?.region || "Layer "+(index+1)} style</h3>
          {styles.length>0 && <label className="block text-xs">Copy style from
            <select className="block min-h-11 w-full rounded-md border border-line bg-surface px-2 text-sm" value=""
              onChange={e=>{
                if(e.target.value==="")return;
                const from=layers[Number(e.target.value)];
                setMode("brush");stack.change({settings:{...from.settings,unpainted:false}});
              }}>
              <option value="">Choose a layer</option>
              {styles.map(({layer,i})=><option key={i} value={i}>{i+1}. {layer.marks[0]?.region || styleName(layer.settings)}</option>)}
            </select>
          </label>}
          {marks[0]?.region && <button type="button" className={control} disabled={settings.unpainted} onClick={()=>change({unpainted:true,tile:null,fabric:null,finishEffect:null,textureBlend:"source-over",noise:0})}>Restore original fabric</button>}
          <label className="flex items-center gap-3">Solid colour<input type="color" className="h-10" value={settings.colour} onChange={e=>change({tile:null,fabric:null,colour:e.target.value})}/></label>
          <button type="button" className={control} disabled={!textured && !settings.originalGrain && !settings.unpainted}
            onClick={()=>change({tile:null,fabric:null,colour:settings.colour})}>Use solid colour</button>
          </div>
          <TextureControls settings={settings} change={change} canEdit={!!marks.length&&!active.hidden&&!incomplete}
            edit={()=>{setSplit(null);setMode("perspective");canvas.current?.closest("[data-mask-stage]")?.scrollIntoView({block:"center"});}}/>
        <FabricPicker uploads={uploads} owner={owner} key={index} selected={settings.fabric} onChoose={(fabric,tile)=>{
            change({fabric,tile}); setError("");
          }}/>
          {!settings.originalGrain && <label className="block">Lighting
            <select className="block min-h-11 w-full rounded-md border border-line bg-surface px-2" value={lighting}
              onChange={e=>change({lighting:e.target.value,shade:e.target.value!=="flat"})}>
              <option value="natural">Natural folds</option>
              <option value="multiply">Multiply original colour</option>
              <option value="flat">Flat</option>
            </select>
          </label>}
          {[
            ...(!settings.originalGrain && lighting==="natural" ? [["shadows","Shadows",0,100,90],["highlights","Highlights",0,100,65],["foldDetail","Fold detail",0,100,0],...(textured?[["drape","Follow folds",0,100,0]]:[])] : []),
            ["opacity","Opacity",5,100],
            ...(textured && settings.placement!=="single" ? [["scale","Repeat size",3,100],["angle","Rotation",-180,180],["x","Horizontal offset",-100,100],["y","Vertical offset",-100,100]] : [])
          ].map(([key,label,min,max,fallback])=><label className="block" key={key}>
            <span className="flex justify-between">{label}<span>{settings[key]??fallback}{key==="angle"?<>&deg;</>:"%"}</span></span>
            <input type="range" aria-label={label} min={min} max={max} value={settings[key]??fallback}
              className="block h-10 w-full" onChange={e=>change({[key]:+e.target.value})}/>
          </label>)}
          <p className="text-xs text-muted">{placeCopy?"Place a fabric copy to keep the original paint layers editable.":"Apply saves the layers. Reopen Pattern Mask to edit them."}</p>
        </fieldset>
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-line p-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
        {fitting&&<p role="status" className="col-span-2 text-xs">Finding clothing. Draw a selection to take over.</p>}
        {unfinished>=0 && <p className="col-span-2 text-xs">Finish or clear the outline on layer {unfinished+1}.</p>}
        {error && <p role="alert" className="col-span-2 text-sm text-red-600">{error}</p>}
        <label data-guide="fabric" className={control+" flex cursor-pointer items-center justify-center focus-within:ring-2"}>{settings.tile?"Change fabric":"Choose fabric"}<input type="file" className="sr-only" disabled={busy || !image} accept={IMAGE_FILE_ACCEPT} onChange={e=>{choose(e.target.files?.[0]);e.target.value="";}}/></label>
        <button type="button" className={control+" bg-action text-on-action"} disabled={busy || fitting || !image || (!saved && !layers.some(l=>l.marks.length)) || unfinished>=0} data-guide="mask-apply" onClick={apply}>{busy?"Working…":placeCopy?"Place copy":"Apply"}</button>
      </div>
    </section>
  </div>;
}
