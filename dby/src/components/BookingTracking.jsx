import {useCallback,useEffect,useRef,useState} from "react";
import {Package,RefreshCw} from "lucide-react";
import API from "../api/axios";

import { manufacturingSteps, trackingLabels as labels } from "./bookingProgress";
const snapshot={progress:"In progress",accepted:"Accepted",review_prototype:"Prototype review",
  final_production:"Final production",review_final:"Final review",review:"Final review",
  completed:"Project completed",delivered:"Delivered"};
const commands={
  manufacturing_accepted:"Accept manufacturing",declined:"Decline request",shipped:"Mark as shipped",
  shipment_update:"Update shipment details",making:"Start manufacturing",quality_check:"Start quality check",
  packing:"Start packing",note:"Post update",
};
const field="block w-full min-w-0 rounded-md border border-line bg-surface p-3 text-base text-ink";
const button="min-h-11 rounded-md bg-action px-4 text-sm font-semibold text-on-action disabled:opacity-50";
const date=new Intl.DateTimeFormat(undefined,{dateStyle:"medium",timeStyle:"short"});

export default function BookingTracking({booking,role,setBooking}) {
  if (booking.scheduled_at || booking.needs_appointment || ["pending","awaiting_payment","funded","requested","rejected"].includes(booking.status)) return null;
  return <Activity key={booking.id} id={booking.id} setBooking={setBooking} status={booking.status} designer={role==="designer"}/>;
}

