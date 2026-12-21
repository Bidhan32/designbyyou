import {useState,useEffect} from "react";
import API from "../api/axios";

export async function preparePhoto(file) {
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();
    image.src=url;
    await image.decode();
    const canvas=document.createElement("canvas");
    const ratio=Math.min(1,1280/Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="white";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for (const quality of [.87,.72,.55]) {
      const result=canvas.toDataURL("image/jpeg",quality);
      if(result.length<1450000 && result.startsWith("data:image/jpeg;"))return result;
    }
    throw new Error();
  } finally { URL.revokeObjectURL(url); }
}

export default function TrackingPhoto({path}) {
  const [open,setOpen]=useState(false);
  const [url,setUrl]=useState("");
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    let objectUrl;
    API.get(path,{responseType:"blob",signal:controller.signal}).then(({data})=>{
      if(controller.signal.aborted)return;
      objectUrl=URL.createObjectURL(data);
      setUrl(objectUrl);
    }).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[path,open]);
  return <div>
    <button type="button" className="min-h-10 text-sm font-semibold text-action" aria-expanded={open}
      onClick={()=>{setUrl("");setFailed(false);setOpen(!open);}}>{open?"Close photo":"View progress photo"}</button>
    {open && (url?<img src={url} alt="Designer progress" className="max-h-96 max-w-full rounded-md object-contain"/>:
      <p className="text-xs">{failed?"Could not open photo. Close and retry.":"Opening photo…"}</p>)}
  </div>;
}
