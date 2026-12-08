import { useConfirmation } from "../../components/ConfirmationProvider";
import { previewableImage } from "../../components/generationImage";
import { backgroundRemovalPricing } from "../../components/backgroundRemovalPricing";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Check, Images, Lightbulb, Sparkles } from "lucide-react";
import API from "../../api/axios";
import FittingPhotos from "./FittingPhotos";
import PrivateImage from "./PrivateImage";
import "./MyRunway.css";
import "./RunwayRack.css";
import "./RunwayFold.css";

const root = "/creators/runway";
const runwayStyles = [["Streetwear","streetwear"],["Avant-Garde","avant-garde"],["Minimalism","minimalism"],["High-Fashion","high-fashion"],["Techwear","techwear"],["Sportswear","sportswear"],["Formalwear","formalwear"],["Accessories","accessories"]];
const featuredTools = [
  { name: "Sketch to Image", slug: "sketch-to-image", image: "sketch-to-image", action: "Bring a sketch to life" },
  { name: "Virtual Try-On", slug: "virtual-try-on", image: "virtual-tryon", action: "Try an outfit" },
];
const fitMessages = ["Reading your pose…", "Matching the fabric…", "Draping the garment…", "Adding the final touches…"];
const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
function savedFitting(looks, photoId) {
  const completed = looks.filter(look => look.photo_id === photoId && look.status === "completed" && look.image_url);
  let lastWorn;
  try { lastWorn = localStorage.getItem("runway:last-worn:" + photoId); } catch { /* Browser storage is optional for fitting history. */ }
  return completed.find(look => look.id === lastWorn)
    ?? completed.sort((a, b) => Date.parse(b.completed_at) - Date.parse(a.completed_at))[0];
}
function centerItem(el) {
  const rail=el.parentElement;
  const item=el.getBoundingClientRect(), bounds=rail.getBoundingClientRect();
  rail.scrollBy({left:item.left-bounds.left+(item.width-bounds.width)/2,behavior:reducedMotion()?"instant":"smooth"});
}

