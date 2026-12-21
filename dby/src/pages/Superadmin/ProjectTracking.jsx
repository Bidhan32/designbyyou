import { useEffect, useState } from "react";
import API from "../../api/axios";
import { Activity } from "../../components/BookingTracking";
import { trackingLabels } from "../../components/bookingProgress";

const filters={all:"All projects",active:"In design",requests:"Manufacturing requests",
  manufacturing:"In production",delayed:"Delays",finished:"Manufacturing complete"};
const button="rounded-md border border-line px-3 py-2 text-sm min-h-11 disabled:opacity-40 aria-pressed:bg-action aria-pressed:text-on-action";

export default function ProjectTracking() {
  const [filter,setFilter]=useState("all");
  const [query,setQuery]=useState("");
  const [offset,setOffset]=useState(0);
  const [page,setPage]=useState(null);
  const [open,setOpen]=useState(null);
  const [error,setError]=useState("");
  const [revision,setRevision]=useState(0);
  function reset(){setOpen(null);setOffset(0);}
  useEffect(()=>{
    const controller=new AbortController();
    setError("");
    const load=()=>API.get("/superadmin/projects",{params:{filter,q:query,offset},signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted){setPage(data);setError("");}})
      .catch(e=>{if(!controller.signal.aborted){
        setPage(null);setError(e.response?.data?.message || "Unable to load projects.");
      }});
    load();
    const timer=setInterval(()=>{if(!document.hidden)load();},60000);
    return ()=>{controller.abort();clearInterval(timer);};
  },[query,filter,offset,revision]);
  return <main className="mx-auto w-full min-w-0 max-w-6xl space-y-5 p-3 text-ink sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">Project tracking</h1>
        <p className="mt-1 text-sm text-muted">Project Only bookings from acceptance through manufacturing.</p></div>
      <button className={button} onClick={()=>setRevision(n=>n+1)}>Refresh</button>
    </header>
    <form className="flex gap-2" onSubmit={e=>{e.preventDefault();reset();setQuery(e.currentTarget.searchText.value.trim());}}>
      <input type="search" name="searchText" aria-label="Find a project" maxLength={100} placeholder="Booking ID, creator or designer"
        className="min-w-0 flex-1 rounded-md border border-line bg-surface px-3"/>
      <button className={button}>Search</button>
    </form>
    <nav className="flex flex-wrap gap-2" aria-label="Filter projects">
      {Object.entries(filters).map(([key,title])=><button key={key} className={button} aria-pressed={filter===key}
        onClick={()=>{reset();setFilter(key);}}>{title}</button>)}
    </nav>
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p>Loading projects…</p>}
    {page && !page.data.length && <p>No matching projects.</p>}
    {page?.data.map(row=><article key={row.id} className="rounded-lg border border-line bg-surface">
      <button type="button" className="grid w-full gap-3 p-4 text-left md:grid-cols-[1fr_1fr_auto] md:items-center"
        aria-expanded={open===row.id} onClick={()=>setOpen(open===row.id?null:row.id)}>
        <span className="min-w-0 break-words"><strong>{row.creator}</strong> · {row.designer}
          <span className="mt-1 block font-mono text-xs text-muted">#{row.id.slice(0,8).toUpperCase()}</span></span>
        <span className="text-sm">{trackingLabels[row.stage] || row.status.replaceAll("_"," ")}
          {row.reported && <strong className="block">Delay reported</strong>}
          {row.overdue && <strong className="block">Overdue</strong>}
          {row.estimated_completion && <span className="block">Expected {row.estimated_completion}</span>}
          <span className="block text-xs text-muted">Updated {new Date(row.last_update).toLocaleString()}</span></span>
        <span className="text-sm font-semibold text-action">{open===row.id?"Close":"Review project"}</span>
      </button>
      {open===row.id && <Activity key={row.id} admin id={row.id} status={row.status} onUpdated={()=>setRevision(n=>n+1)}/>}
    </article>)}
    <footer className="flex items-center justify-between">
      <button disabled={!offset} className={button} onClick={()=>{setOpen(null);setOffset(offset-25);}}>Previous</button>
      <span>Page {1+offset/25}</span>
      <button disabled={!page?.more} className={button} onClick={()=>{setOpen(null);setOffset(offset+25);}}>Next</button>
    </footer>
  </main>;
}
