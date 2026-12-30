import { useState } from "react";
import { textileTile, fabricFamily, isSheer } from "../brushes/TextileBrush";
import FabricCategory,{FabricSwatch} from "./FabricCategory";
import {FabricFinishControls,ShelfControls,useFabricShelf} from "./FabricShelf";

import {isCustomFabric,validFabric} from "../brushes/CustomFabric";
import {fabricName} from "../brushes/fabricMaterial";

export default function FabricPicker({ owner,selected, onChoose,uploads=[] }) {
  const [family,setFamily]=useState(()=>fabricFamily(selected?.id));
  const custom=isCustomFabric(selected?.id);
  const mine=Array.isArray(uploads)?uploads.filter(validFabric):[];
  const shelf=useFabricShelf(owner,family,mine,custom&&mine.length?"mine":"");
  const samples=shelf.items;
  function choose(id,color,finish=null) {
    onChoose({id,color,...(finish&&{finish})},textileTile(id,color,undefined,finish));
  }
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <span className="text-sm font-semibold">Fabric library</span>
      {selected && !custom && <label className="flex items-center gap-2 text-xs">Thread colour
        <input type="color" className="h-10 w-12 bg-transparent" value={selected.color}
          onChange={event=>choose(selected.id,event.target.value,selected.finish)}/>
      </label>}
    </div>
    <ShelfControls shelf={shelf} selected={selected?.id} uploads={mine.length>0}/>
    {!shelf.tab&&!shelf.query.trim()&&<FabricCategory value={family} onChange={setFamily}/>}
    <div key={family+"-"+shelf.tab+"-"+shelf.query} className="grid max-h-[36dvh] gap-1.5 overflow-y-auto overscroll-contain p-1"
      style={{gridTemplateColumns:"repeat(auto-fill,minmax(min(100%, 5rem),1fr))"}}>
      {samples.map(item=>isCustomFabric(item.id)?<Upload key={item.id} item={item} selected={selected} onChoose={onChoose}/>:<button key={item.id} type="button" aria-pressed={selected?.id===item.id}
        onClick={()=>{shelf.used(item.id);setFamily(item.family);choose(item.id,item.color);}}
        className="min-w-0 break-words rounded-lg border border-line p-1 text-[11px] aria-pressed:border-action aria-pressed:ring-1 aria-pressed:ring-action">
        <FabricSwatch item={item}/>
        {item.name}
      </button>)}
    </div>
    {selected&&<p className="text-xs font-semibold">{fabricName(selected)}</p>}
    {selected&&!custom&&<>
      <FabricFinishControls finish={selected.finish} onChange={finish=>choose(selected.id,selected.color,finish)}/>
    </>}
    {isSheer(selected?.id) &&
      <p className="text-xs text-muted">The base design shows through this fabric.</p>}
  </div>;
}

function Upload({item,selected,onChoose}){
  const [ready,setReady]=useState(false);
  return <button type="button" disabled={!ready} aria-pressed={selected?.id===item.id}
    className="min-w-0 break-words rounded-lg border border-line p-1 text-[11px] aria-pressed:border-action"
    onClick={event=>{
      const image=event.currentTarget.querySelector("img");
      const canvas=document.createElement("canvas");
      canvas.width=image.naturalWidth;
      canvas.height=image.naturalHeight;
      canvas.getContext("2d").drawImage(image,0,0);
      onChoose({id:item.id,name:item.name},canvas,item.src);
    }}>
    <img src={item.src} alt="" onLoad={({currentTarget:image})=>setReady(Math.max(image.naturalWidth,image.naturalHeight)<=256)}
      className="aspect-square w-full rounded object-cover"/>
    {item.name}
  </button>;
}
