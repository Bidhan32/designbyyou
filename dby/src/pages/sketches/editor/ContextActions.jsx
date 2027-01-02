import {trimFamily} from "../brushes/TrimStyles.js";
import {trimRecipe} from "./trimRecipe.js";
import React,{useState,useEffect,useRef} from "react";

const action="min-h-11 shrink-0 rounded-md border border-line bg-surface px-2 text-xs font-semibold hover:bg-subtle disabled:opacity-50";
function options(items){
  return items.map(value=><option key={value} value={value}>{value}</option>);
}
function NumberField({label,value,min,max,onCommit}){
  return <label className="flex shrink-0 items-center gap-1">{label}
    <input className={action+" w-16"} type="number" inputMode="numeric" min={min} max={max}
      key={value} defaultValue={Math.round(value)} onKeyDown={e=>{
        if(e.key==="Enter")e.target.blur();
        if(e.key==="Escape"){e.target.value=Math.round(value);e.target.blur();}
      }} onBlur={e=>{
        const n=e.target.valueAsNumber;
        if(Number.isFinite(n)&&n>=min&&n<=max&&n!==Math.round(value))onCommit(n);
        else e.target.value=Math.round(value);
      }}/>
  </label>;
}
function Colour({value,onApply,label="Colour"}){
  return <label className="flex shrink-0 items-center gap-1">{label}
    <input type="color" className="size-11 cursor-pointer bg-transparent" value={/^#[a-f0-9]{6}$/i.test(value)?value:"#000000"}
      onChange={e=>onApply(e.target.value)}/>
  </label>;
}

// Native change fires on colour confirmation, avoiding a full image rebuild per input event.
function TrimColour({value,apply}){
  const ref=useRef(null);
  useEffect(()=>{
    const el=ref.current;
    const commit=()=>{if(el.value!==value)apply(el.value);};
    el.addEventListener("change",commit);
    return ()=>el.removeEventListener("change",commit);
  },[apply,value]);
  return <label className="flex items-center gap-1">Colour<input key={value} type="color" className="size-11" defaultValue={value} ref={ref}/></label>;
}

export default function ContextActions({item,locked,layer,actions:a,garment,regions,colours,fonts,accessory,patternScale,patternRotation}){
  const [part,setPart]=useState("");
  const region=regions?.find(r=>r.id===part)||regions?.[0];
  const button=(text,fn,disabled=false)=><button type="button" className={action} disabled={disabled} onClick={fn}>{text}</button>;
  if(!item)return layer&&<>
    {button("Layers",a.layers)}
    {button(layer.locked?"Unlock":"Lock",a.lock)}
    {button(layer.visible===false?"Show":"Hide",a.hide)}
    {button("Copy layer",a.copyLayer)}
    {button("Delete layer",a.removeLayer,layer.locked)}
  </>;
  if(locked)return button("Open Layers to unlock",a.layers);
  const style=patch=>a.update({...patch,style:{...item.style,...patch}});
  const type=item.type;
  if(type==="text")return <>
    <select aria-label="Font" className={action+" max-w-32"} value={item.fontFamily||item.style?.fontFamily||fonts[0]}
      onChange={e=>style({fontFamily:e.target.value})}>{options(fonts)}</select>
    <NumberField label="Size" min={1} max={500} value={item.fontSize||item.style?.fontSize||24} onCommit={fontSize=>style({fontSize})}/>
    <Colour value={item.fill||item.color||item.style?.fill} onApply={fill=>style({fill,color:fill})}/>
    <select className={action} aria-label="Text alignment" value={item.align||item.textAlign||"left"}
      onChange={e=>style({align:e.target.value,textAlign:e.target.value})}>{options(["left","center","right"])}</select>
  </>;
  const recipe=trimRecipe(item.metadata?.trimRecipe);
  const family=typeof item.fashion?.id==="string"?trimFamily(item.fashion.id):"";
  const brush=patch=>a.update({fashion:{...item.fashion,...patch}});
  const folds=recipe?.ruffle||item.fashion?.ruffle;
  const setFold=patch=>{
    const ruffle={...folds,...patch};
    if(recipe)a.trim({...recipe,ruffle});
    else a.update({fashion:{...item.fashion,ruffle,straight:ruffle.path==="straight"}});
  };
  if(accessory||item.fashion)return <>
    {recipe&&(recipe.diameter||recipe.ruffle&&!folds.fabricId)&&
      <TrimColour value={recipe.color} apply={color=>a.trim({...recipe,color,colors:[],rim:recipe.rim===recipe.color?color:recipe.rim})}/>}
    {item.fashion&&<>
      <Colour value={item.color} onApply={color=>a.update({color,...(family==="Studs"?{fashion:{...item.fashion,studFinish:"Custom"}}:{}),style:{...item.style,color,stroke:color,fill:color}})}/>
      <NumberField label="Size" min={1} max={100} value={item.size||item.strokeWidth||1} onCommit={size=>style({size,strokeWidth:size})}/>
    </>}
    {family==="Zippers"&&item.fashion.id.startsWith("zip-")&&<>
      <Colour label="Hardware" value={item.fashion.hardware} onApply={hardware=>brush({hardware})}/>
      {item.fashion.id!=="zip-two"&&<NumberField label={item.fashion.id==="zip-half"?"Opening %":"Slider %"} min={0} max={100}
        value={(item.fashion.slider??(item.fashion.id==="zip-half"?.5:0))*100} onCommit={n=>brush({slider:n/100})}/>}
    </>}
    {family==="Stitches"&&<NumberField label="Thread %" min={50} max={200} value={(item.fashion.weight??1)*100} onCommit={n=>brush({weight:n/100})}/>}
    {["Zippers","Stitches","Lacing","Studs"].includes(family)&&!["zip-hidden","zip-sealed"].includes(item.fashion.id)&&
      <NumberField label="Spacing %" min={55} max={300} value={(item.fashion.spacing??1)*100} onCommit={n=>brush({spacing:n/100})}/>}
    {folds&&(!recipe||!folds.fabricId)&&<>
      <NumberField label="Fullness" min={40} max={150} value={folds.fullness??100} onCommit={fullness=>setFold({fullness})}/>
      <NumberField label="Depth" min={0} max={150} value={folds.depth??100} onCommit={depth=>setFold({depth})}/>
      {["straight","curve"].includes(folds.path)&&<NumberField label="Curve" min={-65} max={65} value={folds.path==="straight"?0:folds.bend} onCommit={bend=>setFold({bend,path:bend?"curve":"straight"})}/>}
    </>}
    {button(accessory?.kind==="Button"&&type==="image"?"Edit button colour":accessory?"Edit accessory":"Edit brush",a.edit)}
    <NumberField label="Angle" min={-360} max={360} value={item.rotation||0} onCommit={rotation=>a.update({rotation})}/>
    {type==="image"&&<NumberField label="Width" min={1} max={5000} value={item.width} onCommit={width=>a.image({width,height:item.height*width/item.width},"Resize accessory")}/>}
  </>;
  if(garment)return <>
    {garment.editableArtwork&&button("Fabric & pattern",a.mask)}
    {button("Accessories",a.accessories)}
    {region&&<>
      <select aria-label="Garment panel" value={region.id} onChange={e=>setPart(e.target.value)} className={action+" max-w-32"}>
        {regions.map(r=><option key={r.id} value={r.id}>{r.label||r.name||r.id}</option>)}
      </select>
      <Colour value={colours[region.id]} onApply={colour=>a.colour(region.id,colour)}/>
    </>}
    {button("Details",a.properties)}
  </>;
  if(type==="image"){
    const w=item.naturalWidth||item.originalWidth,h=item.naturalHeight||item.originalHeight;
    return <>
      {item.metadata?.garmentBoundary&&<>
        {button("Paint within boundary",()=>a.clipped(false))}
        {button("Clip accessories",()=>a.clipped(true))}
      </>}
      {item.metadata?.uncutSource&&button("Restore original",a.restoreCut)}
      {button("Select & Crop",a.crop)}
      {button("Detect garment",a.detect)}
      {button(item.metadata?.selectionArt?.tab==="Glitter"?"Edit glitter":"Glitter",a.glitter)}
      {button("Pattern Mask",a.mask)}
      {button("Paint inside",a.inside)}
      {w>0&&h>0&&<select className={action} aria-label="Centre crop" value={item.crop?.width?String(Math.round(item.crop.width/w*100)):"100"}
        onChange={e=>{
          const amount=Number(e.target.value)/100;
          const crop=amount===1?null:{x:w*(1-amount)/2,y:h*(1-amount)/2,width:w*amount,height:h*amount};
          a.image({crop,style:{crop}},"Centre crop");
        }}>
        <option value="100">No crop</option>{[90,75,50].map(n=><option key={n} value={n}>Crop to {n}%</option>)}
      </select>}
      <NumberField label="Opacity %" min={1} max={100} value={(item.opacity??1)*100} onCommit={n=>a.image({opacity:n/100},"Adjust opacity")}/>
    </>;
  }
  if(type==="pattern")return <>
    <NumberField label="Scale %" min={5} max={500} value={patternScale*100} onCommit={n=>{
      const scale=n/100;
      const patch={patternScaleX:scale,patternScaleY:scale,tileWidth:(item.naturalWidth||item.width)*scale,tileHeight:(item.naturalHeight||item.height)*scale};
      a.pattern({...patch,style:patch},"Scale pattern");
    }}/>
    <NumberField label="Angle" min={-360} max={360} value={patternRotation} onCommit={patternRotation=>a.pattern({patternRotation,style:{patternRotation}},"Rotate pattern")}/>
    {button("Layer blend",a.blend)}
  </>;
  if(type==="shape"||(type==="brush"&&!item.metadata?.insideClip&&!item.fashion&&(item.brushType==="pencil"||["pen","line"].includes(item.objectKind))))return <>
    {button("Paint inside",a.inside)}
    {button("Fill",a.fill)}
    {type==="shape"&&<>
      <Colour label="Fill colour" value={item.fill||item.style?.fill} onApply={fill=>style({fill,fillType:"solid",fillEnabled:true})}/>
      <Colour label="Outline" value={item.stroke||item.style?.stroke} onApply={stroke=>style({stroke})}/>
    </>}
    {type==="shape"&&button("Fabric",a.fabric)}
    {item.penNodes?.length>0&&button("Edit points",a.points)}
  </>;
  return null;
}
