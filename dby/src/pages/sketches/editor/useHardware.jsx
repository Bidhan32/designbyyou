import {useMemo,useState} from "react";
import HardwareControls from "./HardwareControls";
import {validHardware} from "./hardware3D";
export function useHardware(key,enabled,data,save,guard) {
  const [state,set]=useState(null);
  const active=enabled && state?.key===key;
  const items=useMemo(()=>validHardware(data),[data]);
  const close=()=>set(null);
  const preview=active ? state.preview : null;
  const pending=active && state.pending;
  function pick(hit,trace) {
    if(!hit || !guard.current.consumeClick(hit.region)) return;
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
    state.select(items.length);
    save([...items,{...pending,path}]);
    set({key});
  }
  const marker=useMemo(()=>pending?.path.length
    ? [...items,{...pending,kind:"button",colour:"#27edb2",size:.55}] : null,[pending,items]);
  return {active,open:()=>set({key}),items:preview || marker || items,onPick:pending?pick:null,
    controls:active && <HardwareControls key={key} items={items} pending={pending} message={state.message}
      onClose={close} onPreview={preview=>set({...state,preview})}
      onStart={(pending,select)=>set({key,pending,select})}
      onSave={next=>{save(next);set({key});}}/>};
}
