import { scheduleStatus } from "../../components/statusTimer";
import { ImagePicker } from "./MyImages";
import TryOnUsage from "./TryOnUsage";
import CreatorCreditBalance from "../../components/CreatorCreditBalance";
import SaveImage from "../../components/SaveImage";
import ProjectFronts from "./ProjectFronts";
import { useConfirmation } from "../../components/ConfirmationProvider";
import { previewableImage } from "../../components/generationImage";
import { backgroundRemovalPricing } from "../../components/backgroundRemovalPricing";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Check, Images, Upload, Maximize2, X, Play } from "lucide-react";
import API from "../../api/axios";
import FittingPhotos from "./FittingPhotos";
import DesignCategories from "./DesignCategories";
import useDesignDiscovery from "./useDesignDiscovery";
import { mediaUrl, useFeed } from "./showcaseFeed";
import { getOwnerName } from "./showcaseDesign";
import { tryOnCategory } from "./tryOnCategory";
import PrivateImage from "./PrivateImage";
import usePrivateImage from "./usePrivateImage";
import "./MyRunway.css";
import RunwayStage from "./RunwayStage";
import { useRunwayStudio } from "./useRunwayStudio";
import WardrobeRail from "./WardrobeRail";

const root = "/creators/runway";
const featuredTools = [
  { name: "Sketch to Image", slug: "sketch-to-image", image: "sketch-to-image", action: "Bring a sketch to life" },
  { name: "Virtual Try-On", slug: "virtual-try-on", image: "virtual-tryon", action: "Try an outfit" },
];
const fitMessages = ["Reading your pose…", "Matching the fabric…", "Draping the garment…", "Adding the final touches…"];
function savedFitting(looks, photoId) {
  const completed = looks.filter(look => look.photo_id === photoId && look.status === "completed" && look.image_url);
  let lastWorn;
  try { lastWorn = localStorage.getItem("runway:last-worn:" + photoId); } catch { /* Browser storage is optional for fitting history. */ }
  return completed.find(look => look.id === lastWorn)
    ?? completed.sort((a, b) => Date.parse(b.completed_at) - Date.parse(a.completed_at))[0];
}

function flyGarment(mirror){
  if(!mirror || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)return;
  const image=mirror.parentElement.querySelector('.garment-rail [aria-pressed=true] img');
  if(!image?.animate)return;
  const from=image.getBoundingClientRect(), to=mirror.getBoundingClientRect();
  const copy=image.cloneNode();
  copy.className="rw-flight";
  copy.setAttribute("aria-hidden","true");
  Object.assign(copy.style,{left:from.left+"px",top:from.top+"px",width:from.width+"px",height:from.height+"px"});
  document.body.append(copy);
  const x=to.left+(to.width-from.width)/2-from.left;
  const y=to.top+to.height*.43-from.height/2-from.top;
  const animation=copy.animate([
    {transform:"scale(1)",opacity:1},
    {transform:"translate("+x*.6+"px,"+(y*.6-46)+"px) scale(1.25)",opacity:.95,offset:.55},
    {transform:"translate("+x+"px,"+y+"px) scale(1.6)",opacity:0}
  ],{duration:780,easing:"ease-in-out"});
  animation.onfinish=animation.oncancel=()=>copy.remove();
}

function GarmentThumbnail({id,revision}){
  const anchor=useRef(null);
  const [visible,setVisible]=useState(()=>!window.IntersectionObserver);
  useEffect(()=>{
    if(visible)return;
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting)setVisible(true);
    },{root:anchor.current.closest(".garment-rail"),rootMargin:"150px"});
    observer.observe(anchor.current);
    return ()=>observer.disconnect();
  },[visible]);
  return visible?<PrivateImage path={root+"/garments/"+id+(revision?"?revision="+encodeURIComponent(revision):"")} alt=""/>:<i className="rw-placeholder" ref={anchor} aria-hidden="true"/>;
}

