import {useCallback,useEffect,useState} from "react";

const defaults={beginner:false,coach:true,showQuick:true,lastBrush:null,recentBrushes:[],favourites:[],recent:[],floating:false,penOnly:false};

function read(key,guest,tools){
  try{
    const saved=JSON.parse((guest?sessionStorage:localStorage).getItem(key));
    if(!saved || typeof saved!=="object")return defaults;
    const allowed=new Set(tools.filter(item=>item.enabled).map(item=>item.id));
    const list=(values,limit)=>Array.isArray(values)?
      [...new Set(values.filter(id=>allowed.has(id)))].slice(0,limit):[];
    const b=saved.lastBrush;
    const lastBrush=typeof b?.id==="string"&&b.id.length<96&&/^#[a-f0-9]{6}$/i.test(b.color)&&
      Number.isFinite(b.size)&&b.size>=.25&&b.size<=300&&Number.isFinite(b.opacity)&&b.opacity>=0&&b.opacity<=1
      ?{id:b.id,color:b.color,size:b.size,opacity:b.opacity,fashion:b.fashion===true}:null;
    const recentBrushes=Array.isArray(saved.recentBrushes)?
      [...new Set(saved.recentBrushes.filter(id=>typeof id==="string"&&id.length<96))].slice(0,5):[];
    return {beginner:saved.beginner===true,coach:saved.coach!==false,recentBrushes,showQuick:saved.showQuick!==false,lastBrush,favourites:list(saved.favourites,tools.length),recent:list(saved.recent,4),
      floating:saved.floating===true,penOnly:saved.penOnly===true};
  }catch{return defaults;}
}

export default function useEditorShortcuts(user,guest,tools){
  const key=guest?"dby:editor-tools:guest":user?.id?"dby:editor-tools:"+user.role+":"+user.id:null;
  const [entry,setEntry]=useState(()=>({key,value:key?read(key,guest,tools):defaults}));
  if(entry.key!==key)setEntry({key,value:key?read(key,guest,tools):defaults});
  const value=entry.key===key?entry.value:defaults;
  useEffect(()=>{
    if(!key)return;
    try{(guest?sessionStorage:localStorage).setItem(key,JSON.stringify(value));}
    catch{/* Browsers with storage blocked keep preferences until the editor closes. */}
  },[key,guest,value]);
  const update=useCallback(patch=>setEntry(old=>old.key!==key?old:{...old,value:{...old.value,...patch}}),[key]);
  const remember=useCallback(id=>{
    if(!tools.some(tool=>tool.id===id && tool.enabled))return;
    setEntry(old=>{
      const {recent}=old.value;
      if(recent[0]===id)return old;
      return {...old,value:{...old.value,recent:[id,...recent.filter(item=>item!==id)].slice(0,4)}};
    });
  },[tools]);
  return {value,update,remember};
}
