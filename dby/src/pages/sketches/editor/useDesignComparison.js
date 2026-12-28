import {useEffect,useState} from "react";
import {comparisonKey,comparisonStorage} from "./comparisonStorage.js";

const savedHint="Before views are saved in this browser only.";
const progress={load:"Loading before view…",save:"Saving before view…",clear:"Clearing before view…"};
const failures={
  load:"Could not load the before view from this browser.",
  save:"Browser storage unavailable. This view is temporary.",
  clear:"Could not clear the before view. Try again.",
};

function openView(scope,key,previous){
  // A first cloud save assigns an ID without changing the document.
  // Only carry the unsaved snapshot through that specific transition.
  const before=previous?.scope===scope && !previous.key && key ? previous.before : null;
  return {scope,key,before,after:null,action:key?(before?"save":"load"):null};
}

export default function useDesignComparison({user,documentId,projectId,loading,capture,notify}){
  const key=comparisonKey(user,projectId);
  const scope=JSON.stringify([user?.role,user?.id,documentId]);
  const [view,setView]=useState(()=>openView(scope,key));
  if(view.scope!==scope || view.key!==key)setView(openView(scope,key,view));

  useEffect(()=>{
    const {action,key,before}=view;
    if(loading || !action)return;
    let active=true;
    async function sync(){
      try{
        let snapshot=before;
        if(action==="load")snapshot=await comparisonStorage.load(key);
        if(action==="save")await comparisonStorage.save(key,before);
        if(action==="clear"){
          await comparisonStorage.clear(key);
          snapshot=null;
        }
        if(!active)return;
        setView({...view,before:snapshot,action:null});
        if(action==="save")notify("Before view saved in this browser.","info");
      }catch{
        if(!active)return;
        setView({...view,action:null,error:failures[action]});
        if(action==="save")notify(failures.save,"error");
      }
    }
    void sync();
    return ()=>{active=false;};
  },[view,loading,notify]);

  const busy=loading || !!view.action;
  function compare(){
    if(busy)return;
    let snapshot;
    try{snapshot=capture();}
    catch{return notify("Could not capture this view. Try again when the canvas is ready.","error");}
    if(view.before)return setView({...view,after:snapshot});
    setView({...view,before:snapshot,error:null,action:key?"save":null});
    if(!key)notify("Before view set. Choose Compare changes in More after editing.","info");
  }
  function clear(){
    if(busy)return;
    setView({...view,after:null,error:null,before:key?view.before:null,action:key?"clear":null});
  }
  const hint=key?savedHint:user?.id?"Save this project to keep its before view in this browser.":
    "Guest comparisons last while this design is open.";
  return {before:view.before,after:view.after,close:()=>setView({...view,after:null}),menu:{
    hasBefore:!!view.before,onClear:clear,onCompare:compare,comparisonBusy:busy,
    comparisonStatus:progress[view.action] || view.error || hint,
  }};
}
