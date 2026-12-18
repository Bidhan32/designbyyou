import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Download, FolderHeart, X } from "lucide-react";
import API from "../../api/axios";
import { useAuth } from "../../context/AuthContext.helpers.js";
import ToolHandoffAction from "../../components/ToolHandoffAction";
import { RunwayAdd } from "./SketchReview";
import usePrivateImage from "./usePrivateImage";

const base="/creators/saved-images";
const button="min-h-11 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink hover:bg-subtle disabled:opacity-50";
const field="min-h-11 min-w-0 rounded-lg border border-line bg-surface px-3 text-sm text-ink";
const tools=["Sketch to Image","Text to Image","Virtual Try-On","Multi-View Generator","Costume Extractor","Pattern Extractor","Image to 3D","Background Remover","AI Campaign Studio","Runway","Fashion Editor"];
const date=value=>new Date(value).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
function Modal({title,close,children}){
  const ref=useRef(null);
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return createPortal(<dialog ref={ref} aria-label={title} onCancel={close}
    className="m-auto max-h-[90dvh] w-[min(94vw,900px)] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface text-ink backdrop:bg-black/70">
    <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2">
      <h2 className="truncate text-lg font-semibold">{title}</h2>
      <button type="button" aria-label="Close" onClick={close} className={button}><X size={18}/></button>
    </div>
    <div className="p-4">{children}</div>
  </dialog>,document.body);
}

