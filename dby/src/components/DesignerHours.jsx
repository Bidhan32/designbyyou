import { useEffect, useState } from "react";
import API from "../api/axios";

export default function DesignerHours() {
  const [hours,setHours]=useState(null), [off,setOff]=useState(""), [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false), [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    API.get("/p2p-bookings/my-hours",{signal:controller.signal}).then(({data})=>{if (!controller.signal.aborted) setHours(data);})
      .catch(()=>{if (!controller.signal.aborted) setMessage("Could not load working hours.");});
    return ()=>controller.abort();
  },[retry]);
  function change(field,value) {setHours(h=>({...h,[field]:value}));setMessage("");}
  async function save(e) {
    e.preventDefault();setBusy(true);setMessage("");
    try {await API.put("/p2p-bookings/my-hours",hours);setMessage("Availability saved.");}
    catch(err){setMessage(err.response?.data?.message || "Could not save availability.");}
    finally {setBusy(false);}
  }
  const input="rounded-md border border-line bg-canvas p-2";
  return <details className="my-4 rounded-md border border-line bg-surface p-4">
    <summary className="cursor-pointer font-semibold">Manage appointment availability</summary>
    {hours && <form onSubmit={save}><fieldset disabled={busy} className="mt-4 space-y-4">
      <label className="block">Time zone <input required className={input} list="designer-timezones" value={hours.timezone} onChange={e=>change("timezone",e.target.value)}/></label>
      <datalist id="designer-timezones">{(Intl.supportedValuesOf?.("timeZone") || []).map(z=><option key={z} value={z}/>)}</datalist>
      <div className="flex flex-wrap gap-3">{["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map((day,i)=><label key={day}>
        <input type="checkbox" checked={hours.weekdays.includes(i+1)} onChange={e=>change("weekdays",e.target.checked?[...hours.weekdays,i+1]:hours.weekdays.filter(d=>d!==i+1))}/> {day}</label>)}</div>
      <div className="flex flex-wrap gap-3">{[["opens","Start"],["closes","End"]].map(([key,label])=><label key={key}>{label} <input required className={input} type="time" value={hours[key]} onChange={e=>change(key,e.target.value)}/></label>)}</div>
      <div><label>Day off <input type="date" className={input} value={off} onChange={e=>setOff(e.target.value)}/></label>
        <button type="button" disabled={!off} className="ml-2 underline" onClick={()=>{change("days_off",[...new Set([...hours.days_off,off])].sort());setOff("");}}>Add date</button></div>
      {hours.days_off.map(d=><button key={d} type="button" className={input} aria-label={"Remove day off "+d} onClick={()=>change("days_off",hours.days_off.filter(v=>v!==d))}>{d} ×</button>)}
      <button className="block rounded-md bg-ink px-4 py-2 text-surface">{busy?"Saving…":"Save availability"}</button>
    </fieldset></form>}
    {message && <p role="status">{message} {!hours && <button onClick={()=>{setMessage("");setRetry(x=>x+1);}}>Retry</button>}</p>}
  </details>;
}
