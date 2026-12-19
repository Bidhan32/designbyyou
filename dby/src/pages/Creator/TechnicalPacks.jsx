import {useEffect,useRef,useState} from "react";
import {Link} from "react-router-dom";
import API from "../../api/axios";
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
  const urls=useRef(flats);
  useEffect(()=>{urls.current=flats;},[flats]);
  useEffect(()=>()=>Object.values(urls.current).forEach(src=>{if(src?.startsWith("blob:"))URL.revokeObjectURL(src);}),[]);
  const look={src:images["Campaign reference"]};
  return <main className="dby-studio mx-auto max-w-5xl p-4 text-ink">
    <button type="button" className="no-print mb-3 min-h-11 underline" disabled={busy} onClick={close}>Back to technical packs</button>
    <h1 className="no-print mb-4 text-2xl font-semibold">{pack.style||"Technical pack"}</h1>
    <TechnicalPack {...{pack,update,images,flats,setFlats,cloud,setCloud,look,includeLook,include,onBusy}}/>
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
    {list?.map(item=><article key={item.id} className="mb-3 flex items-center gap-4 rounded-xl border border-line bg-surface p-4">
      <button disabled={busy} className="min-w-0 flex-1 text-left" type="button" onClick={()=>select(item)}>
        <strong className="block truncate">{item.style||"Untitled style"}</strong>
        <span className="text-sm text-muted">{item.code} · Saved {new Date(item.updated_at).toLocaleString()}</span>
      </button>
      <button type="button" className="min-h-11 underline" disabled={busy} onClick={()=>select(item,true)}>Delete</button>
    </article>)}
  </main>;
}
