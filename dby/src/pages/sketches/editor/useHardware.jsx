import {useMemo,useState} from "react";
import HardwareControls from "./HardwareControls";
import {validHardware,canPlaceHardware} from "./hardware3D";
export function useHardware(key,enabled,data,save,guard,initial=null) {
  const [state,set]=useState(()=>initial && enabled && canPlaceHardware(validHardware(data),"accessory")
    ? {key,pending:initial,source:data} : null);
  // Never resume a half-placed detail after switching garments or undoing.
  if(state && (state.key!==key || !enabled || (state.pending && state.source!==data))) {
    set(enabled && state.key===key ? {key,index:state.index} : null);
  }
  const active=enabled && state?.key===key;
  const items=useMemo(()=>validHardware(data),[data]);
  const close=()=>set(null);
  const index=Math.min(state?.index ?? items.length-1,items.length-1);
  const pending=active && state.source===data ? state.pending : null;
  const select=index=>set({key,index});
  function commit(next,i) {
    save(next);
    select(i);
  }
  function pick(hit,trace) {
    if(!hit || !guard.current.consumeClick(hit.region)) return;
    if(pending.panel && pending.panel!==hit.region){
      set({...state,message:"Tap the selected panel ("+pending.panelLabel+") or cancel placement."});
      return;
    }
    const needsPath=["zip","seam"].includes(pending.kind);
    if(needsPath && !pending.path.length) {
      set({...state,pending:{...pending,path:[hit]},message:""});
      return;
    }
    const path=needsPath ? trace(pending.path[0],hit) : [hit];
    if(!path) {
      set({...state,message:"Choose a longer, continuous section on the same side."});
      return;
    }
    const next=items.slice();
    const target=state.replace ?? items.length;
    const detail={...pending,path};
    delete detail.panel;
    delete detail.panelLabel;
    next[target]=detail;
    commit(next,target);
  }
  const marker=useMemo(()=>pending?.path.length
    ? [...items,{...pending,kind:"button",colour:"#27edb2",size:.55}] : null,[pending,items]);
  return {active,open:()=>set({key}),items:marker || items,onPick:pending?pick:null,
    onSelect:active && !pending ? (i,region)=>{
      if(guard.current.consumeClick(region) && i>=0)select(i);
    }:null,
    controls:active && <HardwareControls key={key} items={items} index={index} select={select}
      pending={pending} message={pending?state.message:""} onClose={close}
      onStart={(pending,replace)=>set({key,index,pending,replace,source:data})}
      onSave={commit}/>};
}
