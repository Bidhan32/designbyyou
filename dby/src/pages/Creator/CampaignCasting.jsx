import {useEffect,useState} from "react";
import {Check, Plus, Trash2, Upload} from "lucide-react";
import API from "../../api/axios";
import {previewableImage} from "../../components/generationImage";
import usePrivateImage from "./usePrivateImage";

const base="/creators/campaign-models";
const runway="/creators/runway/photos";
const button="min-h-11 rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-subtle";
const empty={mode:"empty"};

function SavedPhoto({item,selected,choose,remove}) {
  const photo=usePrivateImage(base+"/"+item.id+"/thumbnail");
  const [confirm,setConfirm]=useState(false);
  return <div className="flex min-w-0 items-center gap-2 border-b border-line py-2">
    <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-pressed={selected} onClick={choose}>
      <span className="h-16 w-12 shrink-0 overflow-hidden rounded bg-subtle">{photo&&<img src={photo} alt="" className="size-full object-contain"/>}</span>
      <span className="truncate text-sm">{item.name}</span>{selected&&<Check size={16}/>}
    </button>
    {confirm?<><button type="button" className={button} onClick={remove}>Delete</button>
      <button type="button" className={button} onClick={()=>setConfirm(false)}>Cancel</button></>:
      <button type="button" className="grid size-11 place-items-center" aria-label={"Delete "+item.name} onClick={()=>setConfirm(true)}><Trash2 size={16}/></button>}
  </div>;
}

export default function CampaignCasting({model,setModel,castingBusy,setCastingBusy,source,show}){
  const [saved,setSaved]=useState(null);
  const [photos,setPhotos]=useState(null);
  const [name,setName]=useState("");
  const [error,setError]=useState("");
  const [preview,setPreview]=useState("");
  const [revision,reload]=useState(0);
  useEffect(()=>{
    if(!model.file)return;
    const url=URL.createObjectURL(model.file);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[model.file]);
  useEffect(()=>{
    if(source!=="My models")return;
    const controller=new AbortController();
    const {signal}=controller;
    for(const [path,showRows] of [[base,setSaved],[runway,setPhotos]]){
      API.get(path,{signal}).then(({data})=>{if(!signal.aborted)showRows(data);})
        .catch(()=>{if(!signal.aborted)showRows(false);});
    }
    return ()=>controller.abort();
  },[source,revision]);

  async function run(fn){
    if(castingBusy)return;
    setCastingBusy(true);setError("");
    try{await fn();}
    catch(err){setError(err.response?.data?.message||"Could not prepare this model. Please try again.");}
    finally{setCastingBusy(false);}
  }
  function choose(next){
    setModel(next);setName("");setError("");
  }
  function upload(file){
    return run(async()=>{
      const prepared=await previewableImage(file,undefined,true);
      choose({mode:"reference",file:prepared,name:"Your photo",source:"Upload photo"});
    });
  }
  function selectFile(path,details){
    return run(async()=>{
      const {data}=await API.get(path,{responseType:"blob"});
      if(!data.type.startsWith("image/"))throw new Error();
      choose({mode:"reference",file:data,source,...details});
    });
  }
  function save(){
    return run(async()=>{
      const form=new FormData();
      form.append("name",name.trim()||"My model");form.append("person",model.file,"model.webp");
      const {data}=await API.post(base,form);
      choose({...model,...data,source:"My models"});show("My models");reload(n=>n+1);
    });
  }
  function remove(item){
    return run(async()=>{
      await API.delete(base+"/"+item.id);
      setSaved(rows=>rows.filter(row=>row.id!==item.id));
      if(item.id===model.id)choose(empty);
    });
  }
  return <fieldset disabled={castingBusy} className="min-w-0 space-y-3">
    <legend className="font-serif text-2xl">Your model</legend>
    <div className="grid grid-cols-3 gap-1 rounded-xl bg-subtle p-1">
      {["Upload photo","My models","Product only"].map(tab=>
        <button type="button" key={tab} aria-pressed={source===tab}
          className="min-h-11 rounded-lg px-1 text-sm font-semibold text-muted aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm"
          onClick={()=>{
            show(tab);setError("");
            if(tab==="Product only")choose({mode:"product",source:tab,name:tab});
            else if(model.mode==="product")choose(empty);
          }}>{tab}</button>)}
    </div>
    {source==="Upload photo"&&<>
      <p className="text-sm text-muted">Use a clear, well-lit photo of one adult facing the camera. Only use photos you have permission to share.</p>
      <div className="flex flex-wrap gap-2">
        <label className={button+" relative cursor-pointer overflow-hidden focus-within:ring-2"}>
          <Upload className="mr-2 inline" size={16}/>{model.source==="Upload photo"?"Replace photo":"Upload model photo"}
          <input type="file" className="absolute inset-0 cursor-pointer opacity-0" accept="image/*" onChange={e=>{
            const file=e.target.files?.[0];e.target.value="";if(file)upload(file);
          }}/>
        </label>
      </div>
    </>}
    {source==="My models"&&<div className="max-h-80 overflow-auto">
      {photos?.length>0&&<button type="button" className={button} onClick={()=>selectFile(runway+"/"+photos[0].id+"/file",{name:"Runway photo",runway:true})}>Use my Runway photo</button>}
      {saved===null&&<p role="status">Loading models…</p>}
      {(photos===false||saved===false)&&<p role="alert">Could not load {saved===false?"saved models":"Runway"}. <button type="button" className="underline" onClick={()=>reload(n=>n+1)}>Retry</button></p>}
      {saved?.length===0&&<p className="py-3 text-sm text-muted">Save a photo from Upload photo to reuse it here.</p>}
      {saved&&saved.map(item=><SavedPhoto key={item.id} item={item} selected={model.id===item.id}
        choose={()=>selectFile(base+"/"+item.id+"/photo",item)} remove={()=>remove(item)}/>)}
    </div>}
    {source!==model.source?null:model.mode==="reference"?<div className="space-y-3 rounded-xl border border-line p-3">
      <div className="flex items-center gap-3">
        {preview&&<img src={preview} alt="Selected model" className="h-24 w-20 shrink-0 rounded-lg bg-subtle object-contain"/>}
        <div className="min-w-0"><p className="text-xs text-muted">{model.id?"Saved in My models":"Selected model"}</p>
          <strong className="block truncate">{model.name}</strong>
          <button type="button" className="min-h-11 text-sm underline" onClick={()=>choose(empty)}>Remove selection</button></div>
      </div>
      <p className="text-xs text-muted">Each shot uses this person’s appearance. Details may vary. Both images go to the AI provider when you generate.</p>
      {!model.id&&<div className="flex flex-wrap items-end gap-2">
        <label className="min-w-32 flex-1">Model name (optional)<input maxLength={60} value={name} placeholder="Name to save" onChange={e=>setName(e.target.value)}/></label>
        <button type="button" className={button} onClick={save}><Plus size={15} className="inline"/> Save to My models</button>
        <p className="w-full text-xs text-muted">Saving is private and uses no credits.</p>
      </div>}
    </div>:<p className="text-sm text-muted">Show the garment without a person.</p>}
    {castingBusy&&<p role="status">Preparing model…</p>}
    {error&&<p role="alert">{error}</p>}
  </fieldset>;
}
