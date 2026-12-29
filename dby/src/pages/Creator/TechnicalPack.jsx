import {saveBookingReference} from "../../components/bookingDrafts";
import {MeasurementInputs} from "./PackMeasurements";
import {replaceChart} from "./packSizing";
import {swatches} from "./packFabrics";
import {bookingPreview} from "../../components/bookingReference";
import DrawingSplit from "./DrawingSplit";
import PackGenerator,{GenerateButton} from "./PackGenerator";
import PackStudio from "./PackStudio";
import PackEditorButton from "./PackEditorButton";
import {forBooking,pagesFor,usedFigures,closeUps} from "./packPages";
import {Undo2,Redo2} from "lucide-react";
import {useState,useRef} from "react";
import {useNavigate} from "react-router-dom";
import {useAuth} from "../../context/AuthContext.helpers";
import API from "../../api/axios";
import PackExports from "./PackExports";
import {PackChecks} from "./PackChecks";
import PackSheet from "./PackSheet";
import {endpoint,extraViews,propose,references,snapshot} from "./technicalPackIO";
import {tables} from "./studioDesign";

const fields={style:"Style name",code:"Style code",season:"Season",version:"Revision"};
const headings={materials:"Bill of materials",measurements:"Garment measurements"};
const secondary="min-h-11 rounded-lg border border-line px-3 text-sm font-semibold hover:bg-subtle";

function Rows({name,pack,update}){
  const columns=tables[name],rows=pack[name];
  const change=next=>update({...pack,[name]:next});
  return <section className="space-y-2">
    <h3 className="font-serif text-xl">{headings[name]}</h3>
    <div className="overflow-x-auto">
      <table className="tp-rows text-sm">
        <thead><tr>{columns.map(title=><th key={title}>{title}</th>)}<th className="w-16">Edit</th></tr></thead>
        <tbody>{rows.map((row,i)=><tr key={i}>
          {row.map((value,j)=><td key={j} data-column={columns[j]}>
            <input aria-label={columns[j]+" row "+(i+1)} maxLength={100} value={value} onChange={e=>{
              const next=rows.slice();next[i]=row.slice();next[i][j]=e.target.value;change(next);
            }}/>
          </td>)}
          <td><button type="button" className="min-h-11 w-full" aria-label={"Remove "+name+" row "+(i+1)} onClick={()=>change(rows.filter((_,k)=>k!==i))}>×</button></td>
        </tr>)}</tbody>
      </table>
    </div>
    <button type="button" className={secondary} disabled={rows.length>=50} onClick={()=>change([...rows,columns.map(()=>"")])}>+ Add row</button>
  </section>;
}