function Activity({id,status,designer,setBooking}) {
  const path="/p2p-bookings/"+id+"/tracking";
  const [data,setData]=useState(null);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const [selection,setSelection]=useState("");
  const [expanded,setExpanded]=useState(false);
  const [confirm,setConfirm]=useState(null);
  const sequence=useRef(0);
  const refresh=useCallback(async()=>{
    const token=++sequence.current;
    try {
      const response=await API.get(path);
      if(token===sequence.current){
        setData(response.data.data);
        setError(old=>old.startsWith("Could not refresh")?"":old);
      }
    } catch {
      if(token===sequence.current)setError("Could not refresh tracking. Try again.");
    }
  },[path]);
  useEffect(()=>{
    if(saving)return;
    refresh();
    const poll=setInterval(()=>{if(!document.hidden)refresh();},60000);
    return ()=>{clearInterval(poll);sequence.current++;};
  },[refresh,status,saving]);
  const events=data?.events || [];
  const actions=data?.actions || [];
  const kind=actions.includes(selection)?selection:actions[0];
  const shipping=["shipped","shipment_update"].includes(kind);
  const stage=events.findLast(e=>!["note","shipment_update"].includes(e.kind))?.kind;
  useEffect(()=>{
    if(stage) setBooking?.(current=>current?.id===id && current.tracking_stage!==stage
      ? {...current,tracking_stage:stage} : current);
  },[id,stage,setBooking]);
  const step=manufacturingSteps.findIndex(([key])=>key===stage);
  const creatorAction={
    manufacturing_requested:["Request manufacturing","Ask the designer to make the finished design. Agree on costs and timing separately. This request does not place a paid order."],
    withdrawn:["Withdraw request","This withdraws the manufacturing request only. Your completed design stays available."],
    received:["Confirm receipt","Confirm only after the package arrives. This does not change your payment."],
  }[kind];
  const shipment=events.findLast(e=>e.tracking_number);
  const received=events.some(e=>e.kind==="received");
  async function send(event){
    event.preventDefault();
    if(saving || (!designer && confirm!==data.version))return;
    const form=event.currentTarget;
    const values=Object.fromEntries(new FormData(form));
    setSaving(true);
    setError("");
    try {
      const response=await API.post(designer?path:path+"/creator",{...values,kind,version:data.version});
      setData(response.data.data);
      form.reset();
      setSelection("");
    } catch(err) {
      setError(err.response?.data?.message || "Could not verify the update. Check the latest activity before retrying.");
    } finally {
      setConfirm(null);
      setSaving(false);
    }
  }
  if(data && !events.length && !actions.length && !error)return null;
  return <section aria-label="Booking tracking" className="mb-7 min-w-0 space-y-4 rounded-lg border border-line bg-surface p-4 text-ink sm:p-5">
    <div className="flex items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Package size={20}/>Project & delivery</h2>
      <button type="button" className="flex min-h-11 items-center gap-2 text-xs font-semibold text-action"
        disabled={saving} onClick={()=>{setError("");refresh();}}><RefreshCw size={14}/>Refresh</button>
    </div>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {!data && !error && <p role="status">Loading activity…</p>}
    {stage && labels[stage] && <div className="text-sm" aria-live="polite">
      <span className="font-semibold text-action">{labels[stage]}</span>
      {stage==="manufacturing_requested" && <p className="mt-1 text-muted">{designer?
        "Review the request with the creator and agree on cost and timing before accepting.":
        "Waiting for your designer to accept or decline."}</p>}
    </div>}
    {step>=0 && <ol aria-label="Manufacturing progress" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
      {manufacturingSteps.map(([key,title],i)=><li key={key} aria-current={step===i?"step":undefined}
        className={"rounded-md border p-2 text-xs "+(i===step?"border-action bg-subtle text-action":"border-line text-muted")}>
        <span className="block font-semibold">{i<step || step===manufacturingSteps.length-1 ? "✓ Done" : i===step ? "Current" : "Upcoming"}</span>
        <span className="mt-1 block text-ink">{title}</span>
      </li>)}
    </ol>}
    {shipment && <div className="space-y-1 rounded-md bg-subtle p-3 text-sm [overflow-wrap:anywhere]">
      <strong>{received?"Receipt confirmed":"Shipment reported by designer"}</strong>
      <p>{shipment.carrier} · <span className="select-all font-mono">{shipment.tracking_number}</span></p>
      {!received && <p className="text-xs text-muted">Use this number on the carrier’s website for transit updates.</p>}
    </div>}
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]">
      <div className="min-w-0">
        <ol className="ml-1 border-l border-line pl-5">
          {events.slice(expanded?0:-3).reverse().map((event,i)=><li key={event.id} className="relative pb-3 last:pb-0">
            <span className={"absolute -left-[25px] top-1.5 size-2 rounded-full "+(i===0?"bg-action":"bg-muted")}/>
            <p className="text-sm font-semibold">{labels[event.kind] || snapshot[event.kind.slice(9)] || "Booking updated"}</p>
            <p className="text-xs text-muted">{event.kind.startsWith("snapshot_")?"Existing stage · ":event.actor==="designer"?"Designer · ":""}
              <time dateTime={event.created_at}>{date.format(new Date(event.created_at))}</time></p>
            {event.note && <p className="mt-1 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{event.note}</p>}
          </li>)}
        </ol>
        {events.length>3 && <button type="button" aria-expanded={expanded} className="min-h-11 text-sm font-semibold text-action"
          onClick={()=>setExpanded(!expanded)}>{expanded?"Show latest":"Show all "+events.length+" updates"}</button>}
      </div>
      {designer && kind && <form onSubmit={send} className="min-w-0 space-y-3">
        <label className="block text-xs font-semibold">Share an update
          <select name="kind" value={kind} onChange={e=>setSelection(e.target.value)} className={field}>
            {actions.map(action=><option key={action} value={action}>{commands[action] || labels[action]}</option>)}
          </select>
        </label>
        {shipping && <>
          <input className={field} name="carrier" aria-label="Carrier" maxLength={80} placeholder="Carrier" required/>
          <input className={field} name="tracking_number" aria-label="Tracking number" maxLength={100} placeholder="Tracking number" required/>
        </>}
        <textarea name="note" rows={2} required={kind==="note"} maxLength={500} className={field}
          aria-label="Update for creator" placeholder={kind==="note"?"What’s happening with this project?":"Optional note for the creator"}/>
        <p className="text-xs text-muted">{["completed","delivered"].includes(status) ? "Updates are shared with the creator. Manufacturing payments are not collected here." : "Use the existing submission controls for prototypes and final files."}</p>
        <button className={button+" w-full"} disabled={saving}>{saving?"Posting…":commands[kind] || "Post update"}</button>
      </form>}
      {!designer && creatorAction && <form onSubmit={send} className="min-w-0 space-y-2">
        <p className="text-sm">{creatorAction[1]}</p>
        {confirm===data.version ? <>
          {kind==="manufacturing_requested" && <textarea name="note" className={field} rows={3} maxLength={500}
            placeholder="Optional details such as quantity or preferred material" aria-label="Manufacturing details"/>}
          <div className="flex flex-wrap gap-3">
            <button disabled={saving} type="submit" className={button}>{kind==="received"?"Yes, I received it":kind==="withdrawn"?"Yes, withdraw":"Send request"}</button>
            <button type="button" disabled={saving} onClick={()=>setConfirm(null)}>Cancel</button>
          </div>
        </> : <button key="start" type="button" className={button} onClick={()=>setConfirm(data.version)}>{creatorAction[0]}</button>}
      </form>}
    </div>
  </section>;
}
