import { scheduleStatus } from "../../components/statusTimer";
import {usePackDraft} from "./usePackDraft";
import SaveImage from "../../components/SaveImage";
import CampaignCasting from "./CampaignCasting";
import {useState,useEffect,useRef} from "react";
import {createPortal} from "react-dom";
import {Download, X, Layers} from "lucide-react";
import API from "../../api/axios";
import {useAuth} from "../../context/AuthContext.helpers";
import useModalFocus from "../../components/useModalFocus";
import {convertHandoff} from "../../components/toolHandoff";
import {previewableImage} from "../../components/generationImage";
import {fashionPreviewForm} from "../../components/fashionPreview";
import CreatorCreditBalance from "../../components/CreatorCreditBalance";
import {scenes,poses,campaignPrompt,newPack,viewForm} from "./studioDesign";
import {seedMaterials} from "./packPages";
import TechnicalPack from "./TechnicalPack";
import "./DesignWorkspace.css";

const endpoint="/creators/ai/multi-view";
const active=job=>["submitting","processing"].includes(job?.status);
const tabs=["Views","AI Campaign Studio","Technical pack"];

export default function DesignWorkspace(props){
  const {user}=useAuth();
  if(!user?.id)return null;
  const storageKey="dby:pack:1:"+user.id+":"+props.designId;
  return <Studio key={storageKey} {...props} storageKey={storageKey}/>;
}

