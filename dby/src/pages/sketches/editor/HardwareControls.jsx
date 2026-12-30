import {useState,useRef,useLayoutEffect} from "react";
import {hardwareTypes,canPlaceHardware} from "./hardware3D";
import {accessories,accessoryById,accessoryKinds} from "./IllustrationAccessories";
const button="min-h-11 rounded-md border border-line px-2 text-xs font-semibold disabled:opacity-40";
const colours={snap:"#aab3be",zip:"#c5a367",button:"#b97d4f",seam:"#efceb1"};

// Native change fires at the end of a drag. Input updates only the label.
// A history change remounts this field and discards any in-flight gesture.
function Adjustment({label,value,min,max,step,commit,format}) {
  const [current,setCurrent]=useState(value);
  const ref=useRef(null);
  useLayoutEffect(()=>{
    const input=ref.current;
    function finish(){
      const next=input.valueAsNumber;
      if(next!==value)commit(next);
    }
    input.addEventListener("change",finish);
    return ()=>input.removeEventListener("change",finish);
  },[value,commit]);
  return <label className="flex min-w-32 flex-1 items-center gap-2">
    {label} {format(current)}
    <input ref={ref} aria-label={label} className="h-11 w-0 flex-1" type="range"
      min={min} max={max} step={step} defaultValue={value}
      onInput={event=>setCurrent(event.currentTarget.valueAsNumber)}/>
  </label>;
}

export default function HardwareControls({items,index,select,onSave,onClose,onStart,pending,message}) {
  const [kind,setKind]=useState("zip");
  const active=items[index];
  const style=accessoryById(kind);
  const canAdd=canPlaceHardware(items,style?"accessory":kind);
  const editing=active && !pending;
  function update(patch) {
    onSave(items.map((item,i)=>i===index?{...item,...patch}:item),index);
  }
  return <div className="max-h-[min(290px,40dvh)] shrink-0 space-y-1 overflow-auto border-t border-line bg-surface p-2 text-xs" aria-label="3D hardware">
    <div className="flex flex-wrap items-center gap-1">
      {!pending && <>
        <select className={button+" min-w-0 flex-1 bg-surface"} aria-label="Hardware type" value={kind} onChange={e=>setKind(e.target.value)}>
          {Object.entries(hardwareTypes).map(([id,name])=><option key={id} value={id}>{name}</option>)}
          {accessoryKinds.map(label=><optgroup key={label} label={label}>
            {accessories.filter(a=>a.kind===label).map(a=><option key={a.id} value={a.id}>{a.name} · {a.kind}</option>)}
          </optgroup>)}
        </select>
        <button className={button} data-guide="pin" disabled={!canAdd} onClick={()=>onStart(style?{kind:"accessory",style:kind,colour:style.colour,accent:"#d4a65a",size:1,angle:0,path:[]}:{kind,colour:colours[kind],size:1,open:0,path:[]})}>+ Place</button>
      </>}
      {pending && <button className={button} onClick={()=>onStart(null)}>Cancel placement</button>}
      <button className={button} onClick={onClose}>Done</button>
    </div>
    <p className="text-muted" role="status">{message || (pending ? pending.kind==="accessory" ? "Tap "+(pending.panelLabel || "the garment")+" to attach "+accessoryById(pending.style).name+"." : pending.path.length?"Tap the end on the same garment surface.":"Tap the garment to place the first point.":!canAdd?"This garment is too complex for another detail of this type. Remove a detail first.":"Tap a detail to edit it. Drag to rotate. Release sliders to apply.")}</p>
    {editing && <>
      <div className="flex flex-wrap items-center gap-2">
        <select className={button+" min-w-0 flex-1 bg-surface"} aria-label="Placed detail" value={index} onChange={e=>select(+e.target.value)}>
          {items.map((item,i)=>{
            const detail=accessoryById(item.style);
            return <option key={i} value={i}>{i+1}. {detail?detail.name+" · "+detail.kind:hardwareTypes[item.kind]}</option>;
          })}
        </select>
        <input aria-label="Hardware colour" type="color" className="h-11 w-11" value={active.colour}
          onChange={event=>update({colour:event.target.value})}/>
      </div>
      <div className="flex flex-wrap gap-1">
        {active.kind==="accessory" && <>
          <label className="flex items-center gap-1">Accent<input type="color" className="h-11 w-11" value={active.accent}
            onChange={event=>update({accent:event.target.value})}/></label>
          <button className={button+" aria-pressed:bg-action aria-pressed:text-on-action"} aria-pressed={active.mirror}
            onClick={()=>update({mirror:!active.mirror})}>Mirror</button>
        </>}
        <button className={button} data-guide="move" onClick={()=>onStart({...active,path:[]},index)}>Move</button>
        <button className={button} disabled={!canPlaceHardware(items,active.kind)}
          onClick={()=>onStart({...active,path:[]})}>Duplicate</button>
        <button className={button} onClick={()=>onSave(items.filter((_,i)=>index!==i),Math.max(0,index-1))}>Remove</button>
      </div>
      <div className="flex flex-wrap gap-x-3" key={index}>
        <Adjustment key={"size"+active.size} label="Size" min=".5" max="2" step=".05"
          value={active.size} format={v=>v.toFixed(2)+"x"} commit={size=>update({size})}/>
        {active.kind==="accessory" && <Adjustment key={"angle"+active.angle} label="Rotate" min="-180" max="180" step="1"
          value={active.angle} format={v=>v+" degrees"} commit={angle=>update({angle})}/>}
        {active.kind==="zip" && <Adjustment key={"open"+active.open} label="Open" min="0" max="1" step=".01"
          value={active.open} format={v=>Math.round(v*100)+"%"} commit={open=>update({open})}/>}
        {active.kind==="snap" && <button className={button} onClick={()=>update({open:active.open?0:1})}>{active.open?"Fasten snap":"Unfasten snap"}</button>}
      </div>
    </>}
  </div>;
}
