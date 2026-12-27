import TrackingPhoto,{preparePhoto} from "./TrackingPhoto";
import {useCallback,useEffect,useRef,useState} from "react";
import {Package,RefreshCw} from "lucide-react";
import API from "../api/axios";

import { manufacturingSteps, trackingLabels as labels } from "./bookingProgress";
const snapshot={progress:"In progress",accepted:"Accepted",review_prototype:"Prototype review",
  final_production:"Final production",review_final:"Final review",review:"Final review",
  completed:"Project completed",delivered:"Delivered"};
const commands={
  manufacturing_accepted:"Accept manufacturing",declined:"Decline request",manufactured:"Mark manufacturing complete",
  making:"Start manufacturing",quality_check:"Start quality check",delay:"Report a delay",note:"Post update",
};
const field="block w-full min-w-0 rounded-md border border-line bg-surface p-3 text-base text-ink";
const button="min-h-11 rounded-md bg-action px-4 text-sm font-semibold text-on-action disabled:opacity-50";
const date=new Intl.DateTimeFormat(undefined,{dateStyle:"medium",timeStyle:"short"});

export default function BookingTracking({booking,role,setBooking}) {
  if (booking.scheduled_at || booking.needs_appointment || ["pending","awaiting_payment","funded","requested","rejected"].includes(booking.status)) return null;
  return <Activity key={booking.id} id={booking.id} setBooking={setBooking} status={booking.status} designer={role==="designer"}/>;
}

