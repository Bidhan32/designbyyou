import { useRef, useState } from "react";

export default function BookingReferenceGallery({ images, title="Your Design Reference", compact=false }) {
  const dialog=useRef(null);
  const [selected,setSelected]=useState(null);
  const items=images?.filter(image=>image?.src && /^(blob:|data:image\/(png|webp|jpe?g|avif);base64,)/.test(image.src));
  if(!items?.length)return null;
  return <section className="my-3 min-w-0 rounded-lg border border-line bg-subtle p-3 text-ink">
    <h3 className="text-sm font-semibold">{title}</h3>
    <div className="mt-2 flex max-w-full gap-3 overflow-x-auto pb-1">
      {items.map(({src,label},index)=><button key={index} type="button"
        className={"shrink-0 rounded-md text-left text-xs "+(compact?"w-24":items.length===1?"w-full":"w-36")}
        aria-label={"Enlarge "+label} onClick={()=>{setSelected({src,label});dialog.current.showModal();}}>
        <img src={src} alt={label} className={"w-full rounded-md bg-white object-contain "+(compact?"h-20":"h-44")}/>
        <span className="mt-1 block break-words text-muted">{label} &middot; Enlarge</span>
      </button>)}
    </div>
    <dialog ref={dialog} aria-label="Full-size booking reference" onClose={()=>setSelected(null)}
      onKeyDown={e=>{if(e.key==="Escape")e.stopPropagation();}}
      className="fixed inset-0 m-auto max-h-[96dvh] w-fit max-w-[96vw] rounded-xl bg-surface p-3 text-ink backdrop:bg-black/80">
      <div className="flex items-center justify-between gap-3 text-sm font-semibold">
        <span className="break-words">{selected?.label}</span>
        <button type="button" className="min-h-11 px-3" onClick={()=>dialog.current.close()}>Close</button>
      </div>
      {selected && <img src={selected.src} alt={selected.label} className="h-[78dvh] w-[88vw] max-w-full bg-white object-contain"/>}
    </dialog>
  </section>;
}
