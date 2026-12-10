import React,{useMemo,useState} from "react";
import {Copy,Eye,EyeOff,Lock,LockOpen,Pencil,X} from "lucide-react";
import {garmentPanels,starterNames} from "./garmentColors";

export default function PanelList({seams,selected,onSelect,onChange,onDuplicate,onClose}){
  const [editing,setEditing]=useState(null);
  const [draft,setDraft]=useState("");
  const groups=useMemo(()=>{
    const result=[], seen=new Set(), counts=new Map();
    const loose=[];
    for(const panel of seams){
      if(seen.has(panel.id))continue;
      const members=garmentPanels(seams,panel);
      if(!members.length){loose.push(panel);continue;}
      const base=members.map(s=>s.name?.split(" · ")[0]).find(name=>Object.values(starterNames).includes(name)) || "Garment";
      const count=(counts.get(base)||0)+1;
      counts.set(base,count);
      result.push({name:count===1?base:base+" "+count,panels:members});
      members.forEach(s=>seen.add(s.id));
    }
    if(loose.length)result.push({name:"Sketch outlines",panels:loose});
    return result;
  },[seams]);
  function rename(e,panel){
    e.preventDefault();
    const name=draft.trim();
    if(!name)return;
    onChange(panel.id,{displayName:name},"Rename panel");
    setEditing(null);
  }
  return <section className="ms-panel-list bg-surface text-ink" aria-label="Garment panels">
    <header><strong>Panels</strong><button onClick={onClose} aria-label="Close panels"><X size={17}/></button></header>
    {groups.map(group=><fieldset key={group.panels[0].id}><legend>{group.name}</legend>
      {group.panels.map(panel=>{
        const name=panel.displayName || panel.name?.split(" · ").at(-1) || "Seam "+(seams.indexOf(panel)+1);
        return <div key={panel.id} className="ms-panel-row">
          {editing===panel.id?<form onSubmit={e=>rename(e,panel)}>
            <input aria-label="Panel name" maxLength={100} autoFocus value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();setEditing(null);}}}/>
            <button disabled={!draft.trim()}>Save</button><button type="button" onClick={()=>setEditing(null)}>Cancel</button>
          </form>:<>
            <button aria-pressed={panel.id===selected} disabled={panel.hidden || panel.locked} onClick={()=>onSelect(panel.id)}>{name}</button>
            <button title="Duplicate and hide original" aria-label={"Duplicate "+name} onClick={()=>onDuplicate(panel,name)}><Copy size={15}/></button>
            <button disabled={panel.locked} aria-label={"Rename "+name} onClick={()=>{setDraft(name);setEditing(panel.id);}}><Pencil size={15}/></button>
            <button aria-label={(panel.locked?"Unlock ":"Lock ")+name} aria-pressed={Boolean(panel.locked)} onClick={()=>onChange(panel.id,{locked:!panel.locked},panel.locked?"Unlock panel":"Lock panel")}>{panel.locked?<Lock size={16}/>:<LockOpen size={16}/>}</button>
            <button title={panel.hidden && seams.some(other=>other.id!==panel.id && (other.versionOf || other.id)===(panel.versionOf || panel.id))?"Show this version and hide its alternatives":(panel.hidden?"Show ":"Hide ")+name} aria-label={(panel.hidden?"Show ":"Hide ")+name} onClick={()=>onChange(panel.id,{hidden:!panel.hidden},panel.hidden?"Show panel":"Hide panel")}>{panel.hidden?<EyeOff size={16}/>:<Eye size={16}/>}</button>
          </>}
        </div>;
      })}
    </fieldset>)}
  </section>;
}
