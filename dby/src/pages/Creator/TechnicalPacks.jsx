import {useEffect,useRef,useState} from "react";
import {usePackDraft} from "./usePackDraft";
import {useAuth} from "../../context/AuthContext.helpers";
import {Link} from "react-router-dom";
import API from "../../api/axios";
import {ComparePacks} from "./PackChecks";
import PackAttachment from "../../components/PackAttachment";
import TechnicalPack from "./TechnicalPack";
import {endpoint,extraViews} from "./technicalPackIO";

function Editor({record,close}){
  const {id,revision,document}=record;
  const [cloud,setCloud]=useState({id,revision});
  const [pack,update]=useState(document.pack);
  const [includeLook,include]=useState(true);
  const [busy,onBusy]=useState(false);
  const images=Object.fromEntries(document.images.map(({label,src})=>[label,src]));
  const [flats,setFlats]=useState(()=>Object.fromEntries(extraViews.map(key=>[key,images[key]])));
  const {user}=useAuth();
  const draft=usePackDraft("dby:pack:recovery:"+user.id+":"+cloud.id+":"+cloud.revision,pack,update,cloud,flats,includeLook,{
    views:images,busy,restore(copy,showLook){
      // The cloud revision fixes the original views. Reinstate changed slots and explicit removals.
      for(const src of Object.values(flats))if(src?.startsWith("blob:"))URL.revokeObjectURL(src);
      const slots=new Set([...extraViews,...Object.keys(images),...Object.keys(copy)]);
      setFlats(Object.fromEntries([...slots].filter(k=>!["Front","Side","Back","Sketch","Campaign reference"].includes(k))
        .map(k=>[k,copy[k]??null])));
      include(showLook);
    }
  });
  const urls=useRef(flats);
  useEffect(()=>{urls.current=flats;},[flats]);
  useEffect(()=>()=>Object.values(urls.current).forEach(src=>{if(src?.startsWith("blob:"))URL.revokeObjectURL(src);}),[]);
  const look={src:images["Campaign reference"]};
  return <main className="dby-studio mx-auto max-w-[1500px] p-4 text-ink">
    <button type="button" className="no-print mb-3 min-h-11 underline" disabled={busy} onClick={()=>{if(draft.canClose())close();}}>Back to technical packs</button>
    <h1 className="no-print mb-4 text-2xl font-semibold">{pack.style||"Technical pack"}</h1>
    {draft.notice}
    <TechnicalPack key={draft.version} setCloud={record=>{draft.saved(record);setCloud(record);}} {...{pack,update,images,flats,setFlats,cloud,look,includeLook,include,onBusy}}/>
  </main>;
}
export default function TechnicalPacks(){
  const [list,setList]=useState(null);
  const [record,open]=useState(null);
  const [error,say]=useState("");
  const [version,reload]=useState(0);
  const [busy,lock]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    API.get(endpoint,{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setList(data);})
      .catch(()=>{if(!controller.signal.aborted)say("Could not load your packs.");});
    return ()=>controller.abort();
  },[version]);
  const [history,versions]=useState(null);
  async function browse(item,revision,copy=false){
    lock(true);say("");
    try{
      const path=endpoint+"/"+item.id+"/history";
      if(copy){
        const {data}=await API.post(path+"/"+history.preview.revision+"/restore");
        versions(null);
        open({...data,document:history.preview.document});
        window.scrollTo(0,0);
      }else if(revision){
        versions({...history,preview:(await API.get(path+"/"+revision)).data});
      }else versions({id:item.id,rows:(await API.get(path)).data});
    }catch{say("Could not load or copy this revision. Please refresh.");}
    finally{lock(false);}
  }
  async function select(item,remove=false){
    if(remove&&!window.confirm("Delete this cloud pack? Copies already attached to bookings will remain."))return;
    lock(true);say("");
    try{
      if(remove){
        await API.delete(endpoint+"/"+item.id);
        setList(items=>items.filter(row=>row.id!==item.id));
      }else{
        open((await API.get(endpoint+"/"+item.id)).data);
        window.scrollTo(0,0);
      }
    }catch{say("Could not update this list. Refresh and try again.");}
    finally{lock(false);}
  }
  function refresh(){open(null);setList(null);say("");reload(v=>v+1);}
  if(record)return <Editor record={record} close={refresh}/>;
  return <main className="mx-auto max-w-5xl p-5 text-ink">
    <Link className="underline" to="/creator/projects">Back to My Projects</Link>
    <h1 className="my-5 text-2xl font-semibold">Technical packs</h1>
    {error?<p role="alert">{error} <button type="button" className="underline" onClick={refresh}>Refresh</button></p>:
      !list?<p role="status">Loading packs…</p>:list.length===0&&<p>Open a design workspace and choose Technical pack, then Save to My Projects.</p>}
    {list?.map(item=><article key={item.id} className="mb-3 flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface p-4">
      <button disabled={busy} className="min-w-0 flex-1 text-left" type="button" onClick={()=>select(item)}>
        <strong className="block truncate">{item.style||"Untitled style"}</strong>
        <span className="text-sm text-muted">{item.code} · Saved {new Date(item.updated_at).toLocaleString()}</span>
      </button>
      <button type="button" className="min-h-11 underline" disabled={busy} onClick={()=>select(item,true)}>Delete</button>
      <button type="button" disabled={busy} className="min-h-11 underline" onClick={()=>history?.id===item.id?versions(null):browse(item)}>History · v{item.revision}</button>
      {history?.id===item.id&&<div className="w-full space-y-2">
        <p>{history.rows.length?"Previous saves (up to 20). Restoring creates a separate pack.":"No previous saves available."}</p>
        {history.rows.map(r=><button type="button" key={r.revision} className="mr-2 min-h-11 rounded border border-line px-2" disabled={busy} onClick={()=>browse(item,r.revision)}>v{r.revision} · {new Date(r.saved_at).toLocaleString()}</button>)}
        {history.preview&&<div className="flex flex-wrap gap-3">
          <PackAttachment reference={history.preview.document}/>
          <ComparePacks key={history.preview.revision} current={history.preview.document} archived url={endpoint+"/"+item.id}/>
          <button type="button" className="min-h-11 underline" disabled={busy} onClick={()=>browse(item,null,true)}>Restore v{history.preview.revision} as a copy</button>
        </div>}
      </div>}
    </article>)}
  </main>;
}
