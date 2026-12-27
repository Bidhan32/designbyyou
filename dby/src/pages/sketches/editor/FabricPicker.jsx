import { useMemo, useState } from "react";
import { textiles, textileTile, fabricFamilies, fabricFamily, isSheer } from "../brushes/TextileBrush";

export default function FabricPicker({ selected, onChoose }) {
  const [family,setFamily]=useState(()=>fabricFamily(selected?.id));
  const samples = useMemo(() => textiles.filter(item=>item.family===family).map(item => ({
    ...item, preview: textileTile(item.id,item.color).toDataURL(),
  })), [family]);
  function choose(id,color) {
    onChoose({id,color},textileTile(id,color));
  }
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <span className="text-sm font-semibold">Fabric library</span>
      {selected && <label className="flex items-center gap-2 text-xs">Thread colour
        <input type="color" className="h-10 w-12 bg-transparent" value={selected.color}
          onChange={event=>choose(selected.id,event.target.value)}/>
      </label>}
    </div>
    <div className="grid grid-cols-4 gap-1" role="group" aria-label="Fabric type">
      {fabricFamilies.map(label=><button key={label} type="button" aria-pressed={family===label}
        className="min-h-11 rounded-md text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action"
        onClick={()=>setFamily(label)}>{label}</button>)}
    </div>
    <div className="grid grid-cols-3 gap-1.5">
      {samples.map(item=><button key={item.id} type="button" aria-pressed={selected?.id===item.id}
        onClick={()=>choose(item.id,item.color)}
        className="rounded-lg border border-line p-1 text-[11px] aria-pressed:border-action aria-pressed:ring-1 aria-pressed:ring-action">
        <img alt="" src={item.preview} className="mb-1 h-8 w-full rounded bg-[#789488] object-cover"/>
        {item.name}
      </button>)}
    </div>
    {isSheer(selected?.id) &&
      <p className="text-xs text-muted">The base design shows through this fabric.</p>}
  </div>;
}