export default function TechnicalPack({materialSource,pack,update:commit,storageKey,images,look,flats,setFlats,cloud,setCloud,onBusy,includeLook,include}){
  const [generating,setGenerating]=useState(false);
  const [preview,show]=useState(false);
  const [message,say]=useState("");
  const [busy,setBusy]=useState("");
  const [proposal,setProposal]=useState(null);
  const container=useRef(null);
  const booking=useRef(null);
  function review(target){
    show(true);
    say("");
    requestAnimationFrame(()=>target.current?.scrollIntoView?.({block:"start"}));
  }
  const navigate=useNavigate();
  const {user}=useAuth();
  const figures=usedFigures(pack,references(images,flats,includeLook?look:null));
  const [selected,select]=useState(0);
  const [past,undoStack]=useState([]);
  const [future,redoStack]=useState([]);
  const pages=pagesFor(pack);
  const index=Math.min(selected,pages.length-1);
  const kind=pages[index].kind;
  const current={pack,index,flats};
  const missingImage=pages.some(p=>p.view&&!figures[p.view])||pack.sizing?.arrows.some(a=>a&&!figures[a.view]);
  const missingSpecs=["materials","measurements","construction"].filter(section=>!pages.some(p=>p.kind===section));
  function update(next,i=index){
    undoStack([...past.slice(-49),current]);
    redoStack([]);
    select(i);
    commit(next);
  }
  function restore(entry){
    if(entry.flats!==flats)setFlats(entry.flats);
    commit(entry.pack);
    select(entry.index);
  }
  function canReplace(labels){
    if(pack.sizing?.arrows.some(a=>a&&labels.includes(a.view))){
      say("Remove the measurement arrows on this image before replacing it.");
      return false;
    }
    if(!pages.some(p=>labels.includes(p.view)&&p.pins?.length))return true;
    say("This image has construction markers. Remove the markers or change the reference on the detail page first.");
    return false;
  }
  function resetHistory(){
    undoStack([]);redoStack([]);
    commit({...pack,verified:false});
  }
  const fieldsChanged=next=>update({...next,verified:false});
  async function run(label,fn){
    if(busy)return;
    setBusy(label);onBusy?.(true);say("");
    try{await fn();}
    catch(err){say(err.response?.data?.message||err.message||"Operation failed. Please retry.");}
    finally{setBusy("");onBusy?.(false);}
  }
  function uploadDetail(file,swatch=false){
    run(swatch?"Preparing swatch":"Preparing close-up",async()=>{
      if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw new Error("Choose a JPG, PNG or WebP image.");
      const slot=(swatch?swatches:closeUps).find(label=>!pages.some((p,i)=>i!==index&&p.view===label));
      if(!slot)throw new Error(swatch?"Six swatches are in use. Reuse one or remove a swatch first.":"Four close-ups are already in use. Choose one from Reference or remove a page first.");
      const url=URL.createObjectURL(file);
      try{
        const src=await bookingPreview(url,swatch?120000:300000);
        setFlats({...flats,[slot]:src});
        update({...pack,pages:pages.map((p,i)=>i===index?{...p,view:slot,...(swatch?{}:{pins:[]})}:p)});
      }finally{URL.revokeObjectURL(url);}
    });
  }
  function saveLocal(){
    try{
      // A device draft has no photos. Never reconnect a replaced upload to an editor tile in the same slot.
      const local=pack.pages?{...pack,pages:pages.map(p=>p.kind==="fabric" && p.view &&
        figures[p.view]!==materialSource?.images?.[p.view]?{...p,view:""}:p)}:pack;
      const specs={...local};
      if(local.brand)specs.brand={...local.brand,logo:false};
      if(local.sizing)specs.sizing={...local.sizing,arrows:local.sizing.arrows.map(()=>null)};
      if(local.pages)specs.pages=local.pages.map(p=>p.kind==="detail"?{...p,pins:[]}:p);
      localStorage.setItem(storageKey,JSON.stringify(specs));
      say("Specifications saved on this browser. Save to My Projects to keep images, arrows and markers.");
    }catch{say("Browser storage unavailable. Save to My Projects instead.");}
  }
  function save(copy=false){
    run("Saving pack",async()=>{
      const document=await snapshot(pack,figures);
      const {data}=await API.post(endpoint,{...(!copy?cloud:{}),document});
      setCloud(data);say("Saved in My Projects → Technical packs.");
    });
  }
  function attach(){
    run("Preparing the booking",async()=>{
      const reference=await snapshot(forBooking(pack),figures);
      navigate(saveBookingReference(user.id,reference));
    });
  }
  const brand=pack.brand||{name:"",contact:"",logo:false};
  function logo(file){
    if(!file)return;
    run("Preparing logo",async()=>{
      const url=URL.createObjectURL(file);
      try{
        const src=await bookingPreview(url,80000);
        setFlats({...flats,"Brand logo":src});
        update({...pack,brand:{...brand,logo:true}});
      }finally{URL.revokeObjectURL(url);}
    });
  }
  function apply(){
    if(proposal.specs){
      const {style,...draft}=proposal.specs;
      if(missingSpecs.length){
        say("Add the missing specification pages before applying this draft.");
        return;
      }
      fieldsChanged(replaceChart({...pack,...draft,style:pack.style||style},draft.measurements));
    }else{
      if(!canReplace(extraViews.slice(0,2)))return;
      for(const key of extraViews.slice(0,2))if(flats[key]?.startsWith("blob:"))URL.revokeObjectURL(flats[key]);
      setFlats({...flats,...proposal.drawings});
      resetHistory();
    }
    setProposal(null);say("Draft applied. Check each detail against your garment.");
  }
  return <div ref={container} className="tp-studio">
    <fieldset disabled={!!busy} className="min-w-0 space-y-5">
      {generating?<PackGenerator {...{pack,images,figures,run}}
        cancel={()=>{setGenerating(false);say("");}}
        apply={(draft,drawings)=>{
          if(drawings&&!canReplace(Object.keys(drawings)))return;
          if(drawings)setFlats({...flats,...drawings});
          update(draft,0);
          setGenerating(false);
          say("Draft applied. Review the garment and save to My Projects to keep it.");
          requestAnimationFrame(()=>container.current?.scrollIntoView?.({block:"start"}));
        }}/>:<>
      <div className="no-print tp-toolbar flex flex-wrap gap-2">
        {!preview&&<>
          {!proposal&&<GenerateButton open={()=>{setGenerating(true);say("");}}/>}
          <button className={secondary} type="button" aria-label="Undo edit" disabled={!past.length} onClick={()=>{restore(past.at(-1));undoStack(past.slice(0,-1));redoStack([...future,current]);}}><Undo2 size={18}/></button>
          <button className={secondary} type="button" aria-label="Redo edit" disabled={!future.length} onClick={()=>{restore(future.at(-1));redoStack(future.slice(0,-1));undoStack([...past,current]);}}><Redo2 size={18}/></button>
        </>}
        <button className={secondary} type="button" onClick={()=>{show(!preview);say("");}}>{preview?"Edit specifications":"Preview pack"}</button>
        <PackEditorButton style={pack.style} figures={figures} view={kind==="drawings"?"Front flat":pages[index].view}/>
        <button className={secondary} type="button" disabled={missingImage} onClick={()=>save()}>{cloud?"Save changes":"Save to My Projects"}</button>
        {cloud&&<button type="button" className={secondary} disabled={missingImage} onClick={()=>save(true)}>Save a copy</button>}
        {storageKey&&<button className={secondary} type="button" onClick={saveLocal}>Save specs on device</button>}
        {!preview&&<button type="button" className={secondary} onClick={()=>review(booking)}>Booking</button>}
        <PackExports pack={pack} root={container} index={index} prepare={()=>show(true)} disabled={missingImage} className={secondary}/>
      </div>
      {(message||busy)&&<p role="status" className="no-print text-sm font-semibold">{busy||message}</p>}
      {materialSource?.pages?.length>0&&!preview&&<p className="text-sm text-muted">
        Review editor swatches and panel colours before sharing. {materialSource.truncated?"Only the first six swatches and twelve colour placements fit the automatic import.":""}
      </p>}
      {missingImage&&<p role="alert">A reference image is missing. Restore it or change its detail, swatch or measurement arrow.</p>}
      {preview?<><PackChecks pack={pack}/><PackSheet pack={pack} figures={figures}/>
        <div ref={booking} className="no-print space-y-3 rounded-xl border border-line p-4">
          <p className="text-sm">This sends a copy of the visible specifications and all images above to the booking form. The designer receives it with a paid booking. Supplier details and original swatches on fabric pages are included. Later edits stay separate.</p>
          <button type="button" className="studio-primary" disabled={missingImage} onClick={attach}>Attach technical pack to booking</button>
        </div></>:<PackStudio {...{pack,figures,index,select,uploadDetail}} change={update}>
        <details className="space-y-2" open={kind==="overview"}>
          <summary className="cursor-pointer font-semibold">Style information</summary>
          <label>Brand name<input maxLength={60} value={brand.name} placeholder="DESIGNBYYOU" onChange={e=>update({...pack,brand:{...brand,name:e.target.value}})}/></label>
          <label>Footer or contact<input maxLength={90} value={brand.contact} placeholder="dby.studio" onChange={e=>update({...pack,brand:{...brand,contact:e.target.value}})}/></label>
          <label>Brand logo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{logo(e.target.files[0]);e.target.value="";}}/></label>
          {brand.logo&&<button type="button" className={secondary} onClick={()=>update({...pack,brand:{...brand,logo:false}})}>Remove logo</button>}
          <div className="grid grid-cols-2 gap-3">
            {Object.entries(fields).map(([key,label])=><label key={key}>{label}
              <input maxLength={64} value={pack[key]} onChange={e=>update({...pack,[key]:e.target.value})}/></label>)}
          </div>
        </details>
        {kind==="overview"&&<>
        <section className="space-y-3 rounded-xl border border-line bg-subtle p-4">
          <h3 className="font-serif text-xl">Draft from garment views</h3>
          <p className="text-sm">AI uses the front{images.Back?" and back views":" view and infers unseen details"}. Review suggested fabrics, fasteners, stitching and S–L sizes before applying. Measurements are estimates.</p>
          {missingSpecs.length>0&&<p className="text-sm">Restore the following pages to suggest specifications: {missingSpecs.join(", ")}.</p>}
          {!proposal?<div className="flex flex-wrap gap-2">
            {[["specs","Suggest specifications"],["drawings","Draw front & back"]].map(([action,label])=>
              <button key={action} disabled={action==="specs" && missingSpecs.length>0} type="button" className={secondary} onClick={()=>run("Preparing draft…",async()=>setProposal(await propose(action,images)))}>{label} · 10 credits</button>)}
          </div>:<>
            {proposal.specs?<div className="space-y-3">
              <strong>{proposal.specs.style}</strong>
              {Object.keys(tables).map(key=><div key={key} className="overflow-x-auto"><table className="min-w-[450px] text-xs">
                <caption>{headings[key]} {key==="measurements"?"(cm)":""}</caption>
                <thead><tr>{tables[key].map(label=><th key={label}>{label}</th>)}</tr></thead>
                <tbody>{proposal.specs[key].map((row,i)=><tr key={i}>{row.map((v,j)=><td className="break-words" key={j}>{v}</td>)}</tr>)}</tbody>
              </table></div>)}
              <p className="whitespace-pre-wrap text-sm">{proposal.specs.notes}</p>
              <p className="text-sm font-bold">Applying replaces your materials, size chart and construction notes. Sizes reset to S/M/L in cm. This clears grade steps, measurement arrows and verification.</p>
            </div>:<>
              <DrawingSplit result={proposal} change={setProposal}/>
              <div className="grid grid-cols-2 gap-2">{Object.entries(proposal.drawings).map(([key,url])=><figure key={key}><img src={url} alt={key}/><figcaption>{key}</figcaption></figure>)}</div>
              <p className="text-sm font-bold">Applying replaces both flat drawings. Check that the front and back are correctly separated.</p>
            </>}
            <div className="flex gap-2"><button className={secondary} type="button" onClick={apply}>Apply draft</button>
              <button type="button" className={secondary} onClick={()=>setProposal(null)}>Discard</button></div>
          </>}
        </section>
        {look?.src&&<label><input type="checkbox" checked={includeLook} onChange={e=>{if(e.target.checked||canReplace(["Campaign reference"]))include(e.target.checked);}}/>Include selected campaign image in the pack and booking</label>}
        <p className="text-sm text-muted">Design views are included automatically. Add drawings below. Save to My Projects to keep copies across devices.</p>
        <div className="grid gap-3">
          {extraViews.map(label=><div key={label} className="min-w-0">
            <label>{label}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
              const file=e.target.files[0];e.target.value="";
              if(file && ["image/jpeg","image/png","image/webp"].includes(file.type)){
                if(!canReplace([label]))return;
                if(flats[label])URL.revokeObjectURL(flats[label]);
                setFlats({...flats,[label]:URL.createObjectURL(file)});resetHistory();
              }else if(file)say("Choose PNG, JPG or WebP for drawings.");
            }}/></label>
            {flats[label]&&<div className="flex items-center justify-between">
              <img src={flats[label]} alt={label} className="h-24 min-w-0 object-contain"/>
              <button type="button" className={secondary} onClick={()=>{if(!canReplace([label]))return;URL.revokeObjectURL(flats[label]);setFlats({...flats,[label]:null});resetHistory();}}>Remove</button>
            </div>}
          </div>)}
        </div>
        </>}
        {kind==="materials"&&<Rows name="materials" {...{pack,update}}/>}
        {kind==="measurements"&&<MeasurementInputs {...{pack,update,figures}}/>}
        {kind==="construction"&&<label>Construction and finishing<textarea rows={5} maxLength={3000} value={pack.notes} onChange={e=>update({...pack,notes:e.target.value})}/></label>}
        <button type="button" className="studio-primary" onClick={()=>review(container)}>Preview, print or attach to booking</button>
      </PackStudio>}
      <div className="tp-dock no-print">
        <button type="button" onClick={()=>container.current?.scrollIntoView({block:"start"})}>Tools ↑</button>
        <button type="button" onClick={()=>show(!preview)}>{preview?"Edit":"Preview"}</button>
        <button type="button" className="studio-primary" disabled={missingImage} onClick={()=>save()}>Save</button>
      </div>
      </>}
      {generating&&message&&<p role="alert">{message}</p>}
    </fieldset>
  </div>;
}
