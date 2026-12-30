import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import API from "../../api/axios";
import {editorViews,garmentViews,packEditorProject} from "./packEditor";

const button="min-h-11 rounded-lg border border-line px-3 text-sm font-semibold disabled:opacity-50";

function reserveTab(){
  let tab;
  try{
    tab=window.open("about:blank","_blank");
    if(!tab)return null;
    tab.opener=null;
    tab.document.title="Preparing Fashion Editor";
    tab.document.body.textContent="Preparing your private Fashion Editor project...";
    return tab;
  }catch{
    tab?.close();
    return null;
  }
}

export default function PackEditorButton({style,figures,view}){
  const [open,setOpen]=useState(false);
  const available=editorViews(figures);
  return <>
    <button type="button" data-help="pack-editor" className={button} onClick={()=>setOpen(true)}
      disabled={!available.length} title={available.length?"Edit garment views":"Add a garment image first"}>
      Open in Fashion Editor
    </button>
    {open && createPortal(<Picker {...{style,figures,available,view}} close={()=>setOpen(false)}/>,document.body)}
  </>;
}

function Picker({style,figures,available,view,close}){
  const dialog=useRef(null),request=useRef(null),pending=useRef(null);
  const [selected,select]=useState(()=>[available.includes(view)?view:available[0]]);
  const [busy,setBusy]=useState(false);
  const [step,setStep]=useState(0);
  const [error,setError]=useState("");
  const [link,setLink]=useState("");
  useEffect(()=>{
    const node=dialog.current;
    node.showModal();
    return ()=>{node.close();pending.current?.abort();};
  },[]);
  const garment=garmentViews(available);
  function choose(next){
    if(pending.current)return;
    request.current=null;
    setError("");
    select(next);
  }
  async function create(){
    if(pending.current || !selected.length || link)return;
    const controller=new AbortController();
    pending.current=controller;
    setBusy(true);setError("");
    // Keep the pack open even on browsers that only allow tabs during a click.
    const tab=reserveTab();
    controller.signal.addEventListener("abort",()=>tab?.close(),{once:true});
    try{
      if(!request.current){
        const project=await packEditorProject(style,figures,selected,{signal:controller.signal,progress:setStep});
        controller.signal.throwIfAborted();
        request.current={...project,client_save_id:crypto.randomUUID()};
      }
      controller.signal.throwIfAborted();
      setStep(0);
      const response=await API.post("/creators/editor-projects",request.current,{signal:controller.signal});
      controller.signal.throwIfAborted();
      const id=String(response.data?.data?.id || "");
      if(!/^[1-9]\d*$/.test(id))throw Error("Could not confirm the saved project. Retry to reopen it.");
      const path="/creator/fashion-editor/"+id;
      setLink(path);
      request.current=null;
      if(tab && !tab.closed)tab.location.replace(path);
    }catch(err){
      tab?.close();
      if(!controller.signal.aborted)setError(err.response?.data?.message || err.message || "Could not open the editor. Please retry.");
    }finally{
      pending.current=null;
      setBusy(false);
    }
  }
  return <dialog ref={dialog} aria-labelledby="pack-editor-title" onCancel={e=>{e.preventDefault();if(!busy || step)close();}}
    className="no-print fixed inset-0 m-auto max-h-[94dvh] w-[94vw] max-w-xl overflow-hidden rounded-xl border border-line bg-surface p-0 text-ink backdrop:bg-black/65">
    <div className="flex max-h-[93dvh] flex-col">
    <div className="min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-4">
    <h2 id="pack-editor-title" className="font-serif text-xl">Open in Fashion Editor</h2>
    {link?<div className="mt-3 space-y-3">
      <p role="status">Private copy saved in My Projects under Fashion Editor projects. Choose a pack view in Tool options to edit its layer.</p>
      <a href={link} target="_blank" rel="noopener noreferrer" className="inline-block py-3 font-semibold underline">Open saved editor copy</a>
      <a href="/creator/projects/editor" target="_blank" rel="noopener noreferrer" className="block py-3 underline">View My Projects</a>
      <button type="button" className={button+" ml-2"} onClick={close}>Done</button>
    </div>:<>
      <p className="my-2 text-sm">Choose up to six views. Each becomes a separate image layer in a new private project. Your pack stays unchanged.</p>
      <div className="mb-2 flex flex-wrap gap-2">
        {garment.length>1 && <button type="button" disabled={busy} className={button}
          onClick={()=>choose(garment)}>Select garment views ({garment.length})</button>}
        <button type="button" className={button} disabled={busy || !selected.length} onClick={()=>choose([])}>Clear selection</button>
      </div>
      <fieldset aria-label="Views to copy" disabled={busy} className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
        {available.map(label=>{
          const checked=selected.includes(label);
          return <label key={label} className={"min-w-0 cursor-pointer rounded-lg border p-2 text-sm focus-within:ring-2 "+(checked?"border-action bg-subtle":selected.length>=6?"opacity-50":"border-line")}>
            <img className="h-24 w-full rounded bg-white object-contain" src={figures[label]} alt="" loading="lazy"/>
            <span className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-4 w-4 shrink-0 accent-action"
              checked={checked} disabled={!checked && selected.length>=6}
              onChange={()=>choose(checked?selected.filter(k=>k!==label):[...selected,label])}/>{label}</span>
          </label>;
        })}
      </fieldset>
    </>}
    </div>
    {!link && <div className="shrink-0 border-t border-line p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
      {error && <p className="mb-2 max-h-[15dvh] overflow-auto text-sm" role="alert">{error}</p>}
      <p role="status" className="mb-2 text-xs">{busy ? (step ? "Preparing view "+step+" of "+selected.length : "Saving private copy...") :
        selected.length+" of 6 selected"+(selected.length===6 && available.length>6?". Deselect a view to choose another.":"")}</p>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" className={button} disabled={busy && !step} onClick={close}>Cancel</button>
        <button type="button" className={button+" bg-action text-on-action"} disabled={busy || !selected.length} onClick={create}>
          {busy?"Working...":"Save copy & open"}
        </button>
      </div>
    </div>}
    </div>
  </dialog>;
}
