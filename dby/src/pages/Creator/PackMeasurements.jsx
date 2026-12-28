import {useId,useState} from "react";
import {chartProblems,convertChart,gradedRow,maxSizes,measurementViews,resizeChart,sampleReady,sizingFor,standardSizes} from "./packSizing";
import "./PackMeasurements.css";
import PackMeasurementImport from "./PackMeasurementImport";

function Diagram({src,view,arrows,start,pick}){
  const id=useId();
  return <figure className="pm-figure">
    <div className="pm-image">
      <img draggable={false} alt={view} src={src}/>
      {pick&&<button type="button" className="pm-place" aria-label="Mark measurement point" onClick={e=>{
        const box=e.currentTarget.getBoundingClientRect();
        if(!box.width||!box.height)return;
        const percent=n=>Math.max(0,Math.min(100,Math.round(n*10000)/100));
        pick(e.detail?[percent((e.clientX-box.left)/box.width),percent((e.clientY-box.top)/box.height)]:[50,50]);
      }}/>}
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs><marker id={id} markerWidth="4" markerHeight="4" markerUnits="userSpaceOnUse" orient="auto-start-reverse" refX="4" refY="2">
          <path d="M0 0L4 2L0 4Z" fill="#075847" stroke="white" strokeWidth=".15"/>
        </marker></defs>
        {arrows.map((a,i)=>a?.view===view&&<g key={i}>
          <line x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} stroke="white" strokeWidth="1.2"/>
          <line x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} stroke="#075847" strokeWidth=".6" markerStart={"url(#"+id+")"} markerEnd={"url(#"+id+")"}/>
        </g>)}
      </svg>
      {arrows.map((a,i)=>a?.view===view&&<span key={i} style={{left:(a.x1+a.x2)/2+"%",top:(a.y1+a.y2)/2+"%"}}>{i+1}</span>)}
      {start&&<span style={{left:start[0]+"%",top:start[1]+"%"}}>+</span>}
    </div>
    <figcaption>{view}</figcaption>
  </figure>;
}

export function MeasurementSheet({pack,figures}){
  const {sizes,base,steps,arrows}=sizingFor(pack);
  const views=measurementViews.filter(v=>arrows.some(a=>a?.view===v));
  return <div className="pm-sheet">
    <strong>Sample size {base} · {pack.units}</strong>
    {views.length>0&&<div className="pm-diagrams">{views.map(v=>figures[v]?
      <Diagram key={v} view={v} src={figures[v]} arrows={arrows}/>:<p key={v}>Missing view — {v}</p>)}</div>}
    {Array.from({length:Math.ceil(sizes.length/5)},(_,group)=>{
      const offset=group*5,cols=sizes.slice(offset,offset+5);
      return <table key={group}>
        <thead><tr><th>Point of measure</th>{cols.map(s=><th key={s} className={s===base?"pm-base":""}>{s}</th>)}<th>Tol.</th><th>Step</th></tr></thead>
        <tbody>{pack.measurements.map((row,i)=><tr key={i}>
          <td>{i+1}. {row[0]||"—"}</td>
          {cols.map((s,j)=><td key={s} className={s===base?"pm-base":""}>{row[offset+j+1]||"—"}</td>)}
          <td>{row.at(-1)||"—"}</td><td>{steps[i]||"—"}</td>
        </tr>)}</tbody>
      </table>;
    })}
    <p>Step is the change per size in chart order. Arrows show placement only.</p>
    <b>{pack.verified&&sampleReady(pack)?(pack.sizing?"Creator checked the "+base+" measurements against a sample. Other sizes require confirmation.":"Measurements marked verified by the creator."):"Draft measurements — check a physical sample before cutting."}</b>
  </div>;
}

function ArrowInput({figures,arrow,set,index}){
  const views=measurementViews.filter(v=>figures[v]);
  const [view,choose]=useState(views.includes(arrow?.view)?arrow.view:views[0]);
  const [start,mark]=useState(null);
  const source=views.includes(view)?view:views[0];
  return <div className="space-y-2">
    <label>Measurement drawing<select value={source} onChange={e=>{choose(e.target.value);mark(null);}}>
      {views.map(v=><option key={v}>{v}</option>)}</select></label>
    <p role="status">{start?"Tap the end point.":"Tap two points to "+(arrow?"replace":"draw")+" the arrow. Enter the real length separately."}</p>
    {source&&<Diagram view={source} src={figures[source]} start={start} arrows={arrow?[...Array(index).fill(null),arrow]:[]} pick={point=>{
      if(!start)return mark(point);
      if(Math.hypot(start[0]-point[0],start[1]-point[1])<1)return;
      set({view:source,x1:start[0],y1:start[1],x2:point[0],y2:point[1]});
      mark(null);
    }}/>}
    {start&&<button type="button" onClick={()=>mark(null)}>Cancel drawing</button>}
    {arrow&&<button type="button" onClick={()=>{set(null);mark(null);}}>Remove arrow · {arrow.view}</button>}
  </div>;
}

