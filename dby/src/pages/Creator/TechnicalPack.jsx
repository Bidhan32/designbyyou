import {useState,useRef} from "react";
import {useNavigate} from "react-router-dom";
import {useAuth} from "../../context/AuthContext.helpers";
import API from "../../api/axios";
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
      <table className="min-w-[640px] text-sm">
        <thead><tr>{columns.map(title=><th key={title}>{title}</th>)}<th className="w-16">Edit</th></tr></thead>
        <tbody>{rows.map((row,i)=><tr key={i}>
          {row.map((value,j)=><td key={j}>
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

export default function TechnicalPack({pack,update,storageKey,images,look,flats,setFlats,cloud,setCloud,onBusy,includeLook,include}){
  const [preview,show]=useState(false);
  const [message,say]=useState("");
  const [busy,setBusy]=useState("");
  const [proposal,setProposal]=useState(null);
  const container=useRef(null);
  const navigate=useNavigate();
  const {user}=useAuth();
  const figures=references(images,flats,includeLook?look:null);
  const fieldsChanged=next=>update({...next,verified:false});
  async function run(label,fn){
    if(busy)return;
    setBusy(label);onBusy?.(true);say("");
    try{await fn();}
    catch(err){say(err.response?.data?.message||err.message||"Operation failed. Please retry.");}
    finally{setBusy("");onBusy?.(false);}
  }
  function saveLocal(){
    try{
      localStorage.setItem(storageKey,JSON.stringify(pack));
      say("Specifications saved on this browser. Save to My Projects to include images.");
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
      const reference=await snapshot(pack,figures);
      const id=crypto.randomUUID();
      sessionStorage.setItem("booking-tool:"+user.id,JSON.stringify({id,reference}));
      navigate("/creator/bookings/new?tool_draft="+id);
    });
  }
  async function print(){
    try{
      await Promise.all([...container.current.querySelectorAll("img")].map(img=>img.decode()));
      window.print();
    }catch{say("An image could not load. Refresh the source or replace the attachment before printing.");}
  }
  function apply(){
    if(proposal.specs){
      const {style,...draft}=proposal.specs;
      fieldsChanged({...pack,...draft,style:pack.style||style,units:"cm"});
    }else{
      for(const key of extraViews.slice(0,2))if(flats[key]?.startsWith("blob:"))URL.revokeObjectURL(flats[key]);
      setFlats({...flats,...proposal.drawings});
      fieldsChanged(pack);
    }
    setProposal(null);say("Draft applied. Check each detail against your garment.");
  }
  return <div ref={container}>
    <fieldset disabled={!!busy} className="min-w-0 space-y-5">
      <div className="no-print flex flex-wrap gap-2">
        <button className={secondary} type="button" onClick={()=>{show(!preview);say("");}}>{preview?"Edit specifications":"Preview pack"}</button>
        <button className={secondary} type="button" onClick={()=>save()}>{cloud?"Save changes":"Save to My Projects"}</button>
        {cloud&&<button type="button" className={secondary} onClick={()=>save(true)}>Save a copy</button>}
        {storageKey&&<button className={secondary} type="button" onClick={saveLocal}>Save specs on device</button>}
        {preview&&<button type="button" className={secondary} onClick={print}>Print / Save PDF</button>}
      </div>
      {(message||busy)&&<p role="status" className="no-print text-sm font-semibold">{busy||message}</p>}
      {preview?<><PackSheet pack={pack} figures={figures}/>
        <div className="no-print space-y-3 rounded-xl border border-line p-4">
          <p className="text-sm">This sends a copy of the specifications and all images above to the booking form. The designer receives it with a paid booking. Later edits stay separate.</p>
          <button type="button" className="studio-primary" onClick={attach}>Attach technical pack to booking</button>
        </div></>:<>
        <section className="space-y-3 rounded-xl border border-line bg-subtle p-4">
          <h3 className="font-serif text-xl">Draft from garment views</h3>
          <p className="text-sm">AI uses the front{images.Back?" and back views":" view and infers unseen details"}. Review suggested fabrics, fasteners, stitching and S–L sizes before applying. Measurements are estimates.</p>
          {!proposal?<div className="flex flex-wrap gap-2">
            {[["specs","Suggest specifications"],["drawings","Draw front & back"]].map(([action,label])=>
              <button key={action} type="button" className={secondary} onClick={()=>run("Preparing draft…",async()=>setProposal(await propose(action,images)))}>{label} · 10 credits</button>)}
          </div>:<>
            {proposal.specs?<div className="space-y-3">
              <strong>{proposal.specs.style}</strong>
              {Object.keys(tables).map(key=><div key={key} className="overflow-x-auto"><table className="min-w-[450px] text-xs">
                <caption>{headings[key]} {key==="measurements"?"(cm)":""}</caption>
                <thead><tr>{tables[key].map(label=><th key={label}>{label}</th>)}</tr></thead>
                <tbody>{proposal.specs[key].map((row,i)=><tr key={i}>{row.map((v,j)=><td className="break-words" key={j}>{v}</td>)}</tr>)}</tbody>
              </table></div>)}
              <p className="whitespace-pre-wrap text-sm">{proposal.specs.notes}</p>
              <p className="text-sm font-bold">Applying replaces your materials, size chart and construction notes. Units will be cm.</p>
            </div>:<>
              <div className="grid grid-cols-2 gap-2">{Object.entries(proposal.drawings).map(([key,url])=><figure key={key}><img src={url} alt={key}/><figcaption>{key}</figcaption></figure>)}</div>
              <p className="text-sm font-bold">Applying replaces both flat drawings. Check that the front and back are correctly separated.</p>
            </>}
            <div className="flex gap-2"><button className={secondary} type="button" onClick={apply}>Apply draft</button>
              <button type="button" className={secondary} onClick={()=>setProposal(null)}>Discard</button></div>
          </>}
        </section>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Object.entries(fields).map(([key,label])=><label key={key}>{label}
            <input maxLength={64} value={pack[key]} onChange={e=>update({...pack,[key]:e.target.value})}/></label>)}
        </div>
        {look?.src&&<label><input type="checkbox" checked={includeLook} onChange={e=>include(e.target.checked)}/>Include selected campaign image in the pack and booking</label>}
        <p className="text-sm text-muted">Design views are included automatically. Add drawings below. Save to My Projects to keep copies across devices.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {extraViews.map(label=><div key={label} className="min-w-0">
            <label>{label}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
              const file=e.target.files[0];e.target.value="";
              if(file && ["image/jpeg","image/png","image/webp"].includes(file.type)){
                if(flats[label])URL.revokeObjectURL(flats[label]);
                setFlats({...flats,[label]:URL.createObjectURL(file)});fieldsChanged(pack);
              }else if(file)say("Choose PNG, JPG or WebP for drawings.");
            }}/></label>
            {flats[label]&&<div className="flex items-center justify-between">
              <img src={flats[label]} alt={label} className="h-24 min-w-0 object-contain"/>
              <button type="button" className={secondary} onClick={()=>{URL.revokeObjectURL(flats[label]);setFlats({...flats,[label]:null});fieldsChanged(pack);}}>Remove</button>
            </div>}
          </div>)}
        </div>
        <Rows name="materials" {...{pack,update}}/>
        <label>Measurement units<select value={pack.units} onChange={e=>fieldsChanged({...pack,units:e.target.value})}><option>cm</option><option>in</option></select></label>
        <p className="text-sm text-muted">Changing the unit label does not convert values.</p>
        <Rows name="measurements" pack={pack} update={fieldsChanged}/>
        <label><input type="checkbox" disabled={!pack.measurements.some(row=>row.slice(1,4).some(v=>v.trim()))} checked={!!pack.verified} onChange={e=>update({...pack,verified:e.target.checked})}/>I checked the measurements against a sample</label>
        <label>Construction and finishing<textarea rows={5} maxLength={3000} value={pack.notes} onChange={e=>update({...pack,notes:e.target.value})}/></label>
        <button type="button" className="studio-primary" onClick={()=>{show(true);container.current.scrollIntoView();}}>Preview, print or attach to booking</button>
      </>}
    </fieldset>
  </div>;
}