function Studio({front,side,back,sketch,fabric,materialSource,storageKey,viewId,launched,onDismiss,rearGuide,startInPack}){
  const [opened,setOpen]=useState(false);
  const open=onDismiss?launched:opened;
  const close=()=>{if(!draft.canClose())return;setOpen(false);onDismiss?.();};
  const [tab,choose]=useState(startInPack?tabs[2]:tabs[0]);
  useEffect(()=>{if(launched&&startInPack)choose(tabs[2]);},[launched,startInPack]);
  // Remember the private job ID in this tab, never signed image links or pixels.
  const viewKey=storageKey+":views";
  const [job,setJob]=useState(()=>{
    if(viewId)return null;
    try{
      const id=sessionStorage.getItem(viewKey);
      return id?{id,status:"processing"}:null;
    }catch{return null;}
  });
  const [reference,setReference]=useState(null);
  const [notes,setNotes]=useState("");
  const [consent,allow]=useState(false);
  const [scene,setScene]=useState("Studio");
  const [pose,setPose]=useState("Facing camera");
  const [model,setModel]=useState({mode:"empty"});
  const [castingBusy,setCastingBusy]=useState(false);
  const [cloud,setCloud]=useState(null);
  const [includeLook,include]=useState(true);
  const [sourceTab,setSourceTab]=useState("Upload photo");
  const readyToShoot=sourceTab===model.source && (model.mode==="product" || !!model.file);
  const [brief,setBrief]=useState("");
  const [ratio,setRatio]=useState("3:4");
  const [gallery,setGallery]=useState([]);
  const [flats,setFlats]=useState(()=>materialSource?.images||{});
  const attachments=useRef({});
  useEffect(()=>{attachments.current=flats;},[flats]);
  useEffect(()=>()=>{Object.values(attachments.current).filter(Boolean).forEach(url=>URL.revokeObjectURL(url));},[]);
  const [selected,select]=useState(0);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [pollError,setPollError]=useState("");
  const [pack,update]=useState(()=>{
    try{return JSON.parse(localStorage.getItem(storageKey))||seedMaterials(newPack(fabric),materialSource);}
    catch{return seedMaterials(newPack(fabric),materialSource);}
  });
  const [bound,bind]=useState({});
  const key=useRef(null),lock=useRef(false);
  const panel=useModalFocus(open,close,!busy&&!castingBusy);
  const scroll=useRef(null);
  const waiting=active(job);
  const jobId=job?.id;
  const images={Front:front,Side:job?.views?.side?.image_url||side,Back:job?.views?.back?.image_url||back||rearGuide,Sketch:sketch};
  const live={...images,"Campaign reference":gallery[selected]?.src};
  const draft=usePackDraft(storageKey+":recovery",pack,update,cloud,flats,includeLook,{
    views:{...live,...bound},busy:!!busy||castingBusy,
    restore(copy,showLook){
      for(const src of Object.values(flats))if(src?.startsWith("blob:"))URL.revokeObjectURL(src);
      const entries=Object.entries(copy);
      setFlats(Object.fromEntries(entries.filter(([k])=>!Object.hasOwn(live,k))));
      bind(Object.fromEntries(entries.filter(([k])=>Object.hasOwn(live,k))));
      include(showLook);
    }
  });
  function changePack(next){
    const views=new Set([...next.pages?.filter(p=>p.pins?.length).map(p=>p.view)||[],
      ...next.sizing?.arrows.map(a=>a?.view)||[]]);
    const previousViews=new Set([...pack.pages?.filter(p=>p.pins?.length).map(p=>p.view)||[],
      ...pack.sizing?.arrows.map(a=>a?.view)||[]]);
    bind(old=>Object.fromEntries(Object.keys(live)
      .filter(k=>(views.has(k)||(old[k]&&!previousViews.has(k)))&&!!(old[k]||live[k]))
      .map(k=>[k,old[k]||live[k]])));
    update(next);
  }
  const look=gallery[selected];
  useEffect(()=>{
    if(!waiting)return;
    let live=true;
    const statusRequest = new AbortController();
    let cancelStatus;
    async function poll(){
      try{
        const {data}=await API.get(endpoint+"/"+encodeURIComponent(jobId),{signal:statusRequest.signal});
        if(!live)return;
        if(!data.data?.id)throw new Error();
        setJob(data.data);setPollError("");
        if(!active(data.data))return;
      }catch(err){
        if(!live)return;
        if([400,403,404].includes(err.response?.status)){
          setJob(null);setPollError("The previous view set is no longer available.");
          try{sessionStorage.removeItem(viewKey);}catch{/* Storage may be disabled. */}
          return;
        }
        setPollError("Reconnecting to your view set. No new generation will start.");
      }
      if(live)cancelStatus = scheduleStatus(poll,5000);
    }
    cancelStatus = scheduleStatus(poll,2500);
    return ()=>{live=false;cancelStatus?.(); statusRequest.abort();};
  },[jobId,waiting,viewKey]);

  async function run(label,action){
    if(lock.current)return;
    lock.current=true;setBusy(label);setError("");
    try{await action();}
    catch(err){setError(err.response?.data?.message||err.message||"Could not complete this step.");}
    finally{lock.current=false;setBusy("");}
  }
  async function views(){
    if(!consent || waiting)return;
    key.current ||= crypto.randomUUID();
    const rear=reference || (rearGuide && new File([await convertHandoff(rearGuide)],"back.png",{type:"image/png"}));
    const form=viewForm(await convertHandoff(front),rear,notes,key.current);
    let result;
    try{result=(await API.post(endpoint,form)).data?.data;}
    catch(err){
      result=err.response?.data?.data;
      if(!result?.id)throw err;
    }
    if(!result?.id)throw new Error("Check Multi-View history before retrying.");
    key.current=null;setJob(result);setPollError("");
    try{sessionStorage.setItem(viewKey,result.id);}catch{/* Multi-View history still holds the job. */}
  }
  async function campaign(){
    if(!readyToShoot)return;
    const source=viewId?(await API.get(endpoint+"/"+encodeURIComponent(viewId),{params:{asset:"front"},responseType:"blob"})).data:front;
    const file=await convertHandoff(source);
    const form=fashionPreviewForm(new File([file],"front."+file.type.split("/")[1],{type:file.type}),{
      creatorInstructions:campaignPrompt(scene,model.mode==="product"?"Product only":pose,brief),aspectRatio:ratio,
      mode:model.mode
    });
    if(model.mode==="reference") form.append("person",model.file,"model.webp");
    const {data}=await API.post("/ai-fashion/campaign",form,{timeout:150000});
    const src=data?.data?.image?.url;
    if(!src || !/^https:\/\//i.test(src))throw new Error("Campaign image was unavailable.");
    setGallery(old=>[{src,scene,pose:model.mode==="product"?"Product only":pose,model:model.name},...old]);select(0);
    scroll.current?.scrollTo(0,0);
  }
  async function download(){
    const blob=await convertHandoff(look.src);
    const link=document.createElement("a");
    link.href=URL.createObjectURL(blob);
    link.download="DBY-"+look.scene+"."+blob.type.split("/")[1];link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  return <>
    {!onDismiss && <button type="button" onClick={()=>setOpen(true)} className="my-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-action px-3 text-sm font-bold text-on-action">
      <Layers size={18}/>Design workspace · Views, campaign &amp; tech pack
    </button>}
    {open && createPortal(<div className="fixed inset-0 z-[220] grid place-items-center bg-black/60 sm:p-3">
      <section role="dialog" aria-modal="true" aria-label="Design workspace" tabIndex={-1} ref={panel}
        className={`dby-studio flex h-dvh w-full min-w-0 ${tab===tabs[2]?"max-w-[1500px]":"max-w-6xl"} flex-col overflow-hidden bg-surface text-ink sm:h-[94dvh] sm:rounded-2xl`}>
        <header className="flex shrink-0 items-center justify-between border-b border-line px-4 py-2">
          <div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-muted">DesignByYou</p>
            <h2 className="font-serif text-xl">{pack.style||"Design workspace"}</h2></div>
          <button type="button" aria-label="Close workspace" className="grid size-11 shrink-0 place-items-center" disabled={!!busy||castingBusy} onClick={close}><X size={20}/></button>
        </header>
        <nav className="flex shrink-0 border-b border-line px-1" aria-label="Design stages">
          {tabs.map(t=><button type="button" key={t} aria-pressed={tab===t} disabled={!!busy||castingBusy}
            className="min-h-12 flex-1 border-b-2 border-transparent px-1 text-xs font-bold text-muted aria-pressed:border-action aria-pressed:text-ink sm:text-sm"
            onClick={()=>{choose(t);setError("");scroll.current.scrollTop=0;}}>{t}</button>)}
        </nav>
        <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-6">
          {tab===tabs[0] && <>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {Object.entries(images).map(([name,src])=>name==="Sketch"&&!src?null:<figure key={name}>
                <div className="grid aspect-[4/5] place-items-center overflow-hidden rounded-xl border border-line bg-subtle">
                  {src?<img src={src} alt={name} className="h-full w-full object-contain"/>:<span className="text-xs text-muted">{waiting?"Rendering…":"No "+name.toLowerCase()+" yet"}</span>}
                </div><figcaption className="my-2 text-sm font-bold">{name}{name==="Front"?" · Original":""}</figcaption>
              </figure>)}
            </div>
            {!viewId && !side && !back && job?.status!=="completed" && <fieldset disabled={!!busy||waiting} className="mt-3 min-w-0 space-y-3">
              <h3 className="font-serif text-xl">Keep this front</h3>
              <p className="text-sm text-muted">Use a front-facing garment. Add a rear sketch or photo to guide placement. Check inferred details before production.</p>
              <label>{rearGuide?"Using the template back. Upload a different reference (optional)":"Back reference (optional)"}<input type="file" accept="image/*" onChange={e=>{
                const file=e.target.files[0];key.current=null;setReference(null);
                if(file)run("Preparing image",async()=>setReference(await previewableImage(file)));
              }}/></label>
              {reference && <button type="button" className="underline" onClick={e=>{e.currentTarget.parentElement.querySelector("input").value="";setReference(null);key.current=null;}}>Remove reference</button>}
              <label>Back and side details<textarea rows={2} maxLength={500} value={notes} placeholder="Plain back, stripes continue across the side seams…" onChange={e=>{setNotes(e.target.value);key.current=null;}}/></label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={consent} onChange={e=>allow(e.target.checked)}/>I have permission to use these images.</label>
              <CreatorCreditBalance cost={20} refreshKey={job?.status} costLabel="20 credits for two generated views"/>
              <button type="button" className="studio-primary" disabled={!consent} onClick={()=>run("Submitting views",views)}>{waiting?"Generating views…":job?.status==="partial"?"Generate a new pair":"Generate side & back"}</button>
            </fieldset>}
            {waiting && <p role="status">You can continue to the other tabs. View sets are also available in Multi-View history.</p>}
            {pollError && <p role="alert">{pollError}</p>}
            {["failed","partial"].includes(job?.status) && <p role="alert">Some views failed. Check Multi-View history before starting another paid set.</p>}
          </>}
          {tab===tabs[1] && <div className="grid gap-5 md:grid-cols-2">
            <div className="min-w-0">
              <img className="max-h-[40dvh] w-full rounded-xl bg-subtle object-contain md:max-h-[56dvh]" src={look?.src||front} alt={look?"Campaign result":"Original front"}/>
              {look?<><div className="flex items-center justify-between gap-2 py-2 text-sm">
                <span>{look.scene} · {look.pose}{look.model!=="Product only" && " · "+look.model}</span><button className="flex min-h-11 items-center gap-2 font-bold" type="button" disabled={!!busy} onClick={()=>run("Preparing download",download)}><Download size={16}/>Download</button></div>
                <SaveImage tool="AI Campaign Studio" src={look.src} label={look.scene} all={gallery.map(item=>({src:item.src,label:item.scene}))}/>
                <div className="flex gap-2 overflow-x-auto p-1">{gallery.map((item,i)=>
                  <button key={i} aria-pressed={selected===i} type="button" className="w-16 shrink-0 rounded-md aria-pressed:ring-2 aria-pressed:ring-action" onClick={()=>select(i)}>
                    <img className="h-20 w-16 rounded-md object-cover" src={item.src} alt={item.scene+" "+(i+1)}/></button>)}</div>
                <p className="mt-2 text-xs text-muted"><a className="underline" href={look.src} target="_blank" rel="noopener noreferrer">Open full resolution</a> · Save your images before leaving this design. The selected look appears in your technical pack.</p>
              </>:<p className="mt-2 text-sm text-muted">Each shot uses the original front as its reference.</p>}
            </div>
            <fieldset disabled={!!busy} className="min-w-0 space-y-4">
              <CampaignCasting source={sourceTab} show={setSourceTab} {...{model,setModel,castingBusy,setCastingBusy}}/>
              <h3 className="font-serif text-2xl">Art direction</h3>
              <div className="grid grid-cols-2 gap-2">
                {Object.keys(scenes).map((name,i)=><button type="button" key={name} className="scene" aria-pressed={name===scene} onClick={()=>setScene(name)}>
                  <span className={"swatch s"+i}/>{name}</button>)}
              </div>
              {model.mode!=="product" && <label>Pose<select value={pose} onChange={e=>setPose(e.target.value)}>{Object.keys(poses).filter(p=>p!=="Product only").map(p=><option key={p}>{p}</option>)}</select></label>}
              <label>Format<select value={ratio} onChange={e=>setRatio(e.target.value)}>
                {["3:4","1:1","9:16","16:9"].map(r=><option key={r}>{r}</option>)}</select></label>
              <label>Creative brief (optional)<textarea rows={3} maxLength={350} value={brief} onChange={e=>setBrief(e.target.value)} placeholder="Model styling, lighting, location…"/></label>
              <CreatorCreditBalance refreshKey={busy} costLabel="10 credits per new image"/>
              {!readyToShoot&&<p className="text-sm">Upload a model photo or select a saved one before generating.</p>}
              <button type="button" disabled={castingBusy||!readyToShoot} className="studio-primary" onClick={()=>run("Generating campaign",campaign)}>Generate campaign image</button>
            </fieldset>
          </div>}
          {tab===tabs[2] && <>
            {draft.notice}
            {Object.keys(bound).some(k=>bound[k]!==live[k])&&<p role="status">
              Restored or annotated images are pinned to this pack. Remove annotations before switching views.
              <button type="button" className="min-h-11 underline" disabled={castingBusy} onClick={()=>{
                const pinned=new Set([...pack.pages?.filter(p=>p.pins?.length).map(p=>p.view)||[],
                  ...pack.sizing?.arrows.map(a=>a?.view)||[]]);
                bind(old=>Object.fromEntries(Object.entries(old).filter(([k])=>pinned.has(k))));
              }}>Use current views for unmarked images</button>
            </p>}
            <TechnicalPack key={draft.version} materialSource={materialSource} onBusy={setCastingBusy} update={changePack}
              images={{...images,...Object.fromEntries(Object.entries(bound).filter(([key])=>key!=="Campaign reference"))}}
              look={bound["Campaign reference"]?{src:bound["Campaign reference"]}:look}
              setCloud={record=>{draft.saved(record);setCloud(record);}}
              {...{pack,storageKey,flats,setFlats,cloud,includeLook,include}}/>
          </>}
        </div>
        {(error||busy) && <p className="shrink-0 border-t border-line p-3 text-sm" role={error?"alert":"status"}>{error||busy+"…"}</p>}
      </section>
    </div>,document.body)}
  </>;
}
