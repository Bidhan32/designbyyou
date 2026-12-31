import { useState } from "react";
import { Grid2X2, SlidersHorizontal, Star, X } from "lucide-react";
import useModalFocus from "../../../components/useModalFocus";

const item="flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-lg border border-line px-1 text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action";

export default function MoreCanvasTools({groups,activeTool,onChoose,onSettings,grid,toggleGrid,
  desktop,tools,shortcuts,hasBefore,onCompare,onClear,compareOriginal,comparisonBusy,comparisonStatus}){
  const [open,setOpen]=useState(false);
  const [manage,setManage]=useState(false);
  const close=()=>{setOpen(false);setManage(false);};
  const dialog=useModalFocus(open,close);
  const selected=groups.flatMap(group=>group.tools).find(tool=>tool.id===activeTool);
  const {favourites,recent,floating}=shortcuts.value;
  const quick=(name,ids)=>ids.length>0 && <div role="group" aria-label={name} className="mb-2">
    <p className="mb-1 text-xs text-muted">{name}</p>
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">{ids.map(id=>{
      const tool=tools.find(t=>t.id===id);
      return tool && <button type="button" key={id} className={item} aria-pressed={activeTool===id}
        onClick={()=>{close();onChoose(id);}}><tool.icon size={16}/>{tool.label}</button>;
    })}</div>
  </div>;
  return <>
    <button type="button" data-guide="more-tools" aria-haspopup="dialog" aria-expanded={open}
      aria-label={selected ? "More drawing tools, "+selected.label+" selected" : "More drawing tools"}
      onClick={()=>setOpen(true)} className="w-full min-h-11 shrink-0 rounded-md border border-line text-xs font-semibold text-ink hover:bg-subtle">
      {desktop?"More tools":"More …"}
      {!desktop && selected && <span className="block text-[10px] text-action">{selected.label}</span>}
    </button>
    {open && <div className="fixed inset-0 z-[200] flex items-end justify-center bg-black/60 sm:items-center"
      onClick={event=>{if(event.target===event.currentTarget)close();}}>
      <section role="dialog" aria-modal="true" aria-label="More drawing tools" tabIndex={-1} ref={dialog}
        className="max-h-[96dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-2xl bg-surface px-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-left text-ink shadow-xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-surface">
          <h2 className="text-base">More tools</h2>
          {!desktop && <button type="button" className={item} aria-haspopup="dialog" data-guide="clone" onClick={()=>{close();onChoose("open-clone");}}>Clone Stamp</button>}
          <button type="button" className="flex min-h-11 items-center gap-1 text-xs text-action" aria-pressed={manage}
            onClick={()=>setManage(!manage)}><Star size={16}/>{manage?"Done":"Favourites"}</button>
          <button type="button" aria-label="Close tools" className="grid size-11 place-items-center" onClick={close}><X/></button>
        </div>
        {manage ? <div className="grid grid-cols-2 gap-1">
          {tools.filter(t=>t.enabled).map(({id,label})=>{
            const pinned=favourites.includes(id);
            return <button type="button" key={id} className={item} aria-pressed={pinned}
              onClick={()=>shortcuts.update({favourites:pinned?favourites.filter(value=>value!==id):[...favourites,id]})}>
              <Star size={16} fill={pinned?"currentColor":"none"}/>{label}</button>;
          })}
        </div> : <>
        {quick("Favourites",favourites)}
        {quick("Recently used",recent.filter(id=>!favourites.includes(id)))}
        <div className="mb-3 grid grid-cols-2 gap-1">
          {compareOriginal && <button type="button" disabled={comparisonBusy} className={item+" col-span-2"}
            onClick={()=>{close();compareOriginal();}}>Compare with original</button>}
          <button type="button" data-guide="compare-view" disabled={comparisonBusy} className={item} onClick={()=>{close();onCompare();}}>
            {hasBefore?"Compare changes":"Set before view"}</button>
          {hasBefore && <button type="button" disabled={comparisonBusy} className={item} onClick={onClear}>Clear before view</button>}
          <button type="button" className={item} aria-pressed={floating}
            onClick={()=>shortcuts.update({floating:!floating})}>Floating undo {floating?"on":"off"}</button>
          <p role="status" className="col-span-2 text-xs font-normal text-muted">{comparisonStatus}</p>
        </div>
        {groups.map(({name,tools})=><div key={name} role="group" aria-label={name} className="mb-3">
          <p className="mb-1 text-xs text-muted">{name}</p>
          <div className="grid grid-cols-3 gap-1.5">
            {tools.map(({id,label,icon:Icon,enabled})=><button key={id} type="button" className={item}
              data-tool={id} disabled={!enabled} aria-pressed={id===activeTool}
              onClick={()=>{close();onChoose(id);}}><Icon/>{label}</button>)}
            {name==="Canvas" && <>
              <button type="button" className={item} aria-pressed={grid} onClick={toggleGrid}><Grid2X2/>Grid</button>
              <button type="button" className={item} onClick={()=>{close();onSettings();}}><SlidersHorizontal/>Settings</button>
            </>}
          </div>
        </div>)}
        </>}
      </section>
    </div>}
  </>;
}
