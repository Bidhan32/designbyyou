import React from "react";
import {Pencil,Shirt,ImagePlus,UserRound,FolderOpen,Sparkles,X} from "lucide-react";

const choices=[
  ["pencil","Start drawing",Pencil],["clothing","Choose garment",Shirt],
  ["image","Upload image",ImagePlus],["start-figure","Fashion figure",UserRound],
  ["open-projects","My projects",FolderOpen],["open-inspiration","Inspiration Studio",Sparkles]
];
export default function StartChoices({choose,close,hidden,toggle,guest,resume}){
  return <section data-start-choices="" aria-label="Start a design" className="absolute left-1/2 top-1/2 z-20 max-h-[95%] w-[min(94%,29rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-line bg-surface p-3 text-ink shadow-xl sm:p-5">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-base font-semibold">How would you like to start?</h2>
      <button type="button" aria-label="Dismiss start choices" className="grid size-11 place-items-center" onClick={close}><X size={18}/></button>
    </div>
    {!guest&&resume&&<button type="button" className="mb-2 min-h-11 w-full rounded-lg bg-action text-sm font-semibold text-on-action" onClick={resume}>Resume last saved project</button>}
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {choices.map(([id,label,Icon])=><button key={id} type="button" onClick={()=>choose(id)}
        className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-line px-1 py-2 text-xs font-semibold hover:bg-subtle focus-visible:ring-2 sm:min-h-20">
        <Icon className="text-action" size={20}/>{guest&&id==="open-projects"?"Sign in for projects":label}</button>)}
    </div>
    <label className="mt-1 flex min-h-11 items-center gap-2 text-xs text-muted">
      <input type="checkbox" checked={hidden} onChange={e=>toggle(e.target.checked)}/>Skip this screen on new designs
    </label>
  </section>;
}
