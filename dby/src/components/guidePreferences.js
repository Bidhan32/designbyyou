import {useCallback,useState} from "react";

function read(key){
  try{return JSON.parse(localStorage.getItem(key));}catch{return null;}
}
function write(key,value){
  try{localStorage.setItem(key,JSON.stringify(value));}catch{ /* Session state still works. */ }
}
function ids(value){
  return Array.isArray(value)?value.filter(id=>typeof id==="string").slice(-100):[];
}
export function useGuidePreferences(role,userId,area){
  const owner=role+"."+(userId || "local");
  const key="dby.help.v1."+owner;
  const progressKey="dby.guides."+area+".v1."+owner;
  const load=()=>{
    const raw=read(key);
    return {key,muted:raw?.muted===true,hidden:ids(raw?.hidden),
      language:["en","ne","mixed"].includes(raw?.language)?raw.language:"auto",
      completed:ids(read(progressKey))};
  };
  const [prefs,set]=useState(load);
  if(prefs.key!==key)set(load());
  const update=useCallback(patch=>{
    const next={...prefs,...patch};
    set(next);
    const {hidden,muted,language}=next;
    write(key,{hidden,muted,language});
    if(patch.completed)write(progressKey,next.completed);
  },[prefs,key,progressKey]);
  function dismiss(id){
    const value=area+"/"+id;
    if(!prefs.hidden.includes(value))update({hidden:[...prefs.hidden,value]});
  }
  function allowed(id){
    return !prefs.muted && !prefs.hidden.includes(area+"/"+id) && !prefs.completed.includes(id);
  }
  return {...prefs,allowed,dismiss,update};
}

// Count only deliberate editing actions. Nothing about the design or user input is retained.
export function nextAttempt(previous,id,time){
  const count=previous?.id===id && time-previous.start<30000?previous.count+1:1;
  return {id,count,start:count===1?time:previous.start};
}
