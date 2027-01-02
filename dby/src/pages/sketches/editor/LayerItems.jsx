import React,{useState} from "react";
import {CheckSquare,Square,ChevronDown,ChevronRight,Eye,EyeOff,Lock,Unlock,Trash2,Copy,Pencil,X,Shapes} from "lucide-react";
import {accessoryLabel} from "./accessoryCatalog";
import {fashionPreset} from "../brushes/StampBrush";
import {useFashionEditorStore} from "../useFashionEditorStore";

const control="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-xs hover:bg-subtle disabled:opacity-40";
function Action({label,icon:Icon,children,...props}){
  return <button type="button" aria-label={label} title={label} className={control+" flex-col gap-0.5"} {...props}>
    <Icon size={17} aria-hidden="true"/>{children}
  </button>;
}

export function SelectionActions({count,blocked,onEdit,onDuplicate,onLock,onDelete,onClear,extra}){
  return <div role="group" aria-label="Selection actions"
    className="absolute bottom-2 left-1/2 z-20 flex w-max max-w-[98%] max-h-[75%] -translate-x-1/2 flex-col gap-1 overflow-y-auto rounded-xl border border-line bg-surface p-1 text-ink shadow-lg">
    {extra&&<div className="flex max-w-full shrink-0 items-center gap-1 overflow-x-auto text-xs empty:hidden [&>*]:shrink-0">{extra}</div>}
    <div className="flex max-w-full shrink-0 flex-wrap items-center justify-center gap-1">
    <Action icon={Trash2} label="Delete selected" disabled={blocked} onClick={onDelete}>Delete{count>1?" "+count:""}</Action>
    <Action icon={Copy} label="Duplicate selected" disabled={blocked} onClick={onDuplicate}>Copy</Action>
    <Action icon={Pencil} label="Edit selected" disabled={blocked} onClick={onEdit}>Edit</Action>
    <Action icon={Lock} label="Lock selected" disabled={blocked} onClick={onLock}>Lock</Action>
    <Action icon={X} label="Deselect all" onClick={onClear}>Deselect</Action>
    </div>
  </div>;
}

export function describe(item){
  const meta=item.metadata||{};
  const accessory=accessoryLabel(item);
  const preset=item.fashion?.id && fashionPreset(item.fashion.id);
  const type=accessory?.kind||preset?.group||item.shapeType||meta.shapeType||item.type;
  const name=accessory?.name||preset?.name||meta.inspiration?.name||meta.technicalPackView||
    (item.type==="text"&&item.text)||item.name||type;
  return {name:String(name).slice(0,80),type};
}

