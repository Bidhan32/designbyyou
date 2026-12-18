import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, Check } from "lucide-react";
import API from "../api/axios";

const button="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink hover:bg-subtle disabled:opacity-70";

export default function SaveImage({tool,src,label,all=[],generatedAt}){
  const [saved,setSaved]=useState(new Set());
  const [status,setStatus]=useState("");
  const [error,setError]=useState("");
  const lock=useRef(false);
  if(!src)return null;
  const done=saved.has(src);
  const options=all.filter(item=>item.src);
  const complete=options.every(item=>saved.has(item.src));
  async function save(items){
    if(lock.current)return;
    lock.current=true;
    setError("");
    let failed=0;
    try{
      const known=new Set(saved);
      for(const [i,item] of items.entries()){
        if(known.has(item.src))continue;
        setStatus(items.length>1?`Saving ${i+1} of ${items.length}…`:"Saving…");
        try{
          const response=await fetch(item.src,{credentials:"omit",signal:AbortSignal.timeout(45000)});
          if(!response.ok)throw new Error();
          const blob=await response.blob();
          const form=new FormData();
          form.append("image",blob,"result");
          form.append("tool",tool);
          form.append("title",item.label && item.label!=="Result"?tool+" · "+item.label:tool);
          if(item.generatedAt||generatedAt)form.append("generatedAt",item.generatedAt||generatedAt);
          const {data}=await API.post("/creators/saved-images",form,{timeout:90000});
          if(!data?.image?.id)throw new Error();
          known.add(item.src);
          setSaved(new Set(known));
        }catch(err){
          failed++;
          setError(items.length>1?`${failed} could not be saved. Retry to save the remaining images.`:
            err.response?.data?.message || "Could not save the image. Check that the result is still available and try again.");
        }
      }
    }finally{lock.current=false;setStatus("");}
  }
  return <div className="my-2 text-left text-sm text-ink">
    <div className="flex flex-wrap items-center gap-2" aria-live="polite">
      {done?<Link className={button} to="/creator/projects/images"><Check size={16}/>Saved to My Images</Link>:
        <button className={button} type="button" disabled={!!status} onClick={()=>save([{src,label}])}>
          <Bookmark size={16}/>{status||"Save to My Images"}</button>}
      {options.length>1 && <button className={button} type="button" disabled={!!status||complete}
        onClick={()=>save(options)}>{complete?"All saved":done&&status?status:`Save all (${options.length})`}</button>}
    </div>
    {error&&<p role="alert" className="mt-1 text-xs">{error}</p>}
  </div>;
}
