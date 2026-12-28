import {useEffect,useRef,useState} from "react";
import {snapshot} from "./technicalPackIO";
import {usedFigures} from "./packPages";

function read(key){
  try{
    const data=JSON.parse(sessionStorage.getItem(key));
    if(data?.pack && Array.isArray(data.pack.measurements) && Array.isArray(data.pack.materials) &&
      Array.isArray(data.images) && data.images.every(({label,src})=>typeof label==="string" &&
        /^data:image\/(webp|png);base64,[a-zA-Z0-9+/=]+$/.test(src)))return data;
  }catch{/* Specifications can still be recovered independently. */}
  return null;
}

export default function PackRecovery({storageKey,dirty,pack,flats,includeLook,media,restore}){
  const [copy,setCopy]=useState(()=>read(storageKey));
  const [saving,setSaving]=useState(false);
  const [message,say]=useState("");
  const generation=useRef(0);
  useEffect(()=>()=>{generation.current++;},[]);
  function remove(){
    generation.current++;
    try{sessionStorage.removeItem(storageKey);setCopy(null);say("");}
    catch{say("Unable to remove this backup. Close this tab to clear it.");}
  }
  async function backup(){
    if(saving || (copy && !window.confirm("Replace the image backup for this pack?")))return;
    const request=++generation.current;
    setSaving(true);say("");
    try{
      const figures=usedFigures(pack,{...media.views,...flats});
      if(!includeLook)delete figures["Campaign reference"];
      const views=new Set([...pack.pages?.filter(p=>p.pins?.length).map(p=>p.view)||[],
        ...pack.sizing?.arrows.filter(Boolean).map(a=>a.view)||[]]);
      for(const view of views)if(!figures[view])throw Error("Missing reference");
      const document=await snapshot(pack,figures);
      if(request!==generation.current)return;
      const data={...document,includeLook,time:Date.now()};
      sessionStorage.setItem(storageKey,JSON.stringify(data));
      setCopy(data);
    }catch{
      if(request===generation.current)say("Could not back up all images. Check the references and available browser storage, or save to My Projects.");
    }finally{if(request===generation.current)setSaving(false);}
  }
  function recover(){
    if(dirty&&!window.confirm("Replace current edits with the saved image backup?"))return;
    const images=Object.fromEntries(copy.images.map(({label,src})=>[label,src]));
    media.restore(images,copy.includeLook);
    restore(copy.pack);
    say("Image backup restored. Review it and save to My Projects.");
  }
  if(!dirty&&!copy&&!message)return null;
  return <div className="no-print flex flex-wrap items-center gap-3 text-sm">
    <p>Optional backup includes compressed images and annotations in this tab. Back up again after further edits.</p>
    {dirty&&<button type="button" className="min-h-11 underline" disabled={saving||media.busy} onClick={backup}>
      {saving?"Preparing backup...":"Back up with images"}</button>}
    {copy&&<>
      <span>Backup from {new Date(copy.time).toLocaleString()}</span>
      <button type="button" className="min-h-11 underline" disabled={saving||media.busy} onClick={recover}>Restore with images</button>
      <button type="button" className="min-h-11 underline" disabled={saving||media.busy} onClick={remove}>Delete backup</button>
    </>}
    {message&&<p role="status">{message}</p>}
  </div>;
}
