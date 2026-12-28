import {useState} from "react";
import API from "../../api/axios";
import {measures,formatLength} from "./bodyMeasurements";
import {dimension,sizingFor} from "./packSizing";

const around=new Set(["chest","neck","upperArm","wrist","waist","hips","thigh","knee","ankle"]);

export default function PackMeasurementImport({pack,apply}){
  const [profile,setProfile]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [key,choose]=useState("");
  const [ease,adjust]=useState("0");
  const [half,halve]=useState(false);
  const [target,select]=useState("");
  const {units,measurements}=pack;
  const sizing=sizingFor(pack);
  const column=sizing.sizes.indexOf(sizing.base)+1;
  const points=measures.filter(([k])=>profile?.cm[k]!=null);
  const label=points.find(([k])=>k===key)?.[1];
  const title=half?"Half "+label:label+(around.has(key)?" circumference":"");
  const result=(profile?.cm[key]/(units==="in"?2.54:1)+dimension(ease,false,true))/(half?2:1);
  const preview=Number(result.toFixed(2));
  const row=target===""?null:measurements[Number(target)];
  const stale=target!==""&&!row;
  const duplicate=!row && measurements.some(r=>r[0].trim().toLowerCase()===title.toLowerCase());
  function reset(k){
    choose(k);adjust("0");halve(false);select("");setError("");
  }
  async function load(){
    setLoading(true);
    try {
      const {data}=await API.get("/creators/measurements");
      reset("");
      if(!Object.keys(data.cm).length) setError("Save a body measurement in Settings first.");
      else setProfile(data);
    } catch {setError("Unable to load measurements. Try again.")}
    finally {setLoading(false)}
  }
  function commit(){
    const index=row?Number(target):measurements.length;
    const next=measurements.slice();
    const point=row?row.slice():[title,...sizing.sizes.map(()=>""),""];
    point[column]=String(preview);
    next[index]=point;
    apply({...pack,measurements:next,sizing:row?sizing:{...sizing,steps:[...sizing.steps,""],arrows:[...sizing.arrows,null]}},index);
    reset("");
  }
  return <section className="space-y-2 rounded-md border border-line p-3">
    {!profile?<button type="button" disabled={loading} onClick={load}>{loading?"Loading...":"Use My Measurements"}</button>:<>
      <p>Choose a body measurement for sample {sizing.base}. Only the resulting garment value enters the pack and may be shared with it.</p>
      <label>Body measurement<select value={key} onChange={e=>reset(e.target.value)}>
        <option value="">Choose a point</option>
        {points.map(([k,name])=><option key={k} value={k}>{name} ({formatLength(profile.cm[k],units)} {units})</option>)}
      </select></label>
      {key && <>
        <label>Ease or adjustment ({units})<input type="text" maxLength={10} value={ease} onChange={e=>adjust(e.target.value)}/></label>
        <p>Enter the amount to add or subtract for fit. Zero adds no ease.</p>
        {around.has(key)&&<label><input type="checkbox" checked={half} onChange={e=>{halve(e.target.checked);select("")}}/> Use half width after adding ease</label>}
        <label>Destination<select value={target} onChange={e=>select(e.target.value)}>
          <option value="">New point - {title}</option>
          {measurements.map((r,i)=><option key={i} value={i}>{i+1}. {r[0]||"Unnamed point"}</option>)}
        </select></label>
        <p aria-live="polite">{preview>0 && preview<=1000000?
          "Sample "+sizing.base+" - "+(row?.[column]?row[column]+" to ":"")+preview+" "+units:
          "Enter an adjustment that gives a positive garment measurement."}</p>
        {stale&&<p role="alert">Choose a destination again.</p>}
        {duplicate&&<p role="alert">This point exists. Choose its row to update it.</p>}
        {!row&&measurements.length>=50&&<p>Chart full. Choose an existing row.</p>}
        <button type="button" className="studio-primary" disabled={stale||duplicate||(!row&&measurements.length>=50)||!(preview>0&&preview<=1000000)} onClick={commit}>
          {row?.[column]?"Replace sample value":"Apply to sample"}</button>
      </>}
      <button type="button" onClick={()=>setProfile(null)}>Close import</button>
    </>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
