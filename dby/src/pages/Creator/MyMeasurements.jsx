import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { LockKeyhole, Ruler, Pencil, ChevronDown } from "lucide-react";
import API from "../../api/axios";
import { measures, inputValues, formatLength, readLengths, readPreferences } from "./bodyMeasurements";
import "./MyMeasurements.css";

const endpoint="/creators/measurements";
const fits={slim:"Slim",regular:"Regular",relaxed:"Relaxed",oversized:"Oversized"};
const groups=[["Upper body",1,8],["Lower body",8,15],["General",0,1]];

function Guide({active}) {
  const [,label,hint,path]=measures[active];
  return <aside className="body-guide">
    <svg viewBox="0 0 180 320" role="img" aria-label={label+" tape position"}>
      <defs><path id="measurement-side" d="M90 6C106 6 108 27 99 36L100 44Q107 48 127 53Q135 56 138 81L146 108L156 153Q164 170 158 178L150 165L144 156L132 117L119 80Q113 96 111 114C115 128 127 146 120 188L116 224C122 246 112 274 114 294L125 309Q124 314 100 312L101 295L96 226L90 164"/></defs>
      <g fill="var(--ui-line)" stroke="var(--ui-silver)" strokeWidth="1.2">
        <use href="#measurement-side"/><use href="#measurement-side" transform="translate(180 0) scale(-1 1)"/>
      </g>
      <path d="M90 48V161M63 80H117M69 115H111M61 146H119" stroke="var(--ui-silver)" strokeDasharray="3 4" fill="none"/>
      <path d={path} fill="none" stroke="var(--ui-action)" strokeWidth="5" strokeLinecap="round"/>
    </svg>
    <div aria-live="polite"><strong>{label}</strong><p>{hint}</p></div>
  </aside>;
}