function RunwayOrder({looks,photoId,disabled,play,prepare}) {
  const storageKey="runway:order:"+photoId;
  const [order,setOrder]=useState(()=>{
    try {
      const saved=JSON.parse(localStorage.getItem(storageKey));
      if(Array.isArray(saved))return [...new Set(saved)];
    } catch { /* Optional on private browsers */ }
    return null;
  });
  const byId=new Map(looks.map(item=>[item.id,item]));
  const queue=order ? order.map(id=>byId.get(id)).filter(Boolean) : looks.filter(item=>item.ready);
  const positions=new Map(queue.map((item,index)=>[item.id,index]));
  const fitted=queue.filter(item=>item.ready);
  const ids=queue.map(item=>item.id);
  function save(next){
    setOrder(next);
    try {
      if(next===null)localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey,JSON.stringify(next));
    } catch { /* The current selection still works in memory. */ }
  }
  function move(index,delta){
    const next=[...ids];
    next.splice(index+delta,0,...next.splice(index,1));
    save(next);
  }
  return <div className="my-3">
    <div className="rw-line rw-show-heading">
      <h2>My <em>runway</em></h2>
      <button type="button" className="rw-pill" disabled={disabled || !fitted.length} onClick={()=>play(fitted)}><Play size={16}/>Play My Runway ({fitted.length})</button>
    </div>
    <details className="my-2">
      <summary className="cursor-pointer py-3 text-sm font-semibold">Choose looks and change order</summary>
      <div className="flex gap-2">
      <button type="button" className="rw-pill" onClick={()=>save(looks.map(item=>item.id))}>Select all</button>
      <button type="button" className="rw-pill" onClick={()=>save([])}>Clear selection</button>
    </div>
    <p className="my-2 text-sm">Choose any garment. Only completed fittings play. Your order stays on this device.</p>
    <div className="flex gap-3 overflow-x-auto pb-2">
      {[...queue,...looks.filter(item=>!positions.has(item.id))].map(item=>{
        const i=positions.get(item.id) ?? -1;
        const label="Look "+(looks.indexOf(item)+1);
        return <div key={item.id} className="w-28 shrink-0">
          <button type="button" aria-label={label} aria-pressed={i>=0} className="w-full rounded-lg border border-line p-1 text-xs aria-pressed:border-action" onClick={()=>save(i>=0 ? ids.filter(id=>id!==item.id) : [...ids,item.id])}>
            <span className="mb-1 grid h-28 w-full place-items-center overflow-hidden rounded-md [&_img]:h-28 [&_img]:w-full [&_img]:object-contain">{item.ready ? <img loading="lazy" alt="" src={item.image_url}/> : <GarmentThumbnail id={item.id} revision={item.revision}/>}</span>
            {i>=0 ? "✓ Position "+(i+1) : "+ Add look"}
          </button>
          {!item.ready && <button type="button" className="min-h-11 w-full text-xs font-semibold underline" disabled={disabled} onClick={()=>{if(i<0)save([...ids,item.id]);prepare(item);}}>Set up fitting</button>}
          {i>=0 && <div className="flex justify-around">
            <button type="button" className="h-11 w-11 disabled:opacity-30" aria-label={"Move "+label+" earlier"} disabled={!i} onClick={()=>move(i,-1)}>←</button>
            <button type="button" className="h-11 w-11 disabled:opacity-30" aria-label={"Move "+label+" later"} disabled={i===ids.length-1} onClick={()=>move(i,1)}>→</button>
          </div>}
        </div>;
      })}
    </div>
    </details>
  </div>;
}

