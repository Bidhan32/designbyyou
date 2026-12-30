import React, { useEffect, useMemo, useRef, useState } from "react";
import { recipeId } from "../templates/ModularGarment.js";
import { library, defaults, choose, looks, controls, extendedPanels, artworkBounds } from "../templates/GarmentLibrary.js";
import { createClothingTemplatePreview, getClothingTemplate } from "../templates/ClothingTemplates.js";

const crops = {
  neck:"115 25 170 135", collar:"115 25 170 135", pocket:"112 92 176 110",
  sleeve:"0 35 163 266", cuff:"0 128 139 168", bodice:"92 25 216 248",
  skirt:"22 194 356 315", hem:"22 194 356 315", looks:"0 25 400 480",
};
function Swatch({parts,active}) {
  const group=active==="hem" ? (parts.skirt==="none"?"bodice":"skirt") : active==="neck"?"bodice":active;
  let crop=active==="hem" && parts.skirt==="none"?crops.bodice:crops[active];
  if (active==="cuff") {
    const box=artworkBounds(parts,"LeftCuff");
    crop=[box.x-10,box.y-28,box.width+20,60].join(" ");
  }
  return <svg aria-hidden="true" viewBox={crop}
    className="mb-1 h-16 w-full rounded-md bg-white">
    {extendedPanels(parts,"front").map(panel=><g key={panel.id} stroke="#292726" strokeWidth="2.5" strokeLinejoin="round">
      <path d={panel.d} fill={panel.group===group?"#e6c580":"#f1f1f1"}/>
      {panel.detail && <path d={panel.detail} fill="none" strokeWidth="1.5"/>}
    </g>)}
  </svg>;
}

export default function GarmentBuilder({ initial, busy, onApply, onClose }) {
  const dialog = useRef(null);
  const [parts,setParts] = useState(initial?.template.recipe || defaults);
  const values = parts.cuff===undefined ? {...defaults,...parts,cuff:parts.sleeve==="balloon"?"band":"none"} : parts;
  const [colours,setColours] = useState(initial?.colours || {});
  const [active,setActive] = useState("bodice");
  const [error,setError] = useState("");
  const template = useMemo(()=>getClothingTemplate(recipeId(parts)),[parts]);
  const preview = useMemo(()=>createClothingTemplatePreview(template,colours,initial?.artwork),
    [template,colours,initial]);
  const regions = template.colourRegions.filter(r=>r.group===active);
  const colour = colours[regions[0]?.id] || "#ffffff";
  const {label,choices} = active==="looks" ? {label:"Complete looks",choices:looks} : library[active];
  const sliders = {sleeve:["sleeveLength","sleeveWidth"],neck:["depth"],
    bodice:parts.skirt==="none"?["length"]:["waist"],skirt:parts.skirt==="none"?["length"]:["waist","length"]};
  const button = "min-h-11 rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-subtle aria-pressed:border-action aria-pressed:bg-action aria-pressed:text-on-action disabled:opacity-50";

  useEffect(()=>{
    const node = dialog.current;
    node.showModal();
    return ()=>node.close();
  },[]);

  async function apply() {
    setError("");
    try {
      if (await onApply(template,colours)) onClose();
      else setError("Unable to apply. Check that the garment and its layer are visible and unlocked.");
    } catch (e) {
      setError(e.message || "Could not apply this garment.");
    }
  }

  return <dialog ref={dialog} aria-labelledby="builder-heading"
    onCancel={e=>{e.preventDefault();if(!busy) onClose();}}
    onKeyDown={e=>e.stopPropagation()}
    className="m-auto w-[96vw] max-w-5xl rounded-2xl border border-line bg-surface p-0 text-ink backdrop:bg-black/70">
    <div className="flex max-h-[90dvh] flex-col">
      <header className="flex items-center justify-between border-b border-line px-4 py-2">
        <h2 id="builder-heading" className="text-lg font-bold">Garment Builder</h2>
        <button type="button" className={button} disabled={busy} onClick={onClose}>Cancel</button>
      </header>
      <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[1fr_23rem] md:grid-rows-1">
        <div className="flex min-w-0 items-center justify-center bg-white p-2">
          <img src={preview} className="h-[28dvh] w-full object-contain md:h-auto md:max-h-[58dvh]"
            alt="Live front and back garment preview" />
        </div>
        <div className="min-h-0 min-w-0 space-y-3 overflow-y-auto overscroll-contain p-3">
          <div className="grid grid-cols-3 gap-1" role="group" aria-label="Garment components">
            {Object.entries({looks:{label:"Looks"},...library}).map(([key,component])=>
              <button type="button" key={key} disabled={busy} aria-pressed={active===key}
                className="min-h-11 rounded-lg border border-line text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action"
                onClick={()=>setActive(key)}>
                {component.label}
              </button>)}
          </div>
          {active==="cuff" && parts.sleeve==="none" ? <p className="text-sm">Choose a sleeve first to attach cuffs.</p> :
          <fieldset disabled={busy}>
            <legend className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">{label}</legend>
            <div className="grid grid-cols-3 gap-2">
              {Object.entries(choices).map(([value,option])=>{
                const next=active==="looks"?option.parts:choose(values,active,value);
                return <button type="button" key={value}
                  className="rounded-lg border border-line p-1 text-xs font-semibold aria-pressed:border-action aria-pressed:bg-action aria-pressed:text-on-action"
                  aria-pressed={active==="looks"?recipeId(parts)===recipeId(next):values[active]===value}
                  onClick={()=>{if(active==="looks" || values[active]!==value)setParts(next);}}>
                  <Swatch parts={next} active={active}/>{active==="looks"?option.label:option}
                </button>;
              })}
            </div>
          </fieldset>}
          {!(active==="sleeve" && parts.sleeve==="none") && sliders[active]?.map(key=>{
            const [title,min,max]=controls[key];
            return <div key={key}>
              <div className="flex justify-between text-xs font-semibold">
                <label htmlFor={"builder-"+key}>{title}</label>
                <button type="button" disabled={busy} aria-label={"Reset "+title}
                  onClick={()=>setParts(choose(values,key,100))}>{values[key]}% · Reset</button>
              </div>
              <input type="range" id={"builder-"+key} min={min} max={max} value={values[key]} disabled={busy}
                className="h-9 w-full accent-action" onChange={e=>setParts(choose(values,key,Number(e.target.value)))}/>
            </div>;
          })}
          {regions.length>0 && <label className="flex items-center justify-between gap-2 text-sm">
            {active==="pocket"?"Colour front pockets":"Colour both views"}
            <input type="color" disabled={busy} value={colour} className="h-11 w-16 cursor-pointer"
              onChange={e=>setColours({...colours,...Object.fromEntries(regions.map(r=>[r.id,e.target.value]))})}/>
          </label>}
          <p className="text-xs leading-5 text-muted">Front and back update together. Select the placed garment to edit individual panels and fabrics.</p>
          {error && <p role="alert" className="text-sm font-semibold">{error}</p>}
        </div>
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line p-3">
        <span className="text-xs text-muted">2D flat · {template.colourRegions.length} editable panels</span>
        <button type="button" disabled={busy || !preview} onClick={apply}
          className="min-h-11 rounded-lg bg-action px-4 text-sm font-bold text-on-action disabled:opacity-50">
          {busy?"Preparing…":initial?"Apply changes":"Place on canvas"}
        </button>
      </footer>
    </div>
  </dialog>;
}