export function MeasurementSummary({saved}) {
  const values=measures.filter(([key])=>saved.cm[key]!=null)
    .map(([key,label])=>[label,formatLength(saved.cm[key],saved.unit)+" "+saved.unit]);
  if(saved.weightKg) values.push(["Weight",saved.weightKg+" kg"]);
  if(saved.size) values.push(["Preferred size",saved.size]);
  if(saved.fit) values.push(["Preferred fit",fits[saved.fit]]);
  return <dl className="body-values">{values.map(([label,value])=>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function Editor({saved,onSave,onClose,reload,booking=false}) {
  const [unit,setUnit]=useState(saved.unit);
  const [original,setOriginal]=useState(saved.cm);
  const [values,setValues]=useState(()=>inputValues(saved));
  const [weight,setWeight]=useState(String(saved.weightKg??""));
  const [size,setSize]=useState(saved.size||"");
  const [fit,setFit]=useState(saved.fit||"");
  const [active,setActive]=useState(1);
  const [group,setGroup]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [conflict,setConflict]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const [,start,end]=groups[group];

  function switchUnit(next) {
    if(next===unit) return;
    try {
      const cm=readLengths(values,original,unit);
      setOriginal(cm);
      setValues(inputValues({cm,unit:next}));
      setUnit(next);
      setError("");
    } catch(e) {setError(e.message)}
  }

  async function submit(event,clear=false) {
    event.preventDefault();
    if(busy || conflict) return;
    let data;
    try {
      data={revision:saved.revision,unit,cm:clear?{}:readLengths(values,original,unit),
        ...(clear?{weightKg:null,size:null,fit:null}:readPreferences(weight,size,fit))};
    } catch(e) {setError(e.message);return}
    setError("");
    if(booking) {
      if(!Object.keys(data.cm).length && !data.size && !data.weightKg && !data.fit)
        return setError("Enter a value or cancel to continue without measurements.");
      delete data.revision;
      return onSave(data);
    }
    setBusy(true);
    try {
      const result=await API.put(endpoint,data);
      onSave(result.data);
    } catch(e) {
      setConflict(e.response?.status===409);
      setError(e.response?.data?.message || "Unable to save measurements. Your edits are still here.");
    } finally {setBusy(false)}
  }

  const Wrapper=booking?"div":"form";
  return <Wrapper {...(booking?{}:{onSubmit:submit,autoComplete:"off"})}>
    <fieldset disabled={busy}>
      <div className="body-toolbar">
        <div className="body-toggle" role="group" aria-label="Measurement group">
          {groups.map(([name,index],i)=><button type="button" key={name} aria-pressed={group===i}
            onClick={()=>{setGroup(i);setActive(index)}}>{name}</button>)}
        </div>
        <div className="body-toggle" role="group" aria-label="Length unit">
          {["cm","in"].map(u=><button type="button" key={u} aria-label={u==="in"?"Inches":"Centimetres"}
            aria-pressed={unit===u} onClick={()=>switchUnit(u)}>{u}</button>)}
        </div>
      </div>
      <p>All fields are optional. Use a flexible tape against the body without pulling tight.</p>
      <div className="body-grid">
        <Guide active={active}/>
        <div className="body-fields">
          {measures.slice(start,end).map(([key,label],i)=><label key={key}>
            {label}<span><input type="text" inputMode="decimal" maxLength={8} value={values[key]}
              autoComplete="off" name={key} onFocus={()=>setActive(start+i)} onChange={e=>setValues({...values,[key]:e.target.value})}
              aria-label={label+" ("+unit+")"}/><small>{unit}</small></span>
          </label>)}
          {group===2 && <>
            <label>Weight<span><input inputMode="decimal" maxLength={8} value={weight} aria-label="Weight (kg)"
              onChange={e=>setWeight(e.target.value)}/><small>kg</small></span></label>
            <label>Preferred size<input value={size} maxLength={24} placeholder="M or UK 12" onChange={e=>setSize(e.target.value)}/></label>
            <label>Preferred fit<select value={fit} onChange={e=>setFit(e.target.value)}>
              <option value="">No preference</option>
              {Object.entries(fits).map(([key,label])=><option value={key} key={key}>{label}</option>)}
            </select></label>
          </>}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="body-buttons">
        {booking?<button type="button" className="body-primary" onClick={submit}>Review measurements</button>:conflict?<button type="button" onClick={reload}>Discard edits and reload</button>:
          <button type="submit" className="body-primary">{busy?"Saving...":"Save measurements"}</button>}
        <button type="button" onClick={conflict?reload:onClose}>Cancel</button>
        {!booking && saved.revision>0 && !conflict && <button type="button" onClick={()=>setConfirm(!confirm)}>Clear all</button>}
      </div>
      {confirm && !conflict && <div className="body-buttons" role="group" aria-label="Confirm removal">
        <p>Remove all saved measurements and preferences?</p>
        <button type="button" onClick={e=>submit(e,true)}>Yes, remove all</button>
        <button type="button" onClick={()=>setConfirm(false)}>Keep measurements</button>
      </div>}
    </fieldset>
  </Wrapper>;
}

export default function MyMeasurements({editable=false}) {
  const {hash}=useLocation();
  const section=useRef(null);
  const [open,setOpen]=useState(editable && hash==="#measurements");
  const [saved,setSaved]=useState(null);
  const [attempt,setAttempt]=useState(0);
  const [failed,setFailed]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(()=>{
    const abort=new AbortController();
    API.get(endpoint,{signal:abort.signal}).then(({data})=>{
      if(!data?.cm || !Number.isInteger(data.revision)) throw Error("Unexpected measurement data");
      if(!abort.signal.aborted) setSaved(data);
    }).catch(()=>{if(!abort.signal.aborted) setFailed(true)});
    return ()=>abort.abort();
  },[attempt]);
  const loaded=Boolean(saved);
  useEffect(()=>{
    if(editable && hash==="#measurements" && loaded) section.current?.scrollIntoView({block:"start"});
  },[editable,hash,loaded]);
  function reload() {
    setSaved(null);setFailed(false);setAttempt(n=>n+1);setMessage("");
  }
  const count=saved?Object.keys(saved.cm).length:0;
  const hasData=Boolean(count || saved?.weightKg || saved?.size || saved?.fit);
  const label=hasData?"Edit measurements":"Add measurements";
  return <section className="body-card" id="measurements" aria-label="My measurements" ref={section}>
    <div className="body-heading">
      <div>
        <h2><Ruler size={21}/> My Measurements</h2>
        <p><LockKeyhole size={13}/> Private to you</p>
      </div>
      {saved && (editable ? !open && <button type="button" onClick={()=>{setOpen(true);setMessage("")}}><Pencil size={15}/>{label}</button>
        : <Link to="/creator/settings#measurements"><Pencil size={15}/>{label}</Link>)}
    </div>
    {failed?<p role="alert">Could not load measurements. <button type="button" onClick={reload}>Retry</button></p>:
      !saved?<p role="status">Loading measurements...</p>:<>
        <div className="body-progress">
          <span>{count} of {measures.length} measurements saved</span>
          <progress value={count} max={measures.length} aria-label="Measurements saved"/>
          {hasData && <span>Updated {new Date(saved.updatedAt).toLocaleDateString(undefined,{dateStyle:"medium"})}</span>}
        </div>
        {message && <p role="status">{message}</p>}
        {open && editable ? <Editor saved={saved} reload={reload} onClose={()=>setOpen(false)}
          onSave={data=>{setSaved(data);setMessage("Measurements saved.");setOpen(false)}}/> :
          hasData ? <details><summary><ChevronDown size={16}/> Show saved values</summary><MeasurementSummary saved={saved}/></details>
            : <p>Add your body measurements, usual size and preferred fit.</p>}
      </>}
  </section>;
}

export function BookingMeasurements({designerId,name,value,change,disabled}) {
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const request=useRef(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  function start(saved) {
    setError("");
    change({designerId,editing:true,cm:saved.cm,unit:saved.unit,size:saved.size,fit:saved.fit,weightKg:null});
  }
  async function load() {
    const controller=new AbortController();
    request.current=controller;
    setLoading(true);
    setError("");
    change({designerId,loading:true});
    try {
      const {data}=await API.get(endpoint,{signal:controller.signal});
      if(!controller.signal.aborted) start(data);
    } catch {
      if(!controller.signal.aborted){
        setError("Could not load your saved values. Try again or enter them manually.");
        change(null);
      }
    } finally {setLoading(false)}
  }
  return <section className="body-card" aria-label="Booking measurements">
    <h2>Body measurements (optional)</h2>
    <fieldset disabled={disabled || loading}>
      {!value && <>
        <p>Attach a copy for {name} or continue without measurements.</p>
        <div className="body-buttons">
          <button type="button" onClick={load}>Use My Measurements</button>
          <button type="button" onClick={()=>start({cm:{},unit:"cm",size:null,fit:null})}>Enter manually</button>
        </div>
      </>}
      {loading && <p role="status">Loading measurements...</p>}
      {error && <p role="alert">{error}</p>}
      {value?.editing && <>
        <p>Clear any field to leave it out. Weight starts blank. Edits here only affect this booking.</p>
        <Editor booking saved={value} onSave={data=>change({...data,designerId})} onClose={()=>change(value.previous??null)}/>
      </>}
      {value && !value.editing && !value.loading && <>
        <MeasurementSummary saved={value}/>
        <p>{value.share?"Attached for "+name+".":"Review what "+name+" will see."} Only this copy will be shared after payment.</p>
        <div className="body-buttons">
          {!value.share && <button className="body-primary" type="button" onClick={()=>change({...value,share:true})}>
            Share with {name} after payment</button>}
          <button type="button" onClick={()=>change({...value,share:false,editing:true,previous:value})}>Edit</button>
          <button type="button" onClick={()=>change(null)}>Remove</button>
        </div>
      </>}
    </fieldset>
  </section>;
}

export function CheckoutMeasurements({value}) {
  if(!value) return null;
  return <details className="body-card">
    <summary>Measurements shared after payment</summary>
    <MeasurementSummary saved={value}/>
    <p>Cancel this draft and start a new booking to change these values.</p>
  </details>;
}
