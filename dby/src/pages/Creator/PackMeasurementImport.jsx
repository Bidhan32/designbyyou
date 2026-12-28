import {useState} from "react";
import API from "../../api/axios";
import {measures,formatLength} from "./bodyMeasurements";
import {dimension,sizingFor} from "./packSizing";

const around=new Set(["chest","neck","upperArm","wrist","waist","hips","thigh","knee","ankle"]);
const newPoint=key=>({key,ease:"0",half:false,target:"",original:null});

function prepare(pack,profile,choices){
  const {units,measurements}=pack;
  const sizing=sizingFor(pack);
  const column=sizing.sizes.indexOf(sizing.base)+1;
  const rows=measurements.slice(), steps=sizing.steps.slice(), arrows=sizing.arrows.slice();
  const changes=[], targets=new Set();
  for(const {key,ease,half,target,original} of choices){
    const label=measures.find(([k])=>k===key)[1];
    const title=half?"Half "+label:label+(around.has(key)?" circumference":"");
    const value=Number(((profile.cm[key]/(units==="in"?2.54:1)+dimension(ease,false,true))/(half?2:1)).toFixed(2));
    if(!(value>0&&value<=1000000))return {error:"Check the adjustment for "+label+". Enter a positive garment measurement."};
    const adding=target==="";
    const index=adding?rows.length:Number(target);
    if(adding){
      if(rows.length>=50)return {error:"The chart can hold 50 points. Choose an existing row or import fewer points."};
      if(rows.some(r=>r[0].trim().toLowerCase()===title.toLowerCase()))
        return {error:title+" already exists. Choose its row to update it."};
      rows.push([title,...sizing.sizes.map(()=>""),""]);
      steps.push("");arrows.push(null);
    }else{
      if(!original||original!==measurements[index])return {error:"The chart changed. Choose the destination for "+label+" again."};
      if(targets.has(index))return {error:"Choose a different destination for each measurement."};
      rows[index]=original.slice();
    }
    targets.add(index);
    const row=rows[index];
    changes.push({label,index,name:row[0]||"Unnamed point",before:row[column],value});
    row[column]=String(value);
  }
  return {changes,next:{...pack,verified:false,measurements:rows,sizing:{...sizing,steps,arrows}}};
}

export default function PackMeasurementImport({pack,apply}){
  const [profile,setProfile]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [choices,setChoices]=useState([]);
  const [review,setReview]=useState(null);
  const {units,measurements}=pack;
  const sizing=sizingFor(pack);
  const points=measures.filter(([k])=>profile?.cm[k]!=null);
  const result=choices.length?prepare(pack,profile,choices):null;
  const reviewing=review===measurements;
  const overwrite=result?.changes?.some(c=>c.before.trim());
  function patch(key,values){
    setChoices(choices.map(c=>c.key===key?{...c,...values}:c));
  }
  async function load(){
    setLoading(true);setError("");
    try {
      const {data}=await API.get("/creators/measurements");
      if(!Object.keys(data.cm).length) setError("Save a body measurement in Settings first.");
      else setProfile(data);
    } catch {setError("Unable to load measurements. Try again.")}
    finally {setLoading(false)}
  }
  function close(){
    setChoices([]);setReview(null);setProfile(null);
  }
  return <section className="space-y-2 rounded-md border border-line p-3">
    {!profile?<button type="button" disabled={loading} onClick={load}>{loading?"Loading...":"Use My Measurements"}</button>:<>
      <p>Sample {sizing.base} ({units}). Only the finished garment values enter the pack. Other sizes stay unchanged.</p>
      {!reviewing&&<>
        <label>Body measurement<select value="" onChange={e=>setChoices([...choices,newPoint(e.target.value)])}>
          <option disabled value="">{choices.length?"Add another point":"Choose a point"}</option>
          {points.map(([k,name])=><option key={k} disabled={choices.some(c=>c.key===k)} value={k}>{name} ({formatLength(profile.cm[k],units)} {units})</option>)}
        </select></label>
        {!!choices.length&&<p>Enter an adjustment for fit. Zero adds no ease. Half widths are calculated after adding ease.</p>}
        {choices.map(({key,ease,half,target,original})=>{
          const label=points.find(([k])=>k===key)[1];
          const stale=original&&original!==measurements[Number(target)];
          return <fieldset key={key} className="min-w-0 space-y-2 border-t border-line py-2">
            <legend>{label} ({formatLength(profile.cm[key],units)} {units})</legend>
            <label>Ease or adjustment ({units})<input type="text" maxLength={10} value={ease} onChange={e=>patch(key,{ease:e.target.value})}/></label>
            {around.has(key)&&<label><input type="checkbox" checked={half} onChange={e=>patch(key,{half:e.target.checked,target:"",original:null})}/> Use half width</label>}
            <label>Destination<select value={stale?"stale":target} onChange={e=>patch(key,{target:e.target.value,original:measurements[e.target.value]??null})}>
              {stale&&<option disabled value="stale">Choose again</option>}
              <option value="">New point</option>
              {measurements.map((r,i)=><option key={i} value={i}>{i+1}. {r[0]||"Unnamed point"}</option>)}
            </select></label>
            <button type="button" onClick={()=>setChoices(choices.filter(c=>c.key!==key))}>Remove {label}</button>
          </fieldset>;
        })}
      </>}
      {result?.error&&<p role="alert">{result.error}</p>}
      {result?.changes&&<>
        <div aria-live="polite">{result.changes.map(c=><p key={c.index}>
          {c.label} to row {c.index+1} ({c.name}) - {c.before.trim()?c.before+" to ":""}{c.value} {units}
        </p>)}</div>
        {reviewing?<>
          {overwrite&&<p role="alert">This will replace the sample values shown above. Check the destination and units before continuing.</p>}
          <button type="button" onClick={()=>setReview(null)}>Back to editing</button>
          <button type="button" className="studio-primary" onClick={()=>{apply(result.next,result.changes[0].index);close()}}>
            {overwrite?"Confirm replacement":"Apply to sample"}</button>
        </>:<button type="button" className="studio-primary" onClick={()=>setReview(measurements)}>Review import</button>}
      </>}
      <button type="button" onClick={close}>Close import</button>
    </>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
