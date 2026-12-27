import { useState } from "react";
import { Grid2X2, SlidersHorizontal, X } from "lucide-react";
import useModalFocus from "../../../components/useModalFocus";

const item="flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-lg border border-line px-1 text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action";

export default function MoreCanvasTools({groups,activeTool,onChoose,onSettings,grid,toggleGrid}){
  const [open,setOpen]=useState(false);
  const close=()=>setOpen(false);
  const dialog=useModalFocus(open,close);
  const selected=groups.flatMap(group=>group.tools).find(tool=>tool.id===activeTool);
  return <>
    <button type="button" data-guide="more-tools" aria-haspopup="dialog" aria-expanded={open}
      aria-label={selected ? "More drawing tools, "+selected.label+" selected" : "More drawing tools"}
      onClick={()=>setOpen(true)} className="min-h-11 rounded-md border border-line text-ink hover:bg-subtle">
      More<span aria-hidden="true"> …</span>
      {selected && <span className="block text-[10px] text-action">{selected.label}</span>}
    </button>
    {open && <div className="fixed inset-0 z-[200] flex items-end justify-center bg-black/60 sm:items-center"
      onClick={event=>{if(event.target===event.currentTarget)close();}}>
      <section role="dialog" aria-modal="true" aria-label="More drawing tools" tabIndex={-1} ref={dialog}
        className="max-h-[96dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-2xl bg-surface px-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-left text-ink shadow-xl sm:rounded-2xl">
        <div className="sticky top-0 flex items-center justify-between bg-surface">
          <h2 className="text-base">More tools</h2>
          <button type="button" aria-label="Close tools" className="grid size-11 place-items-center" onClick={close}><X/></button>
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
      </section>
    </div>}
  </>;
}