export function Thumbnail({item}){
  if(item.type==="image"&&/^data:image\//i.test(item.src))return <img loading="lazy" decoding="async" className="size-9 shrink-0 rounded bg-subtle object-contain" src={item.src} alt=""/>;
  const colour=[item.color,item.stroke,item.fill,item.style?.fill].find(c=>typeof c==="string"&&/^(#[a-f\d]{3,8}|[a-z]+|rgba?\([\d., %]+\))$/i.test(c)&&c!=="transparent"&&c!=="none")||"currentColor";
  const shape=item.shapeType||item.shape?.type||item.metadata?.shapeType;
  if(shape)return <svg viewBox="0 0 36 36" aria-hidden="true" className="size-9 shrink-0 rounded bg-subtle" fill="none" stroke={colour} strokeWidth="2">
    {shape==="ellipse"||shape==="circle"?<ellipse cx="18" cy="18" rx="14" ry={shape==="circle"?14:10}/>:
      shape==="triangle"?<path d="M18 4 33 31H3Z"/>:<rect x="4" y="7" width="28" height="22" rx="2"/>}
  </svg>;
  const pts=item.points;
  if(Array.isArray(pts)&&pts.length>1){
    const sample=[];
    const pairs=typeof pts[0]==="number",n=pairs?Math.floor(pts.length/2):pts.length;
    for(let i=0;i<n;i+=Math.max(1,Math.ceil(n/80))){
      const x=pairs?pts[2*i]:pts[i]?.x,y=pairs?pts[2*i+1]:pts[i]?.y;
      if(Number.isFinite(x)&&Number.isFinite(y))sample.push([x,y]);
    }
    if(sample.length){
      const xs=sample.map(p=>p[0]),ys=sample.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys);
      const w=Math.max(...xs)-x,h=Math.max(...ys)-y,pad=Math.max(1,w,h)*.1;
      return <svg className="size-9 shrink-0 rounded bg-subtle" aria-hidden="true" viewBox={[x-pad,y-pad,w+2*pad,h+2*pad].join(" ")}>
        <polyline points={sample.join(" ")} fill="none" stroke={colour} strokeWidth={pad*.8} strokeLinecap="round"/>
      </svg>;
    }
  }
  return <span className="grid size-9 shrink-0 place-items-center rounded bg-subtle text-lg" style={{color:colour}}>
    {item.type==="text"?String(item.text||"Aa").slice(0,2):<Shapes size={22}/>}</span>;
}

export default function LayerItems({layer,objects,selected,onSelect,onDelete,filterIds}){
  const [open,toggle]=useState(false);
  const [limit,more]=useState(20);
  const flag=useFashionEditorStore(s=>s.setObjectFlag);
  const ids=filterIds||layer.objectIds;
  const count=ids.length;
  const expanded=open||!!filterIds;
  return <div onClick={event=>event.stopPropagation()}>
    <button type="button" disabled={!count||!!filterIds} aria-expanded={expanded&&!!count}
      onClick={()=>{toggle(!open);more(20);}} className="flex min-h-11 w-full items-center gap-2 rounded text-xs text-muted hover:bg-subtle">
      {expanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}{count} object{count===1?"":"s"}
      <span className="ml-auto">{Math.round(layer.opacity*100)}%</span>
    </button>
    {expanded&&count>0&&<div className="space-y-1">
      {ids.slice(-limit).reverse().map(id=>{
        const item=objects[id];
        if(!item)return null;
        const {name,type}=describe(item),locked=layer.locked||item.locked;
        const disabled=locked||!layer.visible||!item.visible;
        const checked=selected.includes(id);
        return <div key={id} data-object-id={id} className={"rounded-lg border p-1 "+(checked?"border-action":"border-line")}>
          <button type="button" disabled={disabled} aria-label={"Select "+name} aria-pressed={checked}
            className="flex min-h-11 w-full items-center gap-2 text-left text-xs disabled:opacity-60" onClick={()=>onSelect(item,false)}>
            <Thumbnail item={item}/><span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-1">
                <strong className="min-w-0 break-words">{name}</strong>
                <span className="shrink-0 text-[11px] capitalize text-muted">{type}</span>
              </span>
              {locked&&<span className="mr-1 text-muted">Locked</span>}
              {(!item.visible||!layer.visible)&&<span className="text-muted">Hidden</span>}</span>
          </button>
          <div className="flex justify-between">
            <Action label={(checked?"Deselect ":"Add to selection ")+name} icon={checked?CheckSquare:Square} disabled={disabled} aria-pressed={checked} onClick={()=>onSelect(item,true)}/>
            <Action label={(item.visible?"Hide ":"Show ")+name} icon={item.visible?Eye:EyeOff} disabled={locked} onClick={()=>flag([id],"visible",!item.visible)}/>
            <Action label={(item.locked?"Unlock ":"Lock ")+name} icon={item.locked?Lock:Unlock} disabled={layer.locked} onClick={()=>flag([id],"locked",!item.locked)}/>
            <Action label={"Duplicate "+name} icon={Copy} disabled={disabled} onClick={()=>useFashionEditorStore.getState().duplicateObjects([id])}/>
            <Action label={"Delete "+name} icon={Trash2} disabled={locked} onClick={()=>onDelete([id])}/>
          </div>
        </div>;
      })}
      {count>limit&&<button type="button" className={control+" w-full"} onClick={()=>more(limit+20)}>Show more objects</button>}
    </div>}
  </div>;
}