function Detail({item,close,refresh}){
  const {user}=useAuth();
  const [name,setName]=useState(item.title);
  const [title,setTitle]=useState(item.title);
  const [confirm,setConfirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [image,setImage]=useState(null);
  useEffect(()=>{
    const controller=new AbortController();
    let url;
    API.get(base+"/"+item.id+"/original",{responseType:"blob",signal:controller.signal}).then(({data})=>{
      if(controller.signal.aborted)return;
      url=URL.createObjectURL(data);
      setImage({url,ext:data.type.split("/")[1]});
    }).catch(()=>{if(!controller.signal.aborted)setError("Could not open this image. Close and try again.");});
    return ()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
  },[item.id]);
  async function change(remove){
    if(busy)return;
    setBusy(true);setError("");
    try{
      const path=base+"/"+item.id;
      if(remove){await API.delete(path);close();}
      else{
        const {data}=await API.patch(path,{title:name});
        setTitle(data.image.title);setName(data.image.title);
      }
      refresh(remove);
    }catch{setError("Could not update My Images. Please try again.");}
    finally{setBusy(false);}
  }
  return <Modal title={title} close={close}>
    <div className="grid items-start gap-5 md:grid-cols-2">
      <div className="grid min-h-36 place-items-center rounded-xl bg-subtle">
        {image?<img className="max-h-[68dvh] w-full object-contain" src={image.url} alt={title}/>:!error&&"Opening image…"}
      </div>
      <div className="min-w-0 space-y-4">
        <p className="text-sm text-muted">{item.tool} · Saved {date(item.saved_at)}
          {item.generated_at&&<> · Generated {date(item.generated_at)}</>}</p>
        <form className="flex gap-2" onSubmit={e=>{e.preventDefault();change(false);}}>
          <input aria-label="Image name" className={field+" flex-1"} value={name} maxLength={120} onChange={e=>setName(e.target.value)}/>
          <button className={button} disabled={busy||!name.trim()||name.trim()===title}>Rename</button>
        </form>
        {image&&<>
          <a className={button+" inline-flex items-center gap-2"} href={image.url} download={title+"."+image.ext}><Download size={16}/>Download original</a>
          <ToolHandoffAction currentTool="My Images" options={[{src:image.url,label:title}]} owner={user.id}/>
          <RunwayAdd src={image.url}/>
        </>}
        {confirm?<div className="space-y-2 rounded-lg bg-subtle p-3 text-sm">
          <p>Delete this saved copy? Your tool history will stay unchanged.</p>
          <button type="button" className={button} disabled={busy} onClick={()=>setConfirm(false)}>Cancel</button>{" "}
          <button type="button" className={button} disabled={busy} onClick={()=>change(true)}>Delete permanently</button>
        </div>:<button type="button" className="min-h-11 text-sm underline" onClick={()=>setConfirm(true)}>Delete from My Images</button>}
        {error&&<p role="alert">{error}</p>}
      </div>
    </div>
  </Modal>;
}

function Card({item,select,disabled}){
  const thumbnail=usePrivateImage(item.src?null:base+"/"+item.id+"/thumbnail",item.src);
  return <button type="button" disabled={disabled} onClick={()=>select(item)}
    className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface text-left transition hover:shadow-md focus-visible:outline-2">
    <span className="grid aspect-[4/5] place-items-center bg-subtle">
      {thumbnail?<img loading="lazy" className="aspect-[4/5] w-full object-contain" src={thumbnail} alt=""/>:<FolderHeart className="text-muted"/>}
    </span>
    <span className="block p-3"><strong className="block truncate text-sm">{item.title}</strong>
      <span className="mt-1 block text-xs text-muted">{item.tool}{item.saved_at&&" · "+date(item.saved_at)}</span>
    </span>
  </button>;
}

function Collection({onPick,source="images"}){
  const [query,setQuery]=useState("");
  const [tool,setTool]=useState("");
  const [page,setPage]=useState(1);
  const [version,reload]=useState(0);
  const [list,setList]=useState(null);
  const [active,setActive]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const saved=source==="images",editor=source==="editor";
  useEffect(()=>{
    const controller=new AbortController();
    const signal=controller.signal;
    const timer=setTimeout(async()=>{
      try{
        const path=saved?base:editor?"/creators/editor-projects":"/creators/studio/assets";
        const params=saved?{page,q:query,tool}:editor?{}:{source:"upload",visibility:"all",page,limit:24};
        const {data}=await API.get(path,{params,signal});
        if(signal.aborted)return;
        if(saved){setList(data);return;}
        const origin=new URL(API.defaults.baseURL,location.origin).origin;
        const images=data.data.flatMap(project=>{
          const src=editor?project.thumbnail:project.preview_url||project.watermarked_preview_url||project.images?.[0]?.image_url;
          if(!src)return [];
          const url=new URL(src,origin);
          if(!["https:","http:","data:"].includes(url.protocol))return [];
          return [{id:project.id,title:project.title||"Untitled design",tool:editor?"Project preview":"Uploaded design",src:url.href}];
        });
        setList({images:editor?images.slice((page-1)*24,page*24):images,more:editor?images.length>page*24:data.pagination?.has_more});
      }catch{if(!signal.aborted)setError("Could not load images. Please try again.");}
    },query?250:0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[page,query,tool,version,saved,editor]);
  function refresh(p=1){setPage(p);setList(null);setError("");reload(n=>n+1);}
  async function select(item){
    if(!onPick){setActive(item);return;}
    setBusy(true);setError("");
    try{
      let blob;
      if(item.src){
        const r=await fetch(item.src,{credentials:"omit"});
        if(!r.ok)throw new Error();
        blob=await r.blob();
      }else blob=(await API.get(base+"/"+item.id+"/original",{responseType:"blob"})).data;
      if(!blob.type.startsWith("image/"))throw new Error();
      await onPick(new File([blob],"design."+blob.type.split("/")[1],{type:blob.type}));
    }catch{setError("Could not import this image. Please try another.");}
    finally{setBusy(false);}
  }
  return <>
    {saved&&<div className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto]">
      <input type="search" aria-label="Search My Images" placeholder="Search by name" className={field} value={query}
        onChange={e=>{setQuery(e.target.value);refresh();}}/>
      <select className={field} aria-label="Filter by tool" value={tool} onChange={e=>{setTool(e.target.value);refresh();}}>
        <option value="">All tools</option>{tools.map(item=><option key={item}>{item}</option>)}
      </select>
    </div>}
    {error&&<p role="alert">{error} <button type="button" className="underline" onClick={()=>refresh(page)}>Retry</button></p>}
    {!list&&!error&&<p role="status">Loading images…</p>}
    {busy&&<p role="status">Preparing image…</p>}
    {list&&(!list.images.length?<div className="rounded-xl border border-dashed border-line p-8 text-center">
      <FolderHeart size={32} className="mx-auto mb-3 text-muted"/>
      <h2 className="font-semibold">{query||tool?"No matching images":saved?"Your saved images will appear here":"No previews on this page"}</h2>
      {saved&&!query&&!tool&&<p className="mt-2 text-sm text-muted">Choose Save to My Images on a generated result to keep a private copy here.</p>}
      {saved&&!onPick&&!query&&!tool&&<Link className="mt-4 inline-block underline" to="/creator/tools">Explore AI tools</Link>}
    </div>:<div className={"grid grid-cols-2 gap-3 sm:grid-cols-3 "+(onPick?"":"lg:grid-cols-4 xl:grid-cols-5")}>
      {list.images.map(item=><Card key={item.id} item={item} select={select} disabled={busy}/>)}
    </div>)}
    {list&&(page>1||list.more)&&<div className="mt-5 flex items-center justify-center gap-4">
      <button type="button" className={button} disabled={page===1||busy} onClick={()=>refresh(page-1)}>Previous</button>
      <span>Page {page}</span>
      <button type="button" className={button} disabled={!list.more||busy} onClick={()=>refresh(page+1)}>Next</button>
    </div>}
    {active&&<Detail item={active} close={()=>setActive(null)} refresh={remove=>refresh(remove&&list?.images.length===1?Math.max(1,page-1):page)}/>}
  </>;
}

export function ImagePicker({choose,disabled}){
  const [source,setSource]=useState(null);
  return <div className="my-2 flex flex-wrap gap-2">
    <button type="button" className={button} disabled={disabled} onClick={()=>setSource("images")}>My Images</button>
    <button type="button" className={button} disabled={disabled} onClick={()=>setSource("editor")}>My Projects</button>
    {source&&<Modal title="Choose an image" close={()=>setSource(null)}>
      <div className="mb-4 flex flex-wrap gap-2">{[["images","My Images"],["editor","Editor previews"],["uploads","Uploaded designs"]].map(([id,label])=>
        <button key={id} className={button+" aria-pressed:ring-2 aria-pressed:ring-action"} type="button" aria-pressed={id===source} onClick={()=>setSource(id)}>{label}</button>)}</div>
      <Collection key={source} source={source} onPick={async file=>{await choose(file);setSource(null);}}/>
    </Modal>}
  </div>;
}

export default function MyImages(){
  return <main className="mx-auto max-w-6xl p-4 text-ink">
    <Link to="/creator/projects" className="text-sm text-muted underline">Back to My Projects</Link>
    <h1 className="mt-5 text-2xl font-semibold">My Images</h1>
    <p className="mb-6 mt-2 text-sm text-muted">Only you can see these images. Saving a copy uses no AI credits.</p>
    <Collection/>
  </main>;
}
