import {useState} from "react";
import {Star} from "lucide-react";
import {textiles} from "../brushes/TextileBrush";
import {normalFinish} from "../brushes/FabricFinish";

const presets=new Map(textiles.map(item=>[item.id,item]));
const clean=text=>text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
function read(key){
  const result={stars:[],recent:[]};
  if(!key)return result;
  try{
    const data=JSON.parse(window.localStorage.getItem(key));
    for(const field of ["stars","recent"]){
      if(Array.isArray(data?.[field]))result[field]=[...new Set(data[field].filter(id=>presets.has(id)))].slice(0,field==="recent"?16:157);
    }
  }catch{/* Browsers can disable site storage. */}
  return result;
}

export function useFabricShelf(owner,family,uploads=[],initialTab=""){
  const key=owner?"dby:fabrics:v1:"+owner:null;
  const [saved,setSaved]=useState(()=>({key,...read(key)}));
  if(saved.key!==key)setSaved({key,...read(key)});
  const [query,search]=useState("");
  const [tab,setTab]=useState(initialTab);
  function show(name){setTab(name);search("");}
  function update(field,id){
    if(!presets.has(id))return;
    const list=saved[field].filter(v=>v!==id);
    if(field==="recent"||list.length===saved[field].length)list.unshift(id);
    const next={...saved,[field]:field==="recent"?list.slice(0,16):list};
    if(key)try{window.localStorage.setItem(key,JSON.stringify({stars:next.stars,recent:next.recent}));}
    catch{next.temporary=true;}
    setSaved(next);
  }
  const words=clean(query).split(/\s+/);
  const source=!family?[]:tab==="mine"?uploads:tab?saved[tab].map(id=>presets.get(id)):
    query.trim()?[...uploads,...textiles]:textiles.filter(t=>t.family===family);
  const items=source.filter(item=>{
    const text=clean(item.name+" "+(item.family||"My fabrics"));
    return words.every(word=>text.includes(word));
  });
  return {items,tab,show,query,search,temporary:saved.temporary||!key,stars:saved.stars,
    favourite:id=>update("stars",id),used:id=>update("recent",id)};
}

export function ShelfControls({shelf,selected,uploads=false}){
  const starred=shelf.stars.includes(selected);
  return <div className="shrink-0 space-y-1">
    <div className="flex items-center gap-1">
      <input aria-label="Search fabrics" type="search" placeholder="Find a fabric or category" maxLength={64}
        className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-base sm:text-sm"
        value={shelf.query} onChange={e=>shelf.search(e.target.value)}/>
      {presets.has(selected)&&<button type="button" className="grid size-11 shrink-0 place-items-center rounded-lg border border-line text-action"
        aria-pressed={starred} aria-label={starred?"Remove fabric from favourites":"Add fabric to favourites"}
        title={"Favourite "+presets.get(selected).name} onClick={()=>shelf.favourite(selected)}>
        <Star size={18} fill={starred?"currentColor":"none"}/>
      </button>}
    </div>
    <div role="group" aria-label="Fabric collections" className="flex flex-wrap gap-1">
      {[["","Browse"],["stars","Favourites"],["recent","Recent"],...(uploads?[["mine","My Fabrics"]]:[])].map(([key,label])=>
        <button type="button" className="min-h-11 min-w-[4.5rem] flex-1 rounded-md px-1 text-[11px] font-semibold aria-pressed:bg-action aria-pressed:text-on-action"
          aria-pressed={shelf.tab===key} key={key} onClick={()=>shelf.show(key)}>{label}</button>)}
    </div>
    {shelf.temporary&&shelf.tab&&shelf.tab!=="mine"&&<p className="text-xs text-muted">This list lasts until the picker closes.</p>}
    {!shelf.items.length&&<p role="status" className="py-2 text-xs">{shelf.query?"No matching fabrics.":shelf.tab==="mine"?"Add a fabric image to this project.":shelf.tab==="stars"?"Star a selected fabric to save it here.":"Choose a fabric to see it here."}</p>}
  </div>;
}

export function FabricFinishControls({finish,onChange}){
  const value=normalFinish(finish);
  const change=patch=>onChange(normalFinish({...value,...patch}));
  return <details className="rounded-lg border border-line px-2 text-xs">
    <summary className="cursor-pointer py-3.5 font-semibold">Fabric finish{value?" · Custom":""}</summary>
    <div className="flex items-center justify-between gap-2">
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={!!value?.accent}
        onChange={e=>change({accent:e.target.checked?"#d9ab59":null})}/>Secondary colour</label>
      {value?.accent&&<input type="color" aria-label="Secondary thread colour" className="size-11" value={value.accent} onChange={e=>change({accent:e.target.value})}/>}
    </div>
    {[["shine","Shine",100],["density","Thread density",100],["gap","Pattern spacing",50]].map(([key,label,max])=>
      <label key={key} className="block"><span className="flex justify-between">{label}<span>{value?.[key]||0}%</span></span>
        <input type="range" aria-label={label} min="0" max={max} step="1" value={value?.[key]||0}
          onChange={event=>change({[key]:Number(event.target.value)})} className="block h-11 w-full accent-action"/>
      </label>)}
    <button type="button" className="min-h-11 w-full font-semibold text-action" onClick={()=>onChange(null)}>Reset finish</button>
  </details>;
}
