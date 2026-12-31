import { fabricFamily, isSheer } from "../brushes/TextileBrush";
import FabricCategory,{FabricSwatch} from "./FabricCategory";
import {FabricFinishControls,ShelfControls,useFabricShelf} from "./FabricShelf";
import { trimFamily } from "../brushes/TrimStyles";
import { studFinishes } from "./decorativeStuds";
import { eyeletRows,waistBand } from "../brushes/GarmentLaces";
import RuffleControls,{useRuffleTile} from "./RuffleControls";
import {ruffleOptions,rufflePath,ruffleFamilies} from "../brushes/Ruffles.js";
import { trimGroups } from "../brushes/CoutureTrims";
import { blendModes, samplesArtwork, shapedShade } from "../brushes/ShadingBrush";
import { memo, useLayoutEffect, useEffect, useRef, useState } from "react";
import useModalFocus from "../../../components/useModalFocus";
import { useCachedImage } from "../objects/ImageObject";
import { importFabric, isCustomFabric } from "../brushes/CustomFabric";
import { fashionBrushes, fashionPreset, paintFashion } from "../brushes/StampBrush";

function Sample(props) {
  if(!props.large&&props.settings.group==="Fabrics"&&!props.src)return <FabricSwatch item={props.settings}/>;
  return props.src ? <FabricSample {...props}/> : <Preview {...props}/>;
}

function FabricSample({src,...props}) {
  const resource = useCachedImage(src);
  return <Preview {...props} tile={resource.source === src ? resource.image : null}/>;
}

const Preview = memo(function Preview({ settings, tile, seam, large = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const ctx = ref.current.getContext("2d");
    const w = large ? 280 : 120, h = large ? 86 : 42;
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.globalAlpha = settings.opacity ?? 1;
    const group = fashionPreset(settings.id).group;
    const lace=settings.id.startsWith("cord-");
    const size = large ? Math.sqrt(settings.size/(group==="Trims"?100:300))*(lace?40:group==="Trims"?48:66)
      : Math.min(settings.size,group==="Trims"?18:34);
    if(group!=="Trims") {
      ctx.save();
      ctx.globalAlpha=1;
      ctx.fillStyle=group==="Shading" ? "#aa5263" : isSheer(settings.id) ? "#4a414c" : "#ddd5c9";
      ctx.fillRect(0,0,w,h);
      if(samplesArtwork(settings.id)){
        ctx.fillStyle="#332035";ctx.fillRect(w*.5,0,w*.5,h);
        ctx.fillStyle="#ffc590";ctx.fillRect(w*.43,0,w*.07,h);
        ctx.fillRect(w*.65,0,w*.02,h);
      }
      ctx.restore();
    }
    const edge = Math.max(12,size*.8);
    const points = [];
    for (let i=0;i<=80;i++) {
      const t = i/80;
      points.push(edge + (w-2*edge)*t,h/2 + (settings.straight ? 0 : Math.sin(2*Math.PI*t)*(lace?5:large ? 13 : 5)));
    }
    if(group==="Fabrics") {
      const scale = large ? (tile ? 1 : .8) : .5;
      paintFashion(ctx,[-1,h/2,w+1,h/2],{...settings,tile,size:large ? size : h+1,spacing:settings.spacing*scale});
    } else if(settings.id.startsWith("ruffle-")){
      const opts=ruffleOptions(settings.id,settings.ruffle,settings.straight);
      if(opts.path==="edge"&&seam?.length>=4){
        const xs=seam.filter((_,i)=>i%2===0),ys=seam.filter((_,i)=>i%2);
        const x=Math.min(...xs),y=Math.min(...ys),dx=Math.max(...xs)-x,dy=Math.max(...ys)-y;
        const fit=Math.min(w/(dx+4*settings.size),h/(dy+4*settings.size));
        ctx.save();
        ctx.translate(w/2,h/2);
        ctx.scale(fit,fit);
        ctx.translate(-x-dx/2,-y-dy/2);
        ctx.strokeStyle="#938572";ctx.lineWidth=1/fit;ctx.beginPath();
        ctx.moveTo(seam[0],seam[1]);
        for(let i=2;i<seam.length;i+=2)ctx.lineTo(seam[i],seam[i+1]);
        ctx.stroke();
        paintFashion(ctx,rufflePath(seam,opts,settings.size),{...settings,tile});
        ctx.restore();
        return;
      }
      const path=rufflePath(points,opts,size);
      const offset=opts.path==="curve"?opts.bend*(w-2*edge)/400:0;
      ctx.save();
      const fit=Math.min(1,h/(2*Math.abs(offset)+2*size+6));
      ctx.translate(w/2,h/2);
      ctx.scale(fit,fit);
      ctx.translate(-w/2,-h/2-offset);
      paintFashion(ctx,path,{...settings,size,tile});
      ctx.restore();
    } else paintFashion(ctx, points, {...settings,size});
  }, [settings,large,tile,seam]);
  return <canvas aria-hidden="true" ref={ref} width={large?560:240} height={large?172:84}
    className="block max-h-[min(80px,12dvh)] w-full rounded-lg bg-gradient-to-br from-[#faf8f4] to-[#dedbd6]"/>;
});