export default function MyRunway() {
  const confirmAction = useConfirmation();
  const [frontsChanged,setFrontsChanged]=useState(false);
  const [revision,refresh]=useState(0);

  const [photos,setPhotos]=useState([]);
  const [photosLoaded,setPhotosLoaded]=useState(false);
  const [photoId,setPhotoId]=useState("");
  const [looks,setLooks]=useState([]);
  const [filter,setFilter]=useState("All");
  const mirror=useRef(null);
  const dialog=useRef(null);
  const [expanded,setExpanded]=useState(null);
  const [playlist,setPlaylist]=useState([]);
  const [studio,setStudio]=useState("Luxury Atelier");
  const [category,setCategory]=useState("auto");
  const [selected,setSelected]=useState(null);
  const [result,setResult]=useState(null);
  const uploadCount=looks.filter(look=>!look.from_project).length;
  const [manage,setManage]=useState(false);
  const [error,setError]=useState("");
  const [waiting,setWaiting]=useState(false);
  const [allowance,setAllowance]=useState(null);
  const [usageRevision,setUsageRevision]=useState(0);
  const syncUsage=useCallback(()=>setUsageRevision(value=>value+1),[]);
  useEffect(()=>{
    const controller=new AbortController();
    API.get(root+"/allowance",{signal:controller.signal}).then(({data})=>{
      if(!controller.signal.aborted)setAllowance(data);
    }).catch(()=>{
      if(!controller.signal.aborted)setAllowance(null);
    });
    return ()=>controller.abort();
  },[usageRevision]);
  const [loadedPhotoId,setLoadedPhotoId]=useState(null);
  const loaded=loadedPhotoId===photoId;
  const [photoLoadError,setPhotoLoadError]=useState("");
  const [rackLoadError,setRackLoadError]=useState("");
  const [editingRack,setEditingRack]=useState(false);
  const [savingRack,setSavingRack]=useState(false);
  const [rackError,setRackError]=useState("");
  const [photoBusy,setPhotoBusy]=useState(false);
  // Credit prompt, explicit retry and progress copy
  const [confirmedFor,setConfirmedFor]=useState(null);
  const [tick,setTick]=useState(0);

  function uploadGarments(event){
    const files=Array.from(event.target.files);
    event.target.value="";
    return addGarments(files);
  }
  const rackRequest=useRef(null);
  const [transfers,setTransfers]=useState([]);
  useEffect(()=>()=>rackRequest.current?.abort(),[]);

  async function addGarments(files,retryIndex=null){
    if(!files.length || rackRequest.current || savingRack)return;
    setRackError("");
    if(retryIndex===null && files.length>10-uploadCount){
      setRackError(`Your wardrobe has ${10-uploadCount} available slots.`);
      return;
    }
    const controller=new AbortController();
    rackRequest.current=controller;
    const signal=controller.signal;
    if(retryIndex===null)setTransfers(files.map(()=>({status:"Waiting"})));
    setSavingRack(true);
    let saved=false;
    try {
      for (const [position,source] of files.entries()){
        const index=retryIndex ?? position;
        const mark=(status,file=null,prepared=false)=>{
          if(!signal.aborted)setTransfers(rows=>rows.map((row,i)=>i===index?{status,file,prepared}:row));
        };
        mark("Preparing");
        let image;
        try {
          image=retryIndex!==null && transfers[index].prepared ? source : await previewableImage(source,signal);
          if(signal.aborted)return;
          const form=new FormData();
          form.append("garments",image);
          mark("Uploading");
          let done=false;
          try {
            await API.post(root+"/garments",form,{timeout:120000,signal,onUploadProgress:({loaded,total})=>{
              if(!done && total)mark(loaded>=total?"Saving":`Uploading ${Math.floor(loaded*100/total)}%`);
            }});
          } finally { done=true; }
          mark("Saved");
          saved=true;
        }catch(err){
          if(signal.aborted)return;
          mark(err.response?.data?.message || (image?"Upload unconfirmed":"Could not prepare image"), image || source, Boolean(image));
        }
      }
      if(saved && !signal.aborted){
        setFilter("Uploads");
        setEditingRack(false);
        refresh(n=>n+1);
      }
    }finally{
      rackRequest.current=null;
      if(!signal.aborted)setSavingRack(false);
    }
  }
  async function restoreImages(){
    setSavingRack(true);setRackError("");
    try{
      await API.delete(root+"/hidden-images");
      setEditingRack(false);
      refresh(n=>n+1);
    }catch{setRackError("Could not restore hidden images. Try again.");}
    finally{setSavingRack(false);}
  }
  async function removeGarment({id,from_project}){
    await confirmAction({ title: from_project ? "Hide this design from your wardrobe?" : "Remove this uploaded garment?",
      label: from_project ? "Hide design" : "Remove garment",
      description: from_project ? "Your original project or Showcase design stays available. You can restore hidden images later."
        : "Saved fittings for this upload will no longer be available in this wardrobe." }, async () => {
      setSavingRack(true);setRackError("");
      try{
        await API.delete(root+"/garments/"+id);
        setLooks(items=>items.filter(item=>item.id!==id));
        if(selected===id){setSelected(null);setWaiting(false);setError("");}
        // Keep the displayed fitting until the creator chooses another look.
      }catch(err){throw new Error(err.response?.data?.message || "Could not remove this garment. Try again.");}
      finally{setSavingRack(false);}
    });
  }
  const photo=photos.find(p=>p.id===photoId);
  useEffect(()=>{
    if(manage)return;
    const controller=new AbortController();
    setPhotoLoadError("");
    API.get(root+"/photos",{signal:controller.signal}).then(({data})=>{
      if(controller.signal.aborted)return;
      setPhotos(data);
      setPhotoId(id=>data.some(item=>item.id===id)?id:data[0]?.id || "");
      setPhotosLoaded(true);
    }).catch(()=>{if(!controller.signal.aborted)setPhotoLoadError("Could not load your saved photos.");});
    return ()=>controller.abort();
  },[revision,manage]);
  useEffect(()=>{
    if(manage || !photosLoaded)return;
    const controller=new AbortController();
    setLoadedPhotoId(null);setRackLoadError("");
    API.get(root+"/weekly",{signal:controller.signal,params:{photo_id:photoId || undefined}}).then(({data})=>{
      if(controller.signal.aborted)return;
      setLooks(data.map(look=>({...look,receivedAt:Date.now()})));
      const saved=photoId && savedFitting(data,photoId);
      setResult(previous=> {
        const worn=previous?.photoId===photoId && data.find(item=>item.id===previous.lookId && item.image_url);
        const match=worn || saved;
        if(match)return {url:match.image_url,photoId,lookId:match.id};
        if(previous?.photoId===photoId && !data.some(item=>item.id===previous.lookId))return previous;
        return null;
      });
      setLoadedPhotoId(photoId);
    }).catch(()=>{if(!controller.signal.aborted)setRackLoadError("Could not load your saved garments.");});
    return ()=>controller.abort();
  },[photoId,photosLoaded,revision,manage]);

  useEffect(()=>{
    // Nothing selected (or on the photo screen) means nothing can be "preparing"
    if(!selected || manage){setWaiting(false);return;}
    if(!photoId || !loaded)return;
    const look=looks.find(l=>l.id===selected && l.photo_id===photoId);
    if(!look){setWaiting(false);return;}
    if(result?.photoId===photoId && result.lookId===look.id){setWaiting(false);return;}
    if(error)return;
    const controller=new AbortController();
    const options={signal:controller.signal,timeout:90000};
    let timer, cancelStatus;
    async function reveal(url){
      const preview=new Image();
      preview.src=url;
      try {
        await preview.decode();
        if(controller.signal.aborted)return;
        try { localStorage.setItem("runway:last-worn:" + photoId,look.id); } catch { /* Browser storage is optional for fitting history. */ }
        setResult({url,photoId,lookId:look.id});
      } catch {
        if(controller.signal.aborted)return;
        setError("Your fitting is ready, but the image could not load. Retry to reopen it.");
      }
      setWaiting(false);
    }
    if(look.status==="completed" && look.image_url && (!look.job_id || Date.now()-look.receivedAt<600000)){
      setWaiting(true);
      reveal(look.image_url);
      return ()=>controller.abort();
    }
    const existing=look.job_id && look.status!=="failed" ? look.job_id : null;
    const authorized=confirmedFor?.id===look.id && confirmedFor.photoId===photoId;
    if(!existing && !authorized){setWaiting(false);return;}
    setWaiting(true);
    async function run(jobId,blocked=false){
      if(controller.signal.aborted)return;
      try {
        const {data:reply}=jobId
          ? await API.get("/creators/ai/virtual-try-on/"+jobId,options)
          : await API.post(root+"/weekly/"+look.id,{photo_id:photoId,...(look.revision?{revision:look.revision}:{}),...(confirmedFor?.category && confirmedFor.category!=="auto"?{category:confirmedFor.category}:{}),confirm_ten_credits:authorized,retry:look.status==="failed"},options);
        if(controller.signal.aborted)return;
        if(reply.active_job_id){
          cancelStatus=scheduleStatus(()=>run(reply.active_job_id,true),1800);
          return;
        }
        if(!jobId || reply.data?.status==="completed")syncUsage();
        const job=reply.data;
        if(blocked && ["completed","failed"].includes(job.status)){
          timer=setTimeout(()=>run(null),0);
        }else if(job.status==="completed"){
          if(!job.image_url) throw new Error("Your fitting preview is unavailable. Try again.");
          setLooks(items=>items.map(item=>item.id===look.id ? {...item,status:"completed",completed_at:new Date().toISOString(),job_id:job.id,image_url:job.image_url,receivedAt:Date.now()} : item));
          setConfirmedFor(null);
        }else if(job.status==="failed"){
          throw new Error(job.error_message || "Could not prepare this fitting.");
        }else{
          cancelStatus=scheduleStatus(()=>run(job.id,blocked),1400);
        }
      }catch(err){
        if(controller.signal.aborted)return;
        syncUsage();
        setConfirmedFor(null);
        setError(err.response?.data?.message || err.message || "Could not prepare this fitting.");
        setWaiting(false);
      }
    }
    if(existing) run(existing);
    else timer=setTimeout(()=>run(null),220);
    return ()=>{controller.abort();clearTimeout(timer);cancelStatus?.();};
  },[selected,photoId,looks,manage,loaded,error,confirmedFor,result,syncUsage]);

  useEffect(()=>{
    if(!waiting){setTick(0);return;}
    if(tick>=fitMessages.length-1)return;
    return scheduleStatus(()=>setTick(n=>n+1),1700);
  },[waiting,tick]);

  const current=photo && result?.photoId===photoId ? result : null;
  const recent=looks.filter(l=>photo && l.photo_id===photoId && l.status==="completed" && l.image_url)
    .sort((a,b)=>Date.parse(b.completed_at)-Date.parse(a.completed_at));
  const savedIds=new Set(recent.map(item=>item.id));
  const groups={
    All:looks, "Projects & Showcase":looks.filter(l=>l.from_project),
    Uploads:looks.filter(l=>!l.from_project), Saved:recent
  };
  const selectedLook=looks.find(l=>l.id===selected);
  const busy=waiting || !!confirmedFor || savingRack;
  useEffect(()=>{
    if(!frontsChanged || busy || manage)return;
    setFrontsChanged(false);
    refresh(n=>n+1);
  },[frontsChanged,busy,manage]);
  const ready=loaded && !photoLoadError && !rackLoadError;
  const worn=!!current && current.lookId===selected;
  const fitMessage=selectedLook?.image_url ? "Opening saved look…" : fitMessages[tick];

  function selectLook(id){
    setSelected(id);
    setCategory(tryOnCategory(looks.find(item=>item.id===id)?.garment_hint));
    setError("");
    setConfirmedFor(null);
  }
  function openPhotos(){
    setError("");
    setManage(true);
    setPhotosLoaded(false);
    setPhotoLoadError("");
    setLoadedPhotoId(null);
  }
  function openRecent(id){
    setFilter("Saved");
    setEditingRack(false);
    selectLook(id);
    mirror.current?.scrollIntoView({block:"center"});
  }
  function startFitting(){
    if(!photo){openPhotos();return;}
    if(allowance?.remaining===0 || busy)return;
    setConfirmedFor({id:selected,photoId,category});
    flyGarment(mirror.current);
  }
  function expand(mode){
    dialog.current.showModal();
    setExpanded(mode);
  }
  const [maskCache]=useState(()=>new Map());
  const portrait=usePrivateImage(photo?root+"/photos/"+photo.id+"/file":null,photo?.url);
  const backdrop=useRunwayStudio();
  const stageProps={backdrop,maskCache,photo,portrait,current,ready:photosLoaded,waiting,message:fitMessage,studio,setStudio};

  return <section className="my-runway" aria-label="Private fitting room">
    <div className="runway-layout">
      <header className="runway-intro">
        <div>
          <p className="runway-label">Wear your identity</p>
          <h1>My <em>Runway</em></h1>
        </div>
        <nav aria-label="Showcase actions">
          <Link to="/creator/designs">Explore designs</Link>
          <Link to="/creator/directory">Designers</Link>
          <Link to="/creator/tools">AI tools</Link>
          <Link to="/creator/wallet#subscription">Subscription</Link>
          <Link className="rw-pill" to="/creator/fashion-editor">Design Without Limits <ArrowUpRight size={15}/></Link>
        </nav>
      </header>
      {manage ? <>
        <button className="rw-pill" disabled={photoBusy} onClick={()=>setManage(false)}>{photoBusy?"Saving photo…":"Back to fitting room"}</button>
        <FittingPhotos embedded onBusy={setPhotoBusy} onSaved={id=>{setPhotoId(id);setManage(false);}} onChange={()=>refresh(n=>n+1)}/>
      </> : <>
        <div className="fitting-layout" data-fitting={!!confirmedFor}>
          <div className="rw-mirror" ref={mirror}>
            <RunwayStage {...stageProps} paused={!!expanded}/>
            <div className="mirror-actions">
              <button className="rw-pill" disabled={busy || !photosLoaded} data-help="photo" onClick={openPhotos}><Images size={16}/>{photo?"Manage photo":"Add your photo"}</button>
              <button className="rw-pill" aria-label="Full screen preview" onClick={()=>expand("preview")}><Maximize2 size={16}/></button>
            </div>
            <dialog ref={dialog} onClose={()=>setExpanded(null)} aria-label="Full screen fitting" className="rw-dialog">
              <form method="dialog"><button className="rw-pill" aria-label="Close preview"><X size={18}/></button></form>
              {expanded && <RunwayStage {...stageProps} slides={expanded==="show" ? playlist : null}/>}
            </dialog>
          </div>
          <section className="rw-closet">
            {current?.url && <SaveImage tool="Runway" src={current.url} generatedAt={looks.find(l=>l.id===current.lookId)?.completed_at}/>}
            <div className="rw-line">
              <h2>Your <em>wardrobe</em></h2>
              <button className="rw-link" disabled={busy || !ready} onClick={()=>{setEditingRack(!editingRack);selectLook(null);}}>{editingRack?"Done":"Manage"}</button>
            </div>
            <p>{editingRack?"Choose an item to hide a design or remove an upload.":"Choose a design from your projects, Showcase posts or uploads."}</p>
            <div className="rw-tabs" aria-label="Wardrobe filters" role="group">
              {Object.keys(groups).map(name=><button key={name} aria-pressed={filter===name} disabled={busy}
                onClick={()=>{setFilter(name);selectLook(null);}}>{name}</button>)}
            </div>
            <ProjectFronts onSaved={()=>setFrontsChanged(true)}/>
            <WardrobeRail filter={filter} selected={selected} count={ready ? groups[filter].length : 0}>
              {ready && groups[filter].length>1 && <span className="sr-only">Choose any garment to prepare a fitting</span>}
              {ready && groups[filter].map((look,i)=>{
                const name=look.from_project ? look.title || "Design" : "Garment "+(i+1);
                const action=editingRack?(look.from_project?"Hide":"Remove"):"Select";
                return <button key={look.id} disabled={busy} aria-pressed={selected===look.id} aria-label={action+" "+name}
                  onClick={()=>editingRack?removeGarment(look):selectLook(look.id)}>
                  <GarmentThumbnail id={look.id} revision={look.revision}/>
                  {editingRack?<span>{action}</span>:selected===look.id?<span><Check size={15}/></span>:look.image_url?<span>Saved</span>:null}
                </button>;
              })}
              {ready && !groups[filter].length && <div className="rw-empty">
                {filter==="Saved"?"Your completed fittings will appear here.":filter==="Projects & Showcase"?
                  <Link to="/creator/fashion-editor">Create your first design ↗</Link>:
                  <><Upload size={22}/>Upload a front view of a garment to get started.</>}
              </div>}
              {!ready && !photoLoadError && !rackLoadError && <p role="status">Loading wardrobe…</p>}
            </WardrobeRail>
            <ImagePicker choose={file=>addGarments([file])} disabled={busy||!ready||uploadCount>=10}/>
            <div className="rw-line">
              <label className="rw-pill"><Upload size={15}/>Upload garments
                <input type="file" multiple accept="image/*,.heic,.heif,.tif,.tiff,.avif,.bmp" aria-label="Upload garments" disabled={busy || !ready || uploadCount>=10} onChange={uploadGarments}/>
              </label>
              <small>{savingRack?"Saving…":uploadCount+" / 10 uploads"}</small>
            </div>
            {editingRack ? <button className="rw-link" disabled={busy} onClick={restoreImages}>Restore hidden projects and Showcase images</button> :
              <div className="rw-checkout">
                <CreatorCreditBalance refreshKey={usageRevision} cost={10} costLabel="10 credits per new fitting" />
                <TryOnUsage allowance={allowance} refresh={syncUsage} />
                {photo && selectedLook && !worn && !selectedLook.image_url && <label className="rw-line mb-3 text-sm">Garment category
                  <select className="bg-surface text-ink rounded-lg p-2" disabled={busy} value={category} onChange={event=>setCategory(event.target.value)}>
                    <option value="auto">Automatic</option><option value="tops">Tops</option><option value="bottoms">Bottoms</option><option value="one-pieces">Dresses / One-pieces</option>
                  </select></label>}
                {error ? <p role="alert">{error} <button className="rw-link" onClick={()=>{setError("");setLoadedPhotoId(null);refresh(n=>n+1);}}>Refresh fitting</button></p> :
                  <button className="rw-try" disabled={busy || !ready || (!!photo && (!selectedLook || worn || !!selectedLook.image_url || allowance?.remaining===0))}
                    onClick={startFitting}>
                    {waiting?fitMessage:!photo?"Add your photo to try on":worn?"Showing saved look":allowance?.remaining===0?"Daily limit reached":"Try on · 10 AI credits"}
                  </button>}
                <p>New fittings save automatically. Reopen saved looks for free.</p>
              </div>}
            {(rackLoadError || photoLoadError) && <p role="alert">{photoLoadError || rackLoadError} <button className="rw-link" onClick={()=>refresh(n=>n+1)}>Reload</button></p>}
            {transfers.length>0 && <div className="my-2 max-h-48 overflow-y-auto rounded-lg border border-line p-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span role="status">{transfers.filter(row=>row.status==="Saved").length} of {transfers.length} saved</span>
                {!savingRack && <button type="button" className="rw-link" onClick={()=>setTransfers([])}>Dismiss</button>}
              </div>
              {transfers.map((row,index)=><div key={index} className="flex flex-wrap items-center justify-between gap-1 py-1">
                <span>Garment {index+1} &middot; {row.status}</span>
                {row.file && <button type="button" className="rw-link min-h-11" disabled={busy}
                  onClick={()=>addGarments([row.file],index)}>Retry garment {index+1}</button>}
              </div>)}
            </div>}
            {rackError && <p role="alert">{rackError}</p>}
          </section>
        </div>
        <p className="rw-tip">For best results, use a clear full-body photo and a garment with the background removed. <Link to="/creator/tools/background-remover">Background Remover</Link> · {backgroundRemovalPricing}</p>
        {!!looks.length && !!photo && <section className="rw-section">
          <RunwayOrder key={photoId} photoId={photoId}
            looks={[...recent.map(item=>({...item,ready:true})), ...looks.filter(item=>!savedIds.has(item.id)).map(item=>({...item,ready:false}))]}
            disabled={busy || !ready}
            prepare={item=>{setFilter(item.from_project ? "Projects & Showcase" : "Uploads");selectLook(item.id);mirror.current?.scrollIntoView({block:"center"});}}
            play={items=>{setPlaylist(items);expand("show");}}/>
          {!!recent.length && <h3>Recently tried looks</h3>}
          <div className="rw-history">{recent.map((item,i)=><button key={item.id} disabled={busy || !ready} onClick={()=>openRecent(item.id)}>
            <img src={item.image_url} loading="lazy" alt={"Reopen saved look "+(i+1)}/>
          </button>)}</div>
        </section>}
        <p className="rw-brand-line">The world’s most personal fashion brand.</p>
        <Discover/>
      </>}
    </div>
  </section>;
}

