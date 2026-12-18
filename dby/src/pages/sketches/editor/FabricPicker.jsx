import { useMemo } from "react";
import { textiles, textileTile } from "../brushes/TextileBrush";

export default function FabricPicker({ selected, onChoose }) {
  const samples = useMemo(() => textiles.map(item => ({
    ...item, preview: textileTile(item.id,item.color).toDataURL(),
  })), []);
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
    <div className="grid grid-cols-3 gap-1.5">
      {samples.map(item=><button key={item.id} type="button" aria-pressed={selected?.id===item.id}
        onClick={()=>choose(item.id,item.color)}
        className="rounded-lg border border-line p-1 text-[11px] aria-pressed:border-action aria-pressed:ring-1 aria-pressed:ring-action">
        <img alt="" src={item.preview} className="mb-1 h-8 w-full rounded bg-[#789488] object-cover"/>
        {item.name}
      </button>)}
    </div>
    {(selected?.id==="mesh" || selected?.id==="lace") &&
      <p className="text-xs text-muted">The base design shows through the spaces between threads.</p>}
  </div>;
}
