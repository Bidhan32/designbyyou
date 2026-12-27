import {useState,useRef} from "react";
import {Check, Sparkles} from "lucide-react";
import DrawingSplit from "./DrawingSplit";
import PackSheet from "./PackSheet";
import {pageLimit} from "./packPages";
import {choices,composePack,initialSelection,maxPages,planJobs} from "./packGeneration";
import {propose} from "./technicalPackIO";

const jobNames={specs:"Garment specifications",drawings:"Front and back drawings"};
const button="min-h-11 rounded-lg border border-line px-4 text-sm font-semibold";
export default function PackGenerator({pack,images,figures,run,apply,cancel}){
  const [selected,setSelected]=useState(()=>initialSelection(pack,figures));
  const [results,setResults]=useState({});
  const [review,setReview]=useState(false);
  const [failure,setFailure]=useState("");
  const [step,setStep]=useState("");
  const panel=useRef(null);
  const [fillMissing,fill]=useState(false);
  const jobs=planJobs(selected,fillMissing?{}:figures);
  const drawings=selected.drawings && results.drawings
    ? Object.fromEntries(Object.entries(results.drawings).filter(([key])=>!figures[key]))
    : null;
  const pending=jobs.filter(key=>!results[key]);
  const count=maxPages(pack,figures,selected);
  const {draft,skipped,added}=composePack(pack,figures,selected,results);
  const flatCount=["Front flat","Back flat"].filter(k=>figures[k]).length;
  const revised=["materials","measurements","construction"].filter(k=>selected[k]).map(k=>choices[k]);
  const available=Object.values(selected).some(Boolean);
  const changed=JSON.stringify(draft)!==JSON.stringify(pack)||!!drawings;
  const top=()=>requestAnimationFrame(()=>panel.current?.scrollIntoView?.({block:"start"}));

  function generate(){
    top();
    run("Preparing your technical pack",async()=>{
      setFailure("");
      const complete={...results};
      for(const key of pending){
        setStep(jobNames[key]);
        try{
          const response=await propose(key,images);
          if(!response[key])throw new Error("No usable response. Check your connection.");
          Object.assign(complete,response);
          setResults({...complete});
        }catch(error){
          setFailure(jobNames[key]+" unavailable. "+(error.response?.data?.message||error.message||"Please retry."));
          setStep("");
          setReview(!!complete.specs || !!complete.drawings);
          top();
          return;
        }
      }
      setStep("");
      setReview(true);
      top();
    });
  }
  return <section ref={panel} className="tp-generator space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-widest">Tech Pack Studio</p>
        <h3 className="font-serif text-2xl">{review?"Review your draft":"Generate complete tech pack"}</h3></div>
      <button className={button} type="button" onClick={cancel}>{results.specs||results.drawings?"Discard draft":"Back to editor"}</button>
    </div>
    {failure&&<div role="alert" className="space-y-2 rounded-xl border border-line p-3">
      <p>{failure}</p>
      {review&&<p>The preview keeps completed work. Apply it now or retry the missing step.</p>}
      {review&&<button className={button} type="button" onClick={generate}>Retry missing step · up to {pending.length*10} credits</button>}
    </div>}
    {step&&<p role="status">{step} in progress. Keep this tab open.</p>}
    {!review?<div className="tp-options">
      <div>
        <h4 className="mb-2 font-semibold">Choose what to prepare</h4>
        <p className="mb-3 text-sm text-muted">Garment views and existing pages stay in the pack. Uncheck any specifications you want to keep unchanged.</p>
        <div className="tp-choices">
          {Object.entries(choices).map(([key,label])=>{
            const disabled=key==="campaign"&&!figures["Campaign reference"];
            return <label key={key} className={disabled?"opacity-60":""}>
              <input type="checkbox" disabled={disabled} checked={selected[key]} onChange={e=>setSelected({...selected,[key]:e.target.checked})}/>
              {label}{key==="hardware"&&" (if visible)"}{disabled&&" (add a look first)"}
            </label>;
          })}
        </div>
      </div>
      <div className="rounded-xl border border-line bg-subtle p-4 space-y-3 text-sm">
        <div className="flex gap-2">{["Front","Back"].filter(k=>images[k]).map(k=><img key={k} src={images[k]} alt={k} className="h-24 min-w-0 flex-1 rounded-lg bg-white object-contain"/>)}</div>
        <p>{images.Back?"Using front and back views.":"Front only. Unseen details will be inferred."}</p>
        {selected.drawings&&flatCount===2&&<p>Reusing both saved drawings.</p>}
        {selected.drawings&&flatCount===1&&<label><input type="checkbox" checked={fillMissing||!!drawings} disabled={!!drawings}
          onChange={e=>fill(e.target.checked)}/>Generate the missing view and keep my existing drawing</label>}
        {jobs.map(key=><div key={key} className="flex justify-between gap-2"><span>{jobNames[key]}</span><b>{results[key]?"Ready":"10 credits"}</b></div>)}
        <p className="font-semibold">Up to {count} pages · {pending.length*10} credits maximum</p>
        <p>Each completed AI request costs 10 credits, even if a later step fails. Reused results are free. Discarding a result does not refund its cost.</p>
        {revised.length>0&&<p>Applying replaces {revised.join(", ")}{selected.measurements?" (sizes reset to S/M/L in cm, clearing arrows, grading and verification)":""}.</p>}
        {count>pageLimit&&<p role="alert">Choose fewer sections to stay within {pageLimit} pages.</p>}
        <button type="button" className="studio-primary" disabled={!available||count>pageLimit||!images.Front} onClick={generate}>
          {pending.length?"Generate draft":"Preview without charge"}</button>
      </div>
    </div>:<>
      <p className="text-sm">Review all estimates with a sample. No changes have been saved. {added.length} new pages.</p>
      {drawings&&<DrawingSplit result={results} change={setResults}/>}
      {drawings&&<p className="text-sm">Compare the flats against your original. Check that the front and back are separated correctly.</p>}
      {results.specs&&revised.length>0&&<p className="text-sm">Replaces {revised.join(", ")}{selected.measurements?" in cm. Verify the new measurements.":"."}</p>}
      {skipped.length>0&&<p>Skipped for insufficient visual evidence: {skipped.join(", ")}.</p>}
      <PackSheet pack={draft} figures={{...figures,...drawings}}/>
      <div className="tp-apply flex flex-wrap gap-3">
        <button type="button" className={button} onClick={()=>{setReview(false);setFailure("");top();}}>Adjust selection</button>
        <button type="button" className="studio-primary flex-1" disabled={!changed||draft.pages.length>pageLimit}
          onClick={()=>apply(draft,drawings)}><Check className="inline" size={16}/> Apply draft</button>
      </div>
    </>}
  </section>;
}

export function GenerateButton({open}){
  return <button type="button" className="min-h-11 rounded-lg bg-action px-4 text-sm font-semibold text-on-action" onClick={open}>
    <Sparkles size={16} className="mr-2 inline"/>Generate complete tech pack</button>;
}
