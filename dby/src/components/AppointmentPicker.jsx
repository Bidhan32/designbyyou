import { useEffect, useId, useState } from "react";
import API from "../api/axios";

function dateKey(date) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
const timeLabel = new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit",timeZoneName:"short"});
const shortTime = new Intl.DateTimeFormat(undefined,{hour:"numeric", minute:"2-digit"});
const button = "min-h-11 min-w-0 rounded-md border border-line text-sm disabled:opacity-35 disabled:cursor-not-allowed enabled:hover:border-action aria-pressed:bg-ink aria-pressed:text-surface";

export default function AppointmentPicker({designerId,value,onChange,onExtend,deadline,disabled,revision,saving,saveError,paid=false}) {
  const group = useId();
  const [editing,setEditing] = useState(false);
  const selected = value && value !== "none" && Number.isFinite(Date.parse(value)) ? new Date(value) : null;
  const initial = selected && +selected > Date.now() ? selected : new Date();
  const [month,setMonth] = useState(()=>new Date(initial.getFullYear(),initial.getMonth(),1));
  const [day,setDay] = useState(()=>selected ? dateKey(selected) : "");
  const projectOnly = value === "none";
  const [result,setResult] = useState(null);
  const [retry,setRetry] = useState(0);
  // The designer's working day may fall on a different date in the creator's time zone.
  const first = dateKey(new Date(month.getFullYear(),month.getMonth(),-1));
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
  const open = s=>s.available && Date.parse(s.start)>Date.now();
  const available = s=>open(s) && Date.parse(s.start)+1800000<=limit;
  const byDay = new Map();
  for (const slot of slots || []) {
    const key=dateKey(new Date(slot.start));
    if (!byDay.has(key)) byDay.set(key,[]);
    byDay.get(key).push(slot);
  }
  const shift = n=>{setDay("");setMonth(new Date(month.getFullYear(),month.getMonth()+n,1));};
  const daysInMonth=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
  const daySlots=byDay.get(day)||[];
  const later=daySlots.filter(s=>open(s)&&!available(s));
  const extensions=new Map();
  for (const slot of later) {
    const finish=dateKey(new Date(Date.parse(slot.start)+1800000));
    if (!extensions.has(finish)) extensions.set(finish,[]);
    extensions.get(finish).push(slot);
  }
  const unavailable = selected && (+selected <= Date.now() || +selected + 1800000 > limit ||
    (slots && dateKey(selected).slice(0,7) === dateKey(month).slice(0,7) && !slots.some(s => Date.parse(s.start) === +selected && available(s))));
  const expanded = !selected || editing || unavailable || saveError || (result?.query === query && result.error);
  const choose = start => { setEditing(false); onChange(start); };
  const timeGrid = "grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-1.5";
  return <fieldset disabled={disabled || saving} className="min-w-0 space-y-2 rounded-xl border border-line px-2 py-2 sm:p-3">
    <legend className="px-1 text-sm font-semibold">Booking type</legend>
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-1.5">
      {[["none", "Project Only", paid?"No appointment":"No appointment or booking fee"], ["", "Designer Appointment", paid?"30 minutes":"30 minutes · $5 booking fee"]].map(([mode, label, hint]) => {
        const checked = mode === "none" ? projectOnly : !projectOnly;
        return <label key={label} className={`flex min-w-0 cursor-pointer items-start gap-1.5 [overflow-wrap:anywhere] rounded-lg border p-2 text-xs font-semibold sm:text-sm ${checked ? "border-action bg-subtle" : "border-line"}`}>
          <input type="radio" name={group} aria-label={label} className="mt-0.5 shrink-0 accent-current" checked={checked}
            onChange={() => {setDay("");choose(mode);}} />
          <span>{label}<small className="mt-1 block text-xs font-normal text-muted">{hint}</small></span>
        </label>;
      })}
    </div>
    {saving && <p role="status">Saving preference...</p>}
    {saveError && <p role="alert">{saveError}</p>}
    {selected && <div className="flex flex-wrap items-center justify-between gap-x-2 rounded-lg bg-subtle px-2 text-sm">
      <span className="py-2 font-medium">{selected.toLocaleDateString(undefined,{dateStyle:"medium"})} · {timeLabel.format(selected)}</span>
      {!disabled && <div className="flex gap-3">
        <button type="button" className="min-h-11 font-semibold text-action" aria-expanded={Boolean(expanded)}
          onClick={()=>{setDay(dateKey(selected));setMonth(new Date(selected.getFullYear(),selected.getMonth(),1));setEditing(!editing);}}>
          {editing ? "Done" : "Change time"}
        </button>
        <button type="button" className="min-h-11 underline" onClick={()=>choose("")}>Clear</button>
      </div>}
    </div>}
    {unavailable &&
      <p role="alert" className="text-sm text-action">This time is unavailable. Choose another time or Project Only.</p>}
    {!projectOnly && (!designerId ? <p>Select a designer to see available times.</p> : <div hidden={!expanded} className="space-y-2">
      <div className="flex items-center justify-between"><button type="button" className={button+" min-w-11 px-2"} aria-label="Previous month"
        disabled={dateKey(month).slice(0,7)<=dateKey(new Date()).slice(0,7)} onClick={()=>shift(-1)}>‹</button>
        <strong>{month.toLocaleDateString(undefined,{month:"long",year:"numeric"})}</strong>
        <button type="button" className={button+" min-w-11 px-2"} aria-label="Next month" onClick={()=>shift(1)}>›</button></div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {["Su","Mo","Tu","We","Th","Fr","Sa"].map(d=><small key={d}>{d}</small>)}
        {Array.from({length:daysInMonth},(_,i)=>{
          const date=new Date(month.getFullYear(),month.getMonth(),i+1), key=dateKey(date);
          const times=byDay.get(key)||[];
          const free=times.some(open);
          const fits=times.some(available);
          const reason=!slots?"Loading":key<dateKey(new Date())?"Past date":!times.length?"Designer is off":!free?"No open times":!fits?"After project deadline":"Available";
          return <button type="button" key={key} title={reason} className={button+(fits?" border-action font-semibold":free?" border-dashed border-action":"")} style={i===0?{gridColumnStart:month.getDay()+1}:undefined}
            aria-label={date.toLocaleDateString(undefined,{dateStyle:"full"})} aria-pressed={day===key}
            disabled={!free} onClick={()=>{ if (selected && dateKey(selected)!==key) onChange(""); setDay(key); }}>{i+1}</button>;
        })}
      </div>
      {result?.query===query && result.error ? <p role="alert">Availability could not be loaded. <button type="button" className="underline" onClick={()=>setRetry(x=>x+1)}>Retry</button></p>
        : !slots ? <p role="status">Loading availability…</p> : <p className="text-xs text-muted">Times in {Intl.DateTimeFormat().resolvedOptions().timeZone}. Dashed dates need a later deadline.</p>}
      {day && (!onExtend || !later.length || daySlots.some(available)) && <div className={timeGrid}>{daySlots.map(s=><button type="button" key={s.start}
        className={button+" px-1"} disabled={!available(s)} aria-pressed={Boolean(selected && +selected===Date.parse(s.start))} onClick={()=>choose(s.start)}>{shortTime.format(new Date(s.start))}</button>)}</div>}
      {later.length>0 && <div className="space-y-2 rounded-lg bg-subtle p-3 text-sm">
        <p>These open times finish after your project deadline. {!onExtend && "Choose an earlier time."}</p>
        {onExtend && Array.from(extensions,([finish,times])=>{
          const label=new Date(finish+"T12:00:00").toLocaleDateString(undefined,{dateStyle:"medium"});
          return <div key={finish}>
            <p className="mb-2 font-medium">Selecting a time below extends your deadline to the end of {label}.</p>
            <div className={timeGrid}>{times.map(slot=>
              <button type="button" key={slot.start} className={button+" px-1"}
                aria-label={"Extend deadline to "+label+" and select "+timeLabel.format(new Date(slot.start))}
                onClick={()=>{setEditing(false);onExtend(slot.start,finish);}}>{shortTime.format(new Date(slot.start))}</button>
            )}</div>
          </div>;
        })}
      </div>}
    </div>)}
  </fieldset>;
}
