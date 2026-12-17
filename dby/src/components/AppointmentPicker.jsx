import { useEffect, useId, useState } from "react";
import API from "../api/axios";

function dateKey(date) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
const timeLabel = new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit",timeZoneName:"short"});
const button = "min-h-11 min-w-0 rounded-md border border-line text-sm disabled:opacity-35 disabled:cursor-not-allowed aria-pressed:bg-ink aria-pressed:text-surface";

export default function AppointmentPicker({designerId,value,onChange,deadline,disabled,revision,saving,saveError}) {
  const group = useId();
  const selected = value && value !== "none" && Number.isFinite(Date.parse(value)) ? new Date(value) : null;
  const initial = selected && +selected > Date.now() ? selected : new Date();
  const [month,setMonth] = useState(()=>new Date(initial.getFullYear(),initial.getMonth(),1));
  const [day,setDay] = useState(()=>selected ? dateKey(selected) : "");
  const projectOnly = value === "none";
  const [result,setResult] = useState(null);
  const [retry,setRetry] = useState(0);
  const first = dateKey(new Date(month.getFullYear(),month.getMonth(),0));
  const query = [designerId,first,retry,revision].join("/");
  useEffect(()=>{
    if (!designerId || disabled || projectOnly) return;
    const controller = new AbortController();
    API.get("/p2p-bookings/designers/"+designerId+"/appointments",{params:{first},signal:controller.signal})
      .then(({data})=>{if (!controller.signal.aborted) setResult({query,slots:data.slots});})
      .catch(()=>{if (!controller.signal.aborted) setResult({query,error:true});});
    return ()=>controller.abort();
  },[query,designerId,first,disabled,projectOnly]);
  const slots = result?.query===query ? result.slots : null;
  const limit = deadline ? Date.parse(deadline.length === 10 ? deadline+"T23:59:59.999" : deadline) : Infinity;
  const available = s=>s.available && Date.parse(s.start)>Date.now() && Date.parse(s.start)+1800000<=limit;
  const byDay = new Map();
  for (const slot of slots || []) {
    const key=dateKey(new Date(slot.start));
    if (!byDay.has(key)) byDay.set(key,[]);
    byDay.get(key).push(slot);
  }
  const shift = n=>{setDay("");setMonth(new Date(month.getFullYear(),month.getMonth()+n,1));};
  const daysInMonth=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
  return <fieldset disabled={disabled || saving} className="space-y-3 rounded-md border border-line px-1.5 py-3 sm:p-4">
    <legend className="px-1 text-sm font-semibold">Booking type</legend>
    <div className="grid gap-2 sm:grid-cols-2">
      {[["none", "Project Only", "No appointment"], ["", "Designer Appointment", "30 minutes"]].map(([mode, label, hint]) => {
        const checked = mode === "none" ? projectOnly : !projectOnly;
        return <label key={label} className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm sm:p-3 ${checked ? "border-action bg-subtle" : "border-line"}`}>
          <input type="radio" name={group} aria-label={label} className="mt-1" checked={checked}
            onChange={() => {setDay("");onChange(mode);}} />
          <span>{label}<small className="block text-muted">{hint}</small></span>
        </label>;
      })}
    </div>
    {saving && <p role="status">Saving preference...</p>}
    {saveError && <p role="alert">{saveError}</p>}
    {selected && <p className="text-sm">Selected: {selected.toLocaleDateString(undefined,{dateStyle:"medium"})} {timeLabel.format(selected)}
      {!disabled && <button type="button" className="ml-2 underline" onClick={()=>onChange("")}>Clear</button>}</p>}
    {selected && (+selected <= Date.now() || +selected + 1800000 > limit ||
      (slots && dateKey(selected).slice(0,7) === dateKey(month).slice(0,7) && !slots.some(s => Date.parse(s.start) === +selected && available(s)))) &&
      <p role="alert" className="text-sm text-action">This time is unavailable. Choose another time or Project Only.</p>}
    {!projectOnly && (!designerId ? <p>Select a designer to see available times.</p> : <>
      <div className="flex items-center justify-between"><button type="button" className={button+" min-w-11 px-2"} aria-label="Previous month"
        disabled={dateKey(month).slice(0,7)<=dateKey(new Date()).slice(0,7)} onClick={()=>shift(-1)}>‹</button>
        <strong>{month.toLocaleDateString(undefined,{month:"long",year:"numeric"})}</strong>
        <button type="button" className={button+" min-w-11 px-2"} aria-label="Next month" onClick={()=>shift(1)}>›</button></div>
      <div className="grid grid-cols-7 gap-x-0.5 gap-y-1 sm:gap-1 text-center">
        {["Su","Mo","Tu","We","Th","Fr","Sa"].map(d=><small key={d}>{d}</small>)}
        {Array.from({length:daysInMonth},(_,i)=>{
          const date=new Date(month.getFullYear(),month.getMonth(),i+1), key=dateKey(date);
          return <button type="button" key={key} className={button} style={i===0?{gridColumnStart:month.getDay()+1}:undefined}
            aria-label={date.toLocaleDateString(undefined,{dateStyle:"full"})} aria-pressed={day===key}
            disabled={!byDay.get(key)?.some(available)} onClick={()=>{ if (selected && dateKey(selected)!==key) onChange(""); setDay(key); }}>{i+1}</button>;
        })}
      </div>
      {result?.query===query && result.error ? <p role="alert">Availability could not be loaded. <button type="button" className="underline" onClick={()=>setRetry(x=>x+1)}>Retry</button></p>
        : !slots ? <p role="status">Loading availability…</p> : <p className="text-sm text-muted">Times shown in {Intl.DateTimeFormat().resolvedOptions().timeZone}. Select an available day to see times.</p>}
      {day && <div className="flex flex-wrap gap-2">{byDay.get(day)?.map(s=><button type="button" key={s.start}
        className={button+" px-3"} disabled={!available(s)} aria-pressed={Boolean(selected && +selected===Date.parse(s.start))} onClick={()=>onChange(s.start)}>{timeLabel.format(new Date(s.start))}</button>)}</div>}
    </>)}
  </fieldset>;
}
