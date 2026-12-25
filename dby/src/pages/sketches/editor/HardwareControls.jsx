import {useState} from "react";
import {hardwareTypes,canPlaceHardware} from "./hardware3D";
const button="min-h-10 rounded-md border border-line px-2 text-xs font-semibold disabled:opacity-40";
const colours={snap:"#aab3be",zip:"#c5a367",button:"#b97d4f",seam:"#efceb1"};

export default function HardwareControls({items,onPreview,onSave,onClose,onStart,pending,message}) {
  const [index,select]=useState(items.length-1);
  const [kind,setKind]=useState("zip");
  const [draft,setDraft]=useState(null);
  const active=draft || items[index];
  const canAdd=canPlaceHardware(items,kind);
  const editing=active && !pending;
  function preview(patch) {
    const next={...active,...patch};
    setDraft(next);
    onPreview(items.map((v,i)=>index===i?next:v));
  }
  function commit(next) {
    onSave(next);
    setDraft(null);
    select(next.length-1);
  }
  return <div className="max-h-[min(190px,34dvh)] shrink-0 space-y-1 overflow-auto border-t border-line bg-surface p-2 text-xs" aria-label="3D hardware">
    <div className="flex flex-wrap items-center gap-1">
      {!pending && <>
        <select className={button+" min-w-0 flex-1 bg-surface"} aria-label="Hardware type" value={kind} onChange={e=>setKind(e.target.value)}>
          {Object.entries(hardwareTypes).map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select>
        <button className={button} disabled={!!draft || !canAdd} onClick={()=>onStart({kind,colour:colours[kind],size:1,open:0,path:[]},select)}>+ Place</button>
      </>}
      {pending && <button className={button} onClick={()=>onStart(null)}>Cancel placement</button>}
      <button className={button} onClick={onClose}>{draft?"Discard & exit":"Done"}</button>
    </div>
    <p className="text-muted" role="status">{message || (pending ? pending.path.length?"Tap the end on the same garment surface.":"Tap the garment to place the first point.":!canAdd?"This garment is too complex for another detail of this type. Remove a detail first.":"Select a detail and tap Place. Drag to rotate the garment.")}</p>
    {editing && <>
      <div className="flex flex-wrap items-center gap-2">
        <select className={button+" min-w-0 flex-1 bg-surface"} aria-label="Placed detail" value={index} disabled={!!draft} onChange={e=>select(+e.target.value)}>
          {items.map((item,i)=><option key={i} value={i}>{i+1}. {hardwareTypes[item.kind]}</option>)}
        </select>
        <input aria-label="Hardware colour" type="color" className="h-10 w-10" value={active.colour} onChange={e=>preview({colour:e.target.value})}/>
        <button className={button} disabled={!!draft} onClick={()=>commit(items.filter((_,i)=>index!==i))}>Remove</button>
        {draft && <button className={button+" bg-action text-on-action"} onClick={()=>{onSave(items.map((v,i)=>i===index?draft:v));setDraft(null);}}>Apply</button>}
      </div>
      <div className="flex flex-wrap gap-x-3">
        <label className="flex min-w-28 flex-1 items-center gap-2">Size<input className="h-10 w-0 flex-1" type="range" min=".5" max="2" step=".05" value={active.size} onChange={e=>preview({size:+e.target.value})}/></label>
        {active.kind==="zip" && <label className="flex min-w-36 flex-1 items-center gap-2">Open {Math.round(active.open*100)}%<input className="h-10 w-0 flex-1" type="range" min="0" max="1" step=".01" value={active.open} onChange={e=>preview({open:+e.target.value})}/></label>}
        {active.kind==="snap" && <button className={button} onClick={()=>preview({open:active.open?0:1})}>{active.open?"Fasten snap":"Unfasten snap"}</button>}
      </div>
    </>}
  </div>;
}
