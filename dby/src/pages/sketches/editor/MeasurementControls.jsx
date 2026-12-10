import React, { useState } from "react";
import { measurementLimits } from "./mannequinMeasurements";
const labels={height:"Height",chest:"Chest / bust",waist:"Waist",hips:"Hips"};

export default function MeasurementControls({report,field,setField,onApply,onReset,hasEdits}){
  const [unit,setUnit]=useState("cm");
  const [draft,setDraft]=useState(null);
  const [error,setError]=useState("");
  if(!report)return <span role="status">Measuring the neutral mannequin…</span>;
  const factor=unit==="cm"?1:2.54;
  const display=cm=>(cm/factor).toFixed(1);
  const [min,max]=measurementLimits(report.base[field],field);
  function apply(event){
    event.preventDefault();
    if(draft===null)return;
    const value=Number(draft)*factor;
    if(!draft.trim() || !Number.isFinite(value) || Number(draft)<Number(display(min)) || Number(draft)>Number(display(max))){
      setError("Enter a value within the displayed range.");return;
    }
    onApply(Math.max(min,Math.min(max,value)));setDraft(null);setError("");
  }
  return <div className="flex w-full flex-wrap items-center gap-2">
    <label>Landmark <select className="rounded border border-line bg-surface p-1" value={field}
      onChange={e=>{setField(e.target.value);setDraft(null);setError("");}}>
      {Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select></label>
    <form className="flex flex-wrap items-center gap-2" onSubmit={apply}>
      <input aria-label={labels[field]+" measurement"} type="number" step="any" className="w-20 rounded border border-line bg-surface p-1"
        value={draft ?? display(report.values[field])} onChange={e=>{setDraft(e.target.value);setError("");}}/>
      <select aria-label="Measurement unit" className="rounded border border-line bg-surface p-1" value={unit}
        onChange={e=>{setUnit(e.target.value);setDraft(null);setError("");}}><option>cm</option><option>in</option></select>
      <button className="rounded border border-line px-2 py-1 disabled:opacity-40" disabled={draft===null}>Apply</button>
    </form>
    <span className="text-muted">{display(min)}–{display(max)} {unit} · Neutral pose</span>
    {hasEdits && <button className="underline" onClick={()=>{onReset();setDraft(null);setError("");}}>Reset measurements</button>}
    {error && <span role="alert">{error}</span>}
  </div>;
}