export default function FashionBrushDialog({ seam,onAddFabric,initial, fabrics = [], editing, onApply, onClose, onTrims, edges=[], owner, fabricOwner=owner }) {
  const dialog = useModalFocus(true,onClose);
  const storageKey="dby:brushes:v1:"+(owner||"guest");
  const [edgeIndex,setEdgeIndex]=useState(0);
  const [presetName,setPresetName]=useState("");
  const [favourites,setFavourites]=useState(()=>{
    try {
      const saved=JSON.parse(window.localStorage.getItem(storageKey)||"[]");
      return saved.filter(item=>fashionBrushes.some(p=>p.id===item?.id)).slice(0,40);
    } catch {return [];}
  });
  const [value,setValue] = useState(() => ({
    ...fashionBrushes[0], spacing:1, opacity:1, straight:false,
    strength:initial?.id==="blur" ? Math.min(1,(initial.spacing ?? 1)/2) : .5, ...initial,
  }));
  const change = patch => setValue(old => ({
    ...old,
    ...(patch.id && patch.id!==old.id && {slider:undefined,finish:null,ruffle:old.ruffle&&fashionPreset(patch.id)?.ruffleFamily?ruffleOptions(patch.id,{...old.ruffle,tiers:undefined}):undefined}),
    ...patch,
  }));
  const group = fashionPreset(value.id).group;
  const mixer = samplesArtwork(value.id);
  const list = useRef(null);
  const remembered = useRef({});
  const input = useRef(null);
  const [pending,setPending] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  function saveFavourites(next) {
    try {
      window.localStorage.setItem(storageKey,JSON.stringify(next));
      setFavourites(next);
      setError("");
    } catch {setError("Browser storage is unavailable. You can still use the brush.");}
  }
  function saveBrush(){
    const preset=fashionPreset(value.id);
    const settings={id:preset.id,...(value.finish&&{finish:value.finish})};
    for(const key of ["size","spacing","opacity","straight","ruffle","color","hardware","slider","weight","fabricAngle","blendMode","flip","light","taper","lightPosition","strength","reverse","studFinish","studAccent","align"]){
      if(value[key]!==undefined) settings[key]=value[key];
    }
    const label=presetName.trim().slice(0,36)||preset.name;
    const next=favourites.filter(item=>item.label!==label);
    if(next.length>=40)return setError("Remove a favourite before saving another.");
    saveFavourites([{...settings,label},...next]);
    setPresetName("");
  }
  const library = pending ? [pending,...fabrics] : fabrics;
  const selected = library.find(item=>item.id===value.id);
  const family = group === "Trims" ? trimFamily(value.id) : null;
  const textile = group==="Fabrics" ? fabricFamily(value.id) : null;
  const uploads=library.map(({id,name})=>({...fashionPreset(id),name}));
  const shelf=useFabricShelf(fabricOwner,textile,uploads,isCustomFabric(initial?.id)?"mine":"");
  const ruffleFamily=fashionPreset(value.id)?.ruffleFamily;
  const print=useRuffleTile(fabrics,ruffleFamily&&value.ruffle?.fabricId);
  const items = ruffleFamily?fashionBrushes.filter(item=>item.ruffleFamily===ruffleFamily):textile?shelf.items:fashionBrushes.filter(item=>item.group===group && (!family || trimFamily(item.id)===family));
  const needsChoice=textile&&(shelf.tab||shelf.query.trim())&&!items.some(item=>item.id===value.id);
  function applyMaterial(panel=false){
    if(textile)shelf.used(value.id);
    onApply(value,panel?null:selected,panel);
  }
  function selectTextile(label) {
    if (textile===label&&!selected) return;
    if(!selected)remembered.current[textile]=value;
    change(remembered.current[label] || fashionBrushes.find(item=>item.family===label));
  }
  function selectFamily(label) {
    if (family === label) return;
    remembered.current[family]=value;
    change(remembered.current[label] || fashionBrushes.find(item=>item.group==="Trims" && trimFamily(item.id)===label));
  }
  async function addBrush(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const fabric = await importFabric(file);
      const existing = fabrics.find(item=>item.src===fabric.src);
      const {id,name} = existing || fabric;
      if (group !== "Fabrics") remembered.current[group] = value;
      setPending(existing ? null : fabric);
      shelf.show("mine");
      change({...fashionPreset(id),name});
    } catch {
      setError("Choose a readable JPG, PNG, WebP, AVIF or GIF with visible fabric.");
    } finally {
      setBusy(false);
    }
  }
  function chooseCategory(category) {
    if (category===group) return;
    remembered.current[group]=value;
    change(remembered.current[category] || fashionBrushes.find(item=>item.group===category));
  }
  function choosePreset(item) {
    if(family!=="Studs")return change(item);
    change({...item,size:value.size,spacing:value.spacing,align:value.align,
      opacity:value.opacity,color:value.color,studFinish:value.studFinish,
      studAccent:item.id===value.id?value.studAccent:item.studAccent});
  }
  function step(delta) {
    if(!items.length)return;
    const index=items.findIndex(item=>item.id===value.id);
    choosePreset(items[index===-1?(delta>0?0:items.length-1):(index+delta+items.length)%items.length]);
  }
  useLayoutEffect(()=>{
    const panel=list.current;
    const active=panel.querySelector('[aria-pressed="true"]');
    if (!active) {
      panel.scrollTop=panel.scrollLeft=0;
      return;
    }
    function reveal() {
      if(panel.scrollWidth>panel.clientWidth) {
        panel.scrollLeft=active.offsetLeft-(panel.clientWidth-active.offsetWidth)/2;
      } else if(active.offsetTop<panel.scrollTop || active.offsetTop+active.offsetHeight>panel.scrollTop+panel.clientHeight) {
        panel.scrollTop=active.offsetTop-4;
      }
    }
    reveal();
    if(typeof ResizeObserver==="undefined")return;
    const observer=new ResizeObserver(reveal);
    observer.observe(panel);
    return ()=>observer.disconnect();
  },[value.id,shelf.query,shelf.tab]);
  const range = (key,label,min,max,step,unit,defaultValue=1) => (
    <label className="block text-xs font-medium">
      <span className="flex justify-between">{label}<span>{unit==="%" ? Math.round((value[key] ?? defaultValue)*100) : value[key] ?? defaultValue}{unit}</span></span>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value[key] ?? defaultValue}
        onChange={event=>change({[key]:Number(event.target.value)})} className="block h-10 w-full touch-pan-y accent-action" />
    </label>
  );
  return <div className="fixed inset-0 z-[210] grid grid-cols-1 grid-rows-[minmax(0,1fr)] place-items-center bg-black/60 sm:p-2">
    <section ref={dialog} role="dialog" aria-modal="true" aria-label="Fashion brushes" tabIndex={-1}
      className="flex min-w-0 max-h-full pt-[env(safe-area-inset-top)] sm:max-h-[min(95dvh,100%)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] w-full max-w-3xl flex-col overflow-hidden sm:rounded-2xl border border-line bg-surface text-ink shadow-2xl">
      <header className="flex shrink-0 items-center justify-between border-b border-line px-4">
        <h2 className="min-w-0 truncate text-sm font-semibold sm:text-base">{editing ? "Edit fashion stroke" : "Fashion brushes"}</h2>
        <input hidden ref={input} type="file" aria-label="Fabric image" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" onChange={addBrush}/>
        <button type="button" disabled={busy} className="ml-auto min-h-11 shrink-0 px-2 text-xs font-semibold text-action" data-guide="fabric-import" onClick={()=>input.current.click()}>
          {busy ? "Preparing…" : "+ Add brush"}
        </button>
        <button type="button" className="min-h-11 px-2 text-sm" onClick={onClose}>Cancel</button>
      </header>
      {error && <p role="alert" className="px-4 py-2 text-xs text-ink">{error}</p>}
      <div className="grid min-h-0 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] overflow-hidden min-[520px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] min-[520px]:grid-rows-1">
        <div className="flex min-h-0 min-w-0 flex-col overflow-y-auto bg-subtle max-[519px]:max-h-[46dvh]">
          <div className="flex gap-1 p-2" role="group" aria-label="Brush category">
            {["Trims","Fabrics","Shading"].map(label=><button key={label} type="button" aria-pressed={group===label}
              onClick={()=>chooseCategory(label)}
              className="min-h-11 flex-1 rounded-lg text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action">{label}</button>)}
          </div>
          {textile && <div className="shrink-0 space-y-1 px-2 pb-1">
            <ShelfControls shelf={shelf} selected={value.id} uploads/>
            {!shelf.tab&&!shelf.query.trim()&&<FabricCategory value={textile} onChange={selectTextile}/>}
          </div>}
          {family && <div role="group" aria-label="Trim type" className="grid shrink-0 grid-cols-3 gap-1 px-2 pb-1 min-[370px]:grid-cols-5">
            {["Zippers","Stitches","Buttons","Studs","Lacing","Details","Ruffles",...trimGroups].map(label=>
              <button key={label} type="button" aria-pressed={family===label} onClick={()=>selectFamily(label)}
                className="min-h-11 rounded-md text-[11px] font-medium aria-pressed:bg-surface aria-pressed:text-action aria-pressed:shadow">
                {label==="Folds"?"Ruffles & pleats":label}
              </button>)}
          </div>}
          {ruffleFamily && <label className="flex shrink-0 items-center gap-2 px-2 pb-1 text-xs font-semibold">
            Ruffle family
            <select className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2" value={ruffleFamily}
              onChange={e=>choosePreset(fashionBrushes.find(item=>item.ruffleFamily===e.target.value))}>
              {ruffleFamilies.map(label=><option key={label}>{label}</option>)}
            </select>
          </label>}
          {items.length>2 && <p className="shrink-0 px-3 text-[11px] text-muted min-[520px]:hidden">Swipe for more styles <span aria-hidden="true">&rarr;</span></p>}
          <div data-guide="presets" ref={list} role="group" aria-label={group+" brushes"} className="relative flex min-h-24 max-[519px]:shrink-0 snap-x gap-2 overflow-x-auto overscroll-contain p-2 pt-1 min-[520px]:grid min-[520px]:max-h-[55dvh] min-[520px]:grid-cols-2 sm:grid-cols-3 min-[520px]:content-start min-[520px]:overflow-y-auto">
          {items.map(item => <button type="button" key={item.id} aria-pressed={value.id===item.id}
            onClick={()=>choosePreset(item)}
            className="w-28 min-w-0 shrink-0 snap-center rounded-xl border border-line bg-surface p-1.5 min-[520px]:w-full text-xs font-medium aria-pressed:border-action aria-pressed:ring-1 aria-pressed:ring-action">
            <Sample settings={item} src={library.find(f=>f.id===item.id)?.src}/><span className="mt-1 block break-words">{item.name}</span>
          </button>)}
          </div>
        </div>
        <div className="min-h-0 min-w-0 space-y-1 overflow-y-auto overscroll-contain px-3 pb-3 sm:space-y-2 sm:px-4">
          <div className="flex items-center justify-between gap-1">
            <button type="button" aria-label="Previous brush" className="size-11 shrink-0 text-xl min-[520px]:hidden" onClick={()=>step(-1)}>‹</button>
            <strong aria-live="polite" className="min-w-0 truncate text-sm">{value.name}</strong>
            <button type="button" aria-label="Next brush" className="size-11 shrink-0 text-xl min-[520px]:hidden" onClick={()=>step(1)}>›</button>
            {!mixer && !isCustomFabric(value.id) && <label className="flex items-center gap-1 text-xs"><span className="sr-only min-[380px]:not-sr-only">Colour</span>
              <input type="color" className="h-11 w-12 rounded bg-transparent" value={value.color}
                onChange={event=>change({color:event.target.value,...(family==="Studs"&&{studFinish:"Custom"})})}/>
            </label>}
          </div>
          <div className="sticky top-0 z-10 bg-surface py-1">
            <Sample large seam={seam} settings={value} src={selected?.src} tile={print.tile}/>
          </div>
          {family && <>
            <label className="flex min-h-11 items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={!!value.reverse} onChange={e=>change({reverse:e.target.checked})}/>
              Reverse direction
            </label>
            {!!edges.length && !editing && <div className="space-y-1 rounded-lg bg-subtle p-2 text-xs">
              <label className="block font-semibold">Follow garment edge
                <select className="mt-1 block min-h-11 w-full rounded-md border border-line bg-surface px-2"
                  value={edgeIndex} onChange={e=>setEdgeIndex(Number(e.target.value))}>
                  {edges.map(({label},i)=><option key={i} value={i}>{label}</option>)}
                </select>
              </label>
              <button type="button" disabled={busy||print.blocked} className="min-h-11 w-full rounded-md bg-action font-bold text-on-action"
                onClick={()=>{try {onApply(value,null,false,edges[edgeIndex]);}catch(e){setError(e.message);}}}>
                Apply along edge
              </button>
              <p>Creates a separate stroke. Reapply after changing the garment shape.</p>
            </div>}
          </>}
          {ruffleFamily?<RuffleControls edgeOnly={editing&&value.ruffle?.path==="edge"} key={value.id} fabrics={fabrics} onAddFabric={busy?null:onAddFabric} setBusy={setBusy} setError={setError} message={print.message} id={value.id} options={value.ruffle} straight={value.straight}
            onChange={ruffle=>change({ruffle,straight:ruffle.path==="straight"})}/>:<div className="flex gap-1 rounded-lg bg-subtle p-1">
            {["Freehand","Straight"].map((mode,i)=><button key={mode} type="button" aria-pressed={value.straight===Boolean(i)}
              className="min-h-11 flex-1 rounded-md text-xs font-semibold aria-pressed:bg-surface aria-pressed:shadow"
              onClick={()=>change({straight:Boolean(i)})}>{mode}</button>)}
          </div>}
          {family==="Lacing"&&<>
            <label className="flex items-center justify-between text-xs font-medium">Hardware colour
              <input type="color" value={value.hardware||"#be975d"} className="size-11 rounded"
                onChange={event=>change({hardware:event.target.value})}/>
            </label>
            {range("weight",waistBand(value.id)?"Belt width":"Cord thickness",.5,2,.05,"%")}
            {range("spacing",waistBand(value.id)?"Detail spacing":eyeletRows(value.id)?"Eyelet spacing":"Cord separation",.55,3,.05,"%")}
          </>}
          {value.id.startsWith("zip-") && <>
            <label className="flex items-center justify-between text-xs font-medium">Hardware colour
              <input type="color" value={value.hardware || "#c1c5cc"} className="h-10 w-12 rounded"
                onChange={event=>change({hardware:event.target.value})}/>
            </label>
            {value.id!=="zip-two" && range("slider",value.id==="zip-half"?"Opening":"Slider position",0,1,.01,"%",value.id==="zip-half" ? .5 : 0)}
          </>}
          {family==="Studs"&&<>
            <label className="block text-xs font-medium">Metal finish
              <select aria-label="Metal finish" className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface px-2"
                value={value.studFinish||"Custom"} onChange={event=>{
                  const [studFinish,color]=studFinishes[event.target.selectedIndex];
                  change({studFinish,color:studFinish==="Custom"?value.color:color});
                }}>
                {studFinishes.map(([name])=><option key={name}>{name}</option>)}
              </select>
            </label>
            {["stud-tinted","stud-stone","stud-crystal","stud-gem","stud-framed","stud-halo"].includes(value.id)&&
              <label className="flex items-center justify-between text-xs font-medium">
                {value.id==="stud-tinted"?"Pearl":"Stone"} colour
                <input type="color" className="size-11" value={value.studAccent||"#9bd3ef"}
                  onChange={event=>change({studAccent:event.target.value})}/>
              </label>}
            <label className="flex min-h-11 items-center gap-2 text-xs">
            <input type="checkbox" checked={!!value.align} onChange={e=>change({align:e.target.checked})}/>
            Align studs to path
            </label>
          </>}
          {family==="Stitches" && range("weight","Thread weight",.5,2,.05,"%")}
          {group==="Shading" && !mixer && <label className="flex items-center justify-between gap-2 text-xs font-medium">
            Blend mode
            <select className="min-h-11 rounded-lg border border-line bg-surface px-2"
              value={value.blendMode || "source-over"} onChange={event=>change({blendMode:event.target.value})}>
              {Object.entries(blendModes).map(([id,label])=><option key={id} value={id}>{label}</option>)}
            </select>
          </label>}
          {shapedShade(value.id) && <>
            <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
              <label className="flex items-center gap-2">Light colour
                <input type="color" className="h-10 w-10 rounded" value={value.light || (value.id==="gloss"?"#ffffff":"#fff4dc")}
                  onChange={event=>change({light:event.target.value})}/></label>
              <button type="button" aria-pressed={!!value.flip} onClick={()=>change({flip:!value.flip})}
                className="min-h-11 rounded-md border border-line px-2 aria-pressed:bg-action aria-pressed:text-on-action">Flip light</button>
            </div>
            {range("lightPosition","Light position",0,1.5,.01,"%",1)}
            {range("taper","End taper",0,1,.01,"%",.55)}
          </>}
          {range("size",ruffleFamily?"Ruffle width":"Size",3,group==="Trims"?100:300,1," px")}
          {ruffleFamily&&<label className="block text-xs">Fold density {Math.round(100/value.spacing)}%
            <input type="range" aria-label="Fold density" className="block h-11 w-full" min="34" max="180" value={Math.round(100/value.spacing)}
              onChange={e=>change({spacing:100/+e.target.value})}/>
          </label>}
          {!ruffleFamily&&family!=="Lacing"&&!["zip-hidden","zip-sealed"].includes(value.id) && range("spacing",family==="Zippers" && value.id.startsWith("zip-") ? "Tooth spacing" : group==="Fabrics"?"Repeat size":group==="Shading"?"Softness":"Spacing",group==="Trims" ? .55 : .25,3,.05,"%")}
          {textile && range("fabricAngle","Fabric rotation",-180,180,1,"°",0)}
          {textile&&!isCustomFabric(value.id)&&<FabricFinishControls finish={value.finish} onChange={finish=>change({finish})}/>}
          {mixer && range("strength","Strength",.01,1,.01,"%",.5)}
          {range("opacity","Opacity",.01,1,.01,"%")}
          <details className="text-xs">
            <summary className="cursor-pointer py-3 font-semibold">Favourites on this device ({favourites.length})</summary>
            {!isCustomFabric(value.id) && <div className="space-y-1">
              <input className="min-h-11 w-full rounded-md border border-line bg-surface px-2" maxLength={36}
                value={presetName} placeholder={value.name} aria-label="Favourite name" onChange={e=>setPresetName(e.target.value)}/>
              <button type="button" onClick={saveBrush} className="min-h-11 w-full rounded-md border border-line">Save current settings</button>
            </div>}
            {favourites.map((item,i)=><div key={i} className="flex items-center gap-1 border-b border-line">
              <button type="button" className="min-h-11 min-w-0 flex-1 truncate text-left"
                onClick={()=>{shelf.show("");setValue({...fashionPreset(item.id),straight:false,...item});}}>{item.label}</button>
              <button type="button" aria-label={"Remove "+item.label} className="min-h-11 px-2 text-muted"
                onClick={()=>saveFavourites(favourites.filter((_,j)=>j!==i))}>Remove</button>
            </div>)}
          </details>
          <p className="text-xs text-muted">{selected ? "Uses the original fabric colours. Adjust repeat size to scale the print. Applying saves this brush in this project." : group==="Fabrics" ? "Use brush to paint freely or Fill panel to cover a closed Pencil, Pen or Line outline on this layer." :
            mixer ? (value.id==="smudge" ? "Drag across a colour boundary to pull paint along your stroke. Samples visible artwork beneath it." : "Brush across an edge to soften the visible artwork beneath this stroke.") :
            shapedShade(value.id) ? "Draw along the fabric. Flip light to change which side catches the light." :
            group==="Shading" ? "Try Multiply for shadows and Screen for highlights. Reverse your stroke to flip the light on folds." :
            "Tap to place one detail or drag to repeat. Use Select to move, resize or edit a stroke."}</p>
        </div>
      </div>
      <footer className="flex shrink-0 gap-2 border-t border-line p-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
        {!editing && textile && !selected && <button type="button" disabled={busy||!!needsChoice}
          onClick={()=>applyMaterial(true)} className="min-h-11 rounded-lg border border-line px-3 text-xs font-semibold">Fill panel</button>}
        {!editing && onTrims && !textile && <button type="button" data-guide="trims" onClick={()=>onTrims(value)} className="min-h-11 rounded-lg border border-line px-3 text-xs font-semibold">Accessories</button>}
        <button type="button" className="min-h-11 min-w-0 flex-1 break-words rounded-lg bg-action px-2 text-sm font-semibold text-on-action"
          disabled={busy || print.blocked || !!needsChoice || (isCustomFabric(value.id) && !selected)}
          data-guide="use-brush" onClick={()=>applyMaterial()}>{editing ? "Apply changes" : "Use brush"}{!selected && " · "+value.name}</button>
      </footer>
    </section>
  </div>;
}
