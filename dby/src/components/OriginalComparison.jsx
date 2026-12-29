import {useRef,useState} from "react";

// Public references come from the server's project lookup. Keep them separate
// from user-uploaded booking attachments, which allow only local image data.
function Photo({src,label}){
  const [failed,setFailed]=useState(false);
  const dialog=useRef(null);
  if(!src || failed)return <p role="status" className="p-3 text-xs">{label} unavailable</p>;
  return <>
    <button type="button" className="block w-full" aria-label={"Enlarge "+label}
      onClick={()=>dialog.current.showModal()}>
      <img src={src} alt={label} referrerPolicy="no-referrer" onError={()=>setFailed(true)}
        className="h-[clamp(9rem,30dvh,22rem)] w-full rounded-lg bg-white object-contain"/>
    </button>
    <dialog ref={dialog} aria-label={label} onKeyDown={e=>{if(e.key==="Escape")e.stopPropagation();}}
      className="fixed inset-0 m-auto max-h-[96dvh] max-w-[96vw] rounded-lg bg-surface p-2 text-ink backdrop:bg-black/80">
      <button type="button" className="min-h-11 w-full text-right" onClick={()=>dialog.current.close()}>Close</button>
      <img src={src} referrerPolicy="no-referrer" alt={label} className="h-[78dvh] w-[88vw] bg-white object-contain"/>
    </dialog>
  </>;
}

export default function OriginalComparison({original,preview}){
  const [index,setIndex]=useState(0);
  const images=Array.isArray(original.images)?original.images.filter(url=>typeof url==="string" && /^https:\/\//i.test(url)).slice(0,6):[];
  const src=images[index];
  return <section aria-label="Original and customized design" className="my-3 min-w-0 space-y-2">
    <p className="break-words text-sm">{original.title} by <strong>{original.designerName}</strong></p>
    <div className="grid grid-cols-2 gap-2 text-xs">
      <div><h3 className="mb-1 font-semibold">Published original</h3>
        <Photo key={src} src={src} label="Published original"/>
      </div>
      <div><h3 className="mb-1 font-semibold">Customized design</h3>
        <Photo key={preview} src={preview} label="Customized design"/>
      </div>
    </div>
    {images.length>1 && <div className="flex flex-wrap items-center gap-1 text-xs">
      Original photo
      {images.map((url,i)=><button type="button" key={i} aria-pressed={index===i}
        className="min-h-11 min-w-11 rounded-md border border-line aria-pressed:bg-action aria-pressed:text-on-action"
        onClick={()=>setIndex(i)}>{i+1}</button>)}
    </div>}
    <p className="text-xs text-muted">Select a photo to enlarge it.</p>
  </section>;
}
