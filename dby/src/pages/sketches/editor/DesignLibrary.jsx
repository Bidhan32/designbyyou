import React,{useState,useEffect,useRef} from "react";
import useModalFocus from "../../../components/useModalFocus";
import {draftStorage} from "./localDrafts.js";
import {cropReference,readReference,settingsFor} from "./inspiration.js";
import {assertProjectSize} from "./fabricStorage.js";
import {useFashionEditorStore} from "../useFashionEditorStore.js";

const btn="min-h-11 rounded-lg border border-line px-3 text-xs font-semibold hover:bg-subtle disabled:opacity-50";
const primary="min-h-11 rounded-lg bg-action text-on-action px-3 text-xs font-semibold disabled:opacity-50";

export default function DesignLibrary({owner,project,restricted,selected,capture,onInsert,onPack,onClose}){
  const [pieces,setPieces]=useState(true);
  const [name,setName]=useState("");
  const [collection,setCollection]=useState("");
  const [filter,setFilter]=useState("");
  const [rows,setRows]=useState([]);
  const [busy,setBusy]=useState(true);
  const [message,setMessage]=useState("");
  const [confirm,setConfirm]=useState(null);
  const dialog=useModalFocus(true,onClose,!busy);
  const mounted=useRef(false);
  const state=useFashionEditorStore.getState;
  const prefix="library:"+JSON.stringify([...owner,pieces?"piece":"variation",pieces&&!restricted?null:project])+":";
  const kind=pieces?"component":"variation";
  const limit=pieces?24:8;
  const item=selected?.metadata?.inspiration;
  const canSave=pieces?!!item?.base:!!project&&Object.keys(state().objects).length>0;
  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;};
  },[]);
  useEffect(()=>{
    let live=true;
    setBusy(true);setRows([]);setCollection("");setFilter("");setMessage("");setConfirm(null);setName("");
    draftStorage.libraryItems(prefix).then(list=>{if(live)setRows(list);})
      .catch(()=>{if(live)setMessage("Browser storage unavailable. Allow site storage and try again.");})
      .finally(()=>{if(live)setBusy(false);});
    return ()=>{live=false;};
  },[prefix]);
  async function run(action){
    if(busy)return;
    setBusy(true);setMessage("");setConfirm(null);
    try{await action();}
    catch(e){setMessage(e.name==="QuotaExceededError"?"Browser storage is full. Remove unused items first.":e.message||"Browser storage unavailable.");}
    finally{setBusy(false);}
  }
  async function save(){
    const title=name.trim();
    if(!title||!canSave||rows.length>=limit)return;
    if(rows.some(r=>r.name.toLowerCase()===title.toLowerCase()))throw Error("Choose a different name.");
    const row={key:prefix+crypto.randomUUID(),name:title,created:Date.now(),collection:pieces?collection.trim():""};
    let data,source;
    if(pieces){
      data={base:item.base,settings:settingsFor(item.settings),name:title};
      source=(await readReference(selected.src)).canvas;
    }else{
      data=state().getProjectData({compact:true});
      source=capture().image;
    }
    assertProjectSize(data);
    row.thumbnail=cropReference(source,[],240).toDataURL("image/webp",.85);
    if(!mounted.current)return;
    await draftStorage.put({...row,data});
    setFilter(row.collection);setRows(list=>[row,...list]);setName("");setMessage("Saved in this browser.");
  }
  async function move(row){
    if(!pieces||!row.key.startsWith(prefix))return;
    const entry=await draftStorage.get(row.key);
    if(!entry?.data||!mounted.current)throw Error("This component is unavailable.");
    const next=collection.trim();
    await draftStorage.put({...entry,collection:next});
    setRows(items=>items.map(item=>item.key===row.key?{...item,collection:next}:item));
    setFilter(next);
  }
  async function apply(row){
    if(!row.key.startsWith(prefix))return;
    const entry=await draftStorage.get(row.key);
    if(!entry?.data)throw Error("This item is no longer available.");
    if(!mounted.current)return;
    if(pieces)onInsert(entry.data);
    else {state().restoreVariation(entry.data);onClose();}
  }
  return <div className="fixed inset-0 z-[215] grid place-items-center bg-black/70 p-2">
    <section aria-label="Design library" role="dialog" aria-modal="true" ref={dialog} tabIndex={-1}
      className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface p-4 text-sm text-ink">
      <header className="flex items-center justify-between"><h2 className="text-lg font-bold">Design library</h2>
        <button className={btn} onClick={onClose}>Close</button></header>
      <div className="my-3 flex gap-2">{["Components","Variations"].map((label,i)=>
        <button key={label} disabled={busy} aria-pressed={pieces===(i===0)} className={pieces===(i===0)?primary:btn} onClick={()=>setPieces(i===0)}>{label}</button>)}</div>
      <p className="text-xs text-muted">Saved only in this browser. Clearing site data removes these items.</p>
      <p className="my-2">{pieces?(restricted?"Components from this gallery design stay in this project.":"Reuse an editable cutout across your projects."):
        "Keep a complete editable version of this project. Restoring changes the current canvas and can be undone."}</p>
      {pieces&&<div className="my-2 space-y-1">
        <label className="block text-xs">Component collection
          <input className="block min-h-11 w-full rounded-lg border border-line bg-surface px-2 text-base"
            value={collection} maxLength={36} placeholder="Collection name (optional)" onChange={e=>setCollection(e.target.value)}/>
        </label>
        <select aria-label="Filter collections" className={btn+" w-full bg-surface"} disabled={busy} value={filter}
          onChange={e=>{setFilter(e.target.value);setCollection(e.target.value);}}>
          <option value="">All collections</option>
          {[...new Set(rows.map(r=>r.collection).filter(Boolean))].map(c=><option key={c}>{c}</option>)}
        </select>
      </div>}
      {canSave?<form className="flex gap-2" onSubmit={e=>{e.preventDefault();run(save);}}>
        <input className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2" aria-label="Library name" placeholder={"Name this "+kind}
          maxLength={48} value={name} onChange={e=>setName(e.target.value)}/>
        <button className={primary} disabled={busy||!name.trim()||rows.length>=limit}>Save {kind}</button>
      </form>:<p className="text-xs">{pieces?"Select a piece placed from Inspiration Studio to save it.":"Save your project to My Projects and add artwork first."}</p>}
      <p role="status" className="my-2 text-xs">{busy?"Working…":message||rows.length+" / "+limit+" saved"}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{rows.filter(r=>!pieces||!filter||r.collection===filter).map(row=>
        <article className="min-w-0 rounded-lg border border-line p-2" key={row.key}>
          <img className="h-28 w-full bg-subtle object-contain" alt="" src={row.thumbnail}/>
          <h3 className="my-2 break-words font-semibold">{row.name}</h3>
          {pieces&&row.collection&&<p className="break-words text-xs text-muted">{row.collection}</p>}
          {pieces&&collection.trim()!==(row.collection||"")&&<button type="button" className={btn+" max-w-full truncate"} disabled={busy}
            onClick={()=>run(()=>move(row))}>{collection.trim()?"Move to "+collection.trim():"Clear collection"}</button>}
          {confirm?.key===row.key?<>
            <p className="text-xs">{confirm.remove?"Permanently remove this saved item?":"Replace the current canvas? Cloud autosave will include this change."}</p>
            <button className={btn} disabled={busy} onClick={()=>run(confirm.remove?async()=>{
              await draftStorage.remove(row.key);setRows(list=>list.filter(r=>r.key!==row.key));setFilter("");
            }:()=>apply(row))}>Confirm</button>
            <button className={btn} onClick={()=>setConfirm(null)}>Cancel</button>
          </>:<>
            <button className={btn} disabled={busy} onClick={()=>pieces?run(()=>apply(row)):setConfirm(row)}>{pieces?"Use copy":"Restore"}</button>
            <button className={btn} disabled={busy} onClick={()=>setConfirm({...row,remove:true})}>Remove</button>
          </>}
        </article>)}</div>
      {onPack&&<button className={btn+" mt-3"} disabled={busy} onClick={onPack}>Current design to Technical Pack</button>}
    </section>
  </div>;
}
