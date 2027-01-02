import {useCallback,useEffect,useState} from "react";

import {normalFinish} from "../brushes/FabricFinish.js";
import {blendModes} from "../brushes/ShadingBrush.js";
import {studFinishes} from "./decorativeStuds.js";
import {trimRecipe} from "./trimRecipe";
import {ruffleOptions,ruffleById} from "../brushes/Ruffles.js";

const colour=c=>typeof c==="string"&&/^#[a-f0-9]{6}$/i.test(c);
export function brushSnapshot(b){
  if(typeof b?.id!=="string"||b.id.length>96||!colour(b.color)||!Number.isFinite(b.size)||b.size<.25||b.size>300||
    !Number.isFinite(b.opacity)||b.opacity<0||b.opacity>1)return null;
  const options={};
  for(const k of ["smoothing","streamline","thinning","taperStart","taperEnd","slider","strength","taper"]){
    const v=b.options?.[k];
    if(Number.isFinite(v)&&v>=0&&v<=1)options[k]=v;
  }
  for(const k of ["pressureEnabled","simulatePressure","straight","reverse","align","flip"])if(typeof b.options?.[k]==="boolean")options[k]=b.options[k];
  for(const k of ["spacing","weight","fabricAngle"]){
    const v=b.options?.[k];
    if(Number.isFinite(v))options[k]=k==="fabricAngle"?Math.max(-360,Math.min(360,v)):Math.max(.25,Math.min(3,v));
  }
  for(const k of ["hardware","light","studAccent"])if(colour(b.options?.[k]))options[k]=b.options[k];
  if(studFinishes.some(([name])=>name===b.options?.studFinish))options.studFinish=b.options.studFinish;
  if(typeof b.options?.blendMode==="string"&&Object.hasOwn(blendModes,b.options.blendMode))options.blendMode=b.options.blendMode;
  if(Number.isFinite(b.options?.lightPosition))options.lightPosition=Math.max(0,Math.min(1.5,b.options.lightPosition));
  if(b.options?.finish)options.finish=normalFinish(b.options.finish);
  if(ruffleById(b.id))options.ruffle={...ruffleOptions(b.id,b.options?.ruffle),fabricId:null};
  return {id:b.id,size:b.size,color:b.color,opacity:b.opacity,fashion:b.fashion===true,options};
}
const defaults={phoneHistory:true,palette:[],kits:[],topSheet:false,leftHand:false,lastProject:null,skipStart:false,snap:false,beginner:false,coach:true,showQuick:true,lastBrush:null,recentBrushes:[],favourites:[],recent:[],floating:false,penOnly:false};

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
    const palette=Array.isArray(saved.palette)?[...new Set(saved.palette.filter(colour))].slice(0,10):[];
    const kits=Array.isArray(saved.kits)?saved.kits.slice(0,20).flatMap(k=>{
      if(typeof k?.label!=="string"||!k.label.trim())return [];
      const data=k.type==="Brush"?brushSnapshot(k.data):k.type==="Accessory"?trimRecipe(k.data):
        k.type==="Set"&&Array.isArray(k.data)?k.data.slice(0,8).map(trimRecipe).filter(r=>r&&!r.ruffle?.fabricId):null;
      if(Array.isArray(data)&&!data.length)return [];
      return data?[{label:k.label.slice(0,36),type:k.type,data}]:[];
    }):[];
    const lastProject=!guest&&typeof saved.lastProject==="string"&&/^[1-9][0-9]{0,17}$/.test(saved.lastProject)?saved.lastProject:null;
    return {palette,kits,lastProject,phoneHistory:saved.phoneHistory!==false,topSheet:saved.topSheet===true,leftHand:saved.leftHand===true,skipStart:saved.skipStart===true,snap:saved.snap===true,beginner:saved.beginner===true,coach:saved.coach!==false,recentBrushes,showQuick:saved.showQuick!==false,lastBrush,favourites:list(saved.favourites,tools.length),recent:list(saved.recent,4),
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
  const rememberColour=useCallback(c=>{
    if(!colour(c))return;
    setEntry(old=>old.key!==key||old.value.palette[0]===c?old:{...old,value:{...old.value,
      palette:[c,...old.value.palette.filter(v=>v!==c)].slice(0,10)}});
  },[key]);
  return {value,update,remember,rememberColour};
}
