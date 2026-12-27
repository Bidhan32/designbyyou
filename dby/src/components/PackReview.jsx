import {useEffect,useRef,useState} from "react";
import API from "../api/axios";
import {PackChecks,ComparePacks} from "../pages/Creator/PackChecks";
import PackAttachment from "./PackAttachment";
import {endpoint} from "../pages/Creator/technicalPackIO";

const names={share:"Shared",comment:"Comment",changes:"Changes requested",ready:"Designer reviewed",approve:"Approved for manufacturing"};
const labels={comment:"Comment",changes:"Request changes",ready:"Mark ready for approval",approve:"Approve for manufacturing"};
const button="min-h-11 rounded-lg border border-line px-3 disabled:opacity-50";
export default function PackReview({bookingId,original}){
  return <Review key={bookingId} bookingId={bookingId} original={original}/>;
}
function Review({bookingId,original}){
  const path="/p2p-bookings/"+bookingId+"/pack-review";
  const snapshot=useRef(null);
  const [state,set]=useState(null);
  const [query,load]=useState({});
  const [checked,check]=useState(false);
  const [note,write]=useState("");
  const [choices,list]=useState(null);
  const [selected,choose]=useState(null);
  const [busy,lock]=useState(true);
  const [error,say]=useState("");
  useEffect(()=>{
    const ctrl=new AbortController();
    const cached=snapshot.current;
    API.get(path,{signal:ctrl.signal,params:{...query,knownRevision:cached?.revision}}).then(({data})=>{
      if(ctrl.signal.aborted)return;
      const document=data.unchanged&&cached?.revision===data.viewing?cached.document:data.document;
      if(data.viewing>1&&!document)throw new Error("Missing pack revision");
      snapshot.current=document?{revision:data.viewing,document}:null;
      set({...data,document});
    }).catch(()=>{if(!ctrl.signal.aborted)say("Review unavailable. Showing the original attachment.");})
      .finally(()=>{if(!ctrl.signal.aborted)lock(false);});
    return ()=>ctrl.abort();
  },[path,query]);
  function refresh(revision){
    lock(true);check(false);set(null);say("");choose(null);list(null);load({revision});
  }
  async function act(action,id){
    if(action==="approve"&&!window.confirm("Approve booking revision "+state.revision+" for manufacturing? This does not start manufacturing."))return;
    lock(true);say("");
    try{
      if(action==="list"){choose(null);list((await API.get(endpoint)).data);lock(false);return;}
      if(action==="preview"){choose(null);choose((await API.get(endpoint+"/"+id)).data);lock(false);return;}
      await API.post(path+"/"+state.actor,{action,revision:state.revision,version:state.version,note,checklistReviewed:checked,
        packId:selected?.id,packRevision:selected?.revision});
      window.dispatchEvent(new CustomEvent("dby:pack-reviewed",{detail:bookingId}));
      write("");refresh();
    }catch(e){say(e.response?.data?.message||"Could not update the review. Refresh to check its status.");lock(false);}
  }
  return <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm">
    {error&&<p role="alert">{error}</p>}
    <div className="flex flex-wrap items-center gap-2">
      {state&&<strong>Revision {state.viewing} of {state.revision} · {state.viewing===state.revision?names[state.action]:"Archived"}</strong>}
      {state?.viewing>1&&<button className={button} type="button" onClick={()=>refresh(state.viewing-1)}>Previous</button>}
      {state?.viewing<state?.revision&&<button className={button} type="button" onClick={()=>refresh(state.viewing+1)}>Next</button>}
      <button className={button} type="button" onClick={()=>refresh()}>{busy?"Loading…":"Refresh latest"}</button>
    </div>
    {(state||!busy)&&<PackAttachment reference={state?.document||original}/>}
    {state?.viewing>1&&<ComparePacks current={state.document} original={state.viewing===2?original:null} url={path+"?revision="+(state.viewing-1)}/>}
    {state&&state.viewing===state.revision&&state.actions.length>0&&<>
      <PackChecks pack={(state.document||original).pack}/>
      {state.actions.includes("approve")&&<label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={checked} onChange={e=>check(e.target.checked)}/>
        I reviewed the checklist and confirmed the production details for revision {state.revision}.
      </label>}
      <textarea aria-label="Review note" rows={2} className="block w-full rounded border border-line bg-surface p-2" maxLength={1000} value={note} onChange={e=>write(e.target.value)} placeholder="Add a note or describe the requested changes"/>
      <div className="flex flex-wrap gap-2">{state.actions.map(a=>
        <button className={button} key={a} type="button" disabled={a==="approve"?!checked:["comment","changes"].includes(a)&&!note.trim()} onClick={()=>act(a==="share"?"list":a)}>{labels[a]||"Choose a saved pack"}</button>)}</div>
      {choices&&<div className="space-y-2">
        <p>{choices.length?"Choose a private pack to preview before sharing.":"Save a technical pack in My Projects first."}</p>
        {choices.map(p=><button key={p.id} className={button} type="button" onClick={()=>act("preview",p.id)}>{p.style} {p.code} · v{p.revision}</button>)}
        {selected&&<div className="flex flex-wrap gap-2">
          <PackAttachment reference={selected.document}/>
          <button type="button" className={button} onClick={()=>act("share")}>Share {selected.document.pack.style} as revision {state.revision+1} and restart review</button>
        </div>}
      </div>}
    </>}
    {state?.events.length>0&&<details><summary>Recent review activity</summary>
      {state.events.map(e=><p key={e.id} className="my-2 break-words">R{e.revision} · {e.actor} · {names[e.action]} · {new Date(e.created_at).toLocaleString()}<br/>{e.note}</p>)}
    </details>}
  </fieldset>;
}