export function MeasurementInputs({pack,update,figures}){
  const sizing=sizingFor(pack);
  const {sizes,base,steps,arrows}=sizing;
  const rows=pack.measurements;
  const [point,select]=useState(0);
  const [custom,type]=useState("");
  const [error,say]=useState("");
  const i=Math.min(point,Math.max(0,rows.length-1)),row=rows[i];
  function save(next){
    say("");
    update({...next,verified:false});
  }
  function attempt(fn){
    try{save(fn());}catch(e){say(e.message);}
  }
  function patch(data){
    save({...pack,sizing:{...sizing,...data}});
  }
  const replace=(list,value)=>list.map((old,j)=>j===i?value:old);
  function field(j,value){
    const next=row.slice();next[j]=value;
    save({...pack,measurements:replace(rows,next)});
  }
  function add(label){
    const next=[...sizes,label.trim()];
    if(next.every(s=>standardSizes.includes(s)) && sizes.every((s,j)=>!j||standardSizes.indexOf(s)>standardSizes.indexOf(sizes[j-1])))
      next.sort((a,b)=>standardSizes.indexOf(a)-standardSizes.indexOf(b));
    attempt(()=>resizeChart(pack,next));
    type("");
  }
  function move(j,by){
    const next=sizes.slice();
    next.splice(j,1);next.splice(j+by,0,sizes[j]);
    save(resizeChart(pack,next));
  }
  function grade(overwrite){
    if(overwrite&&!window.confirm("Replace every other size in this row using the sample and step?"))return;
    attempt(()=>({...pack,sizing,measurements:replace(rows,gradedRow(pack,i,overwrite))}));
  }
  return <div className="pm-tools space-y-3">
    <div className="pm-grid">
      <label>Units<select value={pack.units} onChange={e=>attempt(()=>convertChart(pack,e.target.value))}>
        <option value="cm">cm</option><option value="in">in</option></select></label>
      <label>Sample size<select value={base} onChange={e=>patch({base:e.target.value})}>
        {sizes.map(s=><option key={s}>{s}</option>)}</select></label>
    </div>
    <PackMeasurementImport key={JSON.stringify([pack.id,pack.units,base,sizes])} pack={pack}
      apply={(next,index)=>{save(next);select(index)}}/>
    <details><summary>Manage sizes ({sizes.length})</summary>
      {sizes.map((s,j)=><div className="pm-size" key={s}>
        <strong>{s}</strong>
        <button type="button" aria-label={"Move "+s+" earlier"} disabled={!j} onClick={()=>move(j,-1)}>↑</button>
        <button type="button" aria-label={"Move "+s+" later"} disabled={j===sizes.length-1} onClick={()=>move(j,1)}>↓</button>
        <button type="button" aria-label={"Remove "+s} disabled={sizes.length===1} onClick={()=>{
          if(!rows.some(r=>r[j+1].trim())||window.confirm("Remove "+s+" and its measurements?"))
            save(resizeChart(pack,sizes.filter(v=>v!==s)));
        }}>×</button>
      </div>)}
      {sizes.length<maxSizes&&<>
        <label>Add standard size<select value="" onChange={e=>add(e.target.value)}>
          <option disabled value="">Choose a size</option>
          {standardSizes.filter(s=>!sizes.includes(s)).map(s=><option key={s}>{s}</option>)}
        </select></label>
        <label>Custom size<input maxLength={16} value={custom} onChange={e=>type(e.target.value)}/></label>
        <button type="button" disabled={!custom.trim()} onClick={()=>add(custom)}>Add custom size</button>
      </>}
    </details>
    {error&&<p role="alert">{error}</p>}
    {row&&<>
      <label>Point of measure<select value={i} onChange={e=>{select(Number(e.target.value));say("");}}>
        {rows.map((r,j)=><option value={j} key={j}>{j+1}. {r[0]||"New point"}</option>)}</select></label>
      <label>Point name<input value={row[0]} maxLength={100} onChange={e=>field(0,e.target.value)}/></label>
      <div className="pm-grid">
        {sizes.map((s,j)=><label key={s}>{s}{s===base?" · sample":""}
          <input inputMode="decimal" maxLength={100} value={row[j+1]} onChange={e=>field(j+1,e.target.value)}/></label>)}
        <label>Tolerance ±<input inputMode="decimal" value={row.at(-1)} maxLength={100} onChange={e=>field(row.length-1,e.target.value)}/></label>
        <label>Grade step<input value={steps[i]} maxLength={24} onChange={e=>patch({steps:replace(steps,e.target.value)})}/></label>
      </div>
      <p>Step adds or subtracts {pack.units} per size from {base}. Grade this point in chart order.</p>
      <div className="flex flex-wrap gap-1">
        <button type="button" onClick={()=>grade(false)}>Fill blanks</button>
        <button type="button" onClick={()=>grade(true)}>Regrade row</button>
      </div>
      <ArrowInput key={i} index={i} figures={figures} arrow={arrows[i]} set={arrow=>patch({arrows:replace(arrows,arrow)})}/>
      <button type="button" onClick={()=>{
        if(row.slice(1).some(v=>v.trim())&&!window.confirm("Remove this point and all its measurements?"))return;
        const omit=list=>list.filter((_,j)=>j!==i);
        save({...pack,measurements:omit(rows),sizing:{...sizing,steps:omit(steps),arrows:omit(arrows)}});
        select(0);
      }}>Remove point</button>
    </>}
    <button type="button" className="studio-primary" disabled={rows.length>=50} onClick={()=>{
      save({...pack,measurements:[...rows,Array(sizes.length+2).fill("")],sizing:{...sizing,steps:[...steps,""],arrows:[...arrows,null]}});
      select(rows.length);
    }}>+ Add measurement point</button>
    <label><input type="checkbox" checked={!!pack.verified} disabled={!pack.verified&&!sampleReady(pack)}
      onChange={e=>update({...pack,sizing,verified:e.target.checked})}/>I checked size {base} against a physical sample</label>
    {!sampleReady(pack)&&<p>{chartProblems(pack)[0]}</p>}
  </div>;
}