export default function MyRunway() {
  const confirmAction = useConfirmation();
  const [revision,refresh]=useState(0);

  const [photos,setPhotos]=useState([]);
  const [photosLoaded,setPhotosLoaded]=useState(false);
  const [photoId,setPhotoId]=useState("");
  const [looks,setLooks]=useState([]);
  const [projectsOnly,setProjectsOnly]=useState(false);
  const visibleLooks=projectsOnly ? looks.filter(look=>look.from_project) : looks;
  const [selected,setSelected]=useState(null);
  const [result,setResult]=useState(null);
  const uploadCount=looks.filter(look=>!look.from_project).length;
  const [manage,setManage]=useState(false);
  const [error,setError]=useState("");
  const [waiting,setWaiting]=useState(false);
  const [attempt,retry]=useState(0);
  const [loadedPhotoId,setLoadedPhotoId]=useState(null);
  const loaded=loadedPhotoId===photoId;
  const [photoLoadError,setPhotoLoadError]=useState("");
  const [rackLoadError,setRackLoadError]=useState("");
  const [editingRack,setEditingRack]=useState(false);
  const [savingRack,setSavingRack]=useState(false);
  const [rackError,setRackError]=useState("");
  const [photoBusy,setPhotoBusy]=useState(false);
  // Credit prompt, explicit retry and progress copy
  const [costFor,setCostFor]=useState(null);
  const [confirmedFor,setConfirmedFor]=useState(null);
  const [retryFor,setRetryFor]=useState(null);
  const [tick,setTick]=useState(0);
  const tiltFrame=useRef(0);
  useEffect(()=>()=>cancelAnimationFrame(tiltFrame.current),[]);

  async function uploadGarments(event){
    const files=Array.from(event.target.files);
    event.target.value="";
    if(!files.length)return;
    setRackError("");
    if(files.length>10-uploadCount || files.some(file=>file.size>20*1024*1024)){
      setRackError(`Your rack has ${10-uploadCount} available slots. Choose images up to 20 MB each.`);
      return;
    }
    const form=new FormData();

    setSavingRack(true);
    try{
      for (const file of files) form.append("garments",await previewableImage(file));
      await API.post(root+"/garments",form,{timeout:120000});
      setProjectsOnly(false);
      setEditingRack(false);
      refresh(n=>n+1);
    }catch(err){setRackError(err.response?.data?.message || "Could not save your garments. Try uploading again.");}
    finally{setSavingRack(false);}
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
    await confirmAction({ title: from_project ? "Hide this design from your rack?" : "Remove this uploaded garment?",
      label: from_project ? "Hide design" : "Remove garment",
      description: from_project ? "Your original project or Showcase design stays available. You can restore hidden rack images later."
        : "Saved fittings for this upload will no longer be available on this rack." }, async () => {
      setSavingRack(true);setRackError("");
      try{
        await API.delete(root+"/garments/"+id);
        setLooks(items=>items.filter(item=>item.id!==id));
        if(selected===id){setSelected(null);setWaiting(false);}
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
      const saved=savedFitting(data,photoId);
      if(saved) setResult(previous=>previous?.photoId===photoId ? previous : {url:saved.image_url,photoId,lookId:saved.id});
      setLoadedPhotoId(photoId);
    }).catch(()=>{if(!controller.signal.aborted)setRackLoadError("Could not load your saved garments.");});
    return ()=>controller.abort();
  },[photoId,photosLoaded,revision,manage]);

  useEffect(()=>{
    // Nothing selected (or on the photo screen) means nothing can be "preparing"
    if(!selected || manage){setWaiting(false);return;}
    if(!photoId || !loaded)return;
    const look=looks.find(l=>l.id===selected && l.photo_id===photoId);
    if(!look)return;
    if(result?.photoId===photoId && result.lookId===look.id){setWaiting(false);return;}
    if(costFor===look.id)return; // waiting for the person to decide about credits
    const controller=new AbortController();
    const options={signal:controller.signal,timeout:90000};
    let timer;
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
    if(look.image_url && Date.now()-look.receivedAt<600000){
      setWaiting(true);
      reveal(look.image_url);
      return ()=>controller.abort();
    }
    setWaiting(true);
    async function run(jobId,blocked=false){
      if(controller.signal.aborted)return;
      try {
        const {data:reply}=jobId
          ? await API.get("/creators/ai/virtual-try-on/"+jobId,options)
          : await API.post(root+"/weekly/"+look.id,{photo_id:photoId,confirm_ten_credits:confirmedFor===look.id,retry:look.status==="failed" || retryFor===look.id},options);
        if(controller.signal.aborted)return;
        if(reply.active_job_id){
          timer=setTimeout(()=>run(reply.active_job_id,true),1800);
          return;
        }
        const job=reply.data;
        if(blocked && ["completed","failed"].includes(job.status)){
          timer=setTimeout(()=>run(null),0);
        }else if(job.status==="completed"){
          if(!job.image_url) throw new Error("Your fitting preview is unavailable. Try again.");
          setLooks(items=>items.map(item=>item.id===look.id ? {...item,status:"completed",job_id:job.id,image_url:job.image_url,receivedAt:Date.now()} : item));
          setRetryFor(null);setConfirmedFor(null);
        }else if(job.status==="failed"){
          throw new Error(job.error_message || "Could not prepare this fitting.");
        }else{
          timer=setTimeout(()=>run(job.id,blocked),1400);
        }
      }catch(err){
        if(controller.signal.aborted)return;
        if(err.response?.data?.code==="RUNWAY_CONFIRM_COST"){
          setWaiting(false);setCostFor(look.id);
          return;
        }
        setError(err.response?.data?.message || err.message || "Could not prepare this fitting.");
        setWaiting(false);
      }
    }
    const existing=look.job_id && look.status!=="failed" ? look.job_id : null;
    if (!existing && confirmedFor !== look.id) {
      setWaiting(false);
      setCostFor(look.id);
      return;
    }
    if(existing) run(existing);
    else timer=setTimeout(()=>run(null),220);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[selected,photoId,looks,manage,loaded,attempt,costFor,confirmedFor,retryFor,result]);

  useEffect(()=>{
    if(!waiting){setTick(0);return;}
    if(tick>=fitMessages.length-1)return;
    const t=setTimeout(()=>setTick(n=>n+1),1700);
    return ()=>clearTimeout(t);
  },[waiting,tick]);

  const current=result?.photoId===photoId ? result : null;
  const hasResult=!!current;
  const showing=hasResult;
  const selectedLook=looks.find(l=>l.id===selected);
  const stepsDone=[!!photo,looks.length>0,hasResult];
  const activeStep=stepsDone.indexOf(false);
  const fitMessage=fitMessages[Math.min(tick,fitMessages.length-1)];

  function selectLook(id){
    if(id===selected){
      if(waiting || costFor)return;
      if(current?.lookId===id && !error)return;
      setError("");setRetryFor(id);retry(n=>n+1);
      return;
    }
    setSelected(id);setError("");
    setCostFor(null);setConfirmedFor(null);setRetryFor(null);
    if(!photo)setManage(true);
  }
  // Mouse-only 3D tilt: the garment leans toward the pointer
  function tilt(e){
    if(e.pointerType!=="mouse" || reducedMotion())return;
    const el=e.currentTarget,{clientX,clientY}=e;
    cancelAnimationFrame(tiltFrame.current);
    tiltFrame.current=requestAnimationFrame(()=>{
      const r=el.getBoundingClientRect();
      el.style.setProperty("--ry",(((clientX-r.left)/r.width-.5)*18).toFixed(1)+"deg");
      el.style.setProperty("--rx",(((clientY-r.top)/r.height-.5)*-14).toFixed(1)+"deg");
    });
  }
  function untilt(e){cancelAnimationFrame(tiltFrame.current);e.currentTarget.style.removeProperty("--rx");e.currentTarget.style.removeProperty("--ry");}
  // Arrow keys move between garments like a toolbar
  function railKeys(e){
    if(!["ArrowRight","ArrowLeft","Home","End"].includes(e.key))return;
    const items=[...e.currentTarget.querySelectorAll("button:not(:disabled)")];
    const i=items.indexOf(document.activeElement);
    if(i<0)return;
    e.preventDefault();
    const next=e.key==="Home"?0:e.key==="End"?items.length-1:(i+(e.key==="ArrowRight"?1:-1)+items.length)%items.length;
    items[next].focus({preventScroll:true});centerItem(items[next]);
  }
  return <section className="my-runway" aria-label="Private fitting room">
    <span className="runway-aurora" aria-hidden="true"/>
    <div className="runway-layout">
      <header className="runway-intro">
        <div>
          <p className="runway-identity">Wear your identity</p>
          <p className="runway-caption">The world’s most personal fashion brand.</p>
        </div>
        <nav aria-label="Showcase actions">
          <Link className="runway-primary" to="/creator/fashion-editor">Design Without Limits <ArrowUpRight size={17}/></Link>
          <Link to="/creator/designs">Explore designs</Link>
          <Link to="/creator/directory">Designers</Link>
          <Link to="/creator/tools">AI tools</Link>
          <Link to="/creator/wallet#subscription">View subscription</Link>
        </nav>
      </header>
      {!manage && <ol className="runway-steps" aria-label="How it works">{["Add your photo","Fill your rack","Try it on"].map((label,i)=>
        <li key={label} style={{"--i":i}} data-done={stepsDone[i]} data-active={i===activeStep}><span className="step-dot">{stepsDone[i]?<Check size={13} aria-hidden="true"/>:i+1}</span>{label}</li>)}</ol>}
      <div className="fitting-room">
        {manage ? <><button className="room-action" disabled={photoBusy} onClick={()=>setManage(false)}>{photoBusy?"Saving photos…":"Back to fitting room"}</button>
          <FittingPhotos embedded onBusy={setPhotoBusy} onSaved={id=>{setPhotoId(id);setManage(false);}} onChange={()=>refresh(n=>n+1)}/></> :
          <div className="fitting-layout">
            <div className="runway-stage-column"><h1 className="runway-stage-title">My <em>Runway</em></h1><div className="runway-stage" data-waiting={waiting} data-showing={showing}>
              <span className="mirror-spot" aria-hidden="true"/>
              {!current && loaded && <PrivateImage path={photo ? root+"/photos/"+photo.id+"/file" : null} fallback={photo?.url || "/images/runway/navy-tee.webp"} alt={photo?"Original fitting photo":"Sample runway model"}/>}
              {current && <img key={current.url} className="fitting-reveal" src={current.url} alt="Your photo wearing the selected garment"/>}
              {current && <span key={"sparkle-"+current.url} className="sparkles" aria-hidden="true">{Array.from({length:12},(_,i)=><i key={i} style={{"--a":i}}/>)}</span>}
              {waiting && <span className="mirror-scan" aria-hidden="true"/>}
              {waiting && <span className="stage-caption" aria-hidden="true" key={fitMessage}>{fitMessage}</span>}
              {waiting && selectedLook && <span className="garment-chip" aria-hidden="true"><PrivateImage path={root+"/garments/"+selectedLook.id} alt=""/></span>}
              <span className="mirror-floor" aria-hidden="true"/>
              {costFor && <div className="runway-cost" role="alertdialog" aria-labelledby="cost-title" aria-describedby="cost-desc">
                <Sparkles size={22} aria-hidden="true"/>
                <h3 id="cost-title">Try this garment?</h3>
                <p id="cost-desc">This new fitting costs 10 AI credits.</p>
                <div>
                  <button type="button" className="cost-yes" onClick={()=>{setConfirmedFor(costFor);setCostFor(null);}}>Use 10 credits</button>
                  <button type="button" autoFocus onClick={()=>{setCostFor(null);setSelected(null);}}>Not now</button>
                </div>
              </div>}
              <div className="mirror-actions">
                <button className={photo?"":"nudge"} onClick={()=>{setSelected(null);setWaiting(false);setError("");setCostFor(null);setManage(true);}}><Images size={15}/>{photo?"Manage model photo":"Add your photo"}</button>
              </div>
            </div></div>
            <div className="garment-selection">
              <h2>Your clothing <em>rack</em></h2>
              <p className="rack-hint">{looks.length?"Tap a garment to try it on. Your project images and published Showcase covers appear here automatically.":"Save a project image, publish a design to Showcase, or upload a garment."}</p>
              <p className="allow-text">10 AI credits per new fitting. Reopen saved fittings for free.</p>
              <div className="rack-controls">
                <button type="button" className="room-action rack-project-choice" aria-pressed={projectsOnly} onClick={()=>{setProjectsOnly(value=>!value);setEditingRack(false);}}>Projects &amp; Showcase</button>
                <label className="room-action">Upload garments
                  <input type="file" multiple accept="image/*,.heic,.heif,.tif,.tiff,.avif,.bmp" aria-label="Upload garments" disabled={savingRack || (loaded && uploadCount>=10)} onChange={uploadGarments}/>
                </label>
                <span className="rack-count">{savingRack?"Saving…":uploadCount+" / 10 uploads"}</span>
                <span className="rack-meter" aria-hidden="true"><i style={{width:uploadCount*10+"%"}}/></span>
                {loaded && <button type="button" aria-pressed={editingRack} disabled={savingRack || waiting || !!costFor} onClick={()=>{setEditingRack(!editingRack);setSelected(null);setWaiting(false);setCostFor(null);}}>{editingRack?"Done":"Edit rack"}</button>}
              </div>
              {editingRack && <div className="rack-controls">
                <p className="rack-hint">Tap Remove to take an image off your rack. Projects and Showcase posts stay intact.</p>
                <button type="button" disabled={savingRack} onClick={restoreImages}>Restore all hidden project &amp; Showcase images</button>
              </div>}
              {rackLoadError && <p role="alert">{rackLoadError} <button onClick={()=>refresh(n=>n+1)}>Reload rack</button></p>}
              {rackError && <p role="alert">{rackError}</p>}
              {projectsOnly && loaded && !visibleLooks.length && <p className="rack-hint">No project or Showcase images on your rack. <Link to="/creator/projects">Open My Projects</Link></p>}
              <div className="garment-rail" data-editing={editingRack} onKeyDown={railKeys} aria-label={projectsOnly?"Project and Showcase garments":"Project garments and uploads"}>{visibleLooks.map((l,i)=>
                <button key={l.id} type="button" style={{"--i":i}} data-label={l.from_project ? l.title : "Try on"} disabled={savingRack || !loaded} data-fitting={waiting && selected===l.id}
                  aria-label={(editingRack?"Remove from rack, ":"Try on ")+(l.from_project ? l.title : "garment "+(i+1))} aria-pressed={selected===l.id}
                  onPointerMove={tilt} onPointerLeave={untilt}
                  onClick={e=>{ if(editingRack){removeGarment(l);return;} selectLook(l.id); centerItem(e.currentTarget); }}>
                  <span className="rack-hanger" aria-hidden="true">
                    <span className="hanger-hook"/><span className="hanger-wood"/>
                    <span className="rack-image"><PrivateImage path={root+"/garments/"+l.id} alt="" fold/></span>
                  </span>
                  {editingRack && <span className="rack-name">Remove</span>}
                </button>)}</div>
              <p role="status" className="rack-status" data-busy={waiting}>{waiting ? fitMessage : !loaded && !rackLoadError ? "Loading the rack…" : current ? "Your fitting is ready." : ""}</p>
              <p className="runway-tip"><Lightbulb size={15} aria-hidden="true"/><span>Garments look best with the background removed. <Link to="/creator/tools/background-remover" target="_blank" rel="noopener" className="runway-remover-link" aria-label="Background Remover (opens in a new tab)">Background Remover</Link> · {backgroundRemovalPricing}</span></p>
            </div>
          </div>}
        {photoLoadError && !manage && <p role="alert">{photoLoadError} <button onClick={()=>refresh(n=>n+1)}>Reload photos</button></p>}
        {error && <p role="alert">{error} <button onClick={()=>{setError("");setRetryFor(selected);retry(n=>n+1);refresh(n=>n+1);}}>Retry</button></p>}
      </div>
      {!manage && <section className="runway-styles" aria-labelledby="runway-styles-title"><h2 id="runway-styles-title">Choose your style</h2><div className="runway-style-grid">{runwayStyles.map(([name,image])=><Link key={name} to={'/creator/designs?term='+encodeURIComponent(name.toLowerCase())}><img src={'/images/home/'+image+'.webp'} alt="" loading="lazy"/><span>{name.replace('-', ' ')}</span></Link>)}</div></section>}
      {!manage && <section className="runway-tools" aria-labelledby="runway-tools-title">
        <h2 id="runway-tools-title">From concept to <em>culture</em></h2>
        <p className="runway-caption">Your signature. Your style. Your story.</p>
        <div className="runway-tool-grid">
          {featuredTools.map(tool => (
            <Link key={tool.slug} className="runway-tool" to={`/creator/tools/${tool.slug}`}>
              <span className="tool-image"><img src={`/images/creator-tools/mobile/${tool.image}.webp`} loading="lazy" decoding="async" alt="" /></span>
              <div>
                <h3>{tool.name}</h3>
                <span className="tool-action">{tool.action} <ArrowUpRight size={16} aria-hidden="true" /></span>
              </div>
            </Link>
          ))}
        </div>
        <div className="runway-signature">
          <p>The wear that speaks your language.</p>
          <p className="runway-caption">Your imagination, our craftsmanship.</p>
        </div>
      </section>}
    </div>
  </section>;
}
