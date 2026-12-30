import {useState} from "react";
import FabricPicker from "./FabricPicker";
import {fabricName} from "../brushes/fabricMaterial.js";

export default function PanelFabric({owner,uploads,regions,disabled,onApply,setBusy}){
  const [open,setOpen]=useState(false);
  const [choice,setChoice]=useState(null);
  const [settings,setSettings]=useState({scale:1,rotation:0,opacity:1});
  const [message,setMessage]=useState("");
  async function apply(){
    if(!choice||disabled||!regions.length)return;
    setBusy(true);
    setMessage("");
    try{
      const panels=Object.fromEntries(regions.map(id=>[id,{...settings,fabric:choice.fabric}]));
      const saved=await onApply(regions,"pattern",{tile:choice.tile,panels});
      setMessage(saved ? `${fabricName(choice.fabric)} added to ${regions.length} selected panel(s).` : "Fabric wasn’t applied. Check your selection and try again.");
    }catch{
      setMessage("Couldn’t apply fabric. Try fewer panels.");
    }finally{setBusy(false);}
  }
  return <div className="my-2 min-w-0 space-y-2 text-xs">
    <button type="button" data-guide="panel-fabric" aria-expanded={open} onClick={()=>setOpen(!open)}
      className="min-h-11 w-full rounded-md border border-line bg-surface text-action">{open?"Close fabric library":"Choose fabric"}</button>
    {open&&<fieldset disabled={disabled} className="min-w-0 space-y-2">
      <FabricPicker owner={owner} uploads={uploads} selected={choice?.fabric} onChoose={(fabric,canvas,src)=>{
        setMessage("");
        setChoice({fabric,tile:src||canvas.toDataURL("image/png")});
      }}/>
      {choice&&<>
        <div className="relative h-24 overflow-hidden rounded-md bg-surface" role="img" aria-label="Fabric repeat preview">
          <div className="absolute -inset-full" style={{backgroundImage:`url(${choice.tile})`,backgroundSize:`${72*settings.scale}px auto`,
            transform:`rotate(${settings.rotation}deg)`,opacity:settings.opacity}}/>
        </div>
        {[["scale","Repeat size",10,300,5],["rotation","Angle",-180,180,1],["opacity","Opacity",1,100,1]].map(([key,label,min,max,step])=>{
          const factor=key==="rotation"?1:100;
          const value=Math.round(settings[key]*factor);
          return <label key={key} className="block">{label} {value}{factor===1?"°":"%"}
            <input className="block h-8 w-full" type="range" min={min} max={max} step={step} value={value}
              onChange={event=>{setMessage("");setSettings({...settings,[key]:Number(event.target.value)/factor});}}/>
          </label>;
        })}
        <button type="button" disabled={!regions.length} onClick={apply}
          className="min-h-11 w-full rounded-md bg-action text-on-action disabled:opacity-50">
          {regions.length?`Apply fabric to ${regions.length} panel${regions.length===1?"":"s"}`:"Select a panel first"}
        </button>
        <p role="status">{message}</p>
      </>}
    </fieldset>}
  </div>;
}
