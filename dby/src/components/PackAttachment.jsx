import {useRef,useState} from "react";
import {createPortal} from "react-dom";
import PackSheet from "../pages/Creator/PackSheet";

export default function PackAttachment({reference}){
  const ref=useRef(null);
  const [opened,setOpen]=useState(false);
  const [error,setError]=useState("");
  async function print(){
    try{
      await Promise.all([...ref.current.querySelectorAll("img")].map(image=>image.decode()));
      window.print();
    }catch{setError("An image could not load. Reopen the booking and try again.");}
  }
  return <>
    <button type="button" className="min-h-11 font-semibold underline" onClick={()=>{setOpen(true);ref.current.showModal();}}>
      View technical pack · {reference.pack.style||"Untitled style"}
    </button>
    {createPortal(<dialog ref={ref} onClose={()=>setOpen(false)} className="dby-studio m-auto max-h-[92dvh] w-[96vw] max-w-4xl overflow-auto rounded-xl bg-surface p-5 text-ink backdrop:bg-black/60">
      {opened&&<>
        <div className="no-print mb-5 flex justify-between gap-3">
          <button className="min-h-11 underline" type="button" onClick={print}>Print / Save PDF</button>
          <button className="min-h-11" type="button" onClick={()=>ref.current.close()}>Close</button>
        </div>
        {error&&<p role="alert">{error}</p>}
        <PackSheet pack={reference.pack} figures={Object.fromEntries(reference.images.map(({label,src})=>[label,src]))}/>
      </>}
    </dialog>,document.body)}
  </>;
}
