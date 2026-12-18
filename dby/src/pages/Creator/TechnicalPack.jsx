import {useState,useRef} from "react";
import {tables} from "./studioDesign";

const fields={style:"Style name",code:"Style code",season:"Season",version:"Revision"};
const headings={materials:"Bill of materials",measurements:"Garment measurements"};
const secondary="min-h-11 rounded-lg border border-line px-3 text-sm font-semibold hover:bg-subtle";
const text=value=>value||"—";

function Rows({name,pack,update}){
  const columns=tables[name],rows=pack[name];
  const change=next=>update({...pack,[name]:next});
  return <section className="space-y-2">
    <h3 className="font-serif text-xl">{headings[name]}</h3>
    <div className="overflow-x-auto">
      <table className="min-w-[640px] text-sm">
        <thead><tr>{columns.map(title=><th key={title}>{title}</th>)}<th className="w-16">Edit</th></tr></thead>
        <tbody>{rows.map((row,i)=><tr key={i}>
          {row.map((value,j)=><td key={j}>
            <input aria-label={columns[j]+" row "+(i+1)} maxLength={100} value={value} onChange={e=>{
              const next=rows.slice();next[i]=row.slice();next[i][j]=e.target.value;change(next);
            }}/>
          </td>)}
          <td><button type="button" className="min-h-11 w-full" aria-label={"Remove "+name+" row "+(i+1)} onClick={()=>change(rows.filter((_,k)=>k!==i))}>×</button></td>
        </tr>)}</tbody>
      </table>
    </div>
    <button type="button" className={secondary} onClick={()=>change([...rows,columns.map(()=>"")])}>+ Add row</button>
  </section>;
}

function Sheet({pack,images,look,flats}){
  const figures={...images,...flats,"Campaign reference":look?.src};
  return <article className="pack-sheet pack-print space-y-4">
    <p className="border-b border-line pb-2 text-xs font-bold uppercase tracking-widest">DesignByYou / Technical pack · Rev {text(pack.version)}</p>
    <h3 className="font-serif text-3xl">{pack.style||"Untitled style"}</h3>
    <p>Style code {text(pack.code)} · Season {text(pack.season)}</p>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3">
      {Object.entries(figures).map(([label,src])=>src?<figure key={label}>
        <img className="h-52 w-full rounded-lg border border-line object-contain" alt={label} src={src}/>
        <figcaption className="py-1 text-xs font-bold">{label}</figcaption>
      </figure>:null)}
    </div>
    <p className="text-xs">Visual references only. Verify generated details, dimensions and construction with a sample before production.</p>
    <div className="specs space-y-4">
      <p className="border-b border-line pb-2 font-semibold">{text(pack.style)} / {text(pack.code)} · Rev {text(pack.version)}</p>
      {Object.keys(tables).map(name=><section key={name}>
        <h3 className="mb-2 font-serif text-xl">{headings[name]} {name==="measurements"?"("+pack.units+")":""}</h3>
        <table className="text-xs">
          <thead><tr>{tables[name].map(label=><th key={label}>{label}</th>)}</tr></thead>
          <tbody>{pack[name].map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{text(v)}</td>)}</tr>)}</tbody>
        </table>
      </section>)}
      <h3 className="font-serif text-xl">Construction and finishing</h3>
      <p className="whitespace-pre-wrap">{text(pack.notes)}</p>
      <p className="text-xs">A dash indicates an unspecified value.</p>
    </div>
  </article>;
}

export default function TechnicalPack({pack,update,storageKey,images,look,flats,setFlats}){
  const [preview,show]=useState(false);
  const [message,say]=useState("");
  const container=useRef(null);
  function save(){
    try{
      localStorage.setItem(storageKey,JSON.stringify(pack));
      say("Specifications saved for this design on this browser. Images are only included in the PDF.");
    }catch{say("Browser storage unavailable. Use Print / PDF to keep a copy.");}
  }
  async function print(){
    try{
      await Promise.all([...container.current.querySelectorAll("img")].map(img=>img.decode()));
      window.print();
    }catch{say("An image could not load. Refresh the source or replace the attachment before printing.");}
  }
  return <div ref={container} className="space-y-5">
    <div className="no-print flex flex-wrap gap-2">
      <button className={secondary} type="button" onClick={()=>{show(!preview);say("");}}>{preview?"Edit specifications":"Preview pack"}</button>
      <button className={secondary} type="button" onClick={save}>Save specs on device</button>
      {preview && <button type="button" className={secondary} onClick={print}>Print / Save PDF</button>}
    </div>
    {message && <p role="status" className="text-sm">{message}</p>}
    {preview?<Sheet {...{pack,images,look,flats}}/>:<div className="space-y-5" onChange={()=>say("")}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Object.entries(fields).map(([key,label])=><label key={key}>{label}
          <input maxLength={64} value={pack[key]} onChange={e=>update({...pack,[key]:e.target.value})}/></label>)}
      </div>
      <p className="text-sm text-muted">Your design views and selected campaign shot are included automatically. Attach technical drawings for the maker. Attachments stay in this workspace until you leave the design.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {["Front flat","Back flat","Detail"].map(label=><div key={label} className="min-w-0">
          <label>{label}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
            const file=e.target.files[0];e.target.value="";
            if(file && ["image/jpeg","image/png","image/webp"].includes(file.type)){
              const url=URL.createObjectURL(file);
              if(flats[label])URL.revokeObjectURL(flats[label]);
              setFlats({...flats,[label]:url});
            }else if(file)say("Choose PNG, JPG or WebP for drawings.");
          }}/></label>
          {flats[label] && <div className="flex items-center justify-between">
            <img src={flats[label]} alt={label} className="h-20 w-24 object-contain"/>
            <button type="button" className={secondary} onClick={()=>{URL.revokeObjectURL(flats[label]);setFlats({...flats,[label]:null});}}>Remove</button>
          </div>}
        </div>)}
      </div>
      <Rows name="materials" {...{pack,update}}/>
      <label className="max-w-64">Measurement units<select value={pack.units} onChange={e=>update({...pack,units:e.target.value})}><option>cm</option><option>in</option></select></label>
      <p className="text-sm text-muted">Enter verified measurements. Changing the unit label does not convert values.</p>
      <Rows name="measurements" {...{pack,update}}/>
      <label>Construction and finishing<textarea rows={5} maxLength={3000} value={pack.notes} placeholder="Seams, stitching, placement, labels and packaging…" onChange={e=>update({...pack,notes:e.target.value})}/></label>
    </div>}
  </div>;
}
