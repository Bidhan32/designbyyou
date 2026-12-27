import {useState} from "react";
import {fabricFields,colour,validHex,swatches} from "./packFabrics";
import "./PackMaterials.css";

export function FabricSheet({page,figures}){
  const src=figures[page.view];
  return <div className="pf-sheet">
    {src?<figure><img src={src} alt={page.fabric.name||"Fabric swatch"}/>
      <figcaption>Surface reference · Scale and colour to be confirmed</figcaption></figure>
      :<p>{page.view?"Missing swatch":"Physical swatch pending"}</p>}
    <table><tbody>{Object.entries(fabricFields).map(([key,label])=>
      <tr key={key}><th>{label}</th><td>{page.fabric[key]||"—"}</td></tr>)}</tbody></table>
  </div>;
}

export function ColourSheet({page}){
  return <div>
    <div className="pf-band">{page.colours.map(({hex},i)=><span key={i} style={{backgroundColor:hex}}/>)}</div>
    {page.colours.length?<table><thead><tr><th>Placement</th><th>Colour</th><th>HEX</th><th>Reference</th></tr></thead>
      <tbody>{page.colours.map((c,i)=><tr key={i}><td>{c.placement||"—"}</td>
        <td><i className="pf-chip" style={{backgroundColor:c.hex}}/>{c.name||"—"}</td>
        <td>{c.hex.toUpperCase()}</td><td>{c.code||"—"}</td></tr>)}</tbody></table>
      :<p>Add colours from approved samples.</p>}
    <p className="pf-caption">Digital colours are indicative. Match a physical sample before dyeing or printing.</p>
  </div>;
}

export function FabricInputs({page,edit,figures,upload}){
  return <div className="space-y-3">
    <label>Fabric swatch<select value={page.view} onChange={e=>edit({view:e.target.value})}>
      <option value="">No swatch</option>
      {swatches.filter(k=>figures[k]||k===page.view).map(k=><option key={k} value={k}>{k}{!figures[k]?" (missing)":""}</option>)}
    </select></label>
    {figures[page.view]&&<img className="pf-preview" alt="Selected textile" src={figures[page.view]}/>}
    <label>Upload a swatch<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
      const file=e.target.files[0];e.target.value="";
      if(file)upload(file);
    }}/></label>
    <p className="text-xs">Use supplier specifications. Leave unknown fields blank.</p>
    {Object.entries(fabricFields).map(([key,title])=>{
      const Field=key==="care"?"textarea":"input";
      return <label key={key}>{title}
        <Field maxLength={key==="care"?400:120} value={page.fabric[key]} onChange={e=>edit({fabric:{...page.fabric,[key]:e.target.value}})}/>
      </label>;
    })}
  </div>;
}

function HexInput({hex,onChange}){
  const [draft,set]=useState(null);
  const error=draft!==null&&!validHex(draft);
  return <label>HEX<input value={draft??hex} maxLength={7} aria-invalid={error}
    onBlur={()=>set(null)} onChange={e=>{
      const value=e.target.value.trim();
      const code=value.startsWith("#")?value:"#"+value;
      if(validHex(code)){onChange(code);set(null);}
      else set(value);
    }}/>
    {error&&<small>Use six digits, e.g. #254C45. Incomplete values revert.</small>}
  </label>;
}
function ColourSampler({src,add}){
  const [error,say]=useState("");
  function pick(e){
    const img=e.currentTarget,box=img.getBoundingClientRect();
    if(!img.naturalWidth||!box.width||!box.height)return;
    const x=Math.min(img.naturalWidth-1,Math.max(0,Math.floor((e.clientX-box.left)*img.naturalWidth/box.width)));
    const y=Math.min(img.naturalHeight-1,Math.max(0,Math.floor((e.clientY-box.top)*img.naturalHeight/box.height)));
    try{
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=1;
      const ctx=canvas.getContext("2d");
      ctx.drawImage(img,x,y,1,1,0,0,1,1);
      const [r,g,b,a]=ctx.getImageData(0,0,1,1).data;
      if(!a)return say("Choose a non-transparent part of the garment.");
      add("#"+[r,g,b].map(v=>v.toString(16).padStart(2,"0")).join(""));
      say("");
    }catch{say("This image cannot be sampled. Use Add colour instead.");}
  }
  return <details>
    <summary className="cursor-pointer text-sm font-semibold">Sample from front view</summary>
    <p className="my-2 text-xs">Tap the image to add a colour. Lighting and shadows affect the result.</p>
    <img className="pf-sampler" alt="Front view for colour sampling" src={src} crossOrigin="anonymous" draggable={false}
      onClick={pick} onError={()=>say("Image unavailable for sampling. Use Add colour instead.")}/>
    {error&&<p role="status" className="text-sm">{error}</p>}
  </details>;
}

export function ColourInputs({page,edit,figures}){
  const rows=page.colours;
  const change=(i,data)=>edit({colours:rows.map((row,n)=>n===i?{...row,...data}:row)});
  return <div className="space-y-3">
    <p className="text-sm">Name this colourway in Page title. Duplicate the page for a new variation.</p>
    {figures.Front&&rows.length<12&&<ColourSampler src={figures.Front} add={hex=>edit({colours:[...rows,colour("",hex)]})}/>}
    {rows.map((row,i)=><div className="pf-row" key={i}>
      <label>Placement<input maxLength={80} value={row.placement} onChange={e=>change(i,{placement:e.target.value})}/></label>
      <div className="pf-pair">
        <label>Colour<input type="color" value={row.hex} onChange={e=>change(i,{hex:e.target.value})}/></label>
        <HexInput hex={row.hex} onChange={hex=>change(i,{hex})}/>
      </div>
      <label>Colour name<input maxLength={80} value={row.name} onChange={e=>change(i,{name:e.target.value})}/></label>
      <label>Supplier or Pantone reference<input maxLength={80} value={row.code} onChange={e=>change(i,{code:e.target.value})}/></label>
      <button type="button" onClick={()=>edit({colours:rows.filter((_,n)=>n!==i)})}>Remove colour</button>
    </div>)}
    <button type="button" className="studio-primary" disabled={rows.length>=12}
      onClick={()=>edit({colours:[...rows,colour()]})}>+ Add colour</button>
  </div>;
}