export function Activity({id,status,designer,setBooking,admin=false,onUpdated}) {
  const path=admin?"/superadmin/projects/"+id:"/p2p-bookings/"+id+"/tracking";
  const [data,setData]=useState(null);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const [selection,setSelection]=useState("");
  const [expanded,setExpanded]=useState(admin);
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
    const pending=sequence;
    const onReview=event=>{if(event.detail===id)refresh();};
    window.addEventListener("dby:pack-reviewed",onReview);
    const poll=setInterval(()=>{if(!document.hidden)refresh();},60000);
    return ()=>{window.removeEventListener("dby:pack-reviewed",onReview);clearInterval(poll);pending.current++;};
  },[refresh,status,saving,id]);
  const events=data?.events || [];
  const actions=data?.actions || [];
  const kind=actions.includes(selection)?selection:actions[0];

  const stage=events.findLast(e=>e.is_stage)?.kind;
  useEffect(()=>{
    if(stage) setBooking?.(current=>current?.id===id && current.tracking_stage!==stage
      ? {...current,tracking_stage:stage} : current);
  },[id,stage,setBooking]);
  const step=manufacturingSteps.findIndex(([key])=>key===stage);
  const creatorAction={
    manufacturing_requested:["Request manufacturing","Manufacturing is included in your booking. Request it here at no extra charge."],
    withdrawn:["Withdraw request","This withdraws the manufacturing request only. Your completed design stays available."],
  }[kind];
  const reported=events.findLast(e=>["delay","resolved"].includes(e.kind))?.kind==="delay";
  async function send(event){
    event.preventDefault();
    if(saving)return;
    const form=event.currentTarget;
    const values=Object.fromEntries(new FormData(form));
    const action=values.kind || kind;
    if(!admin && !designer && !["reply","delay"].includes(action) && confirm!==data.version)return;
    setSaving(true);
    setError("");
    try {
      if(values.photo?.size) {
        try { values.photo=await preparePhoto(values.photo); }
        catch {setError("Choose a readable JPEG, PNG or WebP photo.");return;}
      } else delete values.photo;
      const response=await API.post(admin?path+"/follow-up":designer?path:path+"/creator",
        {...values,kind:action,version:data.version,packRevision:data.packReview?.revision});
      if(admin)onUpdated?.();
      else setData(response.data.data);
      form.reset();
      setSelection("");
    } catch(err) {
      setError(err.response?.data?.message || "Could not verify the update. Check the latest activity before retrying.");
    } finally {
      setConfirm(null);
      setSaving(false);
    }
  }
  if(data && !data.pendingPack && !events.length && !actions.length && !error)return null;
  return <section aria-label="Booking tracking" className="mb-7 min-w-0 space-y-4 rounded-lg border border-line bg-surface p-4 text-ink sm:p-5">
    <div className="flex items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Package size={20}/>Project tracking</h2>
      <button type="button" className="flex min-h-11 items-center gap-2 text-xs font-semibold text-action"
        disabled={saving} onClick={()=>{setError("");refresh();}}><RefreshCw size={14}/>Refresh</button>
    </div>
    {data?.pendingPack&&<p className="text-sm">Manufacturing requires designer review and creator approval of technical pack revision {data.packReview.revision}. Open the attached pack to review it.</p>}
    {data?.packReview?.action==="approve"&&<p className="text-sm">Approved technical pack · revision {data.packReview.revision}</p>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {!data && !error && <p role="status">Loading activity…</p>}
    {stage && labels[stage] && <div className="text-sm" aria-live="polite">
      <span className="font-semibold text-action">{labels[stage]}</span>
      {stage==="manufacturing_requested" && <p className="mt-1 text-muted">{designer?
        "Manufacturing is included in this booking. Confirm the expected completion date with the creator.":
        "Awaiting a designer response."}</p>}
    </div>}
    {step>=0 && <ol aria-label="Manufacturing progress" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
      {manufacturingSteps.map(([key,title],i)=><li key={key} aria-current={step===i?"step":undefined}
        className={"rounded-md border p-2 text-xs "+(i===step?"border-action bg-subtle text-action":"border-line text-muted")}>
        <span className="block font-semibold">{i<step || step===manufacturingSteps.length-1 ? "✓ Done" : i===step ? "Current" : "Upcoming"}</span>
        <span className="mt-1 block text-ink">{title}</span>
      </li>)}
    </ol>}
    {stage==="manufactured" && <p className="text-sm text-muted">The garment is finished. Handover is arranged directly.</p>}
    {data?.dates?.completion && <p className="text-sm">Estimated completion · <strong>{data.dates.completion}</strong></p>}
    {reported && <p role="status" className="rounded-md border border-line bg-subtle p-3 text-sm font-semibold">Delay reported · Awaiting support review</p>}
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]">
      <div className="min-w-0">
        <ol className="ml-1 border-l border-line pl-5">
          {events.slice(expanded?0:-3).reverse().map((event,i)=><li key={event.id} className="relative pb-3 last:pb-0">
            <span className={"absolute -left-[25px] top-1.5 size-2 rounded-full "+(i===0?"bg-action":"bg-muted")}/>
            <p className="text-sm font-semibold">{labels[event.kind] || snapshot[event.kind.slice(9)] || "Booking updated"}</p>
            <p className="text-xs text-muted">{event.kind.startsWith("snapshot_")?"Existing stage · ":event.actor==="designer"?"Designer · ":event.actor==="creator"?"Creator · ":""}
              <time dateTime={event.created_at}>{date.format(new Date(event.created_at))}</time></p>
            {event.estimated_completion && <p className="text-xs text-muted">Expected by {event.estimated_completion}</p>}
            {event.has_photo && <TrackingPhoto path={path+"/photos/"+event.id}/>}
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
        {!["declined","manufactured"].includes(kind) && <label className="block text-xs font-semibold">Estimated completion
          <input className={field} type="date" name="estimated_completion" min={new Date().toISOString().slice(0,10)}/>
        </label>}
        {kind==="manufactured" && <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="size-5 shrink-0" required/>
          I confirm the garment is finished. This closes manufacturing updates.
        </label>}
        <label className="block min-w-0 text-xs font-semibold">Progress photo (optional)
          <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" className="block w-full min-w-0 py-3 text-xs"/>
        </label>
        <textarea name="note" rows={2} required={kind==="delay"} maxLength={500} className={field}
          aria-label="Update for creator" placeholder={kind==="delay"?"Explain the delay":"Optional note for the creator"}/>
        <p className="text-xs text-muted">{["completed","delivered"].includes(status) ? "Manufacturing is included in the original booking payment." : "Use the existing submission controls for prototypes and final files."}</p>
        <button className={button+" w-full"} disabled={saving}>{saving?"Posting…":commands[kind] || "Post update"}</button>
      </form>}
      {admin && data && <form onSubmit={send} className="min-w-0 space-y-2">
        <label className="block text-xs font-semibold">Support action
          <select className={field} name="kind"><option value="admin_note">Post follow-up</option>
            {reported && <option value="resolved">Resolve reported delay</option>}
          </select>
        </label>
        <textarea className={field} name="note" aria-label="Support note" placeholder="Explain the action taken" required maxLength={500}/>
        <p className="text-xs text-muted">Visible to both participants and recorded in Activity.</p>
        <button disabled={saving} className={button}>Save follow-up</button>
      </form>}
      {!designer && !admin && <div className="min-w-0 space-y-4">
      {actions.includes("reply") && <form onSubmit={send} className="space-y-2">
        <select name="kind" aria-label="Response type" className={field}><option value="reply">Reply to designer</option>
          <option value="delay">Report a delay</option></select>
        <textarea name="note" required maxLength={500} className={field} aria-label="Creator response" placeholder="Write a response or explain the delay"/>
        <button className={button} disabled={saving}>Send update</button>
      </form>}
      {creatorAction && <form onSubmit={send} className="min-w-0 space-y-2">
        <p className="text-sm">{creatorAction[1]}</p>
        {confirm===data.version ? <>
          {kind==="manufacturing_requested" && <textarea name="note" className={field} rows={3} maxLength={500}
            placeholder="Optional details such as quantity or preferred material" aria-label="Manufacturing details"/>}
          <div className="flex flex-wrap gap-3">
            <button disabled={saving} type="submit" className={button}>{kind==="withdrawn"?"Yes, withdraw":"Send request"}</button>
            <button type="button" disabled={saving} onClick={()=>setConfirm(null)}>Cancel</button>
          </div>
        </> : <button key="start" type="button" className={button} onClick={()=>setConfirm(data.version)}>{creatorAction[0]}</button>}
      </form>}
      </div>}
    </div>
  </section>;
}
