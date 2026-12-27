import {useState} from "react";
import {chartProblems,sampleReady,sizingFor} from "./packSizing";
import {pagesFor} from "./packPages";
import API from "../../api/axios";

export function PackChecks({pack}){
  const pages=pagesFor(pack);
  const visible=kind=>pages.some(p=>p.kind===kind);
  const {base}=sizingFor(pack);
  const problems=visible("measurements")?chartProblems(pack,true):["No measurement page included."];
  const issues=[];
  if(!pack.style.trim())issues.push("Add the style name.");
  if(!visible("materials")||!pack.materials.some(r=>r[0].trim()&&r[1].trim()))issues.push("Confirm components and materials.");
  if(!visible("construction")||!pack.notes.trim())issues.push("Confirm construction instructions.");
  if(!visible("measurements")||!pack.verified||!sampleReady(pack))issues.push("Check sample size "+base+" against a physical sample.");
  if(pages.some(p=>p.kind==="fabric"&&!p.fabric.composition.trim()))issues.push("Confirm fibre composition.");
  if(pages.some(p=>p.kind==="colourway"&&!p.colours.length))issues.push("Add colours to empty colourways.");
  issues.push(...problems);
  return <section className="no-print my-3 rounded-lg border border-line p-3 text-sm">
    <strong>Production checklist · {issues.length?issues.length+" to review":"Core fields complete"}</strong>
    <ul className="list-disc pl-5">{issues.slice(0,5).map((issue,i)=><li key={i}>{issue}</li>)}</ul>
    {issues.length>5&&<details><summary>Show remaining checks</summary>{issues.slice(5).map((issue,i)=><p key={i}>{issue}</p>)}</details>}
    <p>Confirm all sizes, trims, colours and AI estimates with the designer before cutting.</p>
  </section>;
}

import {changes} from "./packCompare";
export function ComparePacks({url,original,current,archived}){
  const [rows,set]=useState(null);
  const [busy,lock]=useState(false);
  const [error,say]=useState("");
  async function compare(){
    if(rows){set(null);return;}
    lock(true);say("");
    try{
      const other=original||(await API.get(url)).data.document;
      set(archived?changes(current,other):changes(other,current));
    }catch{say("Could not compare these revisions. Refresh and try again.");}
    finally{lock(false);}
  }
  return <div className="no-print w-full min-w-0 text-sm">
    <button type="button" disabled={busy} className="min-h-11 underline" onClick={compare}>
      {busy?"Comparing…":rows?"Hide comparison":archived?"Compare with current cloud save":"Compare with previous shared revision"}
    </button>
    {error&&<p role="alert">{error}</p>}
    {rows&&<div className="max-h-80 overflow-auto rounded border border-line p-2">
      {!rows.length&&<p>No changes found.</p>}
      {rows.map(([key,a,b])=><div key={key} className="grid gap-1 border-b border-line py-2 [overflow-wrap:anywhere] sm:grid-cols-3">
        <b>{key}</b><span>Before · {a||"—"}</span><span>After · {b||"—"}</span>
      </div>)}
    </div>}
  </div>;
}
