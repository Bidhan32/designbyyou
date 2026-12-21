import { useState, useRef, useLayoutEffect } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Trash2 } from "lucide-react";

export function useMaskLayers(create, initial) {
  const [layers,setLayers] = useState(()=>initial?.length ? initial : [create()]);
  const [index,select] = useState(()=>layers.length-1);
  const active = layers[index];
  function change(patch) {
    setLayers(old=>old.map((layer,i)=>i===index ? {...layer,...(typeof patch==="function"?patch(layer):patch)} : layer));
  }
  function add() {
    setLayers([...layers,create()]);
    select(layers.length);
  }
  function move(delta) {
    const next = [...layers];
    next.splice(index,1);
    next.splice(index+delta,0,active);
    setLayers(next);
    select(index+delta);
  }
  function remove() {
    setLayers(layers.length===1 ? [create()] : layers.filter((_,i)=>i!==index));
    select(Math.max(0,index-1));
  }
  return {layers,index,active,select,change,add,move,remove,setLayers};
}

const button="grid min-h-10 min-w-10 place-items-center rounded-md border border-line disabled:opacity-30 hover:bg-subtle";
export default function MaskLayers({stack,onSwitch,label}) {
  const {layers,index,active,select,add,move,remove}=stack;
  const current=useRef(null);
  useLayoutEffect(()=>{
    const node=current.current;
    const list=node.parentElement.parentElement;
    const delta=node.getBoundingClientRect().top-list.getBoundingClientRect().top;
    if(delta<0 || delta+node.offsetHeight>list.clientHeight) list.scrollTop+=delta;
  },[index,layers.length]);
  function run(action) {
    onSwitch();
    action();
  }
  return <div className="space-y-1 rounded-lg border border-line p-2 text-xs">
    <div className="flex items-center justify-between">
      <strong>Layers ({layers.length})</strong>
      <button type="button" className="min-h-10 px-2 font-semibold text-action" onClick={()=>run(add)}>+ Add layer</button>
    </div>
    <div className="max-h-36 space-y-1 overflow-y-auto">
      {layers.map((layer,i)=><div key={i} className="flex gap-1">
        <button type="button" aria-pressed={index===i} onClick={()=>run(()=>select(i))}
          ref={index===i?current:null}
          className="min-h-10 min-w-0 flex-1 truncate rounded-md bg-subtle px-2 text-left aria-pressed:bg-action aria-pressed:text-on-action">
          {i+1} · {label(layer)}
        </button>
        <button type="button" className={button} aria-label={(layer.hidden?"Show":"Hide")+" layer "+(i+1)}
          onClick={()=>stack.setLayers(old=>old.map((item,j)=>j===i?{...item,hidden:!item.hidden}:item))}>
          {layer.hidden?<EyeOff size={16}/>:<Eye size={16}/>}
        </button>
      </div>).reverse()}
    </div>
    <div className="flex items-center gap-1">
      <button type="button" className={button} aria-label="Move layer up" disabled={index===layers.length-1} onClick={()=>move(1)}><ArrowUp size={16}/></button>
      <button type="button" className={button} aria-label="Move layer down" disabled={!index} onClick={()=>move(-1)}><ArrowDown size={16}/></button>
      <span className="flex-1 text-center text-muted">{active.hidden?"Hidden":"Editing"} · {index+1}</span>
      <button type="button" className={button} aria-label="Delete layer" onClick={()=>run(remove)}><Trash2 size={16}/></button>
    </div>
  </div>;
}
