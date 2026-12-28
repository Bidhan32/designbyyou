import PackRecovery from "./PackRecovery";
import {useEffect,useState} from "react";

// A recovery copy contains specs only. Never apply coordinates to another photo.
export function recoverable(pack){
  const next={...pack};
  if(pack.brand)next.brand={...pack.brand,logo:false};
  if(pack.sizing)next.sizing={...pack.sizing,arrows:pack.sizing.arrows.map(()=>null)};
  if(pack.pages)next.pages=pack.pages.map(p=>{
    if(p.kind==="fabric")return {...p,view:""};
    if(p.kind==="detail")return {...p,pins:[]};
    return p;
  });
  return next;
}
function read(key){
  try{
    const saved=JSON.parse(sessionStorage.getItem(key));
    if(Array.isArray(saved?.materials)&&Array.isArray(saved.measurements)&&
      typeof saved.style==="string"&&(!saved.pages||saved.pages.length))return saved;
  }catch{/* Storage may be unavailable. */}
  return null;
}
export function usePackDraft(key,pack,update,cloud,flats,includeLook,media){
  const [version,remount]=useState(0);
  const [epoch,resetBackup]=useState(0);
  const mediaKey="pack-images:"+key;
  const [initial,baseline]=useState({pack,cloud,flats,includeLook});
  const [backup,offer]=useState(()=>read(key));
  const [failed,warn]=useState(false);
  const dirty=initial.cloud===cloud&&(initial.pack!==pack||initial.flats!==flats||initial.includeLook!==includeLook);
  function discard(){
    offer(null);
    try{sessionStorage.removeItem(key);}catch{/* Storage may be unavailable. */}
  }
  function saved(record){
    baseline({pack,cloud:record,flats,includeLook});
    discard();
    try{sessionStorage.removeItem(mediaKey);}catch{/* Browser storage unavailable. */}
    resetBackup(v=>v+1);
    warn(false);
  }
  useEffect(()=>{
    if(!dirty)return;
    const persist=()=>{
      try{sessionStorage.setItem(key,JSON.stringify(recoverable(pack)));}
      catch{warn(true);}
    };
    const timer=setTimeout(persist,450);
    const leave=e=>{persist();e.preventDefault();e.returnValue=true;};
    window.addEventListener("beforeunload",leave);
    window.addEventListener("pagehide",persist);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener("beforeunload",leave);
      window.removeEventListener("pagehide",persist);
    };
  },[dirty,key,pack]);
  function canClose(){
    if(!dirty)return true;
    if(!window.confirm("Leave with unsaved edits? Only specifications are backed up automatically. Save to My Projects to keep all changes."))return false;
    try{sessionStorage.setItem(key,JSON.stringify(recoverable(pack)));}
    catch{return window.confirm("Browser recovery is unavailable. Leave without saving?");}
    return true;
  }
  const specs=backup?<div className="no-print flex flex-wrap items-center gap-3 rounded-lg border border-line p-3">
    <span>Unsaved specifications found. Images, markers and arrows are excluded.</span>
    <button type="button" className="min-h-11 underline" disabled={media?.busy} onClick={()=>{
      if(!dirty||window.confirm("Replace your current specifications with the recovery copy?")){update(backup);offer(null);remount(v=>v+1);}
    }}>Recover specifications</button>
    <button type="button" className="min-h-11 underline" onClick={discard}>Dismiss</button>
  </div>:dirty?<p className="no-print text-sm" role="status">{failed?"Recovery unavailable. Save to My Projects.":"Unsaved changes · Specifications are backed up automatically in this tab."}</p>:null;
  const notice=<>{specs}{media&&<PackRecovery key={mediaKey+":"+epoch} storageKey={mediaKey}
    {...{dirty,pack,flats,includeLook,media}} restore={next=>{
      update(next);offer(null);remount(v=>v+1);
    }}/>}</>;
  return {canClose,saved,notice,version};
}
