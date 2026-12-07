import { useEffect, useState } from "react";
import API from "../api/axios";

function dateKey(date) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
const timeLabel = new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit",timeZoneName:"short"});
const button = "min-h-10 rounded-md border border-line px-2 text-sm disabled:opacity-35 disabled:cursor-not-allowed aria-pressed:bg-ink aria-pressed:text-surface";

export default function AppointmentPicker({designerId,value,onChange,deadline,disabled,revision}) {
  const [month,setMonth] = useState(()=>new Date(new Date().getFullYear(),new Date().getMonth(),1));
  const [day,setDay] = useState("");
  const [result,setResult] = useState(null);
  const [retry,setRetry] = useState(0);
  const first = dateKey(new Date(month.getFullYear(),month.getMonth(),0));
  const query = [designerId,first,retry,revision].join("/");
  useEffect(()=>{
    if (!designerId || disabled) return;
    const controller = new AbortController();
    API.get("/p2p-bookings/designers/"+designerId+"/appointments",{params:{first},signal:controller.signal})
      .then(({data})=>{if (!controller.signal.aborted) setResult({query,slots:data.slots});})
      .catch(()=>{if (!controller.signal.aborted) setResult({query,error:true});});
    return ()=>controller.abort();
  },[query,designerId,first,disabled]);
  const slots = result?.query===query ? result.slots : null;
  const limit = deadline ? new Date(deadline+"T23:59:59.999").getTime() : Infinity;
  const available = s=>s.available && Date.parse(s.start)>Date.now() && Date.parse(s.start)+1800000<=limit;
  const byDay = new Map();
  for (const slot of slots || []) {
    const key=dateKey(new Date(slot.start));
    if (!byDay.has(key)) byDay.set(key,[]);
    byDay.get(key).push(slot);
  }
  const shift = n=>{setDay("");setMonth(new Date(month.getFullYear(),month.getMonth()+n,1));};
  const daysInMonth=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
  return <fieldset disabled={disabled} className="space-y-3 rounded-md border border-line p-4">
    <legend className="px-1 text-sm font-semibold">Designer appointment · 30 minutes</legend>
    {!disabled && designerId && <label className="block text-sm"><input type="checkbox" checked={value==="none"} onChange={e=>onChange(e.target.checked?"none":"")}/> Project only · no appointment needed</label>}
    {value && value!=="none" && <p className="text-sm">Selected: {new Date(value).toLocaleDateString()} · {timeLabel.format(new Date(value))}
      {!disabled && <button type="button" className="ml-2 underline" onClick={()=>onChange("")}>Clear</button>}</p>}
    {!disabled && value!=="none" && (!designerId ? <p>Select a designer to see available times.</p> : <>
      <div className="flex items-center justify-between"><button type="button" className={button} aria-label="Previous month"
        disabled={dateKey(month).slice(0,7)<=dateKey(new Date()).slice(0,7)} onClick={()=>shift(-1)}>‹</button>
        <strong>{month.toLocaleDateString(undefined,{month:"long",year:"numeric"})}</strong>
        <button type="button" className={button} aria-label="Next month" onClick={()=>shift(1)}>›</button></div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {["Su","Mo","Tu","We","Th","Fr","Sa"].map(d=><small key={d}>{d}</small>)}
        {Array.from({length:daysInMonth},(_,i)=>{
          const date=new Date(month.getFullYear(),month.getMonth(),i+1), key=dateKey(date);
          return <button type="button" key={key} className={button} style={i===0?{gridColumnStart:month.getDay()+1}:undefined}
            aria-label={date.toLocaleDateString(undefined,{dateStyle:"full"})} aria-pressed={day===key}
            disabled={!byDay.get(key)?.some(available)} onClick={()=>setDay(key)}>{i+1}</button>;
        })}
      </div>
      {result?.query===query && result.error ? <p role="alert">Availability could not be loaded. <button type="button" className="underline" onClick={()=>setRetry(x=>x+1)}>Retry</button></p>
        : !slots ? <p role="status">Loading availability…</p> : <p className="text-sm text-muted">Times shown in {Intl.DateTimeFormat().resolvedOptions().timeZone}. Select an available day to see times.</p>}
      {day && <div className="flex flex-wrap gap-2">{byDay.get(day)?.map(s=><button type="button" key={s.start}
        className={button} disabled={!available(s)} aria-pressed={value===s.start} onClick={()=>onChange(s.start)}>{timeLabel.format(new Date(s.start))}</button>)}</div>}
    </>)}
  </fieldset>;
}
