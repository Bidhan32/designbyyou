import GalleryImage from "./GalleryImage";
import { gallerySource, useGallerySwipe } from "./galleryHelpers";
import {useEffect,useRef,useState} from "react";
import {Link,useNavigate} from "react-router-dom";
import {prepareHandoff} from "./toolHandoff";
import {useAuth} from "../context/AuthContext.helpers.js";
import {bookingPreview} from "./bookingReference";

// Limit concurrent source decodes on phones and release the bitmap immediately.
let thumbnailQueue = Promise.resolve();
async function thumbnail(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise(resolve => canvas.toBlob(resolve, "image/webp", 0.85));
  } finally {
    bitmap.close();
  }
}

function FilePreview({file}) {
  const img = useRef(null);
  useEffect(() => {
    let active = true, url;
    thumbnailQueue = thumbnailQueue.then(async () => {
      if (!active) return;
      let preview;
      try { preview = await thumbnail(file); } catch { /* Native image fallback */ }
      if (active) {
        url = URL.createObjectURL(preview || file);
        img.current.src = url;
      }
    }).catch(() => {});
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);
  return <img ref={img} decoding="async" alt={file.name} className="aspect-square w-full object-contain"/>;
}

export function UploadOrder({items,cover,change,disabled,add}){
  const drag=useRef(null);
  function move(from,to){
    if(disabled || from===to || from==null || from<0 || from>=items.length || to<0 || to>=items.length)return;
    const next=[...items];
    next.splice(to,0,next.splice(from,1)[0]);
    change(next,cover);
  }
  if(!items.length)return null;
  return <fieldset disabled={disabled} className="mt-4 min-w-0">
    <legend className="font-semibold">Gallery · {items.length}/6</legend>
    <p className="mb-3 text-xs text-muted">Order images in pairs to show sketches beside finished designs. Pick one cover.</p>
    <div className="grid grid-cols-2 gap-2">{items.map(({file,label,id},i)=>
      <div key={id} draggable={!disabled} onDragStart={e=>{e.stopPropagation();drag.current=id;}}
        onDragEnd={()=>{drag.current=null;}} onDragOver={e=>e.preventDefault()} onDrop={e=>{if(!drag.current)return;e.preventDefault();e.stopPropagation();move(items.findIndex(entry=>entry.id===drag.current),i);drag.current=null;}}
        className="min-w-0 rounded-lg border border-line bg-surface p-2">
        <FilePreview file={file}/>
        <select value={label} aria-label={"Image "+(i+1)+" label"} className="min-h-11 w-full rounded border border-line bg-surface text-sm"
          onChange={e=>change(items.map((entry,n)=>n===i?{...entry,label:e.target.value}:entry),cover)}>
          <option value="Other">No label</option>
          {["Sketch","Final design","Front","Back","Detail"].map(name=><option key={name}>{name}</option>)}
        </select>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" name="cover" checked={file===cover} onChange={()=>change(items,file)}/>Cover</label>
        <div className="grid grid-cols-2 min-[390px]:grid-cols-3">
          <button type="button" className="h-11 flex-1 disabled:opacity-30" disabled={!i} aria-label={"Move image "+(i+1)+" earlier"} onClick={()=>move(i,i-1)}>←</button>
          <button type="button" className="h-11 flex-1 disabled:opacity-30" disabled={i===items.length-1} aria-label={"Move image "+(i+1)+" later"} onClick={()=>move(i,i+1)}>→</button>
          <button type="button" aria-label={"Remove image "+(i+1)} className="col-span-2 h-11 text-red-500 min-[390px]:col-span-1" onClick={()=>{
            const rest=items.filter(x=>x.id!==id);
            change(rest,file===cover?rest[0]?.file || null:cover);
          }}>×</button>
        </div>
      </div>)}</div>
    {items.length<6 && <button type="button" className="mt-2 min-h-11 w-full rounded-lg border border-line font-semibold" onClick={add}>+ Add images</button>}
  </fieldset>;
}

export function EditUpload({images,cover}){
  const {user}=useAuth();
  const navigate=useNavigate();
  const [selected,select]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const src=images.find(x=>x.url===selected)?.url || cover;
  async function open(){
    setBusy(true);setError(false);
    try{
      const handoff=await prepareHandoff(await gallerySource(src),user.id,"designer-editor");
      navigate("/designer/fashion-editor",{state:{handoff}});
    }catch{setBusy(false);setError(true);}
  }
  return <div className="mt-3">
    {images.length>1 && <div className="flex flex-wrap gap-2">{images.map(({url,label},i)=>
      <button key={url} type="button" disabled={busy} aria-pressed={src===url} className="rounded border-2 border-transparent p-1 aria-pressed:border-action" onClick={()=>select(url)}>
        <GalleryImage src={url} loading="lazy" alt={label+" "+(i+1)} className="size-12 object-contain"/>
      </button>)}</div>}
    <button type="button" disabled={busy} onClick={open} className="min-h-11 text-sm font-semibold text-action">{busy?"Opening…":"Open in Fashion Editor"}</button>
    {error && <p role="alert">Could not open this image. Try again.</p>}
  </div>;
}

export function DesignBook({url,src,className,position}){
  const {user}=useAuth();
  const navigate=useNavigate();
  const [state,set]=useState("");
  const pending = useRef(null);
  useEffect(() => {
    return () => { pending.current = null; };
  }, [src, url, user?.id]);
  async function book(){
    if (pending.current) return;
    const token = {};
    pending.current = token;
    if(!src)return navigate(url);
    set("busy");
    try{
      const id=crypto.randomUUID();
      const reference={tool:"Uploaded design",images:[{label:"Result",src:await bookingPreview(src)}]};
      if (pending.current !== token) return;
      sessionStorage.setItem("booking-tool:"+user.id,JSON.stringify({id,reference}));
      navigate(url+"&tool_draft="+id);
    }catch{if(pending.current===token){pending.current=null;set("failed");}}
  }
  if(!src)return <Link to={url} className={className}>Book this designer &rarr;</Link>;
  return <div><button type="button" className={className} disabled={state==="busy"} onClick={book}>{state==="busy"?"Preparing image…":"Book this designer →"}</button>
    <p className="mt-1 text-xs text-muted">Booking image {position}</p>
    {state==="failed" && <p role="alert">Image unavailable. <button type="button" className="underline" onClick={()=>navigate(url)}>Continue without a preview</button></p>}</div>;
}

export function GalleryZoom({images,index,change}){
  const dialog=useRef(null);
  const [opened,setOpened]=useState(false);
  const swipe=useGallerySwipe(move);
  const [zoom,setZoom]=useState(false);
  const image=images[index]||images[0];
  function move(n){
    setZoom(false);
    change(n);
  }
  return <>
    <button type="button" className="min-h-11 text-action underline" onClick={()=>{setOpened(true);dialog.current.showModal();}}>Enlarge</button>
    <dialog ref={dialog} aria-label="Full-size design gallery" onClose={()=>{setZoom(false);setOpened(false);}}
      className="fixed inset-0 m-auto h-dvh max-h-none w-screen max-w-none bg-black text-white backdrop:bg-black"
      onKeyDown={e=>{if(!zoom && ["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();move(e.key==="ArrowLeft"?-1:1);}}}>
      <div className="flex h-full flex-col p-3 pt-[max(12px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{image.label==="Other"?"":image.label} {index+1} / {images.length}</span>
          <button type="button" className="min-h-11 px-3" onClick={()=>setZoom(!zoom)}>{zoom?"Fit image":"Zoom 2x"}</button>
          <button type="button" className="min-h-11 px-3" onClick={()=>dialog.current.close()}>Close</button>
        </div>
        <div key={image.url+String(zoom)} className="min-h-0 flex-1 overflow-auto overscroll-contain" {...(zoom ? {} : swipe)}>
          {opened && <img decoding="async" className={zoom?"h-[200%] w-[200%] max-w-none object-contain":"h-full w-full object-contain"} src={image.url} alt={image.label || "Selected design"}/>}
        </div>
        <div className="flex justify-between"><button type="button" className="min-h-11 px-3" onClick={()=>move(-1)}>Previous</button>
          <button type="button" className="min-h-11 px-3" onClick={()=>move(1)}>Next</button></div>
      </div>
    </dialog>
  </>;
}