function Discover(){
  const discovery=useDesignDiscovery();
  const trend=discovery.terms?.trending?.find(term=>term.slug && Number(term.design_count)>0);
  const query=trend?"&term="+encodeURIComponent(trend.slug):"";
  const items=useFeed(discovery.terms || discovery.failed ? "/creator-showcase/pipeline?page=1&limit=12"+query : null);
  const designs=items?.filter(item=>item.slug && item.watermarked_preview_url).slice(0,4);
  const designers=useFeed("/creator-showcase/top-designers");
  return <>
    <DesignCategories intro="The wear that speaks your language." discovery={discovery} gallery="/creator/designs"/>
    {!!designs?.length && <section className="rw-section">
      <div className="rw-line">
        <h2>{trend?"Trending in ":"Latest "}<em>{trend?.name || "designs"}</em></h2>
        <Link to={"/creator/designs"+(trend?"?term="+encodeURIComponent(trend.slug):"")}>View all <ArrowUpRight size={16}/></Link>
      </div>
      <div className="rw-designs">{designs.map(item=><Link key={item.slug} to={"/creator/showcase/"+encodeURIComponent(item.slug)}>
        <img loading="lazy" src={mediaUrl(item.watermarked_preview_url)} alt=""/>
        <strong>{item.title || "Untitled design"}</strong><small>By {getOwnerName(item)}</small>
      </Link>)}</div>
    </section>}
    <section className="rw-section">
      <h2>From concept to <em>couture</em></h2>
      <p className="rw-caption">Your signature. Your style. Your story.</p>
      <div className="rw-tools">{featuredTools.map(tool=>
        <Link key={tool.slug} to={"/creator/tools/"+tool.slug}>
          <img src={"/images/creator-tools/mobile/"+tool.image+".webp"} loading="lazy" alt=""/>
          <span><strong>{tool.name}</strong>{tool.action} <ArrowUpRight size={15}/></span>
        </Link>)}</div>
    </section>
    {!!designers?.length && <section className="rw-section">
      <p className="rw-closing">Your imagination, our craftsmanship.</p>
      <div className="rw-line"><h2>Featured <em>designers</em></h2><Link to="/creator/directory">Directory <ArrowUpRight size={16}/></Link></div>
      <div className="rw-designers">{designers.slice(0,4).map(d=>
        <Link key={d.designer_id} to={"/creator/studio/"+encodeURIComponent(d.designer_id)}>
          {d.designer_avatar?<img loading="lazy" src={mediaUrl(d.designer_avatar)} alt=""/>:<span>{d.designer_name?.[0]}</span>}
          {d.designer_name} <ArrowUpRight size={15}/>
        </Link>)}</div>
    </section>}
  </>;
}
